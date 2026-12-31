<?php

namespace App\Console\Commands;

use App\Services\NotificationEngine;
use Illuminate\Console\Command;

/**
 * Creates every person's new notifications and sends the emails for those who switched email on, even when nobody is signed in.
 * Schedule it in routes/console.php:
 *     Schedule::command('hms:notify')->everyFiveMinutes();
 * and make the server run the Laravel scheduler every minute (cron: php artisan schedule:run).
 * Without it, notifications are still created whenever a person has the system open.
 */
class NotifyUsers extends Command
{
    protected $signature = 'hms:notify';
    protected $description = 'Create and email everyone\'s new notifications';

    public function handle(): int
    {
        $n = NotificationEngine::syncAll();
        $this->info("Done. {$n} new notification" . ($n === 1 ? '' : 's') . ' created.');
        return self::SUCCESS;
    }
}
