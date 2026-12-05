<?php

namespace App\Http\Controllers\Api;

use App\Helpers\Codes;

use App\Models\{AuditLog, Patient};
use Illuminate\Http\Request;

class PatientController extends ApiController
{
    private function rules(bool $creating): array
    {
        $req = $creating ? 'required' : 'sometimes|required';
        return [
            'first_name' => "$req|string|max:80", 'last_name' => "$req|string|max:80",
            'dob' => "$req|date|before_or_equal:today", 'gender' => "$req|in:Male,Female,Other",
            'phone' => "$req|string|max:40",
            'national_id' => 'nullable|string|max:60', 'blood_group' => 'nullable|string|max:10',
            'email' => 'nullable|email|max:120', 'address' => 'nullable|string|max:255',
            'emergency_name' => 'nullable|string|max:120', 'emergency_relationship' => 'nullable|string|max:40',
            'emergency_phone' => 'nullable|string|max:40', 'emergency_email' => 'nullable|email|max:120',
            'department_id' => 'nullable|exists:departments,id', 'doctor_id' => 'nullable|exists:doctors,id',
            'visit_type' => 'nullable|string|max:60', 'insurance_provider' => 'nullable|string|max:120',
            'insurance_number' => 'nullable|string|max:60', 'allergies' => 'nullable|string|max:255',
            'chief_complaint' => 'nullable|string', 'medical_history' => 'nullable|string', 'current_medications' => 'nullable|string',
            'blood_pressure' => 'nullable|string|max:20', 'heart_rate' => 'nullable|integer|between:10,300',
            'temperature' => 'nullable|numeric|between:25,45', 'weight' => 'nullable|numeric|between:0.3,500',
            'height' => 'nullable|numeric|between:20,260', 'spo2' => 'nullable|integer|between:0,100',
            'status' => 'sometimes|in:Admitted,Outpatient,Discharged,Critical',
        ];
    }

    public function index(Request $request)
    {
        $q = Patient::with(['department', 'doctor'])->orderByDesc('registered_on')->orderByDesc('id');
        if ($s = trim((string) $request->query('q'))) {
            $q->where(function ($w) use ($s) {
                $w->where('first_name', 'like', "%$s%")->orWhere('last_name', 'like', "%$s%")
                  ->orWhere('code', 'like', "%$s%")->orWhere('phone', 'like', "%$s%")
                  ->orWhereRaw("concat(first_name,' ',last_name) like ?", ["%$s%"]);
            });
        }
        if ($d = $request->query('dept')) $q->whereHas('department', fn ($w) => $w->where('name', $d));
        if ($st = $request->query('status')) $q->where('status', $st);

        return $q->limit(min((int) $request->query('limit', 300), 1000))->get()->map->view();
    }

    public function show(Patient $patient)
    {
        return $patient->load(['department', 'doctor'])->profile();
    }

    public function store(Request $request)
    {
        $data = $request->validate($this->rules(true));
        $visit = $data['visit_type'] ?? 'Outpatient';
        $data['status'] = str_starts_with($visit, 'Inpatient') || $visit === 'Emergency' ? 'Admitted' : 'Outpatient';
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
