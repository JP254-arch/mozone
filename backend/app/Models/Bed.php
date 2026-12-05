<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Bed extends Model
{
    protected $guarded = [];

    public function ward() { return $this->belongsTo(Ward::class); }
}
