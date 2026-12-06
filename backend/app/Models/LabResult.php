<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

class LabResult extends Model
{
    protected $guarded = [];
    protected $casts = ['critical' => 'boolean', 'result_rows' => 'array', 'reported_at' => 'datetime'];

    public function order() { return $this->belongsTo(LabOrder::class, 'lab_order_id'); }
}
