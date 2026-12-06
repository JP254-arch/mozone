<?php

namespace Database\Seeders;

use App\Models\{Department, Doctor, Patient};
use App\Helpers\Codes;
use Illuminate\Support\Carbon;

/**
 * Helpers for the demo seeders. The sample data was authored around "7 May 2026";
 * every date is shifted so that day becomes *today* when you seed (the dashboard always has "today" data).
 */
class Demo
{
    public static function data(string $name): array
    {
        return json_decode(file_get_contents(database_path("seeders/data/$name.json")), true);
    }

    public static function offset(): int
    {
        return (int) round((today()->timestamp - Carbon::parse('2026-05-07')->timestamp) / 86400);
    }

    /** '07 May 2026' | '07 May' | '07 May · 09:00' → shifted Carbon */
    public static function dt(string $s): Carbon
    {
        $s = trim(preg_replace('/\s+/', ' ', str_replace('·', ' ', $s)));
        if (!preg_match('/^(\d{1,2}) ([A-Za-z]{3})(?: (\d{4}))?(?: (\d{1,2}:\d{2}))?$/', $s, $m)) {
            return today();
        }
        $c = Carbon::createFromFormat('d M Y H:i', sprintf('%02d %s %d %s', $m[1], $m[2], ($m[3] ?? '') ?: 2026, $m[4] ?? '00:00'));
        return $c->addDays(self::offset());
    }

    public static function todayAt(string $hm): Carbon
    {
        return today()->setTimeFromTimeString($hm);
    }

    public static function monthYear(string $s): ?Carbon
    {
        try {
            return Carbon::createFromFormat('M Y d H:i', "$s 01 00:00")->addDays(self::offset());
        } catch (\Throwable $e) {
            return null;
        }
    }

    public static function money(string $s): float
    {
        return (float) str_replace([',', '€'], '', $s);
    }

    public static function dept(?string $name): ?Department
    {
        if (!$name) return null;
        $name = $name === 'Intensive Care' ? 'ICU' : ($name === 'General Med.' ? 'General Medicine' : $name);
        return Department::firstOrCreate(['name' => $name], ['status' => 'Active']);
    }

    public static function patient(string $name, ?string $code = null): Patient
    {
        if ($p = Patient::findByName($name)) return $p;
        $parts = preg_split('/\s+/', trim($name), 2);
        $age = 25 + (crc32($name) % 40);
        return Patient::create([
            'code' => $code ? (str_starts_with($code, '#') ? $code : '#' . $code) : Codes::next(Patient::class, '#P-', 10001),
            'first_name' => $parts[0], 'last_name' => $parts[1] ?? '', 'dob' => today()->subYears($age)->subDays(40),
            'gender' => in_array($parts[0], ['Chen', 'Tom', 'James', 'Kwame', 'Omar']) ? 'Male' : 'Female',
            'status' => 'Outpatient', 'registered_on' => today(), 'phone' => '+31 6 ' . random_int(1000, 9999) . ' ' . random_int(1000, 9999),
        ]);
    }

    public static function doctor(?string $short): ?Doctor
    {
        return Doctor::findByShort($short);
    }
}
