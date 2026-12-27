<?php

namespace App\Models;

use App\Helpers\Fmt;

use MongoDB\Laravel\Eloquent\Model;

class Invoice extends Model
{
    protected $guarded = [];
    protected $casts = [
        'issued_on' => 'date',
        'due_on' => 'date',
        'subtotal' => 'float',
        'tax' => 'float',
        'total' => 'float',
        'paid' => 'float',
        'discount_pct' => 'float',
        'discount_amount' => 'float',
        'tax_rate' => 'float',
        'insurance_covered' => 'float',
    ];

    public const TYPES = ['Consultation', 'Admission', 'Lab', 'Pharmacy', 'Surgery', 'Radiology', 'Other'];

    public function patient()
    {
        return $this->belongsTo(Patient::class);
    }
    public function doctor()
    {
        return $this->belongsTo(Doctor::class);
    }
    public function items()
    {
        return $this->hasMany(InvoiceItem::class);
    }
    public function payments()
    {
        return $this->hasMany(Payment::class);
    }
    public function claims()
    {
        return $this->hasMany(InsuranceClaim::class);
    }

    public function balance(): float
    {
        if ($this->status === 'Cancelled')
            return 0.0;
        return round(max(0, (float) $this->total - (float) $this->paid), 2);
    }

    public function effectiveStatus(): string
    {
        if ($this->status === 'Cancelled')
            return 'Cancelled';
        $total = round((float) $this->total, 2);
        $paid = round((float) $this->paid, 2);
        if ($total > 0 && $paid >= $total)
            return 'Paid';
        if ($this->due_on && $this->due_on->copy()->endOfDay()->lt(now()))
            return 'Overdue';
        return $paid > 0 ? 'Partial' : 'Pending';
    }

    public function refreshStatus(): void
    {
        $this->paid = round((float) $this->payments()->where('status', 'Completed')->sum('amount'), 2);
        if ($this->status !== 'Cancelled')
            $this->status = $this->effectiveStatus();
        $this->save();
    }

    public function view(): array
    {
        $status = $this->effectiveStatus();
        $overdueDays = ($status === 'Overdue' && $this->due_on) ? (int) $this->due_on->copy()->startOfDay()->diffInDays(today()) : 0;
        return [
            'pk' => $this->id,
            'id' => $this->code,
            'patient' => $this->patient?->name,
            'patient_id' => (string) $this->patient_id,
            'patient_code' => $this->patient?->code,
            'type' => $this->type,
            'doctor' => $this->doctor?->short() ?? '—',
            'doctor_id' => $this->doctor_id ? (string) $this->doctor_id : null,
            'issued' => Fmt::date($this->issued_on),
            'issued_on' => $this->issued_on?->toDateString(),
            'due' => Fmt::date($this->due_on),
            'due_on' => $this->due_on?->toDateString(),
            'amount' => 'KSh ' . number_format((float) $this->total, 2),
            'total' => round((float) $this->total, 2),
            'paid' => round((float) $this->paid, 2),
            'balance' => $this->balance(),
            'insurance' => $this->insurance_provider ?: 'None',
            'insurance_covered' => round((float) $this->insurance_covered, 2),
            'status' => $status,
            'overdue_days' => $overdueDays,
        ];
    }


    public function detail(): array
    {
        return $this->view() + [
            'subtotal' => round((float) $this->subtotal, 2),
            'discount_pct' => (float) $this->discount_pct,
            'discount_amount' => round((float) $this->discount_amount, 2),
            'tax_rate' => (float) $this->tax_rate,
            'tax' => round((float) $this->tax, 2),
            'notes' => $this->notes,
            'cancel_reason' => $this->cancel_reason,
            'insurance_number' => $this->insurance_number,
            'patient_address' => $this->patient?->address,
            'patient_phone' => $this->patient?->phone,
            'hospital' => config('hms.hospital_name'),
            'items' => $this->items->map(fn($i) => [
                'description' => $i->description,
                'quantity' => (float) $i->quantity,
                'unit_price' => (float) $i->unit_price,
                'line_total' => round((float) $i->quantity * (float) $i->unit_price, 2),
            ])->values(),
            'payments' => $this->payments->sortByDesc('paid_at')->map->view()->values(),
            'claims' => $this->claims->map->view()->values(),
        ];
    }
}
