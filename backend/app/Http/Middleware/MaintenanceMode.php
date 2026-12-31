<?php

namespace App\Http\Middleware;

use App\Helpers\Account;
use App\Models\Setting;
use Closure;
use Illuminate\Http\Request;

/**
 * When an administrator switches on maintenance mode (Settings → Advanced), everyone except administrators is
 * stopped with a clear message. Sign-in and sign-out still work so people can see the message and leave.
 */
class MaintenanceMode
{
    public function handle(Request $request, Closure $next)
    {
        if (Setting::get('system.maintenance', false) && !$request->is('api/auth/*')) {
            $u = $request->user();
            if (!$u || !Account::isAdmin($u)) {
                return response()->json([
                    'success' => false, 'maintenance' => true,
                    'message' => Setting::get('system.maintenance_message') ?: 'The system is under maintenance. Please try again shortly.',
                ], 503);
            }
        }
        return $next($request);
    }
}
