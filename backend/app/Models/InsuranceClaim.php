<?php

namespace App\Models;

use App\Helpers\Fmt;

use Illuminate\Database\Eloquent\Model;

class InsuranceClaim extends Model
{
    protected $guarded = [];
    protected $casts = ['submitted_on' => 'date', 'claimed' => 'float', 'approved' => 'float'];

    public function patient() { return $this->belongsTo(Patient::class); }
    public function invoice() { return $this->belongsTo(Invoice::class); }

    public function view(): array
    {
        return [
            'pk' => $this->id, 'id' => $this->code, 'patient' => $this->patient?->name, 'insurer' => $this->insurer,
            'policy' => $this->policy_number ?? '—', 'claimed' => Fmt::money($this->claimed),
            'approved' => $this->approved === null ? '—' : Fmt::money($this->approved),
            'submitted' => Fmt::date($this->submitted_on), 'status' => $this->status,
        ];
    }
}
