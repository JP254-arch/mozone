<?php

namespace App\Models;

use App\Helpers\Fmt;

use Illuminate\Database\Eloquent\Model;

class LabOrder extends Model
{
    protected $guarded = [];
    protected $casts = ['ordered_at' => 'datetime'];

    public function patient() { return $this->belongsTo(Patient::class); }
    public function test() { return $this->belongsTo(LabTest::class, 'lab_test_id'); }
    public function doctor() { return $this->belongsTo(Doctor::class); }
    public function result() { return $this->hasOne(LabResult::class); }

    public function view(): array
    {
        return [
            'pk' => $this->id, 'id' => $this->code, 'patient' => $this->patient?->name, 'test' => $this->test?->name,
            'type' => $this->test?->category, 'doctor' => $this->doctor?->short() ?? '—',
            'date' => $this->ordered_at->format('d M'), 'priority' => $this->priority, 'status' => $this->status,
            'has_result' => (bool) $this->result,
        ];
    }

    public function resultView(): array
    {
        return [
            'pk' => $this->id, 'id' => $this->code, 'patient' => $this->patient?->name, 'test' => $this->test?->name,
            'doctor' => $this->doctor?->short() ?? '—', 'date' => Fmt::date($this->ordered_at),
            'critical' => (bool) $this->result?->critical, 'rows' => $this->result?->result_rows ?? [],
        ];
    }
}
