<?php

namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;

class User extends Authenticatable
{
    protected $guarded = [];
    protected $hidden = ['password', 'remember_token'];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'last_login_at' => 'datetime',
            'password' => 'hashed',
        ];
    }

    public function role() { return $this->belongsTo(Role::class); }
    public function department() { return $this->belongsTo(Department::class); }
    public function tokens() { return $this->hasMany(ApiToken::class); }

    public function hasCapability($module, $capability): bool
    {
        return (bool) $this->role?->can($module, $capability);
    }

    /** Payload returned to the frontend after login / on /me. */
    public function profile(): array
    {
        return [
            'id' => $this->id, 'name' => $this->name, 'email' => $this->email, 'phone' => $this->phone,
            'status' => $this->status,
            'role' => $this->role?->name, 'role_slug' => $this->role?->slug,
            'department' => $this->department?->name,
            'permissions' => $this->role?->permissions ?? [],
            'capabilities' => collect($this->role?->permissions ?? [])
                ->map(fn ($lvl) => config('hms.levels')[$lvl] ?? [])->all(),
        ];
    }

    public function view(): array
    {
        return [
            'id' => $this->id, 'name' => $this->name, 'email' => $this->email,
            'role' => $this->role?->name ?? '—', 'role_id' => $this->role_id,
            'dept' => $this->department?->name ?? '—', 'department_id' => $this->department_id,
            'requested_role' => $this->requested_role,
            'last' => $this->last_login_at ? $this->last_login_at->format('d M · H:i') : 'Never',
            'status' => $this->status,
        ];
    }
}
