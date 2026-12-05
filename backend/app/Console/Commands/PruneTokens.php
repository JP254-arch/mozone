<?php

namespace App\Console\Commands;

use App\Models\ApiToken;
use Illuminate\Console\Command;

class PruneTokens extends Command
{
    protected $signature = 'hms:prune-tokens';
    protected $description = 'Delete expired API tokens';

    public function handle(): int
    {
        $n = ApiToken::where('expires_at', '<', now())->delete();
        $this->info("Removed {$n} expired token(s).");
        return self::SUCCESS;
    }
}
