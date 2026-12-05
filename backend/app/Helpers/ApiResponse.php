<?php

namespace App\Helpers;

use Illuminate\Http\JsonResponse;

/**
 * The one place that decides what every API response looks like:
 *
 *   success → { "success": true,  "message": "…"|null, "data": <payload> }
 *   failure → { "success": false, "message": "…",      "errors": { field: ["…"] } }
 */
class ApiResponse
{
    public static function success($data = null, ?string $message = null, int $status = 200): JsonResponse
    {
        return response()->json(['success' => true, 'message' => $message, 'data' => $data], $status);
    }

    public static function error(string $message, int $status = 422, array $errors = []): JsonResponse
    {
        $body = ['success' => false, 'message' => $message];
        if ($errors) {
            $body['errors'] = $errors;
        }

        return response()->json($body, $status);
    }
}
