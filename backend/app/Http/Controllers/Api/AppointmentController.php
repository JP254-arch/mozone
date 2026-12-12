<?php

namespace App\Http\Controllers\Api;

use App\Helpers\Availability;
use App\Helpers\Codes;
use App\Models\{Appointment, AuditLog, Doctor, Patient};
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;

class AppointmentController extends ApiController
{
    private const WITH = ['patient', 'doctor', 'department'];
    private const STATUS_LIST = 'Pending,Confirmed,In Progress,Completed,Cancelled';

    // ====================================================================== list (paginated on the server)

    /** Ids of the patients matching a search text: every word has to match the first or last name; the whole text may match the code or phone. */
    private function patientIds(string $s): array
    {
        return Patient::where(function ($w) use ($s) {
            $w->where('code', 'like', "%$s%")->orWhere('phone', 'like', "%$s%")->orWhere(function ($n) use ($s) {
                foreach (preg_split('/\s+/', $s) as $tok) {
                    $n->where(fn ($t) => $t->where('first_name', 'like', "%$tok%")->orWhere('last_name', 'like', "%$tok%"));
                }
            });
        })->limit(500)->get()->map(fn ($p) => (string) $p->id)->all();
    }

    /**
     * ?page ?per_page ?q ?status ?department_id ?doctor_id
     * ?date=YYYY-MM-DD (one day) or ?range=upcoming (default) | today | week | past | all
     */
    public function index(Request $request)
    {
        $request->validate(['page' => 'nullable|integer|min:1', 'per_page' => 'nullable|integer|min:5|max:100', 'date' => 'nullable|date']);
        $page = (int) $request->query('page', 1);
        $per = (int) $request->query('per_page', 10);
        $q = Appointment::with(self::WITH);

        if ($s = trim((string) $request->query('q'))) {
            $pids = $this->patientIds($s);
            $dids = Doctor::where('name', 'like', "%$s%")->get()->map(fn ($d) => (string) $d->id)->all();
            $q->where(function ($w) use ($s, $pids, $dids) {
                $w->where('code', 'like', "%$s%");
                if ($pids) $w->orWhereIn('patient_id', $pids);
                if ($dids) $w->orWhereIn('doctor_id', $dids);
            });
        }
        if ($st = $request->query('status')) $q->where('status', $st);
        if ($d = $request->query('department_id')) $q->where('department_id', $d);
        if ($doc = $request->query('doctor_id')) $q->where('doctor_id', $doc);

        $desc = false;
        if ($date = $request->query('date')) {
            $day = Carbon::parse($date);
            $q->whereBetween('scheduled_at', [$day->copy()->startOfDay(), $day->copy()->endOfDay()]);
        } else {
            switch ($request->query('range', 'upcoming')) {
                case 'today': $q->whereBetween('scheduled_at', [today(), today()->endOfDay()]); break;
                case 'week': $q->whereBetween('scheduled_at', [now()->startOfWeek(Carbon::MONDAY), now()->endOfWeek(Carbon::SUNDAY)]); break;
                case 'past': $q->where('scheduled_at', '<', today()); $desc = true; break;
                case 'all': $desc = true; break;
                default: $q->where('scheduled_at', '>=', today());
            }
        }
        $q->orderBy('scheduled_at', $desc ? 'desc' : 'asc');

        $total = (clone $q)->count();
        $rows = $q->skip(($page - 1) * $per)->take($per)->get()->map->view();

        return ['rows' => $rows, 'total' => $total, 'page' => $page, 'per_page' => $per, 'pages' => max(1, (int) ceil($total / $per))];
    }

    // ====================================================================== stats

    /** Every figure is counted straight from the appointments (and the doctors' schedules for "at work today"). */
    public function stats()
    {
        $today = fn () => Appointment::whereBetween('scheduled_at', [today(), today()->endOfDay()]);
        $active = fn ($q) => $q->whereNotIn('status', ['Cancelled']);
        $todayAll = $today()->count();
        $todayCancelled = $today()->where('status', 'Cancelled')->count();
        $todayDone = $today()->where('status', 'Completed')->count();

        $docs = Availability::clinicians();
        $grid = Availability::build($docs, today(), today());
        $atWork = collect($grid)->filter(fn ($days) => collect($days)->first()['status'] === 'working')->count();

        return [
            'total' => Appointment::count(),
            'upcoming' => Appointment::where('scheduled_at', '>=', now())->whereNotIn('status', ['Cancelled', 'Completed'])->count(),
            'completed' => Appointment::where('status', 'Completed')->count(),
            'cancelled' => Appointment::where('status', 'Cancelled')->count(),
            'today' => $todayAll - $todayCancelled,
            'today_done' => $todayDone,
            'today_remaining' => $today()->whereNotIn('status', ['Cancelled', 'Completed'])->count(),
            'today_cancelled' => $todayCancelled,
            'today_confirmed' => $today()->where('status', 'Confirmed')->count(),
            'today_pending' => $today()->where('status', 'Pending')->count(),
            'pending' => Appointment::where('status', 'Pending')->where('scheduled_at', '>=', today())->count(),
            'doctors_today' => $atWork, 'doctors_total' => $docs->count(),
        ];
    }

    // ====================================================================== calendar

    /**
     * One month, straight from the database.
     * { year, month, days: { 'YYYY-MM-DD': [ {pk,id,time,patient,doctor,dept,type,status} ] },
     *   doctor_days: { 'YYYY-MM-DD': {status,label,free} } | null }
     * With ?doctor_id the doctor's weekly schedule and leave are returned too, so days he cannot be booked can be greyed out.
     */
    public function calendar(Request $request)
    {
        $y = (int) $request->query('year', now()->year);
        $m = (int) $request->query('month', now()->month);
        abort_unless($m >= 1 && $m <= 12 && $y >= 2000 && $y <= 2100, 422, 'Invalid month.');
        $start = Carbon::create($y, $m, 1)->startOfDay();
        $end = $start->copy()->endOfMonth();

        $q = Appointment::with(self::WITH)->whereBetween('scheduled_at', [$start, $end])->orderBy('scheduled_at');
        if ($d = $request->query('department_id')) $q->where('department_id', $d);
        if ($doc = $request->query('doctor_id')) $q->where('doctor_id', $doc);

        $days = [];
        $q->limit(2000)->get()->each(function ($a) use (&$days) {
            $days[$a->scheduled_at->toDateString()][] = [
                'pk' => $a->id, 'id' => $a->code, 'time' => $a->scheduled_at->format('H:i'), 'patient' => $a->patient?->name,
                'doctor' => $a->doctor?->short(), 'dept' => $a->department?->name, 'type' => $a->type, 'status' => $a->status,
            ];
        });

        $doctorDays = null;
        if ($doc && ($doctor = Doctor::with(['department', 'schedules'])->find($doc))) {
            $grid = Availability::build(collect([$doctor]), $start, $end)[(string) $doctor->id] ?? [];
            $doctorDays = collect($grid)->map(fn ($x) => ['status' => $x['status'], 'label' => $x['label'], 'free' => $x['free']])->all();
        }

        return ['year' => $y, 'month' => $m, 'days' => (object) $days, 'doctor_days' => $doctorDays ? (object) $doctorDays : null];
    }

    // ====================================================================== availability

    /**
     * Who can be booked, and when.  ?date=YYYY-MM-DD (first day, default today)  ?days=1..31 (default 1)
     * ?doctor_id  ?department_id  ?q (name)  ?except=<appointment id being edited>
     * { from, to, days:[{date,label,today}], doctors:[{pk,name,short,dept,department_id,profession,max,has_slots,days:[…]}] }
     */
    public function availability(Request $request)
    {
        $request->validate(['date' => 'nullable|date', 'days' => 'nullable|integer|min:1|max:31']);
        $from = Carbon::parse($request->query('date', today()->toDateString()))->startOfDay();
        $n = (int) $request->query('days', 1);
        $to = $from->copy()->addDays($n - 1);

        $docs = Availability::clinicians();
        if ($id = $request->query('doctor_id')) $docs = $docs->filter(fn ($d) => (string) $d->id === (string) $id)->values();
        if ($dep = $request->query('department_id')) $docs = $docs->filter(fn ($d) => (string) $d->department_id === (string) $dep)->values();
        if ($s = strtolower(trim((string) $request->query('q')))) $docs = $docs->filter(fn ($d) => str_contains(strtolower($d->name), $s))->values();

        $grid = Availability::build($docs, $from, $to, $request->query('except'));

        return [
            'from' => $from->toDateString(), 'to' => $to->toDateString(),
            'days' => collect(range(0, $n - 1))->map(fn ($i) => [
                'date' => $from->copy()->addDays($i)->toDateString(), 'label' => $from->copy()->addDays($i)->format('D j M'),
                'today' => $from->copy()->addDays($i)->isToday(),
            ])->all(),
            'doctors' => $docs->map(fn ($d) => [
                'pk' => $d->id, 'name' => $d->name, 'short' => $d->short(), 'dept' => $d->department?->name ?? '—',
                'department_id' => $d->department_id ? (string) $d->department_id : null,
                'profession' => $d->profession ?: Doctor::guessProfession($d),
                'max' => $d->max_patients, 'has_slots' => !empty($d->slots),
                'days' => array_values($grid[(string) $d->id] ?? []),
            ])->values(),
        ];
    }

    // ====================================================================== live patient search

    /** Up to 25 patients for the booking form's search box. ?q=text, or ?id= to load one patient. */
    public function patients(Request $request)
    {
        $shape = fn ($p) => ['id' => (string) $p->id, 'code' => $p->code, 'name' => $p->name, 'phone' => $p->phone, 'label' => $p->name . ' — ' . $p->code];
        if ($id = $request->query('id')) {
            $p = Patient::find($id);
            return $p ? [$shape($p)] : [];
        }
        $s = trim((string) $request->query('q'));
        if ($s === '') return Patient::orderByDesc('id')->limit(10)->get()->map($shape)->values();

        $ids = $this->patientIds($s);
        return $ids ? Patient::whereIn('_id', array_slice($ids, 0, 25))->get()->map($shape)->values() : [];
    }

    // ====================================================================== write

    /** The doctor must be free at that time, and the patient must not already be in another appointment at the same time. */
    private function assertBookable(Doctor $doctor, Carbon $when, int $minutes, string $patientId, ?Appointment $except = null): void
    {
        if ($msg = Availability::check($doctor, $when, $minutes, $except ? (string) $except->id : null)) {
            throw ValidationException::withMessages(['time' => $msg]);
        }
        $end = $when->copy()->addMinutes($minutes);
        $clash = Appointment::where('patient_id', $patientId)->where('status', '!=', 'Cancelled')
            ->whereBetween('scheduled_at', [$when->copy()->startOfDay(), $when->copy()->endOfDay()])->get()
            ->first(fn ($a) => (!$except || (string) $a->id !== (string) $except->id) && $a->scheduled_at->lt($end)
                && $a->scheduled_at->copy()->addMinutes((int) ($a->duration_minutes ?: Availability::SLOT_MINUTES))->gt($when));
        if ($clash) {
            throw ValidationException::withMessages(['patient_id' => "This patient already has an appointment at that time ({$clash->code})."]);
        }
    }

    private function extraRules(): array
    {
        return [
            'duration_minutes' => 'nullable|integer|in:15,30,45,60,90', 'type' => 'nullable|string|max:60',
            'priority' => 'nullable|in:Normal,High,Urgent', 'referral' => 'nullable|string|max:60', 'room' => 'nullable|string|max:40',
            'reason' => 'nullable|string', 'notes' => 'nullable|string',
        ];
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'patient_id' => 'required|exists:patients,id', 'doctor_id' => 'required|exists:doctors,id',
            'department_id' => 'nullable|exists:departments,id', 'date' => 'required|date', 'time' => 'required|date_format:H:i',
            'status' => 'nullable|in:Pending,Confirmed',
        ] + $this->extraRules());

        $doctor = Doctor::with('schedules')->findOrFail($data['doctor_id']);
        $when = Carbon::parse($data['date'] . ' ' . $data['time']);
        $minutes = (int) ($data['duration_minutes'] ?? Availability::SLOT_MINUTES);
        $this->assertBookable($doctor, $when, $minutes, (string) $data['patient_id']);

        $appt = Appointment::create([
            'code' => Codes::next(Appointment::class, '#A-', 2201),
            'patient_id' => (string) $data['patient_id'], 'doctor_id' => (string) $doctor->id,
            'department_id' => $data['department_id'] ?? ($doctor->department_id ? (string) $doctor->department_id : null),
            'scheduled_at' => $when, 'duration_minutes' => $minutes, 'type' => $data['type'] ?? 'Consultation',
            'status' => $data['status'] ?? 'Confirmed', 'priority' => $data['priority'] ?? 'Normal',
            'referral' => $data['referral'] ?? null, 'room' => $data['room'] ?? null,
            'reason' => $data['reason'] ?? null, 'notes' => $data['notes'] ?? null,
        ]);
        AuditLog::record("Booked appointment {$appt->code} with {$doctor->short()} on " . $when->format('d M H:i'), 'accent');
        return $this->created($appt->load(self::WITH)->view());
    }

    /**
     * Reschedule, change details or move through the statuses.
     * The schedule rules are only re-checked when the doctor, patient, time or length changes, or a cancelled visit is reopened.
     */
    public function update(Request $request, Appointment $appointment)
    {
        $data = $request->validate([
            'patient_id' => 'sometimes|exists:patients,id', 'doctor_id' => 'sometimes|exists:doctors,id',
            'department_id' => 'sometimes|nullable|exists:departments,id', 'date' => 'sometimes|date', 'time' => 'sometimes|date_format:H:i',
            'status' => 'sometimes|in:' . self::STATUS_LIST, 'cancel_reason' => 'sometimes|nullable|string|max:300',
        ] + $this->extraRules());

        $status = $data['status'] ?? $appointment->status;
        $doctorId = (string) ($data['doctor_id'] ?? $appointment->doctor_id);
        $patientId = (string) ($data['patient_id'] ?? $appointment->patient_id);
        $minutes = (int) ($data['duration_minutes'] ?? ($appointment->duration_minutes ?: Availability::SLOT_MINUTES));
        $when = Carbon::parse(($data['date'] ?? $appointment->scheduled_at->toDateString()) . ' ' . ($data['time'] ?? $appointment->scheduled_at->format('H:i')));

        $moved = $doctorId !== (string) $appointment->doctor_id || $patientId !== (string) $appointment->patient_id
            || !$when->equalTo($appointment->scheduled_at) || $minutes !== (int) ($appointment->duration_minutes ?: Availability::SLOT_MINUTES);
        $reopening = $appointment->status === 'Cancelled' && $status !== 'Cancelled';

        if ($moved && in_array($appointment->status, ['Completed', 'In Progress'], true)) {
            return $this->fail("A {$appointment->status} appointment cannot be rescheduled.", 422);
        }
        if (($moved || $reopening) && $status !== 'Cancelled') {
            $this->assertBookable(Doctor::with('schedules')->findOrFail($doctorId), $when, $minutes, $patientId, $appointment);
        }

        unset($data['date'], $data['time']);
        if ($moved) $data += ['scheduled_at' => $when, 'doctor_id' => $doctorId, 'patient_id' => $patientId, 'duration_minutes' => $minutes];
        if ($status !== 'Cancelled') $data['cancel_reason'] = null;
        $appointment->update($data);

        AuditLog::record("Updated appointment {$appointment->code}" . (isset($data['status']) ? " → {$data['status']}" : ''), $appointment->status === 'Cancelled' ? 'red' : 'accent');
        return $appointment->load(self::WITH)->view();
    }

    public function destroy(Appointment $appointment)
    {
        AuditLog::record("Deleted appointment {$appointment->code}", 'red');
        $appointment->delete();
        return $this->deleted();
    }
}
