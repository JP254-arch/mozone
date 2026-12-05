<?php

namespace Database\Seeders;

use App\Models\{Department, Role, User};
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class CoreSeeder extends Seeder
{
    public function run(): void
    {
        foreach (Demo::data('depts') as $d) {
            Department::updateOrCreate(['name' => $d['name']], [
                'head_name' => $d['head'], 'bed_capacity' => $d['beds'], 'status' => $d['status'],
            ]);
        }

        // Modules that the Settings table does not list get sensible defaults per role.
        $extra = [
            'Super Admin'   => ['dashboard' => 'Full', 'appointments' => 'Full', 'doctors' => 'Full', 'wards' => 'Full'],
            'Doctor'        => ['dashboard' => 'View', 'appointments' => 'Full', 'doctors' => 'View', 'wards' => 'View+Edit'],
            'Nurse'         => ['dashboard' => 'View', 'appointments' => 'View+Edit', 'doctors' => 'View', 'wards' => 'View+Edit'],
            'Receptionist'  => ['dashboard' => 'View', 'appointments' => 'Full', 'doctors' => 'View', 'wards' => 'View'],
        ];
        foreach (Demo::data('roles') as $r) {
            $perm = [
                'patients' => $r['patients'], 'laboratory' => $r['lab'], 'pharmacy' => $r['pharma'],
                'billing' => $r['billing'], 'reports' => $r['reports'], 'settings' => $r['settings'],
            ] + ($extra[$r['role']] ?? ['dashboard' => 'View', 'appointments' => 'View', 'doctors' => 'View', 'wards' => 'View']);
            Role::updateOrCreate(['slug' => \Illuminate\Support\Str::slug($r['role'])], [
                'name' => $r['role'], 'pill_class' => $r['cls'], 'permissions' => $perm,
            ]);
        }

        $default = env('HMS_DEFAULT_PASSWORD', 'Password@123');
        foreach (Demo::data('users') as $u) {
            $isAdmin = $u['role'] === 'Super Admin';
            User::updateOrCreate(['email' => $u['email']], [
                'name' => $u['name'], 'password' => Hash::make($isAdmin ? env('HMS_ADMIN_PASSWORD', 'Admin@12345') : $default),
                'role_id' => Role::where('name', $u['role'])->value('id'),
                'department_id' => Demo::dept($u['dept'])?->id,
                'status' => $u['status'], 'last_login_at' => Demo::dt($u['last']), 'email_verified_at' => now(),
            ]);
        }
    }
}
