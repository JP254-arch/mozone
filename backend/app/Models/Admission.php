<?php

namespace App\Models;

use App\Helpers\Fmt;

use MongoDB\Laravel\Eloquent\Model;

class Admission extends Model
{
    protected $guarded = [];
    protected $casts = [
        'admitted_at' => 'datetime',
        'discharged_at' => 'datetime',
        'follow_up_date' => 'date',
        'transfers' => 'array',
        'expected_stay_days' => 'integer',
    ];

    public function patient()
    {
        return $this->belongsTo(Patient::class);
    }
    public function ward()
    {
        return $this->belongsTo(Ward::class);
    }
    public function bed()
    {
        return $this->belongsTo(Bed::class);
    }
    public function doctor()
    {
        return $this->belongsTo(Doctor::class);
    }

    /** Whole days between admission and discharge (or now, while still admitted). */
    public function daysStayed(): int
    {
        if (!$this->admitted_at)
            return 0;
        return (int) floor(abs($this->admitted_at->diffInDays($this->discharged_at ?: now(), false)));
    }

    public function view(): array
    {
        return [
            'pk' => $this->id,
            'patient' => $this->patient?->name,
            'id' => $this->patient?->code,   // 'id' is the patient code
            'patient_id' => (string) $this->patient_id,
            'ward' => $this->ward?->name ?? '—',
            'ward_id' => (string) $this->ward_id,
            'bed' => $this->bed ? 'Bed ' . $this->bed->number : '—',
            'bed_id' => $this->bed_id ? (string) $this->bed_id : null,
            'dept' => $this->patient?->department?->name ?? $this->ward?->department?->name ?? '—',
            'doctor' => $this->doctor?->short() ?? '—',
            'doctor_id' => $this->doctor_id ? (string) $this->doctor_id : null,
            'date' => Fmt::date($this->admitted_at),
            'admitted_at' => $this->admitted_at?->toIso8601String(),
            'days' => $this->daysStayed(),
            'expected_days' => $this->expected_stay_days,
            'admission_type' => $this->admission_type,
            'notes' => $this->notes,
            'transfers' => $this->transfers ?? [],
            'status' => $this->status,
        ];
    }
}
