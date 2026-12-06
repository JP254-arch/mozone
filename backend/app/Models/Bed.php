<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

class Bed extends Model
{
    protected $guarded = [];

    public function ward() { return $this->belongsTo(Ward::class); }
}
