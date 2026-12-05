<?php

namespace App\Http\Controllers\Api;

use App\Models\{Admission, AuditLog, Bed, Patient, Ward};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class WardController extends ApiController
{
    public function index()
    {
        return Ward::with('department')->orderBy('id')->get()->map->view();
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'name' => 'required|string|max:60', 'department_id' => 'nullable|exists:departments,id',
            'nurse_in_charge' => 'nullable|string|max:120', 'color' => 'nullable|string|max:9',
            'total_beds' => 'required|integer|between:1,200',
        ]);
        $ward = DB::transaction(function () use ($data) {
            $ward = Ward::create([
                'code' => 'ward-' . \Illuminate\Support\Str::slug($data['name']) . '-' . \Illuminate\Support\Str::lower(\Illuminate\Support\Str::random(3)),
                'name' => $data['name'], 'department_id' => $data['department_id'] ?? null,
                'nurse_in_charge' => $data['nurse_in_charge'] ?? null, 'color' => $data['color'] ?? '#185FA5',
            ]);
            foreach (range(1, $data['total_beds']) as $n) Bed::create(['ward_id' => $ward->id, 'number' => $n, 'status' => 'available']);
            return $ward;
        });
        AuditLog::record("Created ward {$ward->name} with {$data['total_beds']} beds", 'green');
        return $this->created($ward->load('department')->view());
    }

    public function update(Request $request, Ward $ward)
    {
        $data = $request->validate([
            'name' => 'sometimes|required|string|max:60', 'department_id' => 'nullable|exists:departments,id',
            'nurse_in_charge' => 'nullable|string|max:120', 'color' => 'nullable|string|max:9',
        ]);
        $ward->update($data);
        AuditLog::record("Updated ward {$ward->name}", 'accent');
        return $ward->load('department')->view();
    }

    public function destroy(Ward $ward)
    {
        if ($ward->admissions()->whereNull('discharged_at')->exists()) {
            return $this->fail('This ward still has admitted patients.', 422);
        }
        AuditLog::record("Deleted ward {$ward->name}", 'red');
        $ward->delete();
        return $this->deleted();
    }

    /** Beds of one ward. ?available=1 returns only free beds. */
    public function beds(Request $request, Ward $ward)
    {
        $q = $ward->beds()->orderBy('number');
        if ($request->boolean('available')) $q->where('status', 'available');
        return $q->get(['id', 'number', 'status']);
    }

    /** Bed status change (reserve / maintenance / release) */
    public function updateBed(Request $request, Bed $bed)
    {
        $data = $request->validate(['status' => 'required|in:available,reserved,maintenance']);
        if ($bed->status === 'occupied') {
            return $this->fail('An occupied bed cannot be changed — discharge or transfer the patient first.', 422);
        }
        $bed->update($data);
        return $bed;
    }

    // ---------- Admissions ----------

    public function admissions(Request $request)
    {
        $q = Admission::with(['patient.department', 'ward.department', 'bed', 'doctor'])->orderByDesc('admitted_at');
        if (!$request->boolean('all')) $q->whereNull('discharged_at');
        if ($w = $request->query('ward')) $q->whereHas('ward', fn ($x) => $x->where('name', $w));
        if ($s = trim((string) $request->query('q'))) {
            $q->where(fn ($x) => $x->whereHas('patient', fn ($p) => $p->where('first_name', 'like', "%$s%")->orWhere('last_name', 'like', "%$s%")->orWhere('code', 'like', "%$s%"))
                ->orWhereHas('ward', fn ($p) => $p->where('name', 'like', "%$s%")));
        }
        return $q->limit(300)->get()->map->view();
    }

    public function admit(Request $request)
    {
        $data = $request->validate([
            'patient_id' => 'required|exists:patients,id', 'ward_id' => 'required|exists:wards,id',
            'bed_id' => 'required|exists:beds,id', 'doctor_id' => 'nullable|exists:doctors,id',
            'admission_type' => 'nullable|string|max:60', 'admitted_at' => 'nullable|date', 'notes' => 'nullable|string',
        ]);

        $adm = DB::transaction(function () use ($data) {
            $bed = Bed::lockForUpdate()->findOrFail($data['bed_id']);
            if ($bed->ward_id != $data['ward_id'] || $bed->status !== 'available') {
                throw ValidationException::withMessages(['bed_id' => 'That bed is not available in the selected ward.']);
            }
            if (Admission::where('patient_id', $data['patient_id'])->whereNull('discharged_at')->exists()) {
                throw ValidationException::withMessages(['patient_id' => 'This patient is already admitted.']);
            }
            $bed->update(['status' => 'occupied']);
            $ward = Ward::with('department')->find($data['ward_id']);
            $adm = Admission::create([
                'patient_id' => $data['patient_id'], 'ward_id' => $data['ward_id'], 'bed_id' => $bed->id,
                'doctor_id' => $data['doctor_id'] ?? null, 'admission_type' => $data['admission_type'] ?? 'Planned admission',
                'status' => str_contains(strtolower($ward->name), 'icu') ? 'Critical' : 'Monitoring',
                'admitted_at' => $data['admitted_at'] ?? now(), 'notes' => $data['notes'] ?? null,
            ]);
            Patient::whereKey($data['patient_id'])->update(['status' => $adm->status === 'Critical' ? 'Critical' : 'Admitted']);
            return $adm;
        });

        $adm->load(['patient.department', 'ward.department', 'bed', 'doctor']);
        AuditLog::record("Admitted {$adm->patient->name} to {$adm->ward->name}, bed {$adm->bed->number}", 'accent');
        return $this->created($adm->view());
    }

    public function updateAdmission(Request $request, Admission $admission)
    {
        $data = $request->validate(['status' => 'required|in:Monitoring,Critical,Observation,Stable']);
        $admission->update($data);
        $admission->patient()->update(['status' => $data['status'] === 'Critical' ? 'Critical' : 'Admitted']);
        AuditLog::record("Set {$admission->patient->name} to {$data['status']}", $data['status'] === 'Critical' ? 'red' : 'accent');
        return $admission->load(['patient.department', 'ward.department', 'bed', 'doctor'])->view();
    }

    public function discharge(Request $request, Admission $admission)
    {
        if ($admission->discharged_at) {
            return $this->fail('This patient has already been discharged.', 422);
        }
        $data = $request->validate([
            'discharge_date' => 'nullable|date', 'discharge_type' => 'nullable|string|max:80',
            'follow_up_date' => 'nullable|date', 'discharge_summary' => 'nullable|string',
        ]);
        DB::transaction(function () use ($admission, $data) {
            $admission->update([
                'discharged_at' => $data['discharge_date'] ?? now(), 'status' => 'Discharged',
                'discharge_type' => $data['discharge_type'] ?? null, 'follow_up_date' => $data['follow_up_date'] ?? null,
                'discharge_summary' => $data['discharge_summary'] ?? null,
            ]);
            $admission->bed?->update(['status' => 'available']);
            $admission->patient()->update(['status' => 'Discharged']);
        });
        AuditLog::record("Discharged {$admission->patient->name}", 'green');
        return $admission->load(['patient.department', 'ward.department', 'bed', 'doctor'])->view();
    }

    public function transfer(Request $request, Admission $admission)
    {
        $data = $request->validate(['ward_id' => 'required|exists:wards,id', 'bed_id' => 'required|exists:beds,id']);
        DB::transaction(function () use ($admission, $data) {
            $bed = Bed::lockForUpdate()->findOrFail($data['bed_id']);
            if ($bed->ward_id != $data['ward_id'] || $bed->status !== 'available') {
                throw ValidationException::withMessages(['bed_id' => 'That bed is not available in the selected ward.']);
            }
            $admission->bed?->update(['status' => 'available']);
            $bed->update(['status' => 'occupied']);
            $admission->update(['ward_id' => $data['ward_id'], 'bed_id' => $bed->id]);
        });
        AuditLog::record("Transferred {$admission->patient->name} to {$admission->fresh('ward')->ward->name}", 'amber');
        return $admission->load(['patient.department', 'ward.department', 'bed', 'doctor'])->view();
    }
}
