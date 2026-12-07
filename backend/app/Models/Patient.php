<?php

namespace App\Models;

use App\Helpers\Fmt;
use Illuminate\Support\Carbon;
use MongoDB\Laravel\Eloquent\Model;

class Patient extends Model
{
    protected $guarded = [];
    protected $casts = ['dob' => 'date', 'registered_on' => 'date'];

    public function department()
    {
        return $this->belongsTo(Department::class);
    }
    public function doctor()
    {
        return $this->belongsTo(Doctor::class);
    }
    public function appointments()
    {
        return $this->hasMany(Appointment::class);
    }
    public function admissions()
    {
        return $this->hasMany(Admission::class);
    }
    public function labOrders()
    {
        return $this->hasMany(LabOrder::class);
    }
    public function prescriptions()
    {
        return $this->hasMany(Prescription::class);
    }
    public function invoices()
    {
        return $this->hasMany(Invoice::class);
    }

    public function getNameAttribute(): string
    {
        return trim($this->first_name . ' ' . $this->last_name);
    }

    public static function findByName(?string $name): ?self
    {
        if (!$name)
            return null;
        $parts = preg_split('/\s+/', trim($name), 2);
        return static::where('first_name', $parts[0])->where('last_name', $parts[1] ?? '')->first();
    }

    private static function iso($v): ?string
    {
        return $v ? Carbon::parse($v)->toIso8601String() : null;
    }

    public function view(): array
    {
        return [
            'pk' => $this->id,
            'id' => $this->code,
            'name' => $this->name,
            'age' => $this->dob?->age ?? '—',
            'gender' => $this->gender ?? '—',
            'dept' => $this->department?->name ?? '—',
            'doctor' => $this->doctor?->short() ?? '—',
            'date' => Fmt::date($this->registered_on),
            'status' => $this->status,
        ];
    }

    /** Full record for the "Patient profile" tab. */
    public function profile(): array
    {
        $active = $this->admissions()->whereNull('discharged_at')->with(['ward', 'bed', 'doctor'])->latest('admitted_at')->first();

        return $this->view() + [
            'first_name' => $this->first_name,
            'last_name' => $this->last_name,
            'dob' => $this->dob?->toDateString(),
            'blood_group' => $this->blood_group,
            'national_id' => $this->national_id,
            'phone' => $this->phone,
            'email' => $this->email,
            'address' => $this->address,
            'emergency_name' => $this->emergency_name,
            'emergency_relationship' => $this->emergency_relationship,
            'emergency_phone' => $this->emergency_phone,
            'emergency_email' => $this->emergency_email,
            'visit_type' => $this->visit_type,
            'insurance_provider' => $this->insurance_provider,
            'insurance_number' => $this->insurance_number,
            'allergies' => $this->allergies,
            'chief_complaint' => $this->chief_complaint,
            'medical_history' => $this->medical_history,
            'current_medications' => $this->current_medications,
            'registered_on' => $this->registered_on?->toDateString(),
            'vitals' => [
                'blood_pressure' => $this->blood_pressure,
                'heart_rate' => $this->heart_rate,
                'temperature' => $this->temperature,
                'weight' => $this->weight,
                'height' => $this->height,
                'spo2' => $this->spo2,
            ],
            'ward' => $active ? ($active->ward?->name . ' / Bed ' . $active->bed?->number) : null,

            // open admission (null when the patient is not in a bed) — the id is what the discharge call needs
            'admission' => $active ? [
                'id' => $active->id,
                'ward' => $active->ward?->name,
                'bed' => $active->bed?->number,
                'doctor' => $active->doctor?->short(),
                'status' => $active->status,
                'admitted_at' => self::iso($active->admitted_at),
            ] : null,

            // past and current admissions, newest first
            'history' => $this->admissions()->with(['ward', 'bed'])->latest('admitted_at')->limit(10)->get()
                ->map(fn($a) => [
                    'ward' => $a->ward?->name,
                    'bed' => $a->bed?->number,
                    'type' => $a->admission_type,
                    'notes' => $a->notes,
                    'admitted_at' => self::iso($a->admitted_at),
                    'discharged_at' => self::iso($a->discharged_at),
                    'discharge_type' => $a->discharge_type,
                    'discharge_summary' => $a->discharge_summary,
                ]),

            'department_id' => $this->department_id,
            'doctor_id' => $this->doctor_id,
            'recent_appointments' => $this->appointments()->latest('scheduled_at')->limit(5)->get()
                ->map(fn($a) => ['id' => $a->code, 'when' => $a->scheduled_at->format('d M Y · H:i'), 'type' => $a->type, 'status' => $a->status]),
            'recent_labs' => $this->labOrders()->with('test')->latest('ordered_at')->limit(5)->get()
                ->map(fn($o) => ['id' => $o->code, 'test' => $o->test?->name, 'status' => $o->status, 'date' => Fmt::date($o->ordered_at)]),
        ];
    }
}
