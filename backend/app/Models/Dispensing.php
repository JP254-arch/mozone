<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Dispensing extends Model
{
    protected $guarded = [];
    protected $casts = ['dispensed_at' => 'datetime'];

    public function patient() { return $this->belongsTo(Patient::class); }
    public function doctor() { return $this->belongsTo(Doctor::class); }

    public function view(): array
    {
        return [
            'pk' => $this->id, 'ref' => $this->code, 'patient' => $this->patient?->name, 'medicine' => $this->medicine_label,
            'qty' => (int) $this->quantity, 'by' => $this->dispensed_by ?? '—', 'doctor' => $this->doctor?->short() ?? '—',
            'time' => $this->dispensed_at->format('H:i'), 'status' => $this->status,
        ];
    }
}
