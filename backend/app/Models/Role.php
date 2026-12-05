<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Role extends Model
{
    protected $guarded = [];
    protected $casts = ['permissions' => 'array'];

    public function users() { return $this->hasMany(User::class); }

    /** Capabilities (view/create/edit/delete) this role has on a module. */
    public function can(string $module, string $capability): bool
    {
        $level = $this->permissions[$module] ?? 'None';
        return in_array($capability, config('hms.levels')[$level] ?? [], true);
    }

    public function level(string $module): string
    {
        return $this->permissions[$module] ?? 'None';
    }
}
