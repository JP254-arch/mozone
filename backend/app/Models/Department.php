<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Department extends Model
{
    protected $guarded = [];

    public function doctors() { return $this->hasMany(Doctor::class); }
    public function wards() { return $this->hasMany(Ward::class); }
    public function patients() { return $this->hasMany(Patient::class); }

    public function view(): array
    {
        $occupied = Bed::whereIn('ward_id', $this->wards()->pluck('id'))->where('status', 'occupied')->count();
        return [
            'id' => $this->id, 'name' => $this->name, 'head' => $this->head_name ?: '—',
            'beds' => (int) $this->bed_capacity, 'occ' => $occupied,
            'staff' => $this->doctors()->count(), 'status' => $this->status,
        ];
    }
}
