<?php

use Illuminate\Support\Facades\Route;

Route::get('/', fn () => response()->json([
    'app' => config('app.name'),
    'message' => 'MediCore HMS API is running. The web interface is the separate frontend/ folder; the API lives under /api.',
    'health' => url('/api/ping'),
]));
