<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

class ApiToken extends Model
{
    protected $guarded = [];
    protected $casts = ['last_used_at' => 'datetime', 'expires_at' => 'datetime'];

    public function user() { return $this->belongsTo(User::class); }
}
