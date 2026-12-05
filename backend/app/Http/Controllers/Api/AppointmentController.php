<?php

namespace App\Http\Controllers\Api;

use App\Helpers\Codes;

use App\Models\{Appointment, AuditLog, Doctor};
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;

class AppointmentController extends ApiController
{
    private const STATUSES = 'Pending,Confirmed,In Progress,Completed,Cancelled';

    public function index(Request $request)
    {
        $q = Appointment::with(['patient', 'doctor', 'department']);
        if ($date = $request->query('date')) {
            $q->whereDate('scheduled_at', $date)->orderBy('scheduled_at');
        } elseif ($request->boolean('all')) {
            $q->orderByDesc('scheduled_at');
        } else {
            $q->where('scheduled_at', '>=', today()->subDays(7))->orderBy('scheduled_at');
        }
        if ($s = trim((string) $request->query('q'))) {
            $q->where(fn ($w) => $w->whereHas('patient', fn ($p) => $p->where('first_name', 'like', "%$s%")->orWhere('last_name', 'like', "%$s%")->orWhere('code', 'like', "%$s%"))
                ->orWhereHas('doctor', fn ($d) => $d->where('name', 'like', "%$s%"))->orWhere('code', 'like', "%$s%"));
        }
        if ($d = $request->query('dept')) $q->whereHas('department', fn ($w) => $w->where('name', $d));
        if ($st = $request->query('status')) $q->where('status', $st);
        if ($doc = $request->query('doctor_id')) $q->where('doctor_id', $doc);

        return $q->limit(500)->get()->map->view();
    }

    /** KPI cards at the top of the Appointments page. */
    public function stats()
    {
        $today = Appointment::whereDate('scheduled_at', today());
        $total = (clone $today)->count();
        $confirmed = (clone $today)->where('status', 'Confirmed')->count();
        return [
            'today' => $total,
            'morning' => (clone $today)->where('scheduled_at', '<', today()->setTime(12, 0))->count(),
            'confirmed' => $confirmed,
            'confirmed_pct' => $total ? (int) round($confirmed / $total * 100) : 0,
            'pending' => (clone $today)->where('status', 'Pending')->count(),
            'cancelled' => (clone $today)->where('status', 'Cancelled')->count(),
            'cancelled_yesterday' => Appointment::whereDate('scheduled_at', today()->subDay())->where('status', 'Cancelled')->count(),
        ];
    }

    /** Month view: { 'YYYY-M-D': [{t:'09:00 Cardiology', c:'da-blue'}] } */
    public function calendar(Request $request)
    {
        $y = (int) $request->query('year', now()->year);
        $m = (int) $request->query('month', now()->month);
        $start = Carbon::create($y, $m, 1)->startOfDay();
        $cls = ['Confirmed' => 'da-blue', 'Pending' => 'da-amber', 'Cancelled' => 'da-red', 'In Progress' => 'da-green', 'Completed' => 'da-green'];

        $out = [];
        Appointment::with('department')->whereBetween('scheduled_at', [$start, (clone $start)->endOfMonth()])
            ->orderBy('scheduled_at')->get()->each(function ($a) use (&$out, $cls) {
                $key = $a->scheduled_at->format('Y-n-j');
                $out[$key][] = ['t' => $a->scheduled_at->format('H:i') . ' ' . ($a->department?->name ?? ''), 'c' => $cls[$a->status] ?? 'da-blue'];
            });
        return (object) $out;
    }

    private function resolveWhen(array $data): Carbon
    {
        if (!empty($data['scheduled_at'])) return Carbon::parse($data['scheduled_at']);
        return Carbon::parse($data['date'] . ' ' . $data['time']);
    }

    private function assertFree(int $doctorId, Carbon $when, ?int $ignoreId = null): void
    {
        $clash = Appointment::where('doctor_id', $doctorId)->where('scheduled_at', $when)->where('status', '!=', 'Cancelled')
            ->when($ignoreId, fn ($q) => $q->where('id', '!=', $ignoreId))->exists();
        if ($clash) {
            throw ValidationException::withMessages(['time' => 'This doctor already has an appointment at that time.']);
        }
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'patient_id' => 'required|exists:patients,id', 'doctor_id' => 'required|exists:doctors,id',
            'department_id' => 'nullable|exists:departments,id',
            'date' => 'required_without:scheduled_at|date', 'time' => 'required_without:scheduled_at|date_format:H:i',
            'scheduled_at' => 'nullable|date', 'type' => 'nullable|string|max:60',
            'status' => 'nullable|in:' . self::STATUSES, 'reason' => 'nullable|string', 'notes' => 'nullable|string',
        ]);
        $when = $this->resolveWhen($data);
        $this->assertFree((int) $data['doctor_id'], $when);
        $doctor = Doctor::find($data['doctor_id']);

        $appt = Appointment::create([
            'code' => Codes::next(Appointment::class, '#A-', 2201),
            'patient_id' => $data['patient_id'], 'doctor_id' => $doctor->id,
            'department_id' => $data['department_id'] ?? $doctor->department_id,
            'scheduled_at' => $when, 'type' => $data['type'] ?? 'Consultation',
            'status' => $data['status'] ?? 'Confirmed', 'reason' => $data['reason'] ?? null, 'notes' => $data['notes'] ?? null,
        ]);
        AuditLog::record("Booked appointment {$appt->code} on " . $when->format('d M H:i'), 'accent');
        return $this->created($appt->load(['patient', 'doctor', 'department'])->view());
    }

    public function update(Request $request, Appointment $appointment)
    {
        $data = $request->validate([
            'doctor_id' => 'sometimes|exists:doctors,id', 'date' => 'sometimes|date', 'time' => 'sometimes|date_format:H:i',
            'type' => 'sometimes|string|max:60', 'status' => 'sometimes|in:' . self::STATUSES,
            'reason' => 'nullable|string', 'notes' => 'nullable|string',
        ]);
        if (isset($data['date']) || isset($data['time']) || isset($data['doctor_id'])) {
            $when = Carbon::parse(($data['date'] ?? $appointment->scheduled_at->toDateString()) . ' ' . ($data['time'] ?? $appointment->scheduled_at->format('H:i')));
            $this->assertFree((int) ($data['doctor_id'] ?? $appointment->doctor_id), $when, $appointment->id);
            $data['scheduled_at'] = $when;
        }
        unset($data['date'], $data['time']);
        $appointment->update($data);
        AuditLog::record("Updated appointment {$appointment->code}" . (isset($data['status']) ? " → {$data['status']}" : ''), $appointment->status === 'Cancelled' ? 'red' : 'accent');
        return $appointment->load(['patient', 'doctor', 'department'])->view();
    }

    public function destroy(Appointment $appointment)
    {
        AuditLog::record("Deleted appointment {$appointment->code}", 'red');
        $appointment->delete();
        return $this->deleted();
    }
}
