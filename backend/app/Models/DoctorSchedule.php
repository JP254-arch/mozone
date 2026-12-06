<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

class DoctorSchedule extends Model
{
    protected $guarded = [];

    public function doctor() { return $this->belongsTo(Doctor::class); }
}
