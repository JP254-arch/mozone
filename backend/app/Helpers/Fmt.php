<?php

namespace App\Helpers;

use Illuminate\Support\Carbon;

/**
 * Display formatting shared by every model presenter, so the API speaks one consistent dialect.
 */
class Fmt
{
    /** 2450 => "€2,450.00" */
    public static function money($value): string
    {
        return config('hms.currency', '€') . number_format((float) $value, 2);
    }

    /** any date => "07 May 2026" (or a custom format); "—" when empty */
    public static function date($date, string $format = 'd M Y'): string
    {
        return $date ? Carbon::parse($date)->format($format) : '—';
    }

    /** "Dr. Kweku Mensah" => "Dr. Mensah"  |  "Nurse Aisha Diallo" => "Nurse Diallo" */
    public static function shortName(?string $name): string
    {
        $parts = preg_split('/\s+/', trim((string) $name));

        return count($parts) > 1 ? $parts[0] . ' ' . end($parts) : (string) $name;
    }

    /** "Amira Khalil" => "AK" */
    public static function initials(?string $name): string
    {
        $words = preg_split('/\s+/', trim(preg_replace('/^(Dr\.|Nurse)\s*/i', '', (string) $name)), -1, PREG_SPLIT_NO_EMPTY);

        return strtoupper(implode('', array_map(fn ($w) => $w[0], array_slice($words, 0, 2))));
    }
}
