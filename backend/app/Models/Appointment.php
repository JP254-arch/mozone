<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

class Appointment extends Model
{
    protected $guarded = [];
    protected $casts = ['scheduled_at' => 'datetime', 'duration_minutes' => 'integer'];

    public const STATUSES = ['Pending', 'Confirmed', 'In Progress', 'Completed', 'Cancelled'];

    public const PALETTE = [
        'Cardiology' => ['#E6F1FB', '#185FA5'], 'Orthopaedics' => ['#EAF3DE', '#3B6D11'],
        'Maternity' => ['#FBEAF0', '#993556'], 'General Medicine' => ['#FAEEDA', '#854F0B'],
        'Paediatrics' => ['#FCEBEB', '#A32D2D'], 'Neurology' => ['#EEEDFE', '#534AB7'],
        'ICU' => ['#FCEBEB', '#A32D2D'],
    ];

    public function patient() { return $this->belongsTo(Patient::class); }
    public function doctor() { return $this->belongsTo(Doctor::class); }
    public function department() { return $this->belongsTo(Department::class); }

    /** Load with ['patient', 'doctor', 'department'] to avoid a query per row. */
    public function view(): array
    {
        $dept = $this->department?->name ?? '—';
        [$bg, $tc] = self::PALETTE[$dept] ?? ['#E6F1FB', '#185FA5'];
        $at = $this->scheduled_at;
        return [
            'pk' => $this->id, 'id' => $this->code,
            'patient' => $this->patient?->name, 'patId' => $this->patient?->code, 'patient_phone' => $this->patient?->phone,
            'doctor' => $this->doctor?->short() ?? '—', 'doctor_full' => $this->doctor?->name, 'dept' => $dept,
            'datetime' => $at ? $at->format('d M · H:i') : '—', 'date' => $at?->toDateString(), 'time' => $at?->format('H:i'),
            'weekday' => $at?->format('D'), 'iso' => $at?->toIso8601String(),
            'duration_minutes' => (int) ($this->duration_minutes ?: 30),
            'type' => $this->type, 'status' => $this->status, 'priority' => $this->priority ?? 'Normal',
            'referral' => $this->referral, 'room' => $this->room, 'reason' => $this->reason, 'notes' => $this->notes,
            'cancel_reason' => $this->cancel_reason, 'created' => $this->created_at?->toIso8601String(),
            'bg' => $bg, 'tc' => $tc,
            'patient_id' => (string) $this->patient_id, 'doctor_id' => (string) $this->doctor_id,
            'department_id' => $this->department_id ? (string) $this->department_id : null,
        ];
    }
}
