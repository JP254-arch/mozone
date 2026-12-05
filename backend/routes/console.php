<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Daily bed-census snapshot that feeds the occupancy trend on the Reports page.
// Requires the Laravel scheduler:  * * * * * php /path/to/backend/artisan schedule:run
Schedule::command('hms:snapshot-occupancy')->dailyAt('23:55');
Schedule::command('hms:prune-tokens')->daily();
