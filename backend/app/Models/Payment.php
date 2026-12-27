<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

class Payment extends Model
{
    protected $guarded = [];
    protected $casts = ['amount' => 'float', 'paid_at' => 'datetime'];

    public const METHODS = ['Cash', 'M-Pesa', 'Card', 'Bank transfer', 'Insurance', 'Cheque'];

    public const STATUSES = ['Completed', 'Pending', 'Failed', 'Refunded'];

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
            'ref' => $this->code,
            'invoice_id' => (string) $this->invoice_id,
            'inv' => $this->invoice?->code,
            'patient' => $this->patient?->name,
            'patient_id' => (string) $this->patient_id,
            'amount' => round((float) $this->amount, 2),
            'method' => $this->method,
            'reference' => $this->reference,
            'paid_at' => $this->paid_at?->toIso8601String(),
            'datetime' => $this->paid_at ? $this->paid_at->format('d M Y · H:i') : '—',
            'by' => $this->received_by ?? '—',
            'status' => $this->status,
            'notes' => $this->notes,
        ];
    }
}
