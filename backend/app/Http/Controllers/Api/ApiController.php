<?php

namespace App\Http\Controllers\Api;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;


/**
 * Base class for every API controller: consistent responses in one place.
 */
abstract class ApiController extends Controller
{
    protected function ok($data = null, ?string $message = null): JsonResponse
    {
        return ApiResponse::success($data, $message);
    }

    protected function created($data = null, ?string $message = null): JsonResponse
    {
        return ApiResponse::success($data, $message ?? 'Created successfully.', 201);
    }

    protected function deleted(): Response
    {
        return response()->noContent();
    }

    protected function fail(string $message, int $status = 422, array $errors = []): JsonResponse
    {
        return ApiResponse::error($message, $status, $errors);
    }

    /** ?limit= query value, clamped to a sane range. */
    protected function limit(Request $request, int $default = 300, int $max = 1000): int
    {
        return max(1, min((int) $request->query('limit', $default), $max));
    }
}
