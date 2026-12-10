<?php

namespace App\Http\Controllers\Api;

use App\Helpers\Codes;
use App\Helpers\StaffActor;
use App\Models\{AuditLog, Department, Doctor, LeaveRequest};
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;

/**
 * Leave requests.
 *   Who sees a request:   the requester, the head of the requester's department, and administrators.
 *   Who decides:          the department head or an administrator — never the requester themselves.
 *   Who edits / cancels:  the requester or an administrator, while the request is still open.
 */
class LeaveController extends ApiController
{
    private const WITH = ['doctor.department'];

    // ------------------------------------------------------------------ who may do what

    public static function canDecide(array $a, LeaveRequest $l): bool
    {
        if ($a['staff'] && (string) $a['staff']->id === (string) $l->doctor_id) return false;   // nobody decides their own request
        if ($a['admin']) return true;
        $dept = $l->doctor?->department_id;
        return $dept && in_array((string) $dept, $a['heads'], true);
    }

    private function isMine(array $a, LeaveRequest $l): bool
    {
        return $a['staff'] && (string) $a['staff']->id === (string) $l->doctor_id;
    }

    private function canSee(array $a, LeaveRequest $l): bool
    {
        if ($a['admin'] || $this->isMine($a, $l)) return true;
        $dept = $l->doctor?->department_id;
        return $dept && in_array((string) $dept, $a['heads'], true);
    }

    /** Number of open requests waiting for this person's decision (for the badge). */
    public static function inboxCount(array $a): int
    {
        if (!$a['admin'] && !$a['heads']) return 0;
        return LeaveRequest::with(self::WITH)->where('status', 'Pending')->get()->filter(fn ($l) => self::canDecide($a, $l))->count();
    }

    // ------------------------------------------------------------------ presentation

    private function awaiting(LeaveRequest $l): string
    {
        $dept = $l->doctor?->department_id ? Department::find($l->doctor->department_id) : null;
        $head = $dept?->head_id ? Doctor::find($dept->head_id) : null;
        return $head ? "{$head->name} (head of {$dept->name}) or an administrator" : 'an administrator';
    }

    private function present(array $a, LeaveRequest $l, $approved): array
    {
        $mine = $this->isMine($a, $l);
        $open = in_array($l->status, LeaveRequest::OPEN, true);
        $conflicts = [];
        if ($open && $l->doctor?->department_id) {
            $conflicts = $approved->filter(fn ($o) => (string) $o->doctor_id !== (string) $l->doctor_id
                    && (string) $o->doctor?->department_id === (string) $l->doctor->department_id
                    && $o->start_date->lte($l->end_date) && $o->end_date->gte($l->start_date))
                ->map(fn ($o) => ['name' => $o->doctor?->short(), 'start' => $o->start_date->toDateString(), 'end' => $o->end_date->toDateString()])
                ->values()->all();
        }
        return $l->view() + [
            'mine' => $mine,
            'can_decide' => $l->status === 'Pending' && self::canDecide($a, $l),
            'can_edit' => $open && ($mine || $a['admin']),
            'can_cancel' => ($open || ($l->status === 'Approved' && $l->end_date && $l->end_date->gte(today()))) && ($mine || $a['admin']),
            'can_delete' => $a['admin'],
            'awaiting' => $l->status === 'Pending' ? $this->awaiting($l) : null,
            'conflicts' => $conflicts,
        ];
    }

    private function one(array $a, LeaveRequest $l): array
    {
        $approved = LeaveRequest::with(self::WITH)->where('status', 'Approved')->get();
        return $this->present($a, $l->load(self::WITH), $approved);
    }

    private function log(LeaveRequest $l, array $a, string $action, ?string $note = null): array
    {
        $h = $l->history ?? [];
        $h[] = ['at' => now()->toIso8601String(), 'by' => $a['user']?->name ?? 'System', 'action' => $action, 'note' => $note];
        return $h;
    }

    // ------------------------------------------------------------------ list / balance

    /** scope = mine (default) · inbox (waiting for my decision) · all (everything I am allowed to see) */
    public function index(Request $request)
    {
        $a = StaffActor::resolve($request);
        $scope = $request->query('scope', 'mine');
        /** @var \Illuminate\Database\Eloquent\Collection<int, LeaveRequest> $all */
        $all = LeaveRequest::with(self::WITH)->orderByDesc('created_at')->limit(500)->get();
        $approved = $all->where('status', 'Approved');

        $rows = $all->filter(function ($l) use ($a, $scope) {
            if (!$this->canSee($a, $l)) return false;
            return match ($scope) {
                'inbox' => $l->status === 'Pending' && self::canDecide($a, $l),
                'all' => true,
                default => $this->isMine($a, $l),
            };
        });
        if ($st = $request->query('status')) $rows = $rows->where('status', $st);

        return $rows->values()->map(fn ($l) => $this->present($a, $l, $approved));
    }

    public function balance(Request $request)
    {
        $a = StaffActor::resolve($request);
        $staff = $request->query('doctor_id') ? Doctor::find($request->query('doctor_id')) : $a['staff'];
        if (!$staff) return $this->fail('No staff member selected.', 422);

        $own = $a['staff'] && (string) $a['staff']->id === (string) $staff->id;
        $head = $staff->department_id && in_array((string) $staff->department_id, $a['heads'], true);
        if (!$own && !$head && !$a['admin']) return $this->fail('You cannot view this leave balance.', 403);

        $year = (int) $request->query('year', today()->year);
        return $staff->leaveBalance($year) + ['staff' => $staff->name];
    }

    // ------------------------------------------------------------------ create / revise

    private function rules(): array
    {
        return [
            'doctor_id' => 'nullable|exists:doctors,id',
            'type' => 'required|in:' . implode(',', LeaveRequest::TYPES),
            'start_date' => 'required|date', 'end_date' => 'required|date|after_or_equal:start_date',
            'reason' => 'nullable|string|max:500', 'contact' => 'nullable|string|max:60',
            'handover_to' => 'nullable|exists:doctors,id',
        ];
    }

    /** Date, overlap and balance checks shared by create and revise. Returns the number of working days. */
    private function check(array $data, Doctor $staff, array $a, ?LeaveRequest $except = null): int
    {
        $start = Carbon::parse($data['start_date'])->startOfDay();
        $end = Carbon::parse($data['end_date'])->startOfDay();

        if ($end->diffInDays($start, true) > 365) {
            throw ValidationException::withMessages(['end_date' => 'A single request cannot be longer than a year.']);
        }
        if (!$a['admin'] && !in_array($data['type'], ['Sick', 'Compassionate'], true) && $start->lt(today())) {
            throw ValidationException::withMessages(['start_date' => 'Leave cannot start in the past. Only sick or compassionate leave can be recorded after the fact.']);
        }
        if (!empty($data['handover_to']) && (string) $data['handover_to'] === (string) $staff->id) {
            throw ValidationException::withMessages(['handover_to' => 'Choose a colleague, not the same person.']);
        }

        $clash = LeaveRequest::where('doctor_id', $staff->id)->whereIn('status', ['Pending', 'Approved', 'Revision requested'])->get()
            ->first(fn ($l) => $l->start_date->lte($end) && $l->end_date->gte($start) && (!$except || (string) $l->id !== (string) $except->id));
        if ($clash) {
            throw ValidationException::withMessages(['start_date' => "These dates overlap leave request {$clash->code} ({$clash->status})."]);
        }

        $days = $staff->workingDays($start, $end);
        if ($days === 0) {
            throw ValidationException::withMessages(['end_date' => 'These dates contain no scheduled working days for this person.']);
        }
        if ($data['type'] === 'Annual') {
            $bal = $staff->leaveBalance($start->year, $except?->id);
            if ($days > $bal['remaining']) {
                throw ValidationException::withMessages(['end_date' => "Only {$bal['remaining']} annual leave day(s) remain for {$start->year}; this request needs {$days}."]);
            }
        }
        return $days;
    }

    private function staffFor(array $a, ?string $doctorId): Doctor
    {
        if ($doctorId && (!$a['staff'] || (string) $a['staff']->id !== (string) $doctorId)) {
            if (!$a['admin']) throw ValidationException::withMessages(['doctor_id' => 'Only an administrator can request leave for someone else.']);
            return Doctor::findOrFail($doctorId);
        }
        if (!$a['staff']) {
            throw ValidationException::withMessages(['doctor_id' => 'Your login is not linked to a staff record, so you cannot request leave for yourself. Ask an administrator to link it, or have them request on your behalf.']);
        }
        return $a['staff'];
    }

    public function store(Request $request)
    {
        $a = StaffActor::resolve($request);
        $data = $request->validate($this->rules());
        $staff = $this->staffFor($a, $data['doctor_id'] ?? null);
        $days = $this->check($data, $staff, $a);

        $leave = new LeaveRequest([
            'code' => Codes::next(LeaveRequest::class, '#LV-', 1, 4), 'doctor_id' => $staff->id, 'type' => $data['type'],
            'start_date' => $data['start_date'], 'end_date' => $data['end_date'], 'days' => $days,
            'reason' => $data['reason'] ?? null, 'contact' => $data['contact'] ?? null, 'handover_to' => $data['handover_to'] ?? null,
            'status' => 'Pending', 'requested_by' => $a['user']?->name,
        ]);
        $leave->history = $this->log($leave, $a, 'Requested', $data['reason'] ?? null);
        $leave->save();

        AuditLog::record("Leave request {$leave->code} for {$staff->name} ({$data['type']}, {$days} working day(s))", 'accent');
        return $this->created($this->one($a, $leave));
    }

    /** The requester (or an administrator) revises an open request; it goes back to Pending. */
    public function update(Request $request, LeaveRequest $leave)
    {
        $a = StaffActor::resolve($request);
        $leave->load(self::WITH);
        if (!($this->isMine($a, $leave) || $a['admin'])) return $this->fail('You cannot edit this request.', 403);
        if (!in_array($leave->status, LeaveRequest::OPEN, true)) return $this->fail("A {$leave->status} request can no longer be edited.", 422);

        $data = $request->validate($this->rules());
        $days = $this->check($data, $leave->doctor, $a, $leave);

        $was = $leave->status;
        $leave->fill([
            'type' => $data['type'], 'start_date' => $data['start_date'], 'end_date' => $data['end_date'], 'days' => $days,
            'reason' => $data['reason'] ?? null, 'contact' => $data['contact'] ?? null, 'handover_to' => $data['handover_to'] ?? null,
            'status' => 'Pending', 'decided_by' => null, 'decided_at' => null, 'decision_note' => null,
        ]);
        $leave->history = $this->log($leave, $a, $was === 'Revision requested' ? 'Revised and resubmitted' : 'Edited', $data['reason'] ?? null);
        $leave->save();

        AuditLog::record("Updated leave request {$leave->code}", 'accent');
        return $this->one($a, $leave);
    }

    // ------------------------------------------------------------------ decide / cancel / delete

    /** { decision: approve | deny | revise, note } — deny and revise need a note so the requester knows why. */
    public function decide(Request $request, LeaveRequest $leave)
    {
        $a = StaffActor::resolve($request);
        $leave->load(self::WITH);
        $data = $request->validate(['decision' => 'required|in:approve,deny,revise', 'note' => 'nullable|string|max:500']);

        if (!self::canDecide($a, $leave)) {
            return $this->fail($this->isMine($a, $leave)
                ? 'You cannot decide your own request. Another approver has to.'
                : 'Only the head of this department or an administrator can decide leave requests.', 403);
        }
        if ($leave->status !== 'Pending') return $this->fail("This request is already {$leave->status}.", 422);
        if ($data['decision'] !== 'approve' && trim((string) ($data['note'] ?? '')) === '') {
            throw ValidationException::withMessages(['note' => 'Add a short note so the requester knows why.']);
        }

        if ($data['decision'] === 'approve') {
            $clash = LeaveRequest::where('doctor_id', $leave->doctor_id)->where('status', 'Approved')->get()
                ->first(fn ($l) => $l->start_date->lte($leave->end_date) && $l->end_date->gte($leave->start_date) && (string) $l->id !== (string) $leave->id);
            if ($clash) return $this->fail("This overlaps approved leave {$clash->code}.", 422);
        }

        [$status, $action] = match ($data['decision']) {
            'approve' => ['Approved', 'Approved'], 'deny' => ['Denied', 'Denied'], default => ['Revision requested', 'Revision requested'],
        };
        $leave->fill(['status' => $status, 'decided_by' => $a['user']?->name, 'decided_at' => now(), 'decision_note' => $data['note'] ?? null]);
        $leave->history = $this->log($leave, $a, $action, $data['note'] ?? null);
        $leave->save();

        AuditLog::record("{$status}: leave request {$leave->code} ({$leave->doctor?->name})", $status === 'Approved' ? 'green' : ($status === 'Denied' ? 'red' : 'amber'));
        return $this->one($a, $leave);
    }

    public function cancel(Request $request, LeaveRequest $leave)
    {
        $a = StaffActor::resolve($request);
        $leave->load(self::WITH);
        if (!($this->isMine($a, $leave) || $a['admin'])) return $this->fail('You cannot cancel this request.', 403);
        $cancellable = in_array($leave->status, LeaveRequest::OPEN, true) || ($leave->status === 'Approved' && $leave->end_date->gte(today()));
        if (!$cancellable) return $this->fail("A {$leave->status} request cannot be cancelled.", 422);

        $leave->status = 'Cancelled';
        $leave->history = $this->log($leave, $a, 'Cancelled');
        $leave->save();
        AuditLog::record("Cancelled leave request {$leave->code}", 'amber');
        return $this->one($a, $leave);
    }

    public function destroy(LeaveRequest $leave)
    {
        AuditLog::record("Deleted leave request {$leave->code}", 'red');
        $leave->delete();
        return $this->deleted();
    }
}
