<?php

namespace App\Models;

use Illuminate\Support\Carbon;
use MongoDB\Laravel\Eloquent\Model;

/** A staff member (doctor, nurse, pharmacist …). The collection keeps its old name so every other module still finds it. */
class Doctor extends Model
{
    protected $guarded = [];
    protected $casts = [
        'slots' => 'array',
        'rating' => 'float',
        'dob' => 'date',
        'start_date' => 'date',
        'experience_years' => 'integer',
        'max_patients' => 'integer',
        'annual_leave_days' => 'integer',
    ];

    public function department()
    {
        return $this->belongsTo(Department::class);
    }
    public function schedules()
    {
        return $this->hasMany(DoctorSchedule::class);
    }
    public function appointments()
    {
        return $this->hasMany(Appointment::class);
    }
    public function admissions()
    {
        return $this->hasMany(Admission::class);
    }
    public function leaves()
    {
        return $this->hasMany(LeaveRequest::class);
    }

    /** Staff created before the "active" flag existed have no value, which counts as active. */
    public function isActive(): bool
    {
        return !array_key_exists('active', $this->attributes) || $this->attributes['active'] !== false;
    }

    /** "Dr. Kweku Mensah" => "Dr. Mensah" */
    public function short(): string
    {
        $parts = preg_split('/\s+/', trim($this->name));
        return count($parts) > 1 ? $parts[0] . ' ' . end($parts) : $this->name;
    }

    public static function findByShort(?string $short): ?self
    {
        if (!$short)
            return null;
        $last = trim(substr(strrchr(' ' . $short, ' '), 1));
        return static::where('name', 'like', '%' . $last)->first();
    }

    /** [title, first name, last name] — read from the stored parts, or split out of the full name for older records. */
    public function nameParts(): array
    {
        if ($this->first_name || $this->last_name)
            return [$this->title, (string) $this->first_name, (string) $this->last_name];
        $parts = preg_split('/\s+/', trim((string) $this->name)) ?: [];
        $title = null;
        if ($parts && preg_match('/^(dr\.?|nurse|prof\.?|mr\.?|mrs\.?|ms\.?|sister)$/i', $parts[0]))
            $title = array_shift($parts);
        $first = array_shift($parts) ?? '';
        return [$title, $first, implode(' ', $parts)];
    }

    /** Only used once, to fill in the profession of staff created before professions existed. Editable afterwards. */
    public static function guessProfession(object $d): string
    {
        $r = strtolower(($d->role ?? '') . ' ' . $d->name);
        if (str_starts_with((string) $d->code, '#N-') || str_contains($r, 'nurse'))
            return 'Nurse';
        if (str_contains($r, 'paramedic'))
            return 'Paramedic';
        if (str_contains($r, 'technician'))
            return 'Lab Technician';
        if (str_contains($r, 'pharmac'))
            return 'Pharmacist';
        if (str_contains($r, 'surgeon'))
            return 'Surgeon';
        return 'Doctor';
    }

    /** Active staff whose profession can be chosen as the treating / prescribing / requesting doctor. */
    public static function clinicians()
    {
        $treat = Profession::treatMap();
        return static::with('department')->orderBy('name')->get()
            ->filter(fn($d) => $d->isActive() && ($treat[$d->profession ?: self::guessProfession($d)] ?? false))->values();
    }

    public function patientsToday(): int
    {
        return $this->appointments()->whereDate('scheduled_at', today())->whereNotIn('status', ['Cancelled'])->count()
            + $this->admissions()->whereNull('discharged_at')->count();
    }

    // ------------------------------------------------------------------ duty status

    /** Everything needed to work out "who is on duty right now" in a handful of queries (pass it to view()/duty()). */
    public static function dutyContext(): array
    {
        $now = now();
        $weekday = $now->dayOfWeekIso - 1;   // 0 = Monday … 6 = Sunday, the same as DoctorSchedule.weekday
        $sched = DoctorSchedule::where('weekday', $weekday)->get()->keyBy(fn($s) => (string) $s->doctor_id)->all();

        $leave = [];
        LeaveRequest::where('status', 'Approved')->get()->each(function ($l) use ($now, &$leave) {
            if ($l->start_date && $l->end_date && $l->start_date->copy()->startOfDay()->lte($now) && $l->end_date->copy()->endOfDay()->gte($now)) {
                $leave[(string) $l->doctor_id] = true;
            }
        });

        $appts = Appointment::whereBetween('scheduled_at', [$now->copy()->startOfDay(), $now->copy()->endOfDay()])
            ->where('status', '!=', 'Cancelled')->get(['doctor_id'])->countBy(fn($a) => (string) $a->doctor_id)->all();
        $adm = Admission::whereNull('discharged_at')->get(['doctor_id'])->countBy(fn($a) => (string) $a->doctor_id)->all();

        return compact('now', 'sched', 'leave', 'appts', 'adm');
    }

    /** On Leave · On Duty · On Call · Off Duty · Inactive — from approved leave, today's weekly schedule and the clock. */
    public function duty(array $ctx): string
    {
        if (!$this->isActive())
            return 'Inactive';
        $id = (string) $this->id;
        if (isset($ctx['leave'][$id]))
            return 'On Leave';
        $s = $ctx['sched'][$id] ?? null;
        if (!$s)
            return 'Off Duty';
        if ($s->type === 'leave')
            return 'On Leave';
        if ($s->type === 'oncall')
            return 'On Call';
        if ($s->type !== 'avail')
            return 'Off Duty';

        [$from, $to] = $this->hoursFor($s->label);
        $h = $ctx['now']->hour + $ctx['now']->minute / 60;
        $on = $from < $to ? ($h >= $from && $h < $to) : ($h >= $from || $h < $to);
        return $on ? 'On Duty' : 'Off Duty';
    }

    /** Hours of a working day: read from a label such as "08–17", otherwise from the shift. */
    private function hoursFor(?string $label): array
    {
        if ($label && preg_match('/(\d{1,2})(?::\d{2})?\s*[–—-]\s*(\d{1,2})/u', $label, $m)) {
            return [(int) $m[1], ((int) $m[2]) ?: 24];
        }
        return match ($this->shift) {
            'Morning' => [7, 15], 'Afternoon' => [15, 23], 'Night' => [23, 7], default => [0, 24],
        };
    }

    // ------------------------------------------------------------------ leave

    /** Scheduled working days (on duty or on call, per the weekly schedule) between two dates, inclusive. */
    public function workingDays(Carbon $start, Carbon $end): int
    {
        $by = $this->schedules()->get()->keyBy('weekday');
        $n = 0;
        for ($d = $start->copy()->startOfDay(); $d->lte($end); $d->addDay()) {
            $wd = $d->dayOfWeekIso - 1;
            $type = $by->has($wd) ? $by->get($wd)->type : ($wd < 5 ? 'avail' : 'off');   // no schedule yet → Mon–Fri
            if (in_array($type, ['avail', 'oncall'], true))
                $n++;
        }
        return $n;
    }

    /** Annual leave for a calendar year: entitlement, approved days, days waiting for a decision, and what is left. */
    public function leaveBalance(?int $year = null, $exceptId = null): array
    {
        $year ??= today()->year;
        $total = $this->annual_leave_days ?? (int) config('hms.annual_leave_days', 21);
        $mine = LeaveRequest::where('doctor_id', $this->id)->get()
            ->filter(fn($l) => $l->start_date && $l->start_date->year === $year && (!$exceptId || (string) $l->id !== (string) $exceptId));
        $annual = $mine->where('type', 'Annual');
        $used = (int) $annual->where('status', 'Approved')->sum('days');
        $pending = (int) $annual->whereIn('status', LeaveRequest::OPEN)->sum('days');

        return [
            'year' => $year,
            'entitlement' => (int) $total,
            'used' => $used,
            'pending' => $pending,
            'remaining' => (int) $total - $used - $pending,
            'other' => $mine->where('status', 'Approved')->where('type', '!=', 'Annual')->groupBy('type')->map->sum('days')->all(),
        ];
    }

    // ------------------------------------------------------------------ presentation

    /** Load with ['department', 'schedules'] and pass one dutyContext() for a whole list. */
    public function view(?array $ctx = null): array
    {
        $ctx ??= self::dutyContext();
        [$title, $first, $last] = $this->nameParts();
        $id = (string) $this->id;
        $by = $this->schedules->keyBy('weekday');
        $duty = $this->duty($ctx);

        return [
            'pk' => $this->id,
            'id' => $this->code,
            'name' => $this->name,
            'title' => $title,
            'first_name' => $first,
            'last_name' => $last,
            'profession' => $this->profession ?: self::guessProfession($this),
            'role' => $this->role ?? '—',
            'job_title' => $this->role,
            'dept' => $this->department?->name ?? '—',
            'department_id' => $this->department_id ? (string) $this->department_id : null,
            'shift' => $this->shift,
            'patients' => (int) ($ctx['appts'][$id] ?? 0) + (int) ($ctx['adm'][$id] ?? 0),
            'phone' => $this->phone ?? '—',
            'email' => $this->email,
            'duty' => $duty,
            'status' => $duty,
            'active' => $this->isActive(),
            'rating' => (float) $this->rating,
            'exp' => (int) $this->experience_years . ' yrs',
            'experience_years' => (int) $this->experience_years,
            'gender' => $this->gender,
            'dob' => $this->dob?->toDateString(),
            'address' => $this->address,
            'license_number' => $this->license_number,
            'qualification' => $this->qualification,
            'employment_type' => $this->employment_type,
            'start_date' => $this->start_date?->toDateString(),
            'bio' => $this->bio,
            'working_days' => $this->working_days,
            'max_patients' => $this->max_patients,
            'annual_leave_days' => $this->annual_leave_days ?? (int) config('hms.annual_leave_days', 21),
            'user_id' => $this->user_id ? (string) $this->user_id : null,
            'short' => $this->short(),
            'week' => collect(range(0, 6))->map(fn($i) => [
                'type' => $by->get($i)?->type ?? 'off',
                'label' => $by->get($i)?->label ?? 'Off',
            ])->all(),
        ];
    }
}
