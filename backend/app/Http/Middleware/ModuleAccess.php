<?php

namespace App\Http\Middleware;

use App\Helpers\ApiResponse;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Role-based access control.
 *
 *   ->middleware('access:patients')           needs "view"   on the patients module
 *   ->middleware('access:patients,create')    needs "create" on the patients module
 *
 * Capabilities: view · create · edit · delete · manage   (what a role level grants is defined in config/hms.php).
 */
class ModuleAccess
{
    public function handle(Request $request, Closure $next, string $module, string $capability = 'view'): Response
    {
        $user = $request->user();

        if (!$user || !$user->hasCapability($module, $capability)) {
            return ApiResponse::error("Your role does not allow you to {$capability} in the {$module} module.", 403);
        }

        return $next($request);
    }
}
