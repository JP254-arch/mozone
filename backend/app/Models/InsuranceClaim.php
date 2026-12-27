<?php

namespace App\Models;

use App\Helpers\Fmt;

use MongoDB\Laravel\Eloquent\Model;

class InsuranceClaim extends Model
{
    protected $guarded = [];
    protected $casts = ['submitted_on' => 'date', 'claimed' => 'float', 'approved' => 'float'];

    public const STATUSES = ['Pending', 'Submitted', 'Approved', 'Rejected'];

    public function patient()
    {
        return $this->belongsTo(Patient::class);
    }
    public function invoice()
    {
        return $this->belongsTo(Invoice::class);
    }

    public function view(): array
    {
        return [
            'pk' => $this->id,
            'id' => $this->code,
            'patient' => $this->patient?->name,
            'patient_id' => (string) $this->patient_id,
            'patient_code' => $this->patient?->code,
            'insurer' => $this->insurer,
            'policy' => $this->policy_number ?? '—',
            'claimed' => round((float) $this->claimed, 2),
            'approved' => $this->approved === null ? null : round((float) $this->approved, 2),
            'submitted' => Fmt::date($this->submitted_on),
            'submitted_on' => $this->submitted_on?->toDateString(),
            'status' => $this->status,
            'notes' => $this->notes,
            'invoice_id' => $this->invoice_id ? (string) $this->invoice_id : null,
            'invoice' => $this->invoice?->code,
            'payment_applied' => (bool) $this->payment_id,
        ];
    }
}
