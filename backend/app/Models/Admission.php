<?php

namespace App\Models;

use App\Helpers\Fmt;

use Illuminate\Database\Eloquent\Model;

class Admission extends Model
{
    protected $guarded = [];
    protected $casts = ['admitted_at' => 'datetime', 'discharged_at' => 'datetime', 'follow_up_date' => 'date'];

    public function patient() { return $this->belongsTo(Patient::class); }
    public function ward() { return $this->belongsTo(Ward::class); }
    public function bed() { return $this->belongsTo(Bed::class); }
    public function doctor() { return $this->belongsTo(Doctor::class); }

    public function view(): array
    {
        $end = $this->discharged_at ?: now();
        return [
            'pk' => $this->id, 'patient' => $this->patient?->name, 'id' => $this->patient?->code,
            'patient_id' => $this->patient_id, 'ward' => $this->ward?->name ?? '—', 'ward_id' => $this->ward_id,
            'bed' => $this->bed ? 'Bed ' . $this->bed->number : '—', 'bed_id' => $this->bed_id,
            'dept' => $this->patient?->department?->name ?? $this->ward?->department?->name ?? '—',
            'doctor' => $this->doctor?->short() ?? '—', 'doctor_id' => $this->doctor_id,
            'date' => Fmt::date($this->admitted_at), 'days' => (int) $this->admitted_at->diffInDays($end),
            'status' => $this->status,
        ];
    }
}
