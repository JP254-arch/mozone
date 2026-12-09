<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

class Dispensing extends Model
{
    protected $guarded = [];
    protected $casts = ['dispensed_at' => 'datetime', 'quantity' => 'integer'];

    public function patient() { return $this->belongsTo(Patient::class); }
    public function doctor() { return $this->belongsTo(Doctor::class); }
    public function medicine() { return $this->belongsTo(Medicine::class); }
    public function prescription() { return $this->belongsTo(Prescription::class); }

    public function view(): array
    {
        return [
            'pk' => $this->id, 'ref' => $this->code,
            'patient' => $this->patient?->name, 'patient_code' => $this->patient?->code,
            'medicine' => $this->medicine_label, 'qty' => (int) $this->quantity,
            'by' => $this->dispensed_by, 'doctor' => $this->doctor?->short() ?? '—',
            'time' => $this->dispensed_at?->format('H:i') ?? '—', 'date' => $this->dispensed_at?->format('d M Y') ?? '—',
            'day' => $this->dispensed_at?->toDateString(), 'dispensed_at' => $this->dispensed_at?->toIso8601String(),
            'prescription_id' => $this->prescription_id ? (string) $this->prescription_id : null,
            'prescription' => $this->prescription?->code,
            'status' => $this->status,
        ];
    }
}
