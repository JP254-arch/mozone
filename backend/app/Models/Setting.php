<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

/**
 * Key/value store. Keys in use:
 *   hospital.*        hospital profile (administrators edit it)
 *   system.*          system switches (administrators only)
 *   user.<id>.*       one account's preferences, profile extras and picture — never returned to anyone else
 */
class Setting extends Model
{
    protected $guarded = [];

    public static function get(string $key, $default = null)
    {
        $s = static::where('key', $key)->first();
        if (! $s) {
            return $default;
        }
        $v = json_decode($s->value, true);

        return $v === null ? $default : $v;
    }

    public static function put(string $key, $value): void
    {
        static::updateOrCreate(['key' => $key], ['value' => json_encode($value)]);
    }

    public static function forget(string $key): void
    {
        static::where('key', $key)->delete();
    }

    /** Hospital values, plus the system switches when $withSystem is true. Per-account keys are never included. */
    public static function publicValues(bool $withSystem): array
    {
        return static::all()
            ->filter(fn ($s) => str_starts_with($s->key, 'hospital.') || ($withSystem && str_starts_with($s->key, 'system.')))
            ->mapWithKeys(fn ($s) => [$s->key => json_decode($s->value, true)])->all();
    }

    /** Kept for older callers; contains everything, so do not send it to a browser. */
    public static function allValues(): array
    {
        return static::all()->mapWithKeys(fn ($s) => [$s->key => json_decode($s->value, true)])->all();
    }
}
