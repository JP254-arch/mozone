<?php

namespace App\Models;

use App\Helpers\Fmt;

use Illuminate\Database\Eloquent\Model;

class Payment extends Model
{
    protected $guarded = [];
    protected $casts = ['paid_at' => 'datetime', 'amount' => 'float'];

    public function invoice() { return $this->belongsTo(Invoice::class); }
    public function patient() { return $this->belongsTo(Patient::class); }

    public function view(): array
    {
        return [
            'pk' => $this->id, 'ref' => $this->code, 'inv' => $this->invoice?->code, 'patient' => $this->patient?->name,
            'amount' => Fmt::money($this->amount), 'method' => $this->method,
            'datetime' => $this->paid_at->format('d M · H:i'), 'by' => $this->received_by ?? '—', 'status' => $this->status,
        ];
    }
}
