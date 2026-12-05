<?php

namespace App\Http\Controllers\Api;

use App\Helpers\Codes;

use App\Models\{Appointment, AuditLog, Doctor, DoctorSchedule};
use Illuminate\Http\Request;

class DoctorController extends ApiController
{
    private const CLS = ['avail' => 'sg-avail', 'off' => 'sg-off', 'oncall' => 'sg-oncall', 'leave' => 'sg-leave'];

    private function rules(bool $creating): array
    {
        $req = $creating ? 'required' : 'sometimes|required';
        return [
            'name' => "$req|string|max:120", 'role' => 'nullable|string|max:80',
            'department_id' => 'nullable|exists:departments,id',
            'shift' => 'nullable|in:Morning,Afternoon,Night,Rotating', 'phone' => 'nullable|string|max:40',
            'email' => 'nullable|email|max:120', 'status' => 'nullable|in:On Duty,Off Duty,On Leave',
            'experience_years' => 'nullable|integer|between:0,60', 'rating' => 'nullable|numeric|between:0,5',
        ];
    }

    public function index(Request $request)
    {
        $q = Doctor::with('department')->orderBy('code');
        if ($s = trim((string) $request->query('q'))) {
            $q->where(fn ($w) => $w->where('name', 'like', "%$s%")->orWhere('role', 'like', "%$s%")->orWhere('code', 'like', "%$s%"));
        }
        if ($d = $request->query('dept')) $q->whereHas('department', fn ($w) => $w->where('name', $d));
        if ($st = $request->query('status')) $q->where('status', $st);
        return $q->get()->map->view();
    }

    public function show(Doctor $doctor)
    {
        return $doctor->load('department')->view();
    }

    public function store(Request $request)
    {
        $data = $request->validate($this->rules(true));
        $isNurse = stripos($data['name'], 'nurse') === 0 || stripos($data['role'] ?? '', 'nurse') !== false;
        $data['code'] = Codes::next(Doctor::class, $isNurse ? '#N-' : '#D-', 1, 3);
        $data += ['shift' => 'Morning', 'status' => 'On Duty', 'rating' => 0, 'experience_years' => 0];
        $data['slots'] = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '14:00', '14:30', '15:00', '15:30'];

        $doctor = Doctor::create($data);
        foreach (range(0, 6) as $d) {
            DoctorSchedule::create(['doctor_id' => $doctor->id, 'weekday' => $d,
                'type' => $d < 5 ? 'avail' : 'off', 'label' => $d < 5 ? '08–17' : 'Off']);
        }
        AuditLog::record("Added staff member {$doctor->name} ({$doctor->code})", 'green');
        return $this->created($doctor->load('department')->view());
    }

    public function update(Request $request, Doctor $doctor)
    {
        $doctor->update($request->validate($this->rules(false)));
        AuditLog::record("Updated staff member {$doctor->name}", 'accent');
        return $doctor->load('department')->view();
    }

    public function destroy(Doctor $doctor)
    {
        AuditLog::record("Removed staff member {$doctor->name}", 'red');
        $doctor->delete();
        return $this->deleted();
    }

    /** Weekly rota grid: [{pk,name,dept,days:[css classes],labels:[...]}] */
    public function schedule()
    {
        return Doctor::with(['department', 'schedules'])->where('code', 'like', '#D-%')->orderBy('code')->get()->map(function ($d) {
            $by = $d->schedules->keyBy('weekday');
            $days = $labels = [];
            foreach (range(0, 6) as $i) {
                $s = $by[$i] ?? null;
                $days[] = self::CLS[$s->type ?? 'off'] ?? 'sg-off';
                $labels[] = $s->label ?? 'Off';
            }
            return ['pk' => $d->id, 'name' => $d->short(), 'dept' => $d->department?->name ?? '—', 'days' => $days, 'labels' => $labels];
        });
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
        return $this->schedule();
    }

    /** Appointment-slot availability for a date: [{pk,name,dept,slots:[{t,busy}]}] */
    public function availability(Request $request)
    {
        $date = $request->query('date', today()->toDateString());
        return Doctor::with('department')->whereNotNull('slots')->where('status', '!=', 'On Leave')->orderBy('name')->get()->map(function ($d) use ($date) {
            $busy = Appointment::where('doctor_id', $d->id)->whereDate('scheduled_at', $date)->where('status', '!=', 'Cancelled')
                ->get()->map(fn ($a) => $a->scheduled_at->format('H:i'))->all();
            return [
                'pk' => $d->id, 'name' => $d->short(), 'dept' => $d->department?->name ?? '—',
                'slots' => collect($d->slots ?? [])->map(fn ($t) => ['t' => $t, 'busy' => in_array($t, $busy, true)])->values(),
            ];
        });
    }
}
