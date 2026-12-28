<?php

namespace App\Console\Commands;

use App\Models\Role;
use Illuminate\Console\Command;

/**
 * Limits the Billing module to the people who should have it:
 *   administrators                       Full        (view, add, edit, delete, manage)
 *   finance / billing / accounts staff   Full
 *   receptionists                        View+Create (see invoices, create invoices, take payments — but no edits, status changes or deletes)
 *   every other role                     None        (the Billing page is hidden and the API refuses them)
 *
 *   php artisan hms:billing-access            shows what would change
 *   php artisan hms:billing-access --apply    makes the change
 *
 * You can still fine-tune any role afterwards in Settings → Roles.
 */
class BillingAccess extends Command
{
    protected $signature = 'hms:billing-access {--apply : Save the changes (without this, only show them)}';
    protected $description = 'Restrict the Billing module to administrators, finance staff and receptionists';

    private function levelFor(string $roleName): string
    {
        $n = strtolower($roleName);
        if (str_contains($n, 'admin')) return 'Full';
        foreach (['billing', 'finance', 'account', 'cashier'] as $word) {
            if (str_contains($n, $word)) return 'Full';
        }
        if (str_contains($n, 'reception')) return 'View+Create';
        return 'None';
    }

    public function handle(): int
    {
        $apply = (bool) $this->option('apply');
        $rows = [];
        foreach (Role::orderBy('name')->get() as $role) {
            $perm = $role->permissions ?? [];
            $old = $perm['billing'] ?? 'None';
            $new = $this->levelFor($role->name);
            $rows[] = [$role->name, $old, $new, $old === $new ? '—' : ($apply ? 'changed' : 'would change')];
            if ($apply && $old !== $new) {
                $perm['billing'] = $new;
                $role->permissions = $perm;
                $role->save();
            }
        }
        $this->table(['Role', 'Billing now', 'Billing after', ''], $rows);
        $this->info($apply ? 'Done. The change applies the next time each person loads a page.' : 'Nothing was changed. Run again with --apply to save.');
        return self::SUCCESS;
    }
}
