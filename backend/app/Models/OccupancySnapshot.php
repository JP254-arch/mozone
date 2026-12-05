<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class OccupancySnapshot extends Model
{
    protected $guarded = [];
    protected $casts = ['snapshot_date' => 'date'];
}
