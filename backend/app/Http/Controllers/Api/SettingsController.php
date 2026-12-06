<?php

namespace App\Http\Controllers\Api;

use App\Models\{ApiToken, AuditLog, Department, Role, Setting, User};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class SettingsController extends ApiController
{
    // ---------- Key/value settings (hospital profile, notification & display preferences …) ----------
    public function show()
    {
        return ['settings' => (object) Setting::allValues()];
    }

    public function update(Request $request)
    {
        $data = $request->validate(['settings' => 'required|array|max:300']);
        foreach ($data['settings'] as $key => $value) {
            if (!preg_match('/^[a-z0-9_.\-]{1,100}$/', (string) $key)) continue;
            if (!is_scalar($value) && !is_null($value) && !is_array($value)) continue;
            if (strlen(json_encode($value)) > 20000) continue;
            Setting::put($key, $value);
        }
        AuditLog::record('Updated system settings', 'accent');
        return ['settings' => (object) Setting::allValues()];
    }

    // ---------- Departments ----------
    public function departments()
    {
        return Department::orderBy('name')->get()->map->view();
    }

    public function storeDepartment(Request $request)
    {
        $d = Department::create($request->validate([
            'name' => 'required|string|max:80|unique:departments,name', 'head_name' => 'nullable|string|max:120',
            'bed_capacity' => 'nullable|integer|min:0|max:2000', 'status' => 'nullable|in:Active,Maintenance,Inactive',
        ]));
        AuditLog::record("Created department {$d->name}", 'green');
        return $this->created($d->view());
    }

    public function updateDepartment(Request $request, Department $department)
    {
        $department->update($request->validate([
            'name' => 'sometimes|required|string|max:80|unique:departments,name,' . $department->id,
            'head_name' => 'nullable|string|max:120', 'bed_capacity' => 'nullable|integer|min:0|max:2000',
            'status' => 'nullable|in:Active,Maintenance,Inactive',
        ]));
        AuditLog::record("Updated department {$department->name}", 'accent');
        return $department->view();
    }

    public function destroyDepartment(Department $department)
    {
        if ($department->wards()->exists()) {
            return $this->fail('Move or delete this department\'s wards first.', 422);
        }
        AuditLog::record("Deleted department {$department->name}", 'red');
        $department->delete();
        return $this->deleted();
    }

    // ---------- Roles & permissions ----------
    private function roleView(Role $r): array
    {
        $p = $r->permissions;
        return [
            'pk' => $r->id, 'role' => $r->name, 'slug' => $r->slug, 'users' => $r->users()->count(), 'cls' => $r->pill_class,
            'patients' => $p['patients'] ?? 'None', 'lab' => $p['laboratory'] ?? 'None', 'pharma' => $p['pharmacy'] ?? 'None',
            'billing' => $p['billing'] ?? 'None', 'reports' => $p['reports'] ?? 'None', 'settings' => $p['settings'] ?? 'None',
            'permissions' => $p,
        ];
    }

    public function roles()
    {
        return [
            'roles' => Role::orderBy('id')->get()->map(fn ($r) => $this->roleView($r)),
            'levels' => array_keys(config('hms.levels')), 'modules' => config('hms.modules'),
        ];
    }

    private function permRules(): array
    {
        $levels = implode(',', array_keys(config('hms.levels')));
        $rules = ['permissions' => 'required|array'];
        foreach (config('hms.modules') as $m) $rules["permissions.$m"] = "required|in:$levels";
        return $rules;
    }

    public function storeRole(Request $request)
    {
        $data = $request->validate(['name' => 'required|string|max:60|unique:roles,name', 'pill_class' => 'nullable|string|max:20'] + $this->permRules());
        $r = Role::create(['name' => $data['name'], 'slug' => Str::slug($data['name']), 'pill_class' => $data['pill_class'] ?? 'pill-gray', 'permissions' => $data['permissions']]);
        AuditLog::record("Created role {$r->name}", 'green');
        return $this->created($this->roleView($r));
    }

    public function updateRole(Request $request, Role $role)
    {
        if ($role->slug === 'super-admin') {
            return $this->fail('The Super Admin role cannot be changed.', 422);
        }
        $data = $request->validate($this->permRules());
        $role->update(['permissions' => $data['permissions']]);
        AuditLog::record("Updated permissions for role {$role->name}", 'amber');
        return $this->roleView($role);
    }

    public function destroyRole(Role $role)
    {
        if ($role->slug === 'super-admin' || $role->users()->exists()) {
            return $this->fail('This role is protected or still has users assigned.', 422);
        }
        AuditLog::record("Deleted role {$role->name}", 'red');
        $role->delete();
        return $this->deleted();
    }

    // ---------- Users ----------
    public function users()
    {
        return User::with(['role', 'department'])->orderBy('name')->get()->map->view();
    }

    private function lastSuperAdmin(User $user): bool
    {
        $sa = Role::where('slug', 'super-admin')->value('id');
        return $user->role_id == $sa && User::where('role_id', $sa)->where('status', 'Active')->count() <= 1;
    }

    public function storeUser(Request $request)
    {
        $data = $request->validate([
            'name' => 'required|string|max:120', 'email' => 'required|email|unique:users,email',
            'role_id' => 'required|exists:roles,id', 'department_id' => 'nullable|exists:departments,id',
            'phone' => 'nullable|string|max:40', 'status' => 'nullable|in:Active,Inactive', 'password' => 'nullable|string|min:8',
        ]);
        $temp = $data['password'] ?? Str::password(12, true, true, false);
        $user = User::create($data + ['status' => 'Active'] + ['password' => $temp]);
        $user->update(['password' => $temp]);
        AuditLog::record("Created user {$user->email}", 'green');
        return $this->created(['user' => $user->load(['role', 'department'])->view(), 'temporary_password' => empty($data['password']) ? $temp : null]);
    }

    public function updateUser(Request $request, User $user)
    {
        $data = $request->validate([
            'name' => 'sometimes|required|string|max:120', 'email' => 'sometimes|required|email|unique:users,email,' . $user->id,
            'role_id' => 'sometimes|nullable|exists:roles,id', 'department_id' => 'nullable|exists:departments,id',
            'phone' => 'nullable|string|max:40', 'status' => 'sometimes|in:Active,Inactive,Pending',
        ]);
        $demoting = (isset($data['role_id']) && $data['role_id'] != $user->role_id) || (($data['status'] ?? 'Active') === 'Inactive');
        if ($demoting && $this->lastSuperAdmin($user)) {
            return $this->fail('You cannot demote or deactivate the last active Super Admin.', 422);
        }
        if (($data['status'] ?? $user->status) === 'Active' && empty($data['role_id'] ?? $user->role_id)) {
            return $this->fail('Assign a role before activating this account.', 422, ['role_id' => ['Choose a role for this user.']]);
        }
        if (in_array($data['status'] ?? null, ['Inactive', 'Pending'], true)) $user->tokens()->delete();
        unset($data['password']);
        $user->update($data);
        AuditLog::record("Updated user {$user->email}", 'accent');
        return $user->load(['role', 'department'])->view();
    }

    public function destroyUser(Request $request, User $user)
    {
        if ($user->id === $request->user()->id) return $this->fail('You cannot delete your own account.', 422);
        if ($this->lastSuperAdmin($user)) return $this->fail('You cannot delete the last active Super Admin.', 422);
        AuditLog::record("Deleted user {$user->email}", 'red');
        $user->delete();
        return $this->deleted();
    }

    public function resetPassword(User $user)
    {
        $temp = Str::password(12, true, true, false);
        $user->update(['password' => $temp]);
        $user->tokens()->delete();
        AuditLog::record("Reset password for {$user->email}", 'amber');
        return ['temporary_password' => $temp];
    }

    // ---------- Audit log ----------
    public function audit(Request $request)
    {
        $q = AuditLog::orderByDesc('created_at')->orderByDesc('id');
        if ($s = trim((string) $request->query('q'))) $q->where(fn ($w) => $w->where('action', 'like', "%$s%")->orWhere('actor', 'like', "%$s%"));
        if ($l = $request->query('level')) $q->where('level', $l);
        return $q->limit(min((int) $request->query('limit', 200), 1000))->get()->map->view();
    }

    // ---------- Data export (JSON backup of operational tables) ----------
    public function export()
    {
        $tables = ['departments', 'doctors', 'doctor_schedules', 'patients', 'appointments', 'wards', 'beds', 'admissions',
            'lab_tests', 'lab_orders', 'lab_results', 'medicines', 'prescriptions', 'prescription_items', 'dispensings',
            'invoices', 'invoice_items', 'payments', 'insurance_claims', 'settings', 'audit_logs'];
        $dump = ['exported_at' => now()->toIso8601String(), 'app' => config('app.name')];
        foreach ($tables as $t) $dump[$t] = DB::table($t)->get();
        $dump['users'] = DB::table('users')->get(['id', 'name', 'email', 'role_id', 'department_id', 'status', 'last_login_at']);
        AuditLog::record('Exported a JSON backup of system data', 'amber');

        return response()->streamDownload(function () use ($dump) {
            echo json_encode($dump, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
        }, 'medicore-backup-' . now()->format('Ymd-His') . '.json', ['Content-Type' => 'application/json']);
    }
}
