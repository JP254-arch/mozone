<?php

namespace App\Models;

use App\Helpers\Fmt;

use MongoDB\Laravel\Eloquent\Model;

class Prescription extends Model
{
    protected $guarded = [];
    protected $casts = ['prescribed_at' => 'datetime'];

    public function patient() { return $this->belongsTo(Patient::class); }
    public function doctor() { return $this->belongsTo(Doctor::class); }
    public function items() { return $this->hasMany(PrescriptionItem::class); }

    /** Load with ['patient', 'doctor', 'items.medicine'] to avoid a query per line. */
    public function view(): array
    {
        $items = $this->items->map(fn ($i) => [
            'id' => $i->id, 'medicine_id' => $i->medicine_id ? (string) $i->medicine_id : null, 'label' => $i->label,
            'quantity' => (int) $i->quantity, 'dispensed' => (int) $i->dispensed,
            'remaining' => max(0, (int) $i->quantity - (int) $i->dispensed),
            'instructions' => $i->instructions,
            'stock' => $i->medicine ? (int) $i->medicine->stock : null,   // null = medicine no longer in the inventory
            'unit_price' => (float) ($i->medicine?->unit_price ?? 0),
        ])->values();

        return [
            'pk' => $this->id, 'id' => $this->code,
            'patient' => $this->patient?->name, 'patient_id' => (string) $this->patient_id, 'patient_code' => $this->patient?->code,
            'doctor' => $this->doctor?->short() ?? '—', 'doctor_id' => $this->doctor_id ? (string) $this->doctor_id : null,
            'date' => Fmt::date($this->prescribed_at), 'prescribed_at' => $this->prescribed_at?->toIso8601String(),
            'notes' => $this->notes,
            'drugs' => $this->items->map(fn ($i) => $i->label . ' x' . $i->quantity)->values()->all(),
            'items' => $items->all(),
            'total' => round($items->sum(fn ($i) => $i['quantity'] * $i['unit_price']), 2),
            'status' => $this->status,
        ];
    }
}
