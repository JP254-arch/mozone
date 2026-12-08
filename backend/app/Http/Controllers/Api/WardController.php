<?php

namespace App\Http\Controllers\Api;

use App\Helpers\Fmt;
use App\Models\{Admission, AuditLog, Bed, Patient, Ward};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class WardController extends ApiController
{
    public function index()
    {
        $census = Ward::census();
        return Ward::with('department')->orderBy('id')->get()->map(fn ($w) => $w->view($census));
    }

    /**
     * Hospital-wide bed figures for the stat cards. Every number comes from the beds and open admissions.
     * critical is a subset of occupied (occupied beds whose patient is marked Critical).
     * GET /api/wards/stats
     */
    public function stats()
    {
        $c = Ward::census()['totals'];
        return [
            'total' => $c['total'], 'occupied' => $c['occupied'], 'available' => $c['available'],
            'reserved' => $c['reserved'], 'maintenance' => $c['maint'], 'critical' => $c['critical'],
            'occupancy' => $c['total'] ? (int) round($c['occupied'] / $c['total'] * 100) : null,
            'wards' => Ward::count(),
        ];
    }

    /**
     * Every ward with its own counts, attending doctors and all of its beds.
     * An occupied bed carries the patient and doctor of its open admission.
     * GET /api/wards/bedmap
     */
    public function bedmap()
    {
        $census = Ward::census();
        $open = Admission::whereNull('discharged_at')->with(['patient', 'doctor'])->get()
            ->filter(fn ($a) => $a->bed_id)->keyBy(fn ($a) => (string) $a->bed_id);
        $beds = Bed::orderBy('number')->get()->groupBy(fn ($b) => (string) $b->ward_id);

        return Ward::with('department')->orderBy('id')->get()->map(fn ($w) => $w->view($census) + [
            'beds' => $beds->get((string) $w->id, collect())->map(function ($b) use ($open) {
                $a = $open->get((string) $b->id);
                return [
                    'id' => $b->id, 'number' => $b->number, 'status' => $b->status,
                    'admission' => $a ? [
                        'id' => $a->id, 'patient_id' => (string) $a->patient_id,
                        'patient' => $a->patient?->name ?? '—', 'code' => $a->patient?->code,
                        'doctor' => $a->doctor?->short(), 'doctor_id' => $a->doctor_id ? (string) $a->doctor_id : null,
                        'status' => $a->status, 'date' => Fmt::date($a->admitted_at),
                        'days' => $a->daysStayed(), 'expected_days' => $a->expected_stay_days,
                    ] : null,
                ];
            })->values(),
        ]);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'name' => 'required|string|max:60', 'department_id' => 'nullable|exists:departments,id',
            'nurse_in_charge' => 'nullable|string|max:120', 'color' => 'nullable|string|max:9',
            'total_beds' => 'required|integer|between:1,200',
        ]);
        $this->assertUniqueName($data['name']);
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
        if (isset($data['name'])) $this->assertUniqueName($data['name'], $ward);
        $ward->update($data);
        AuditLog::record("Updated ward {$ward->name}", 'accent');
        return $ward->load('department')->view();
    }

    public function destroy(Ward $ward)
    {
        if ($ward->admissions()->whereNull('discharged_at')->exists()) {
            return $this->fail('This ward still has admitted patients.', 422);
        }
        if ($ward->admissions()->exists()) {
            return $this->fail('This ward has admission history, so it cannot be deleted. Rename it or set its beds to maintenance instead.', 422);
        }
        DB::transaction(function () use ($ward) {
            $ward->beds()->delete();   // never leave orphan beds behind
            $ward->delete();
        });
        AuditLog::record("Deleted ward {$ward->name}", 'red');
        return $this->deleted();
    }

    /** Ward names must be unique: the admissions filter and the seeders look wards up by name. */
    private function assertUniqueName(string $name, ?Ward $except = null): void
    {
        $existing = Ward::where('name', $name)->first();
        if ($existing && (!$except || (string) $existing->id !== (string) $except->id)) {
            throw ValidationException::withMessages(['name' => 'A ward with this name already exists.']);
        }
    }

    /** Add beds to an existing ward. They continue the numbering and start as available. POST /api/wards/{ward}/beds {count} */
    public function addBeds(Request $request, Ward $ward)
    {
        $data = $request->validate(['count' => 'required|integer|between:1,100']);
        $last = (int) ($ward->beds()->max('number') ?? 0);
        if ($ward->beds()->count() + $data['count'] > 200) {
            return $this->fail('A ward can have at most 200 beds.', 422);
        }
        DB::transaction(function () use ($ward, $data, $last) {
            foreach (range(1, $data['count']) as $i) {
                Bed::create(['ward_id' => $ward->id, 'number' => $last + $i, 'status' => 'available']);
            }
        });
        AuditLog::record("Added {$data['count']} bed(s) to {$ward->name}", 'green');
        return $this->created($ward->load('department')->view());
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
        $bed->load('ward');
        AuditLog::record("Set {$bed->ward?->name} bed {$bed->number} to {$data['status']}", 'amber');
        return $bed;
    }

    /** Remove a bed. Only a bed that is not occupied and has never held a patient can be deleted. DELETE /api/beds/{bed} */
    public function destroyBed(Bed $bed)
    {
        if ($bed->status === 'occupied') {
            return $this->fail('An occupied bed cannot be deleted — discharge or transfer the patient first.', 422);
        }
        if (Admission::where('bed_id', $bed->id)->exists()) {
            return $this->fail('This bed has admission history, so it cannot be deleted. Set it to maintenance to take it out of service.', 422);
        }
        $bed->load('ward');
        AuditLog::record("Deleted {$bed->ward?->name} bed {$bed->number}", 'red');
        $bed->delete();
        return $this->deleted();
    }

    // ---------- Admissions ----------

    public function admissions(Request $request)
    {
        $q = Admission::with(['patient.department', 'ward.department', 'bed', 'doctor'])->orderByDesc('admitted_at');
        if (!$request->boolean('all')) $q->whereNull('discharged_at');
        if ($w = $request->query('ward')) $q->whereHas('ward', fn ($x) => $x->where('name', $w));
        if ($s = trim((string) $request->query('q'))) {
            $q->where(fn ($x) => $x
                ->whereHas('patient', function ($p) use ($s) {
                    foreach (preg_split('/\s+/', $s) as $tok) {
                        $p->where(fn ($t) => $t->where('first_name', 'like', "%$tok%")->orWhere('last_name', 'like', "%$tok%")->orWhere('code', 'like', "%$tok%"));
                    }
                })
                ->orWhereHas('ward', fn ($w) => $w->where('name', 'like', "%$s%"))
                ->orWhereHas('doctor', fn ($d) => $d->where('name', 'like', "%$s%")));
        }
        return $q->limit(300)->get()->map->view();
    }

    public function admit(Request $request)
    {
        $data = $request->validate([
            'patient_id' => 'required|exists:patients,id', 'ward_id' => 'required|exists:wards,id',
            'bed_id' => 'required|exists:beds,id', 'doctor_id' => 'nullable|exists:doctors,id',
            'admission_type' => 'nullable|string|max:60', 'admitted_at' => 'nullable|date', 'notes' => 'nullable|string',
            'expected_stay_days' => 'nullable|integer|between:1,365',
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
                'expected_stay_days' => $data['expected_stay_days'] ?? null,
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
        if ($admission->discharged_at) {
            return $this->fail('A discharged patient cannot be transferred.', 422);
        }
        $data = $request->validate([
            'ward_id' => 'required|exists:wards,id', 'bed_id' => 'required|exists:beds,id',
            'reason' => 'nullable|string|max:120', 'notes' => 'nullable|string',
        ]);
        $admission->load(['ward', 'bed']);
        $fromWard = $admission->ward?->name;
        $fromBed = $admission->bed?->number;

        DB::transaction(function () use ($admission, $data, $fromWard, $fromBed) {
            $bed = Bed::lockForUpdate()->findOrFail($data['bed_id']);
            if ($bed->ward_id != $data['ward_id'] || $bed->status !== 'available') {
                throw ValidationException::withMessages(['bed_id' => 'That bed is not available in the selected ward.']);
            }
            $toWard = Ward::findOrFail($data['ward_id']);

            // keep a record of every move so the history is never lost
            $log = $admission->transfers ?? [];
            $log[] = [
                'at' => now()->toIso8601String(), 'from_ward' => $fromWard, 'from_bed' => $fromBed,
                'to_ward' => $toWard->name, 'to_bed' => $bed->number,
                'reason' => $data['reason'] ?? null, 'notes' => $data['notes'] ?? null,
            ];

            $admission->bed?->update(['status' => 'available']);
            $bed->update(['status' => 'occupied']);
            $admission->update(['ward_id' => $data['ward_id'], 'bed_id' => $bed->id, 'transfers' => $log]);
        });

        $admission->load(['patient.department', 'ward.department', 'bed', 'doctor']);
        AuditLog::record("Transferred {$admission->patient->name} from {$fromWard} bed {$fromBed} to {$admission->ward->name} bed {$admission->bed->number}", 'amber');
        return $admission->view();
    }
}
