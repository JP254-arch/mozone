<?php

namespace App\Http\Controllers\Api;

use App\Helpers\Codes;
use App\Helpers\Fmt;
use App\Models\{Admission, Appointment, AuditLog, Bed, Patient};
use Illuminate\Http\Request;

class PatientController extends ApiController
{
    private function rules(bool $creating): array
    {
        $req = $creating ? 'required' : 'sometimes|required';
        return [
            'first_name' => "$req|string|max:80",
            'last_name' => "$req|string|max:80",
            'dob' => "$req|date|before_or_equal:today",
            'gender' => "$req|in:Male,Female,Other",
            'phone' => "$req|string|max:40",
            'national_id' => 'nullable|string|max:60',
            'blood_group' => 'nullable|string|max:10',
            'email' => 'nullable|email|max:120',
            'address' => 'nullable|string|max:255',
            'emergency_name' => 'nullable|string|max:120',
            'emergency_relationship' => 'nullable|string|max:40',
            'emergency_phone' => 'nullable|string|max:40',
            'emergency_email' => 'nullable|email|max:120',
            'department_id' => 'nullable|exists:departments,id',
            'doctor_id' => 'nullable|exists:doctors,id',
            'visit_type' => 'nullable|string|max:60',
            'insurance_provider' => 'nullable|string|max:120',
            'insurance_number' => 'nullable|string|max:60',
            'allergies' => 'nullable|string|max:255',
            'chief_complaint' => 'nullable|string',
            'medical_history' => 'nullable|string',
            'current_medications' => 'nullable|string',
            'blood_pressure' => 'nullable|string|max:20',
            'heart_rate' => 'nullable|integer|between:10,300',
            'temperature' => 'nullable|numeric|between:25,45',
            'weight' => 'nullable|numeric|between:0.3,500',
            'height' => 'nullable|numeric|between:20,260',
            'spo2' => 'nullable|integer|between:0,100',
            'status' => 'sometimes|in:Admitted,Outpatient,Discharged,Critical',
        ];
    }

    public function index(Request $request)
    {
        $q = Patient::with(['department', 'doctor'])->orderByDesc('registered_on')->orderByDesc('id');

        // MongoDB-safe search (the old version used a SQL concat() which does not work on Mongo).
        // Every word typed must match the first or last name; the whole text may also match the code or phone.
        if ($s = trim((string) $request->query('q'))) {
            $q->where(function ($w) use ($s) {
                $w->where('code', 'like', "%$s%")
                    ->orWhere('phone', 'like', "%$s%")
                    ->orWhere(function ($n) use ($s) {
                        foreach (preg_split('/\s+/', $s) as $tok) {
                            $n->where(fn($t) => $t->where('first_name', 'like', "%$tok%")->orWhere('last_name', 'like', "%$tok%"));
                        }
                    });
            });
        }
        if ($d = $request->query('dept'))
            $q->whereHas('department', fn($w) => $w->where('name', $d));
        if ($st = $request->query('status'))
            $q->where('status', $st);

        return $q->limit(min((int) $request->query('limit', 300), 1000))->get()->map->view();
    }

    /**
     * Numbers for the four stat cards on the Patients page — every figure is calculated from live data.
     * GET /api/patients/stats
     */
    public function stats()
    {
        $beds = Bed::count();
        $occupiedBeds = Bed::where('status', 'occupied')->count();

        // patients who currently hold an open admission
        $admitted = Admission::whereNull('discharged_at')->pluck('patient_id')->map(fn($id) => (string) $id);

        // patients with a non-cancelled appointment today
        $todayAppts = Appointment::whereBetween('scheduled_at', [now()->startOfDay(), now()->endOfDay()])
            ->where('status', '!=', 'Cancelled')->pluck('patient_id')->filter()->map(fn($id) => (string) $id);

        return [
            'total' => Patient::count(),
            'new_week' => Patient::where('registered_on', '>=', today()->subDays(6))->count(),   // last 7 days incl. today
            'new_today' => Patient::where('registered_on', '>=', today())->count(),
            'admitted' => $admitted->unique()->count(),
            'critical' => Patient::where('status', 'Critical')->count(),
            'beds_total' => $beds,
            'beds_occupied' => $occupiedBeds,
            'occupancy' => $beds ? (int) round($occupiedBeds / $beds * 100) : null,
            'appointments_today' => $todayAppts->count(),
            'outpatients_today' => $todayAppts->unique()->diff($admitted)->count(),   // seen today, not currently admitted
        ];
    }

    /**
     * Patients who are admitted right now (open admissions), with the ids the discharge call needs.
     * GET /api/patients/admitted
     */
    public function admitted()
    {
        return Admission::with(['patient', 'ward', 'bed', 'doctor'])
            ->whereNull('discharged_at')->orderByDesc('admitted_at')->limit(300)->get()
            ->filter(fn($a) => $a->patient)
            ->map(fn($a) => [
                'id' => $a->id,
                'patient_id' => (string) $a->patient_id,
                'patient' => $a->patient->name,
                'code' => $a->patient->code,
                'ward' => $a->ward?->name ?? '—',
                'bed' => $a->bed?->number ?? '—',
                'doctor' => $a->doctor?->short() ?? '—',
                'status' => $a->status ?? 'Monitoring',
                'admitted_at' => $a->admitted_at ? \Illuminate\Support\Carbon::parse($a->admitted_at)->toIso8601String() : null,
                'date' => Fmt::date($a->admitted_at),
            ])->values();
    }

    public function show(Patient $patient)
    {
        return $patient->load(['department', 'doctor'])->profile();
    }

    public function store(Request $request)
    {
        $data = $request->validate($this->rules(true));

        // A patient is only "Admitted" once a bed is assigned (Admit tab / POST /wards/admissions),
        // which keeps the Patients, Wards and Dashboard numbers consistent. Registration is always Outpatient.
        $data['status'] = 'Outpatient';
        $data['code'] = Codes::next(Patient::class, '#P-', 10001);
        $data['registered_on'] = today();

        $patient = Patient::create($data);
        AuditLog::record("Registered patient {$patient->code} ({$patient->name})", 'green');

        return $this->created($patient->load(['department', 'doctor'])->profile());
    }

    public function update(Request $request, Patient $patient)
    {
        $patient->update($request->validate($this->rules(false)));
        AuditLog::record("Updated patient {$patient->code}", 'accent');
        return $patient->load(['department', 'doctor'])->profile();
    }

    public function destroy(Patient $patient)
    {
        if ($patient->admissions()->whereNull('discharged_at')->exists()) {
            return $this->fail('Discharge this patient before deleting the record.', 422);
        }
        AuditLog::record("Deleted patient {$patient->code} ({$patient->name})", 'red');
        $patient->delete();
        return $this->deleted();
    }
}
