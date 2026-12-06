<?php

namespace App\Exceptions;

use Illuminate\Foundation\Configuration\Exceptions;

use App\Helpers\ApiResponse;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Throwable;

/**
 * Turns every exception raised under /api into the standard JSON error envelope.
 */
class ApiExceptions
{
    public static function register(Exceptions $exceptions): void
    {
        $exceptions->shouldRenderJsonWhen(fn (Request $request, Throwable $e) => $request->is('api/*') || $request->expectsJson());

        $exceptions->render(function (Throwable $e, Request $request) {
            if (!$request->is('api/*') && !$request->expectsJson()) {
                return null;
            }

            if ($e instanceof ValidationException) {
                return ApiResponse::error('Please correct the highlighted fields.', 422, $e->errors());
            }
            if ($e instanceof AuthenticationException) {
                return ApiResponse::error('Unauthenticated.', 401);
            }
            if ($e instanceof ModelNotFoundException
                || ($e instanceof NotFoundHttpException && $e->getPrevious() instanceof ModelNotFoundException)) {
                return ApiResponse::error('That record could not be found.', 404);
            }
            if ($e instanceof HttpExceptionInterface) {
                $status = $e->getStatusCode();
                $message = match (true) {
                    $status === 404 => 'Endpoint not found.',
                    $status === 405 => 'Method not allowed for this endpoint.',
                    $status === 429 => 'Too many attempts. Please wait a moment and try again.',
                    $status === 403 => $e->getMessage() ?: 'Forbidden.',
                    default => $e->getMessage() ?: 'Request failed.',
                };

                return ApiResponse::error($message, $status);
            }

            report($e);

            return ApiResponse::error(config('app.debug') ? $e->getMessage() : 'Server error. Please try again.', 500);
        });
    }
}
