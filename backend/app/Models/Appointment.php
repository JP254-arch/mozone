<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Appointment extends Model
{
    protected $guarded = [];
    protected $casts = ['scheduled_at' => 'datetime'];

    public const PALETTE = [
        'Cardiology' => ['#E6F1FB', '#185FA5'], 'Orthopaedics' => ['#EAF3DE', '#3B6D11'],
        'Maternity' => ['#FBEAF0', '#993556'], 'General Medicine' => ['#FAEEDA', '#854F0B'],
        'Paediatrics' => ['#FCEBEB', '#A32D2D'], 'Neurology' => ['#EEEDFE', '#534AB7'],
        'ICU' => ['#FCEBEB', '#A32D2D'],
    ];

    public function patient() { return $this->belongsTo(Patient::class); }
    public function doctor() { return $this->belongsTo(Doctor::class); }
    public function department() { return $this->belongsTo(Department::class); }

    public function view(): array
    {
        $dept = $this->department?->name ?? '—';
        [$bg, $tc] = self::PALETTE[$dept] ?? ['#E6F1FB', '#185FA5'];
        return [
            'pk' => $this->id, 'id' => $this->code, 'patient' => $this->patient?->name, 'patId' => $this->patient?->code,
            'doctor' => $this->doctor?->short() ?? '—', 'dept' => $dept,
            'datetime' => $this->scheduled_at->format('d M · H:i'), 'date' => $this->scheduled_at->toDateString(),
            'time' => $this->scheduled_at->format('H:i'),
            'type' => $this->type, 'status' => $this->status, 'bg' => $bg, 'tc' => $tc,
            'patient_id' => $this->patient_id, 'doctor_id' => $this->doctor_id, 'department_id' => $this->department_id,
        ];
    }
}
