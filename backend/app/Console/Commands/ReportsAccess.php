<?php

namespace App\Console\Commands;

use App\Models\Role;
use Illuminate\Console\Command;

/**
 * Sets the Reports level for every role:
 *   administrators, and any role with "report" in its name (the reports officer)   Full         sees every report, every export and every saved report
 *   any other role that can open at least one clinical or finance module           View+Create  sees only the reports of the modules it can open, plus its own "My activity"
 *                                                                                              report, and can write and keep its own reports
 *   roles with no access to any of those modules                                   None
 *
 *   php artisan hms:reports-access            shows what would change
 *   php artisan hms:reports-access --apply    makes the change
 *
 * Which sections a person sees is decided by the modules their role can view (Settings → Roles):
 * Patients → Patients, Wards → Wards & beds, Appointments → Appointments, Billing → Finance, Laboratory → Laboratory, Pharmacy → Pharmacy.
 */
class ReportsAccess extends Command
{
    protected $signature = 'hms:reports-access {--apply : Save the changes (without this, only show them)}';
    protected $description = 'Give administrators and the reports officer full Reports access, and everyone else only their own area';

    private const MODULES = ['patients', 'wards', 'appointments', 'billing', 'laboratory', 'pharmacy'];

    private function levelFor(Role $role): string
    {
        $n = strtolower($role->name);
        if (str_contains($n, 'admin') || str_contains($n, 'report'))
            return 'Full';
        foreach (self::MODULES as $m) {
            if ($role->can($m, 'view'))
                return 'View+Create';
        }
        return 'None';
    }

    public function handle(): int
    {
        $apply = (bool) $this->option('apply');
        $rows = [];
        foreach (Role::orderBy('name')->get() as $role) {
            $perm = $role->permissions ?? [];
            $old = $perm['reports'] ?? 'None';
            $new = $this->levelFor($role);
            $rows[] = [$role->name, $old, $new, $old === $new ? '—' : ($apply ? 'changed' : 'would change')];
            if ($apply && $old !== $new) {
                $perm['reports'] = $new;
                $role->permissions = $perm;
                $role->save();
            }
        }
        $this->table(['Role', 'Reports now', 'Reports after', ''], $rows);
        $this->info($apply ? 'Done. The change applies the next time each person loads a page.' : 'Nothing was changed. Run again with --apply to save.');
        $this->line('Tip: to create the reports officer, add a role called "Reports Officer" in Settings → Roles, then run this command again.');
        return self::SUCCESS;
    }
}
