<?php

namespace App\Http\Controllers\Api;

use App\Helpers\Codes;
use App\Helpers\StaffActor;
use App\Models\{Admission, Appointment, AuditLog, Department, Dispensing, Doctor, DoctorSchedule, Invoice, LabOrder, LeaveRequest, Patient, Prescription, Profession, Role, User, Ward};
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class DoctorController extends ApiController
{
    private const CLS = ['avail' => 'sg-avail', 'off' => 'sg-off', 'oncall' => 'sg-oncall', 'leave' => 'sg-leave'];
    private const SHIFT_HOURS = ['Morning' => '07–15', 'Afternoon' => '15–23', 'Night' => '23–07', 'Rotating' => 'Rota'];
    private const DEFAULT_SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '14:00', '14:30', '15:00', '15:30'];

    // ====================================================================== set-up helpers

    /** Runs on every read: creates the default professions once, fills in missing ones, links department heads. */
    private function ensureSetup(): void
    {
        if (Profession::count() === 0) {
            foreach (Profession::DEFAULTS as $p) {
                if (!Profession::where('name', $p['name'])->exists()) Profession::create($p);
            }
        }
        // staff created before professions existed get one (a one-time guess that can be edited afterwards)
        Doctor::whereNull('profession')->get()->each(function ($d) {
            $name = Doctor::guessProfession($d);
            $this->ensureProfession($name);
            $d->update(['profession' => $name]);
        });
        // departments that only have a head *name* get linked to the staff record with that name
        Department::get()->each(function ($dep) {
            if (!$dep->head_id && $dep->head_name && $dep->head_name !== '—') {
                $m = Doctor::where('name', $dep->head_name)->first() ?? Doctor::findByShort($dep->head_name);
                if ($m) $dep->update(['head_id' => (string) $m->id]);
            }
        });
    }

    private function ensureProfession(string $name): void
    {
        if (Profession::where('name', $name)->exists()) return;
        $default = collect(Profession::DEFAULTS)->firstWhere('name', $name) ?? ['name' => $name, 'title' => null, 'prefix' => strtoupper(substr($name, 0, 1)), 'treats_patients' => false];
        Profession::create($default);
    }

    private function composeName(?string $title, string $first, string $last): string
    {
        return trim(preg_replace('/\s+/', ' ', trim(($title ? $title . ' ' : '') . trim($first) . ' ' . trim($last))));
    }

    // ====================================================================== staff

    private function rules(bool $creating): array
    {
        $req = $creating ? 'required' : 'sometimes|required';
        return [
            'first_name' => "$req|string|max:60", 'last_name' => "$req|string|max:60",
            'gender' => 'nullable|in:Male,Female,Other', 'dob' => 'nullable|date|before:today',
            'phone' => "$req|string|max:40", 'email' => 'nullable|email|max:120', 'address' => 'nullable|string|max:255',
            'profession' => "$req|string|max:60", 'role' => 'nullable|string|max:80',
            'department_id' => 'nullable|exists:departments,id',
            'license_number' => 'nullable|string|max:60', 'qualification' => 'nullable|string|max:120',
            'experience_years' => 'nullable|integer|between:0,60', 'rating' => 'nullable|numeric|between:0,5',
            'employment_type' => 'nullable|in:Full-time,Part-time,Locum,Consultant',
            'start_date' => 'nullable|date', 'bio' => 'nullable|string|max:1000',
            'shift' => 'nullable|in:Morning,Afternoon,Night,Rotating',
            'working_days' => 'nullable|in:Mon-Fri,Mon-Sat,Every day',
            'max_patients' => 'nullable|integer|between:1,200', 'annual_leave_days' => 'nullable|integer|between:0,120',
            'user_id' => 'nullable|exists:users,id', 'active' => 'sometimes|boolean', 'reset_schedule' => 'sometimes|boolean',
        ];
    }

    private function assertProfession(string $name): Profession
    {
        $p = Profession::where('name', $name)->first();
        if (!$p) throw ValidationException::withMessages(['profession' => 'Choose an existing profession, or add it under Setup first.']);
        return $p;
    }

    private function assertUniqueStaff(array $d, ?Doctor $except = null): void
    {
        $same = fn ($m) => !$except || (string) $m->id !== (string) $except->id;
        if (!empty($d['email']) && Doctor::get()->first(fn ($m) => $same($m) && strtolower((string) $m->email) === strtolower($d['email']))) {
            throw ValidationException::withMessages(['email' => 'Another staff member already uses this email address.']);
        }
        if (!empty($d['license_number']) && Doctor::get()->first(fn ($m) => $same($m) && strtolower((string) $m->license_number) === strtolower($d['license_number']))) {
            throw ValidationException::withMessages(['license_number' => 'Another staff member already has this license number.']);
        }
        if (!empty($d['user_id']) && Doctor::where('user_id', (string) $d['user_id'])->get()->first(fn ($m) => $same($m))) {
            throw ValidationException::withMessages(['user_id' => 'This login account is already linked to another staff member.']);
        }
    }

    /** Weekly template from a shift and a working-days pattern. */
    private function buildSchedule(Doctor $doctor, ?string $shift, ?string $days): void
    {
        $shift = $shift ?: 'Morning';
        $count = match ($days) { 'Mon-Sat' => 6, 'Every day' => 7, default => 5 };
        $label = self::SHIFT_HOURS[$shift] ?? '08–17';
        foreach (range(0, 6) as $d) {
            DoctorSchedule::updateOrCreate(['doctor_id' => $doctor->id, 'weekday' => $d], [
                'type' => $d < $count ? 'avail' : 'off', 'label' => $d < $count ? $label : 'Off',
            ]);
        }
    }

    public function index(Request $request)
    {
        $this->ensureSetup();
        $ctx = Doctor::dutyContext();
        $rows = Doctor::with(['department', 'schedules'])->orderBy('code')->get()->map(fn ($d) => $d->view($ctx));
        if ($s = strtolower(trim((string) $request->query('q')))) {
            $rows = $rows->filter(fn ($r) => str_contains(strtolower($r['name'] . ' ' . $r['role'] . ' ' . $r['id'] . ' ' . $r['dept']), $s));
        }
        if ($p = $request->query('profession')) $rows = $rows->where('profession', $p);
        if ($d = $request->query('dept')) $rows = $rows->where('dept', $d);
        if ($st = $request->query('status')) $rows = $rows->where('duty', $st);
        return $rows->values();
    }

    /** Profile: the staff record plus today's workload, upcoming appointments, leave balance and recent leave. */
    public function show(Doctor $doctor)
    {
        $this->ensureSetup();
        $doctor->load(['department', 'schedules']);
        $upcoming = $doctor->appointments()->with('patient')
            ->whereBetween('scheduled_at', [now()->startOfDay(), now()->addDays(14)->endOfDay()])->where('status', '!=', 'Cancelled')
            ->orderBy('scheduled_at')->limit(20)->get()
            ->map(fn ($a) => ['id' => $a->code, 'when' => $a->scheduled_at->format('D d M · H:i'), 'today' => $a->scheduled_at->isToday(),
                'patient' => $a->patient?->name, 'type' => $a->type, 'status' => $a->status]);
        $leaves = LeaveRequest::with('doctor.department')->where('doctor_id', $doctor->id)->orderByDesc('start_date')->limit(8)->get()->map->view();

        return $doctor->view(Doctor::dutyContext()) + [
            'upcoming' => $upcoming->values(), 'admitted' => $doctor->admissions()->whereNull('discharged_at')->count(),
            'balance' => $doctor->leaveBalance(), 'leaves' => $leaves->values(),
        ];
    }

    public function store(Request $request)
    {
        $this->ensureSetup();
        $data = $request->validate($this->rules(true));
        $profession = $this->assertProfession($data['profession']);
        $this->assertUniqueStaff($data);
        unset($data['reset_schedule']);

        $data['title'] = $profession->title;
        $data['name'] = $this->composeName($profession->title, $data['first_name'], $data['last_name']);
        $data['code'] = Codes::next(Doctor::class, '#' . ($profession->prefix ?: 'S') . '-', 1, 3);
        $data += ['shift' => 'Morning', 'working_days' => 'Mon-Fri', 'rating' => 0, 'experience_years' => 0, 'active' => true];
        $data['slots'] = $profession->treats_patients ? self::DEFAULT_SLOTS : null;

        $doctor = DB::transaction(function () use ($data) {
            $d = Doctor::create($data);
            $this->buildSchedule($d, $data['shift'], $data['working_days']);
            return $d;
        });
        AuditLog::record("Added staff member {$doctor->name} ({$doctor->code})", 'green');
        return $this->created($doctor->load(['department', 'schedules'])->view());
    }

    public function update(Request $request, Doctor $doctor)
    {
        $this->ensureSetup();
        $data = $request->validate($this->rules(false));
        $reset = (bool) ($data['reset_schedule'] ?? false);
        unset($data['reset_schedule']);
        $this->assertUniqueStaff($data, $doctor);

        [, $f, $l] = $doctor->nameParts();
        $first = $data['first_name'] ?? $f;
        $last = $data['last_name'] ?? $l;
        $current = $doctor->profession ?: Doctor::guessProfession($doctor);
        $profession = $this->assertProfession($data['profession'] ?? $current);
        $data['first_name'] = $first;
        $data['last_name'] = $last;
        $data['title'] = $profession->title;
        $data['name'] = $this->composeName($profession->title, $first, $last);
        $data['profession'] = $profession->name;
        $data['slots'] = $profession->treats_patients ? ($doctor->slots ?: self::DEFAULT_SLOTS) : null;

        // a department head cannot leave the department or be deactivated without a replacement
        $heads = Department::where('head_id', (string) $doctor->id)->get();
        if ($heads->isNotEmpty()) {
            $movingOut = array_key_exists('department_id', $data) && (string) ($data['department_id'] ?? '') !== (string) $doctor->department_id;
            $deactivating = array_key_exists('active', $data) && $data['active'] === false;
            if ($movingOut || $deactivating) {
                throw ValidationException::withMessages(['department_id' => "{$doctor->name} is the head of {$heads->pluck('name')->implode(', ')}. Assign another head under Setup first."]);
            }
        }

        DB::transaction(function () use ($doctor, $data, $reset) {
            $doctor->update($data);
            if ($reset) $this->buildSchedule($doctor, $data['shift'] ?? $doctor->shift, $data['working_days'] ?? $doctor->working_days);
        });
        AuditLog::record("Updated staff member {$doctor->name}", 'accent');
        return $doctor->load(['department', 'schedules'])->view();
    }

    /** Records that point at this staff member. Anyone with history is deactivated, not deleted, so treatment records stay intact. */
    private function references(Doctor $doctor): array
    {
        $out = [];
        $map = ['appointments' => Appointment::class, 'admissions' => Admission::class, 'lab orders' => LabOrder::class,
            'prescriptions' => Prescription::class, 'dispenses' => Dispensing::class, 'invoices' => Invoice::class, 'patients' => Patient::class];
        foreach ($map as $label => $model) {
            $n = $model::where('doctor_id', $doctor->id)->count();
            if ($n > 0) $out[$label] = $n;
        }
        return $out;
    }

    public function destroy(Doctor $doctor)
    {
        $refs = $this->references($doctor);
        if ($refs) {
            $list = collect($refs)->map(fn ($n, $k) => "$n $k")->implode(', ');
            return $this->fail("{$doctor->name} has records ({$list}), so the profile is kept for the history. Deactivate this staff member instead.", 422);
        }
        $heads = Department::where('head_id', (string) $doctor->id)->get();
        if ($heads->isNotEmpty()) {
            return $this->fail("{$doctor->name} is the head of {$heads->pluck('name')->implode(', ')}. Assign another head first.", 422);
        }
        DB::transaction(function () use ($doctor) {
            $doctor->schedules()->delete();
            $doctor->leaves()->delete();
            $doctor->delete();
        });
        AuditLog::record("Removed staff member {$doctor->name}", 'red');
        return $this->deleted();
    }

    // ====================================================================== stats

    /** Every figure is calculated from the staff, their weekly schedules and approved leave, at this moment. */
    public function stats()
    {
        $this->ensureSetup();
        $ctx = Doctor::dutyContext();
        $treat = Profession::treatMap();
        $all = Doctor::get();
        $active = $all->filter(fn ($d) => $d->isActive());
        $clin = fn ($d) => $treat[$d->profession ?: Doctor::guessProfession($d)] ?? false;
        $doctors = $active->filter($clin);
        $others = $active->reject($clin);
        $duty = $active->map(fn ($d) => $d->duty($ctx));

        return [
            'staff' => $active->count(), 'inactive' => $all->count() - $active->count(),
            'doctors' => $doctors->count(), 'doctor_departments' => $doctors->pluck('department_id')->filter()->unique()->count(),
            'others' => $others->count(),
            'shifts' => [
                'Morning' => $others->where('shift', 'Morning')->count(),
                'Afternoon' => $others->where('shift', 'Afternoon')->count(),
                'Night' => $others->where('shift', 'Night')->count(),
            ],
            'on_duty' => $duty->filter(fn ($s) => $s === 'On Duty')->count(),
            'on_call' => $duty->filter(fn ($s) => $s === 'On Call')->count(),
            'off_duty' => $duty->filter(fn ($s) => $s === 'Off Duty')->count(),
            'on_leave' => $duty->filter(fn ($s) => $s === 'On Leave')->count(),
            'pending_leave' => LeaveRequest::where('status', 'Pending')->count(),
        ];
    }

    // ====================================================================== who am I

    public function me(Request $request)
    {
        $a = StaffActor::resolve($request);
        $staff = $a['staff'];
        return [
            'user' => $a['user'] ? ['name' => $a['user']->name] : null,
            'staff' => $staff ? $staff->load(['department', 'schedules'])->view() : null,
            'admin' => $a['admin'],
            'head_of' => Department::get()->filter(fn ($d) => in_array((string) $d->id, $a['heads'], true))->pluck('name')->values(),
            'balance' => $staff?->leaveBalance(),
            'inbox' => LeaveController::inboxCount($a),
        ];
    }

    /** Login accounts that can be linked to a staff record (administrators only). */
    public function accounts()
    {
        $linked = Doctor::whereNotNull('user_id')->get()->pluck('user_id')->map(fn ($i) => (string) $i)->flip();
        $roles = Role::get()->keyBy(fn ($r) => (string) $r->id);
        return User::orderBy('name')->get()->map(fn ($u) => [
            'id' => (string) $u->id, 'name' => $u->name, 'email' => $u->email,
            'role' => $roles->get((string) $u->role_id)?->name, 'linked' => $linked->has((string) $u->id),
        ]);
    }

    // ====================================================================== schedule

    /** Older shape, kept for other pages: [{pk,name,dept,days:[css classes],labels:[...]}] */
    public function schedule()
    {
        return Doctor::with(['department', 'schedules'])->orderBy('code')->get()->filter(fn ($d) => $d->isActive())->values()->map(function ($d) {
            $by = $d->schedules->keyBy('weekday');
            $days = $labels = [];
            foreach (range(0, 6) as $i) {
                $s = $by->get($i);
                $days[] = self::CLS[$s->type ?? 'off'] ?? 'sg-off';
                $labels[] = $s->label ?? 'Off';
            }
            return ['pk' => $d->id, 'name' => $d->short(), 'dept' => $d->department?->name ?? '—', 'days' => $days, 'labels' => $labels];
        });
    }

    /**
     * The rota for one real week (?week=any date in it). The recurring weekly schedule, with approved leave
     * shown on the dates it covers (and a "pending" mark where a request is still waiting for a decision).
     */
    public function rota(Request $request)
    {
        $request->validate(['week' => 'nullable|date']);
        $this->ensureSetup();
        $start = Carbon::parse($request->query('week', today()->toDateString()))->startOfWeek(Carbon::MONDAY)->startOfDay();
        $end = $start->copy()->addDays(6)->endOfDay();

        $leaves = LeaveRequest::whereIn('status', ['Approved', 'Pending'])->get()
            ->filter(fn ($l) => $l->start_date->lte($end) && $l->end_date->gte($start))->groupBy(fn ($l) => (string) $l->doctor_id);

        $days = collect(range(0, 6))->map(fn ($i) => [
            'date' => $start->copy()->addDays($i)->toDateString(), 'label' => $start->copy()->addDays($i)->format('D j'),
            'today' => $start->copy()->addDays($i)->isToday(),
        ])->all();

        $rows = Doctor::with(['department', 'schedules'])->orderBy('code')->get()->filter(fn ($d) => $d->isActive())->values()->map(function ($d) use ($start, $leaves) {
            $by = $d->schedules->keyBy('weekday');
            $mine = $leaves->get((string) $d->id, collect());
            $cells = [];
            foreach (range(0, 6) as $i) {
                $date = $start->copy()->addDays($i);
                $s = $by->get($i);
                $cell = ['type' => $s->type ?? 'off', 'label' => $s->label ?? 'Off', 'leave' => false, 'pending' => false];
                $covering = $mine->first(fn ($l) => $l->start_date->lte($date) && $l->end_date->gte($date));
                if ($covering && $covering->status === 'Approved') $cell = ['type' => 'leave', 'label' => 'Leave', 'leave' => true, 'pending' => false];
                elseif ($covering && in_array($cell['type'], ['avail', 'oncall'], true)) $cell['pending'] = true;
                $cells[] = $cell;
            }
            return [
                'pk' => $d->id, 'name' => $d->name, 'short' => $d->short(), 'dept' => $d->department?->name ?? '—',
                'department_id' => $d->department_id ? (string) $d->department_id : null,
                'profession' => $d->profession ?: Doctor::guessProfession($d), 'cells' => $cells,
            ];
        });

        return ['week_start' => $start->toDateString(), 'week_end' => $start->copy()->addDays(6)->toDateString(), 'days' => $days, 'rows' => $rows];
    }

    public function updateSchedule(Request $request, Doctor $doctor)
    {
        $data = $request->validate([
            'days' => 'required|array|min:1|max:7',
            'days.*.weekday' => 'required|integer|between:0,6',
            'days.*.type' => 'required|in:avail,off,oncall,leave',
            'days.*.label' => 'required|string|max:20',
        ]);
        foreach ($data['days'] as $d) {
            DoctorSchedule::updateOrCreate(['doctor_id' => $doctor->id, 'weekday' => $d['weekday']], ['type' => $d['type'], 'label' => $d['label']]);
        }
        AuditLog::record("Updated weekly schedule for {$doctor->name}", 'accent');
        return $doctor->load(['department', 'schedules'])->view();
    }

    /** Appointment-slot availability for a date. Inactive staff and anyone on approved leave that day are left out. */
    public function availability(Request $request)
    {
        $request->validate(['date' => 'nullable|date']);
        $date = $request->query('date', today()->toDateString());
        $day = Carbon::parse($date)->startOfDay();
        $onLeave = LeaveRequest::where('status', 'Approved')->get()
            ->filter(fn ($l) => $l->start_date->lte($day) && $l->end_date->gte($day))->pluck('doctor_id')->map(fn ($i) => (string) $i)->all();
        $weekday = $day->dayOfWeekIso - 1;

        return Doctor::with(['department', 'schedules'])->whereNotNull('slots')->orderBy('name')->get()
            ->filter(fn ($d) => $d->isActive() && !in_array((string) $d->id, $onLeave, true)
                && ($d->schedules->first(fn ($s) => (int) $s->weekday === $weekday)?->type !== 'leave'))
            ->values()->map(function ($d) use ($date) {
                $busy = Appointment::where('doctor_id', $d->id)->whereDate('scheduled_at', $date)->where('status', '!=', 'Cancelled')
                    ->get()->map(fn ($a) => $a->scheduled_at->format('H:i'))->all();
                return [
                    'pk' => $d->id, 'name' => $d->short(), 'dept' => $d->department?->name ?? '—',
                    'slots' => collect($d->slots ?? [])->map(fn ($t) => ['t' => $t, 'busy' => in_array($t, $busy, true)])->values(),
                ];
            });
    }

    // ====================================================================== professions

    private function professionView(Profession $p, $counts): array
    {
        return ['pk' => $p->id, 'name' => $p->name, 'title' => $p->title, 'prefix' => $p->prefix, 'treats_patients' => (bool) $p->treats_patients,
            'description' => $p->description, 'staff' => (int) $counts->get($p->name, 0)];
    }

    public function professions()
    {
        $this->ensureSetup();
        $counts = Doctor::get(['profession'])->countBy('profession');
        return Profession::orderBy('name')->get()->map(fn ($p) => $this->professionView($p, $counts));
    }

    private function professionRules(): array
    {
        return [
            'name' => 'required|string|max:60', 'title' => 'nullable|string|max:12', 'prefix' => 'required|alpha|size:1',
            'treats_patients' => 'required|boolean', 'description' => 'nullable|string|max:200',
        ];
    }

    private function assertUniqueProfession(string $name, ?Profession $except = null): void
    {
        $e = Profession::get()->first(fn ($p) => strtolower($p->name) === strtolower($name) && (!$except || (string) $p->id !== (string) $except->id));
        if ($e) throw ValidationException::withMessages(['name' => 'A profession with this name already exists.']);
    }

    public function storeProfession(Request $request)
    {
        $data = $request->validate($this->professionRules());
        $this->assertUniqueProfession($data['name']);
        $data['prefix'] = strtoupper($data['prefix']);
        $p = Profession::create($data);
        AuditLog::record("Added profession {$p->name}", 'green');
        return $this->created($this->professionView($p, collect()));
    }

    /** Renaming updates every staff member with it; changing the title re-writes their names; the doctor flag re-opens or closes appointment slots. */
    public function updateProfession(Request $request, Profession $profession)
    {
        $data = $request->validate($this->professionRules());
        $this->assertUniqueProfession($data['name'], $profession);
        $data['prefix'] = strtoupper($data['prefix']);
        $old = $profession->name;
        $titleChanged = ($data['title'] ?? null) !== $profession->title;
        $treatChanged = (bool) $data['treats_patients'] !== (bool) $profession->treats_patients;

        DB::transaction(function () use ($profession, $data, $old, $titleChanged, $treatChanged) {
            $profession->update($data);
            Doctor::where('profession', $old)->get()->each(function ($d) use ($data, $titleChanged, $treatChanged) {
                $set = ['profession' => $data['name']];
                if ($titleChanged) {
                    [, $f, $l] = $d->nameParts();
                    $set += ['title' => $data['title'] ?? null, 'first_name' => $f, 'last_name' => $l, 'name' => $this->composeName($data['title'] ?? null, $f, $l)];
                }
                if ($treatChanged) $set['slots'] = $data['treats_patients'] ? ($d->slots ?: self::DEFAULT_SLOTS) : null;
                $d->update($set);
            });
        });
        AuditLog::record("Updated profession {$old}" . ($old !== $data['name'] ? " → {$data['name']}" : ''), 'accent');
        return $this->professionView($profession->fresh(), Doctor::get(['profession'])->countBy('profession'));
    }

    public function destroyProfession(Profession $profession)
    {
        $n = Doctor::where('profession', $profession->name)->count();
        if ($n > 0) return $this->fail("{$n} staff member" . ($n === 1 ? ' has' : 's have') . " this profession. Change theirs first.", 422);
        AuditLog::record("Deleted profession {$profession->name}", 'red');
        $profession->delete();
        return $this->deleted();
    }

    // ====================================================================== departments

    private function departmentView(Department $d): array
    {
        $head = $d->head_id ? Doctor::find($d->head_id) : null;
        return [
            'pk' => $d->id, 'name' => $d->name, 'head_id' => $head ? (string) $head->id : null, 'head' => $head?->name ?? ($d->head_name ?: null),
            'beds' => (int) $d->bed_capacity, 'status' => $d->status ?? 'Active',
            'staff' => Doctor::where('department_id', $d->id)->count(), 'wards' => Ward::where('department_id', $d->id)->count(),
            'patients' => Patient::where('department_id', $d->id)->count(),
        ];
    }

    public function departments()
    {
        $this->ensureSetup();
        return Department::orderBy('name')->get()->map(fn ($d) => $this->departmentView($d));
    }

    private function departmentRules(): array
    {
        return [
            'name' => 'required|string|max:80', 'head_id' => 'nullable|exists:doctors,id',
            'bed_capacity' => 'nullable|integer|min:0|max:10000', 'status' => 'nullable|in:Active,Inactive',
        ];
    }

    private function assertUniqueDepartment(string $name, ?Department $except = null): void
    {
        $e = Department::get()->first(fn ($d) => strtolower($d->name) === strtolower($name) && (!$except || (string) $d->id !== (string) $except->id));
        if ($e) throw ValidationException::withMessages(['name' => 'A department with this name already exists.']);
    }

    private function headFields(array $data): array
    {
        $head = !empty($data['head_id']) ? Doctor::find($data['head_id']) : null;
        return ['head_id' => $head ? (string) $head->id : null, 'head_name' => $head?->name];   // head_name stays in step for the Settings page
    }

    public function storeDepartment(Request $request)
    {
        $data = $request->validate($this->departmentRules());
        $this->assertUniqueDepartment($data['name']);
        $d = Department::create(array_merge($data, $this->headFields($data), ['status' => $data['status'] ?? 'Active', 'bed_capacity' => $data['bed_capacity'] ?? 0]));
        AuditLog::record("Added department {$d->name}", 'green');
        return $this->created($this->departmentView($d));
    }

    public function updateDepartment(Request $request, Department $department)
    {
        $data = $request->validate($this->departmentRules());
        $this->assertUniqueDepartment($data['name'], $department);
        $department->update(array_merge($data, $this->headFields($data), ['bed_capacity' => $data['bed_capacity'] ?? 0]));
        AuditLog::record("Updated department {$department->name}", 'accent');
        return $this->departmentView($department->fresh());
    }

    public function destroyDepartment(Department $department)
    {
        $v = $this->departmentView($department);
        $uses = array_filter(['staff' => $v['staff'], 'wards' => $v['wards'], 'patients' => $v['patients']]);
        if ($uses) {
            $list = collect($uses)->map(fn ($n, $k) => "$n $k")->implode(', ');
            return $this->fail("{$department->name} still has {$list}. Move them first.", 422);
        }
        AuditLog::record("Deleted department {$department->name}", 'red');
        $department->delete();
        return $this->deleted();
    }
}
