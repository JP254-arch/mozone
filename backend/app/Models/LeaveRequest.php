<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

/**
 * A leave request. Status flow:
 *   Pending → Approved | Denied | Revision requested     (decided by the department head or an administrator)
 *   Revision requested → Pending                          (the requester edits and resubmits)
 *   Pending / Revision requested / Approved → Cancelled   (the requester or an administrator)
 */
class LeaveRequest extends Model
{
    protected $guarded = [];
    protected $casts = [
        'start_date' => 'date', 'end_date' => 'date', 'decided_at' => 'datetime', 'history' => 'array', 'days' => 'integer',
    ];

    public const TYPES = ['Annual', 'Sick', 'Maternity', 'Paternity', 'Study', 'Compassionate', 'Unpaid'];
    public const OPEN = ['Pending', 'Revision requested'];

    public function doctor() { return $this->belongsTo(Doctor::class); }

    /** Load with 'doctor.department' to avoid a query per row. */
    public function view(): array
    {
        $staff = $this->doctor;
        $handover = $this->handover_to ? Doctor::find($this->handover_to) : null;
        return [
            'pk' => $this->id, 'id' => $this->code, 'doctor_id' => (string) $this->doctor_id,
            'staff' => $staff?->name, 'staff_short' => $staff?->short(), 'dept' => $staff?->department?->name ?? '—',
            'department_id' => $staff?->department_id ? (string) $staff->department_id : null,
            'profession' => $staff?->profession,
            'type' => $this->type, 'start' => $this->start_date?->toDateString(), 'end' => $this->end_date?->toDateString(),
            'days' => (int) $this->days,
            'span' => ($this->start_date && $this->end_date) ? (int) $this->start_date->diffInDays($this->end_date) + 1 : null,
            'reason' => $this->reason, 'contact' => $this->contact,
            'handover_to' => $this->handover_to ? (string) $this->handover_to : null, 'handover' => $handover?->name,
            'status' => $this->status, 'requested_by' => $this->requested_by,
            'created' => $this->created_at?->toIso8601String(),
            'decided_by' => $this->decided_by, 'decided_at' => $this->decided_at?->toIso8601String(),
            'decision_note' => $this->decision_note,
            'history' => $this->history ?? [],
        ];
    }
}
