<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Wraps every JSON response in the standard envelope (see App\Helpers\ApiResponse), so controllers can simply
 * return arrays / collections and still produce { success, message, data }. Downloads and 204s pass through.
 */
class ApiEnvelope
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        if (!$response instanceof JsonResponse) {
            return $response;
        }

        $payload = $response->getData(true);
        if (is_array($payload) && array_key_exists('success', $payload)) {
            return $response; // already enveloped
        }

        $status = $response->getStatusCode();
        if ($status >= 200 && $status < 300) {
            return $response->setData(['success' => true, 'message' => null, 'data' => $payload]);
        }

        // error bodies produced by middleware / controllers: { message, errors? }
        $body = ['success' => false, 'message' => is_array($payload) ? ($payload['message'] ?? 'Request failed.') : 'Request failed.'];
        if (is_array($payload) && !empty($payload['errors'])) {
            $body['errors'] = $payload['errors'];
        }

        return $response->setData($body);
    }
}
