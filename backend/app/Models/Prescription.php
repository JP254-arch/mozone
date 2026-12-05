<?php

namespace App\Models;

use App\Helpers\Fmt;

use Illuminate\Database\Eloquent\Model;

class Prescription extends Model
{
    protected $guarded = [];
    protected $casts = ['prescribed_at' => 'datetime'];

    public function patient() { return $this->belongsTo(Patient::class); }
    public function doctor() { return $this->belongsTo(Doctor::class); }
    public function items() { return $this->hasMany(PrescriptionItem::class); }

    public function view(): array
    {
        return [
            'pk' => $this->id, 'id' => $this->code, 'patient' => $this->patient?->name, 'doctor' => $this->doctor?->short() ?? '—',
            'date' => Fmt::date($this->prescribed_at),
            'drugs' => $this->items->map(fn ($i) => $i->label . ' x' . $i->quantity)->values()->all(),
            'status' => $this->status,
        ];
    }
}
