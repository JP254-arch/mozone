<?php

namespace App\Models;

use App\Helpers\Fmt;

use Illuminate\Database\Eloquent\Model;

class Invoice extends Model
{
    protected $guarded = [];
    protected $casts = ['issued_on' => 'date', 'due_on' => 'date', 'subtotal' => 'float', 'tax' => 'float', 'total' => 'float', 'paid' => 'float'];

    public function patient() { return $this->belongsTo(Patient::class); }
    public function doctor() { return $this->belongsTo(Doctor::class); }
    public function items() { return $this->hasMany(InvoiceItem::class); }
    public function payments() { return $this->hasMany(Payment::class); }

    /** Recompute status from payments and due date. */
    public function refreshStatus(): void
    {
        $paid = (float) $this->payments()->where('status', 'Completed')->sum('amount');
        $this->paid = $paid;
        if ($paid >= $this->total && $this->total > 0) $this->status = 'Paid';
        elseif ($paid > 0) $this->status = 'Partial';
        elseif ($this->due_on->isPast()) $this->status = 'Overdue';
        else $this->status = 'Pending';
        $this->save();
    }

    public function view(): array
    {
        return [
            'pk' => $this->id, 'id' => $this->code, 'patient' => $this->patient?->name, 'patient_id' => $this->patient_id,
            'type' => $this->type, 'doctor' => $this->doctor?->short() ?? '—',
            'issued' => Fmt::date($this->issued_on), 'due' => Fmt::date($this->due_on),
            'amount' => Fmt::money($this->total), 'total' => $this->total, 'paid' => $this->paid,
            'balance' => round($this->total - $this->paid, 2),
            'insurance' => $this->insurance_provider ?: 'None', 'status' => $this->status,
        ];
    }

    public function detail(): array
    {
        return $this->view() + [
            'subtotal' => $this->subtotal, 'tax' => $this->tax, 'notes' => $this->notes,
            'patient_address' => $this->patient?->address,
            'items' => $this->items->map(fn ($i) => [
                'description' => $i->description, 'quantity' => $i->quantity, 'unit_price' => (float) $i->unit_price,
                'line_total' => round($i->quantity * $i->unit_price, 2),
            ])->values(),
        ];
    }
}
