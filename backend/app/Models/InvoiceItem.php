<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

class InvoiceItem extends Model
{
    protected $guarded = [];

    public function invoice() { return $this->belongsTo(Invoice::class); }
}
