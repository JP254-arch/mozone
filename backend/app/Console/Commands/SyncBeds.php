<?php

namespace App\Console\Commands;

use App\Models\{Admission, Bed};
use Illuminate\Console\Command;

/**
 * Makes bed status agree with the real admissions:
 *   - a bed marked "occupied" with no open admission pointing at it  → set to "available"
 *   - a bed that holds an open admission but is not "occupied"        → set to "occupied"
 *
 * Run once after upgrading (the old seeder marked ~187 beds occupied with no patients in them):
 *   php artisan hms:sync-beds --dry-run     (only report)
 *   php artisan hms:sync-beds               (fix)
 */
class SyncBeds extends Command
{
    protected $signature = 'hms:sync-beds {--dry-run : Only report what would change}';
    protected $description = 'Make bed status match real admissions (occupied only when a patient is admitted there)';

    public function handle(): int
    {
        $dry = (bool) $this->option('dry-run');
        $open = Admission::whereNull('discharged_at')->get();
        $held = $open->pluck('bed_id')->filter()->map(fn($id) => (string) $id)->unique();

        $freed = 0;
        foreach (Bed::where('status', 'occupied')->get() as $bed) {
            if (!$held->contains((string) $bed->id)) {
                $freed++;
                if (!$dry)
                    $bed->update(['status' => 'available']);
            }
        }

        $taken = 0;
        foreach ($held as $id) {
            $bed = Bed::find($id);
            if ($bed && $bed->status !== 'occupied') {
                $taken++;
                if (!$dry)
                    $bed->update(['status' => 'occupied']);
            }
        }

        $noBed = $open->filter(fn($a) => !$a->bed_id)->count();

        $this->info(($dry ? '[dry run] ' : '') . "Beds freed (occupied but no patient): {$freed}");
        $this->info(($dry ? '[dry run] ' : '') . "Beds marked occupied (patient admitted there): {$taken}");
        if ($noBed)
            $this->warn("{$noBed} open admission(s) have no bed assigned — transfer them to a bed from the Wards page.");

        return self::SUCCESS;
    }
}
