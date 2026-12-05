<?php

namespace App\Http\Middleware;

use App\Helpers\ApiResponse;
use App\Models\ApiToken;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

/**
 * Bearer-token authentication. Tokens are random 64-char strings; only their SHA-256 hash is stored.
 */
class ApiAuth
{
    public function handle(Request $request, Closure $next): Response
    {
        $plain = $request->bearerToken();
        if (!$plain) {
            return ApiResponse::error('Unauthenticated.', 401);
        }

        $token = ApiToken::with('user.role')->where('token', hash('sha256', $plain))->first();
        if (!$token || !$token->user || $token->user->status !== 'Active'
            || ($token->expires_at && $token->expires_at->isPast())) {
            return ApiResponse::error('Session expired. Please sign in again.', 401);
        }

        if (!$token->last_used_at || $token->last_used_at->diffInMinutes(now()) >= 1) {
            $token->forceFill(['last_used_at' => now()])->save();
        }

        $request->setUserResolver(fn () => $token->user);
        Auth::setUser($token->user);
        $request->attributes->set('api_token', $token);

        return $next($request);
    }
}
