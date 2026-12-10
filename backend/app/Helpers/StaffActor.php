<?php

namespace App\Helpers;

use App\Models\{Department, Doctor, Role};
use Illuminate\Http\Request;

/**
 * Works out who is making a request for the leave workflow:
 *   staff  — the staff record linked to the login account (Doctor.user_id), or null
 *   admin  — the role has the "manage" capability on the doctors module (or is Super Admin)
 *   heads  — ids of the departments this person is the head of
 */
class StaffActor
{
    public static function resolve(Request $request): array
    {
        $user = $request->user();
        $staff = $user ? Doctor::where('user_id', (string) $user->id)->first() : null;
        $role = ($user && $user->role_id) ? Role::find($user->role_id) : null;
        $admin = (bool) ($role && ($role->can('doctors', 'manage') || $role->name === 'Super Admin'));
        $heads = $staff
            ? Department::where('head_id', (string) $staff->id)->get()->map(fn ($d) => (string) $d->id)->all()
            : [];

        return compact('user', 'staff', 'admin', 'heads');
    }
}
