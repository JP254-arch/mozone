<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

class PrescriptionItem extends Model
{
    protected $guarded = [];
    protected $casts = ['quantity' => 'integer', 'dispensed' => 'integer'];

    public function prescription() { return $this->belongsTo(Prescription::class); }
    public function medicine() { return $this->belongsTo(Medicine::class); }
}
