<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

class OccupancySnapshot extends Model
{
    protected $guarded = [];
    protected $casts = ['snapshot_date' => 'date'];
}
