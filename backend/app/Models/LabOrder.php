<?php

namespace App\Models;

use App\Helpers\Fmt;

use MongoDB\Laravel\Eloquent\Model;

class LabOrder extends Model
{
    protected $guarded = [];
    protected $casts = ['ordered_at' => 'datetime', 'collected_at' => 'datetime'];

    public function patient() { return $this->belongsTo(Patient::class); }
    public function test() { return $this->belongsTo(LabTest::class, 'lab_test_id'); }
    public function doctor() { return $this->belongsTo(Doctor::class); }
    public function result() { return $this->hasOne(LabResult::class); }

    public function view(): array
    {
        return [
            'pk' => $this->id, 'id' => $this->code,
            'patient' => $this->patient?->name, 'patient_id' => (string) $this->patient_id, 'patient_code' => $this->patient?->code,
            'test' => $this->test?->name, 'lab_test_id' => (string) $this->lab_test_id, 'type' => $this->test?->category,
            'sample' => $this->test?->sample, 'tat' => $this->test?->turnaround, 'price' => (float) ($this->test?->price ?? 0),
            'doctor' => $this->doctor?->short() ?? '—', 'doctor_id' => $this->doctor_id ? (string) $this->doctor_id : null,
            'date' => $this->ordered_at?->format('d M') ?? '—', 'datetime' => $this->ordered_at?->format('d M Y · H:i') ?? '—',
            'ordered_at' => $this->ordered_at?->toIso8601String(), 'collected_at' => $this->collected_at?->toIso8601String(),
            'diagnosis' => $this->diagnosis, 'notes' => $this->notes,
            'priority' => $this->priority, 'status' => $this->status,
            'has_result' => (bool) $this->result,
        ];
    }

    public function resultView(): array
    {
        return [
            'pk' => $this->id, 'id' => $this->code,
            'patient' => $this->patient?->name, 'patient_code' => $this->patient?->code,
            'test' => $this->test?->name, 'type' => $this->test?->category,
            'doctor' => $this->doctor?->short() ?? '—', 'date' => Fmt::date($this->ordered_at),
            'priority' => $this->priority, 'status' => $this->status,
            'diagnosis' => $this->diagnosis, 'notes' => $this->notes,
            'critical' => (bool) $this->result?->critical, 'rows' => $this->result?->result_rows ?? [],
            'reported' => $this->result?->reported_at?->format('d M Y · H:i'),
        ];
    }
}
