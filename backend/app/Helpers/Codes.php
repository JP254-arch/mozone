<?php

namespace App\Helpers;

/**
 * Human-readable sequential record codes: #P-10042, #A-2209, #INV-2026-0094 …
 */
class Codes
{
    /**
     * Next code for a model.   Codes::next(Patient::class, '#P-', 10001)  =>  '#P-10042'
     *
     * @param string $model   Eloquent model class
     * @param string $prefix  literal prefix stored at the start of the column
     * @param int    $start   first number to use when none exists yet
     * @param int    $pad     zero-pad width (0 = none)
     */
    public static function next(string $model, string $prefix, int $start = 1, int $pad = 0, string $column = 'code'): string
    {
        $max = $start - 1;
        foreach ($model::where($column, 'like', $prefix . '%')->orderByDesc('id')->limit(500)->pluck($column) as $code) {
            $n = (int) substr($code, strlen($prefix));
            if ($n > $max) {
                $max = $n;
            }
        }
        $n = $max + 1;

        return $prefix . ($pad ? str_pad((string) $n, $pad, '0', STR_PAD_LEFT) : (string) $n);
    }
}
