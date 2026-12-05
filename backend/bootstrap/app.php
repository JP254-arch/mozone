<?php

use App\Exceptions\ApiExceptions;
use App\Http\Middleware\ApiAuth;
use App\Http\Middleware\ApiEnvelope;
use App\Http\Middleware\ForceJsonResponse;
use App\Http\Middleware\ModuleAccess;
use App\Http\Middleware\SecurityHeaders;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'api.auth' => ApiAuth::class,
            'access'   => ModuleAccess::class,
        ]);

        // Outermost → innermost: force JSON, security headers … response envelope wraps everything on the way out.
        $middleware->api(prepend: [ForceJsonResponse::class, SecurityHeaders::class], append: [ApiEnvelope::class]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        ApiExceptions::register($exceptions);
    })->create();
