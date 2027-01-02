<?php

namespace App\Http\Controllers\Api;

use App\Helpers\Account;
use App\Models\Admission;
use App\Models\Appointment;
use App\Models\AuditLog;
use App\Models\Bed;
use App\Models\Department;
use App\Models\Dispensing;
use App\Models\Doctor;
use App\Models\DoctorSchedule;
use App\Models\InsuranceClaim;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\LabCategory;
use App\Models\LabOrder;
use App\Models\LabResult;
use App\Models\LabTest;
use App\Models\LeaveRequest;
use App\Models\Medicine;
use App\Models\MedicineCategory;
use App\Models\OccupancySnapshot;
use App\Models\Patient;
use App\Models\Payment;
use App\Models\Prescription;
use App\Models\PrescriptionItem;
use App\Models\Report;
use App\Models\Role;
use App\Models\Setting;
use App\Models\User;
use App\Models\UserNotification;
use App\Models\Ward;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Hospital-wide settings. Who may do what is decided by Account::access() and checked here on EVERY request:
 *   hospital profile ........ view: Settings "view" · change: administrators
 *   departments ............. Settings view / create / edit / delete
 *   roles ................... view: Settings "view" · change: Settings "manage"
 *   users ................... Settings "manage"
 *   audit, backup, integrations, advanced, danger zone ... administrators only
 * (A person's own profile, appearance and notifications are in AccountController.)
 */
class SettingsController extends ApiController
{
    private const OPERATIONAL = [Admission::class, Appointment::class, Dispensing::class, InsuranceClaim::class, InvoiceItem::class, Invoice::class, LabResult::class, LabOrder::class,
        LeaveRequest::class, OccupancySnapshot::class, Payment::class, PrescriptionItem::class, Prescription::class, Report::class, UserNotification::class, Patient::class];

    private const CATALOGUE = [DoctorSchedule::class, Doctor::class, Bed::class, Ward::class, Medicine::class, MedicineCategory::class, LabTest::class, LabCategory::class];

    private function deny(Request $r, string $panel, string $cap)
    {
        return empty(Account::access($r->user())[$panel][$cap]) ? $this->fail('You do not have permission to do this.', 403) : null;
    }

    private function adminOnly(Request $r)
    {
        return Account::isAdmin($r->user()) ? null : $this->fail('Only administrators can do this.', 403);
    }

    private function activeStaff(): Collection
    {
        return Doctor::get()->filter(fn ($d) => $d->isActive());
    }

    // ====================================================================== hospital profile

    public function stats(Request $request)
    {
        if ($d = $this->deny($request, 'hospital', 'view')) {
            return $d;
        }
        $users = User::get(['status', 'role_id']);
        $census = Ward::census()['totals'];

        return [
            'departments' => Department::count(), 'wards' => Ward::count(), 'beds' => $census['total'], 'occupied' => $census['occupied'],
            'staff' => $this->activeStaff()->count(), 'patients' => Patient::count(), 'roles' => Role::count(),
            'users' => $users->count(), 'users_active' => $users->where('status', 'Active')->count(), 'users_pending' => $users->where('status', 'Pending')->count(),
        ];
    }

    public function show(Request $request)
    {
        if ($d = $this->deny($request, 'hospital', 'view')) {
            return $d;
        }
        $admin = Account::isAdmin($request->user());

        return ['settings' => (object) Setting::publicValues($admin), 'hospital' => Account::hospital()];
    }

    private function auditSettings(array $data): string
    {
        if (isset($data['system']['maintenance'])) {
            return 'Turned maintenance mode '.($data['system']['maintenance'] ? 'ON' : 'off');
        }

        return isset($data['hospital']) ? 'Updated the hospital profile' : 'Updated system settings';
    }

    /** { hospital: {name, phone, ...}, system: {maintenance, allow_registration, token_days, ...} } — administrators only. */
    public function update(Request $request)
    {
        if ($d = $this->adminOnly($request)) {
            return $d;
        }
        $data = $request->validate([
            'hospital' => 'sometimes|array', 'hospital.name' => 'sometimes|required|string|max:120', 'hospital.registration' => 'sometimes|nullable|string|max:60',
            'hospital.phone' => 'sometimes|nullable|string|max:40', 'hospital.emergency' => 'sometimes|nullable|string|max:40', 'hospital.email' => 'sometimes|nullable|email|max:120',
            'hospital.website' => 'sometimes|nullable|url|max:160', 'hospital.address' => 'sometimes|nullable|string|max:255', 'hospital.founded' => 'sometimes|nullable|integer|between:1800,2100',
            'hospital.accreditation' => 'sometimes|nullable|string|max:120', 'hospital.mission' => 'sometimes|nullable|string|max:600',
            'system' => 'sometimes|array', 'system.maintenance' => 'sometimes|boolean', 'system.maintenance_message' => 'sometimes|nullable|string|max:200',
            'system.allow_registration' => 'sometimes|boolean', 'system.token_days' => 'sometimes|integer|between:1,90',
        ]);
        foreach (['hospital', 'system'] as $g) {
            foreach ($data[$g] ?? [] as $k => $v) {
                Setting::put("$g.$k", $v);
            }
        }
        AuditLog::record($this->auditSettings($data), 'amber');

        return $this->show($request);
    }

    public function setLogo(Request $request)
    {
        if ($d = $this->adminOnly($request)) {
            return $d;
        }
        $img = (string) $request->validate(['image' => 'required|string'])['image'];
        $raw = preg_match('#^data:image/(jpeg|png|webp);base64,#', $img) ? base64_decode(substr($img, strpos($img, ',') + 1), true) : false;
        if ($raw === false || strlen($raw) > 150000 || @getimagesizefromstring($raw) === false) {
            throw ValidationException::withMessages(['image' => 'Use a JPG, PNG or WebP logo under 150 KB.']);
        }
        Setting::put('hospital.logo', $img);
        AuditLog::record('Changed the hospital logo', 'amber');

        return ['hospital' => Account::hospital()];
    }

    public function removeLogo(Request $request)
    {
        if ($d = $this->adminOnly($request)) {
            return $d;
        }
        Setting::forget('hospital.logo');

        return ['hospital' => Account::hospital()];
    }

    // ====================================================================== departments

    private function deptView(Department $d, array $census, Collection $wards, Collection $staff): array
    {
        $mine = $wards->filter(fn ($w) => (string) $w->department_id === (string) $d->id);
        $beds = $occ = 0;
        foreach ($mine as $w) {
            $c = $census['wards'][(string) $w->id] ?? null;
            $beds += $c['total'] ?? 0;
            $occ += $c['occupied'] ?? 0;
        }
        $head = $d->head_id ? $staff->get((string) $d->head_id) : null;

        return [
            'pk' => $d->id, 'name' => $d->name, 'head_id' => $head ? (string) $head->id : null, 'head' => $head?->name ?? ($d->head_name ?: null),
            'planned_beds' => (int) $d->bed_capacity, 'beds' => $beds, 'occupied' => $occ, 'wards' => $mine->count(),
            'staff' => $staff->filter(fn ($s) => (string) $s->department_id === (string) $d->id)->count(),
            'patients' => Patient::where('department_id', $d->id)->count(), 'status' => $d->status ?: 'Active',
        ];
    }

    public function departments(Request $request)
    {
        if ($d = $this->deny($request, 'departments', 'view')) {
            return $d;
        }
        $census = Ward::census();
        $wards = Ward::get();
        $staff = $this->activeStaff()->keyBy(fn ($s) => (string) $s->id);
        $rows = Department::orderBy('name')->get()->map(fn ($x) => $this->deptView($x, $census, $wards, $staff));

        return [
            'rows' => $rows->values(),
            'stats' => ['departments' => $rows->count(), 'beds' => $rows->sum('beds'), 'occupied' => $rows->sum('occupied'), 'staff' => $staff->count(), 'inactive' => $rows->where('status', '!=', 'Active')->count()],
            'staff' => $staff->map(fn ($s) => ['id' => (string) $s->id, 'name' => $s->name, 'profession' => $s->profession])->sortBy('name')->values(),
        ];
    }

    private function deptRules(): array
    {
        return ['name' => 'required|string|max:80', 'head_id' => 'nullable|exists:doctors,id', 'bed_capacity' => 'nullable|integer|min:0|max:10000', 'status' => 'nullable|in:Active,Maintenance,Inactive'];
    }

    private function deptFields(array $data): array
    {
        $head = ! empty($data['head_id']) ? Doctor::find($data['head_id']) : null;

        return ['name' => $data['name'], 'head_id' => $head ? (string) $head->id : null, 'head_name' => $head?->name,
            'bed_capacity' => $data['bed_capacity'] ?? 0, 'status' => $data['status'] ?? 'Active'];
    }

    private function uniqueDept(string $name, ?Department $except = null): void
    {
        $dupe = Department::get()->first(fn ($d) => strtolower($d->name) === strtolower($name) && (! $except || (string) $d->id !== (string) $except->id));
        if ($dupe) {
            throw ValidationException::withMessages(['name' => 'A department with this name already exists.']);
        }
    }

    public function storeDepartment(Request $request)
    {
        if ($d = $this->deny($request, 'departments', 'create')) {
            return $d;
        }
        $data = $request->validate($this->deptRules());
        $this->uniqueDept($data['name']);
        $dep = Department::create($this->deptFields($data));
        AuditLog::record("Created department {$dep->name}", 'green');

        return $this->created($this->deptView($dep, Ward::census(), Ward::get(), $this->activeStaff()->keyBy(fn ($s) => (string) $s->id)));
    }

    public function updateDepartment(Request $request, Department $department)
    {
        if ($d = $this->deny($request, 'departments', 'edit')) {
            return $d;
        }
        $data = $request->validate($this->deptRules());
        $this->uniqueDept($data['name'], $department);
        $department->update($this->deptFields($data));
        AuditLog::record("Updated department {$department->name}", 'accent');

        return $this->deptView($department->fresh(), Ward::census(), Ward::get(), $this->activeStaff()->keyBy(fn ($s) => (string) $s->id));
    }

    public function destroyDepartment(Request $request, Department $department)
    {
        if ($d = $this->deny($request, 'departments', 'delete')) {
            return $d;
        }
        $uses = array_filter([
            'staff' => Doctor::where('department_id', $department->id)->count(), 'wards' => Ward::where('department_id', $department->id)->count(),
            'patients' => Patient::where('department_id', $department->id)->count(), 'user accounts' => User::where('department_id', $department->id)->count(),
        ]);
        if ($uses) {
            return $this->fail("{$department->name} still has ".collect($uses)->map(fn ($n, $k) => "$n $k")->implode(', ').'. Move them first.', 422);
        }
        AuditLog::record("Deleted department {$department->name}", 'red');
        $department->delete();

        return $this->deleted();
    }

    // ====================================================================== roles & permissions

    private function isAdminRole(?Role $r): bool
    {
        return $r && str_contains(strtolower($r->name.' '.$r->slug), 'admin');
    }

    private function roleView(Role $r, int $users): array
    {
        $perm = $r->permissions ?? [];

        return [
            'pk' => $r->id, 'name' => $r->name, 'slug' => $r->slug, 'pill' => $r->pill_class ?: 'pill-gray', 'users' => $users, 'protected' => $r->slug === 'super-admin',
            'admin' => $this->isAdminRole($r), 'permissions' => collect(config('hms.modules'))->mapWithKeys(fn ($m) => [$m => $perm[$m] ?? 'None'])->all(),
        ];
    }

    public function roles(Request $request)
    {
        if ($d = $this->deny($request, 'roles', 'view')) {
            return $d;
        }
        $counts = User::get(['role_id'])->countBy(fn ($u) => (string) $u->role_id);

        return [
            'roles' => Role::orderBy('id')->get()->map(fn ($r) => $this->roleView($r, (int) $counts->get((string) $r->id, 0)))->values(),
            'levels' => array_keys(config('hms.levels')), 'level_caps' => config('hms.levels'), 'modules' => config('hms.modules'),
        ];
    }

    private function permRules(): array
    {
        $levels = implode(',', array_keys(config('hms.levels')));
        $rules = ['permissions' => 'required|array'];
        foreach (config('hms.modules') as $m) {
            $rules["permissions.$m"] = "required|in:$levels";
        }

        return $rules;
    }

    public function storeRole(Request $request)
    {
        if ($d = $this->deny($request, 'roles', 'create')) {
            return $d;
        }
        $data = $request->validate(['name' => 'required|string|max:60|unique:roles,name', 'pill_class' => 'nullable|in:pill-red,pill-blue,pill-green,pill-amber,pill-teal,pill-gray'] + $this->permRules());
        if (! Account::isAdmin($request->user()) && str_contains(strtolower($data['name']), 'admin')) {
            return $this->fail('Only administrators can create an administrator role.', 403);
        }
        $r = Role::create(['name' => $data['name'], 'slug' => Str::slug($data['name']), 'pill_class' => $data['pill_class'] ?? 'pill-gray', 'permissions' => $data['permissions']]);
        AuditLog::record("Created role {$r->name}", 'green');

        return $this->created($this->roleView($r, 0));
    }

    public function updateRole(Request $request, Role $role)
    {
        if ($d = $this->deny($request, 'roles', 'edit')) {
            return $d;
        }
        if ($role->slug === 'super-admin') {
            return $this->fail('The Super Admin role cannot be changed.', 422);
        }
        $admin = Account::isAdmin($request->user());
        if (! $admin && ((string) $role->id === (string) $request->user()->role_id || $this->isAdminRole($role))) {
            return $this->fail('You cannot change your own role or an administrator role.', 403);
        }
        $data = $request->validate($this->permRules() + ['pill_class' => 'nullable|in:pill-red,pill-blue,pill-green,pill-amber,pill-teal,pill-gray']);
        $role->update(['permissions' => $data['permissions']] + (! empty($data['pill_class']) ? ['pill_class' => $data['pill_class']] : []));
        AuditLog::record("Updated permissions for role {$role->name}", 'amber');

        return $this->roleView($role->fresh(), User::where('role_id', $role->id)->count());
    }

    public function destroyRole(Request $request, Role $role)
    {
        if ($d = $this->deny($request, 'roles', 'delete')) {
            return $d;
        }
        if ($role->slug === 'super-admin' || $this->isAdminRole($role) && ! Account::isAdmin($request->user())) {
            return $this->fail('This role is protected.', 422);
        }
        if (User::where('role_id', $role->id)->exists()) {
            return $this->fail('This role still has users. Move them to another role first.', 422);
        }
        AuditLog::record("Deleted role {$role->name}", 'red');
        $role->delete();

        return $this->deleted();
    }

    // ====================================================================== system users

    private function userView(User $u, Collection $roles, Collection $depts): array
    {
        $role = $roles->get((string) $u->role_id);

        return [
            'pk' => $u->id, 'name' => $u->name, 'email' => $u->email, 'phone' => $u->phone, 'status' => $u->status,
            'role_id' => $u->role_id ? (string) $u->role_id : null, 'role' => $role?->name, 'admin' => $this->isAdminRole($role), 'requested_role' => $u->requested_role,
            'department_id' => $u->department_id ? (string) $u->department_id : null, 'department' => $depts->get((string) $u->department_id)?->name,
            'last_login' => $u->last_login_at ? Carbon::parse($u->last_login_at)->format('d M Y · H:i') : null, 'created' => $u->created_at?->format('d M Y'),
        ];
    }

    private function maps(): array
    {
        return [Role::get()->keyBy(fn ($r) => (string) $r->id), Department::get()->keyBy(fn ($d) => (string) $d->id)];
    }

    public function users(Request $request)
    {
        if ($d = $this->deny($request, 'users', 'view')) {
            return $d;
        }
        [$roles, $depts] = $this->maps();
        $rows = User::orderBy('name')->get();

        return [
            'rows' => $rows->map(fn ($u) => $this->userView($u, $roles, $depts))->values(),
            'stats' => ['total' => $rows->count(), 'active' => $rows->where('status', 'Active')->count(), 'pending' => $rows->where('status', 'Pending')->count(), 'inactive' => $rows->where('status', 'Inactive')->count()],
        ];
    }

    private function lastSuperAdmin(User $user): bool
    {
        $sa = Role::where('slug', 'super-admin')->value('id');

        return $sa && (string) $user->role_id === (string) $sa && User::where('role_id', $sa)->where('status', 'Active')->count() <= 1;
    }

    /** Only administrators may hand out, or touch, administrator accounts. */
    private function adminGuard(Request $r, ?string $roleId, ?User $target = null)
    {
        if (Account::isAdmin($r->user())) {
            return null;
        }
        if ($this->isAdminRole($roleId ? Role::find($roleId) : null) || ($target && $this->isAdminRole(Account::role($target)))) {
            return $this->fail('Only administrators can assign or change administrator accounts.', 403);
        }

        return null;
    }

    public function storeUser(Request $request)
    {
        if ($d = $this->deny($request, 'users', 'create')) {
            return $d;
        }
        $data = $request->validate([
            'name' => 'required|string|max:120', 'email' => 'required|email|unique:users,email', 'role_id' => 'required|exists:roles,id', 'department_id' => 'nullable|exists:departments,id',
            'phone' => 'nullable|string|max:40', 'status' => 'nullable|in:Active,Inactive', 'password' => 'nullable|string|min:8',
        ]);
        if ($g = $this->adminGuard($request, $data['role_id'])) {
            return $g;
        }
        $temp = $data['password'] ?? Str::password(12, true, true, false);
        $user = User::create(['name' => $data['name'], 'email' => $data['email'], 'role_id' => $data['role_id'], 'department_id' => $data['department_id'] ?? null,
            'phone' => $data['phone'] ?? null, 'status' => $data['status'] ?? 'Active', 'password' => $temp]);
        $user->update(['password' => $temp]);
        AuditLog::record("Created user {$user->email}", 'green');
        [$roles, $depts] = $this->maps();

        return $this->created(['user' => $this->userView($user, $roles, $depts), 'temporary_password' => empty($data['password']) ? $temp : null]);
    }

    public function updateUser(Request $request, User $user)
    {
        if ($d = $this->deny($request, 'users', 'edit')) {
            return $d;
        }
        $data = $request->validate([
            'name' => 'sometimes|required|string|max:120', 'email' => 'sometimes|required|email|unique:users,email,'.$user->id, 'role_id' => 'sometimes|nullable|exists:roles,id',
            'department_id' => 'nullable|exists:departments,id', 'phone' => 'nullable|string|max:40', 'status' => 'sometimes|in:Active,Inactive,Pending',
        ]);
        if ($g = $this->adminGuard($request, $data['role_id'] ?? null, $user)) {
            return $g;
        }
        if ($user->status === 'Pending' && ! Account::isAdmin($request->user()) && (($data['status'] ?? 'Pending') !== 'Pending' || ! empty($data['role_id']))) {
            return $this->fail('Only administrators can approve sign-up requests.', 403);
        }
        $demoting = (array_key_exists('role_id', $data) && (string) $data['role_id'] !== (string) $user->role_id) || (($data['status'] ?? 'Active') === 'Inactive');
        if ($demoting && $this->lastSuperAdmin($user)) {
            return $this->fail('You cannot demote or deactivate the last active Super Admin.', 422);
        }
        if ((string) $user->id === (string) $request->user()->id && (($data['status'] ?? 'Active') !== 'Active' || (array_key_exists('role_id', $data) && (string) $data['role_id'] !== (string) $user->role_id))) {
            return $this->fail('You cannot change your own role or deactivate your own account.', 422);
        }
        if (($data['status'] ?? $user->status) === 'Active' && empty($data['role_id'] ?? $user->role_id)) {
            return $this->fail('Assign a role before activating this account.', 422);
        }
        if (in_array($data['status'] ?? null, ['Inactive', 'Pending'], true)) {
            $user->tokens()->delete();
        }
        $user->update($data);
        AuditLog::record("Updated user {$user->email}", 'accent');
        [$roles, $depts] = $this->maps();

        return $this->userView($user->fresh(), $roles, $depts);
    }

    /** Approve a sign-up request: give the person a role and switch the account on. */
    /** A short email to the person (only when email is set up on the server). Sent after the page has answered. */
    private function mailUser(User $u, string $subject, string $body): void
    {
        if (! $u->email || in_array(config('mail.default'), ['log', 'array'], true)) {
            return;
        }
        app()->terminating(function () use ($u, $subject, $body) {
            try {
                Mail::raw($body, fn ($m) => $m->to($u->email)->subject($subject));
            } catch (\Throwable $e) {
                report($e);
            }
        });
    }

    /**
     * Approve a sign-up request. Administrators and Super Admins only.
     * If a staff record with the same email exists and is not linked yet, the new account is linked to it automatically.
     */
    public function approveUser(Request $request, User $user)
    {
        if ($d = $this->adminOnly($request)) {
            return $d;
        }
        if ($user->status !== 'Pending') {
            return $this->fail('This account is not waiting for approval.', 422);
        }
        $data = $request->validate(['role_id' => 'required|exists:roles,id', 'department_id' => 'nullable|exists:departments,id']);
        $staff = Doctor::get()->first(fn ($d) => $d->email && strtolower($d->email) === strtolower($user->email) && empty($d->user_id) && $d->isActive());
        $user->update([
            'role_id' => $data['role_id'], 'status' => 'Active',
            'department_id' => $data['department_id'] ?? ($user->department_id ?: ($staff ? (string) $staff->department_id : null)),
        ]);
        if ($staff) {
            $staff->update(['user_id' => (string) $user->id]);
        }
        AuditLog::record("Approved account {$user->email}".($staff ? " and linked it to staff record {$staff->code}" : ''), 'green');
        $this->mailUser($user, '['.Account::hospital()['name'].'] Your account was approved',
            "Hello {$user->name},\n\nYour account at ".Account::hospital()['name']." has been approved. You can now sign in with the email and password you registered with.\n");
        [$roles, $depts] = $this->maps();

        return $this->userView($user->fresh(), $roles, $depts) + ['linked_staff' => $staff?->name];
    }

    /** Decline a sign-up request. Administrators and Super Admins only. The account is switched off and the person is told. */
    public function rejectUser(Request $request, User $user)
    {
        if ($d = $this->adminOnly($request)) {
            return $d;
        }
        if ($user->status !== 'Pending') {
            return $this->fail('This account is not waiting for approval.', 422);
        }
        $data = $request->validate(['reason' => 'nullable|string|max:300']);
        $user->update(['status' => 'Inactive']);
        $user->tokens()->delete();
        AuditLog::record("Declined account request {$user->email}", 'amber');
        $this->mailUser($user, '['.Account::hospital()['name'].'] Your account request',
            "Hello {$user->name},\n\nYour account request at ".Account::hospital()['name'].' was not approved.'.(! empty($data['reason']) ? "\n\nReason: {$data['reason']}" : '')."\n\nPlease contact an administrator if you think this is a mistake.\n");
        [$roles, $depts] = $this->maps();

        return $this->userView($user->fresh(), $roles, $depts);
    }

    public function resetPassword(Request $request, User $user)
    {
        if ($d = $this->deny($request, 'users', 'edit')) {
            return $d;
        }
        if ($g = $this->adminGuard($request, null, $user)) {
            return $g;
        }
        $temp = Str::password(12, true, true, false);
        $user->update(['password' => $temp]);
        $user->tokens()->delete();
        AuditLog::record("Reset password for {$user->email}", 'amber');

        return ['temporary_password' => $temp];
    }

    public function destroyUser(Request $request, User $user)
    {
        if ($d = $this->deny($request, 'users', 'delete')) {
            return $d;
        }
        if ($g = $this->adminGuard($request, null, $user)) {
            return $g;
        }
        if ((string) $user->id === (string) $request->user()->id) {
            return $this->fail('You cannot delete your own account.', 422);
        }
        if ($this->lastSuperAdmin($user)) {
            return $this->fail('You cannot delete the last active Super Admin.', 422);
        }
        Doctor::where('user_id', (string) $user->id)->get()->each->update(['user_id' => null]);
        Setting::all()->filter(fn ($s) => str_starts_with($s->key, 'user.'.$user->id.'.'))->each->delete();
        UserNotification::where('user_id', (string) $user->id)->get()->each->delete();
        AuditLog::record("Deleted user {$user->email}", 'red');
        $user->delete();

        return $this->deleted();
    }

    // ====================================================================== audit log (administrators)

    /** ?q ?level ?from ?to ?page ?per_page */
    public function audit(Request $request)
    {
        if ($d = $this->adminOnly($request)) {
            return $d;
        }
        $request->validate(['page' => 'nullable|integer|min:1', 'per_page' => 'nullable|integer|min:5|max:1000', 'from' => 'nullable|date', 'to' => 'nullable|date']);
        $q = AuditLog::orderByDesc('created_at')->orderByDesc('id');
        if ($s = trim((string) $request->query('q'))) {
            $q->where(fn ($w) => $w->where('action', 'like', "%$s%")->orWhere('actor', 'like', "%$s%"));
        }
        if ($l = $request->query('level')) {
            $q->where('level', $l);
        }
        if ($f = $request->query('from')) {
            $q->where('created_at', '>=', Carbon::parse($f)->startOfDay());
        }
        if ($t = $request->query('to')) {
            $q->where('created_at', '<=', Carbon::parse($t)->endOfDay());
        }
        $page = (int) $request->query('page', 1);
        $per = (int) $request->query('per_page', 25);
        $total = (clone $q)->count();
        $rows = $q->skip(($page - 1) * $per)->take($per)->get()->map(fn ($a) => [
            'id' => $a->id, 'text' => $a->action, 'user' => $a->actor, 'level' => $a->level,
            'time' => $a->created_at?->format('d M Y · H:i'), 'at' => $a->created_at?->toIso8601String(),
        ]);
        $today = AuditLog::where('created_at', '>=', today());

        return [
            'rows' => $rows->values(), 'total' => $total, 'page' => $page, 'per_page' => $per, 'pages' => max(1, (int) ceil($total / $per)),
            'stats' => ['today' => (clone $today)->count(), 'sign_ins' => (clone $today)->where('action', 'Signed in')->count(), 'warnings' => (clone $today)->whereIn('level', ['amber', 'red'])->count(), 'total' => AuditLog::count()],
        ];
    }

    // ====================================================================== backup & data (administrators)

    public function backup(Request $request)
    {
        if ($d = $this->adminOnly($request)) {
            return $d;
        }
        $sets = ['Patients' => Patient::class, 'Appointments' => Appointment::class, 'Admissions' => Admission::class, 'Staff' => Doctor::class, 'Wards' => Ward::class, 'Beds' => Bed::class,
            'Lab orders' => LabOrder::class, 'Prescriptions' => Prescription::class, 'Medicines' => Medicine::class, 'Invoices' => Invoice::class, 'Payments' => Payment::class,
            'Insurance claims' => InsuranceClaim::class, 'Reports' => Report::class, 'User accounts' => User::class, 'Audit entries' => AuditLog::class];
        $counts = collect($sets)->map(fn ($m, $label) => ['label' => $label, 'count' => $m::count()])->values();
        $size = null;
        try {
            $s = DB::connection('mongodb')->getMongoDB()->command(['dbStats' => 1])->toArray()[0];
            $size = ['data' => (int) $s->dataSize, 'storage' => (int) $s->storageSize, 'collections' => (int) $s->collections, 'objects' => (int) $s->objects];
        } catch (\Throwable $e) { /* size is optional */
        }
        $last = AuditLog::where('action', 'like', 'Exported a JSON backup%')->orderByDesc('created_at')->limit(8)->get()->map(fn ($a) => ['when' => $a->created_at?->format('d M Y · H:i'), 'who' => $a->actor]);

        return ['counts' => $counts, 'total_records' => $counts->sum('count'), 'size' => $size, 'recent' => $last, 'database' => $this->dbName()];
    }

    private function dbName(): ?string
    {
        try {
            return DB::connection('mongodb')->getDatabaseName();
        } catch (\Throwable $e) {
            return null;
        }
    }

    /** A downloadable JSON copy of the hospital's records (no passwords, no personal preferences or pictures). */
    public function export(Request $request)
    {
        if ($d = $this->adminOnly($request)) {
            return $d;
        }
        $tables = ['departments', 'doctors', 'doctor_schedules', 'professions', 'leave_requests', 'patients', 'appointments', 'wards', 'beds', 'admissions', 'lab_categories', 'lab_tests', 'lab_orders', 'lab_results',
            'medicine_categories', 'medicines', 'prescriptions', 'prescription_items', 'dispensings', 'invoices', 'invoice_items', 'payments', 'insurance_claims', 'reports', 'roles', 'audit_logs'];
        $dump = ['exported_at' => now()->toIso8601String(), 'app' => config('app.name'), 'hospital' => Account::hospital()['name']];
        foreach ($tables as $t) {
            $dump[$t] = DB::table($t)->get();
        }
        $dump['settings'] = DB::table('settings')->get()->filter(fn ($s) => ! str_starts_with($s->key, 'user.'))->values();
        $dump['users'] = DB::table('users')->get(['name', 'email', 'phone', 'role_id', 'department_id', 'status', 'last_login_at']);
        AuditLog::record('Exported a JSON backup of system data', 'amber');

        return response()->streamDownload(function () use ($dump) {
            echo json_encode($dump, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
        }, 'medicore-backup-'.now()->format('Ymd-His').'.json', ['Content-Type' => 'application/json']);
    }

    // =============================== integrations (administrators)

    public function integrations(Request $request)
    {
        if ($d = $this->adminOnly($request)) {
            return $d;
        }
        $mailer = config('mail.default');
        $dbOk = true;
        try {
            DB::connection('mongodb')->getMongoClient()->selectDatabase('admin')->command(['ping' => 1]);
        } catch (\Throwable $e) {
            $dbOk = false;
        }

        return [
            'live' => [
                ['key' => 'email', 'name' => 'Email (SMTP)', 'icon' => 'mail', 'connected' => ! in_array($mailer, ['log', 'array'], true),
                    'detail' => in_array($mailer, ['log', 'array'], true) ? 'Not set up: emails are only written to the server log. Set MAIL_MAILER=smtp and the MAIL_* values in the server settings.'
                        : 'Sending through '.$mailer.' as '.config('mail.from.address').'.', 'test' => true],
                ['key' => 'database', 'name' => 'Database (MongoDB)', 'icon' => 'database', 'connected' => $dbOk, 'detail' => $dbOk ? 'Connected to database "'.$this->dbName().'".' : 'The database did not answer.', 'test' => false],
            ],
            'system' => ['app' => config('app.name'), 'environment' => config('app.env'), 'laravel' => app()->version(), 'php' => PHP_VERSION, 'timezone' => config('app.timezone'), 'url' => config('app.url')],
            'planned' => [
                ['name' => 'M-Pesa (Safaricom Daraja)', 'icon' => 'device-mobile', 'detail' => 'Receive patient payments by STK push and record them on the invoice automatically.'],
                ['name' => 'SMS reminders', 'icon' => 'message', 'detail' => 'Appointment reminders and critical alerts by text message.'],
                ['name' => 'SHA claims', 'icon' => 'shield', 'detail' => 'Submit insurance claims to the Social Health Authority electronically.'],
            ],
        ];
    }

    public function testEmail(Request $request)
    {
        if ($d = $this->adminOnly($request)) {
            return $d;
        }
        $u = $request->user();
        if (in_array(config('mail.default'), ['log', 'array'], true)) {
            return $this->fail('Email is not set up on the server yet (MAIL_MAILER is "'.config('mail.default').'").', 422);
        }
        try {
            Mail::raw('This is a test email from '.Account::hospital()['name'].'. Email is working.', fn ($m) => $m->to($u->email)->subject('Test email — '.Account::hospital()['name']));
        } catch (\Throwable $e) {
            return $this->fail('The email could not be sent: '.Str::limit($e->getMessage(), 160), 422);
        }
        AuditLog::record('Sent a test email', 'accent');

        return ['sent_to' => $u->email];
    }

    // ================ danger zone (administrators, password required)

    public function danger(Request $request)
    {
        if ($d = $this->adminOnly($request)) {
            return $d;
        }
        $data = $request->validate(['action' => 'required|in:clear_operational,wipe_all,reset_settings', 'password' => 'required|string', 'confirm' => 'required|string']);
        if (! Hash::check($data['password'], $request->user()->password)) {
            throw ValidationException::withMessages(['password' => 'That password is not correct.']);
        }
        $phrase = $data['action'] === 'reset_settings' ? 'RESET' : 'DELETE';
        if (strtoupper(trim($data['confirm'])) !== $phrase) {
            throw ValidationException::withMessages(['confirm' => "Type {$phrase} to confirm."]);
        }

        $cleared = [];
        if ($data['action'] === 'reset_settings') {
            Setting::all()->filter(fn ($s) => str_starts_with($s->key, 'hospital.') || str_starts_with($s->key, 'system.'))->each(function ($s) use (&$cleared) {
                $cleared[$s->key] = 1;
                $s->delete();
            });
            AuditLog::record('Reset hospital and system settings to defaults', 'red');

            return ['done' => true, 'message' => 'Hospital and system settings were reset.', 'cleared' => count($cleared)];
        }
        AuditLog::record($data['action'] === 'wipe_all' ? 'WIPED all hospital data (patients, records, staff, wards, stock)' : 'Cleared all patient and transaction data', 'red');
        $models = $data['action'] === 'wipe_all' ? array_merge(self::OPERATIONAL, self::CATALOGUE) : self::OPERATIONAL;
        foreach ($models as $m) {
            $n = $m::query()->count();
            if ($n) {
                $m::query()->delete();
                $cleared[class_basename($m)] = $n;
            }
        }
        if ($data['action'] === 'clear_operational') {
            Bed::query()->update(['status' => 'available']);
        }

        return ['done' => true, 'message' => 'The data was deleted.', 'cleared' => array_sum($cleared), 'detail' => $cleared];
    }
}
