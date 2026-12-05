<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Setting extends Model
{
    protected $guarded = [];

    public static function allValues(): array
    {
        return static::all()->mapWithKeys(fn ($s) => [$s->key => json_decode($s->value, true)])->all();
    }

    public static function put(string $key, $value): void
    {
        static::updateOrCreate(['key' => $key], ['value' => json_encode($value)]);
    }
}
