<?php

namespace App\Console\Commands;

use App\Models\{Bed, OccupancySnapshot};
use Illuminate\Console\Command;

class SnapshotOccupancy extends Command
{
    protected $signature = 'hms:snapshot-occupancy';
    protected $description = 'Store today\'s bed occupancy for the Reports trend chart';

    public function handle(): int
    {
        $total = Bed::count();
        $occupied = Bed::where('status', 'occupied')->count();
        OccupancySnapshot::updateOrCreate(['snapshot_date' => today()], ['occupied' => $occupied, 'total' => $total]);
        $this->info("Snapshot saved: {$occupied}/{$total} beds occupied.");
        return self::SUCCESS;
    }
}
