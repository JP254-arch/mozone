<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Ward extends Model
{
    protected $guarded = [];

    public function department() { return $this->belongsTo(Department::class); }
    public function beds() { return $this->hasMany(Bed::class); }
    public function admissions() { return $this->hasMany(Admission::class); }

    public function view(): array
    {
        $c = $this->beds()->selectRaw('status, count(*) as n')->groupBy('status')->pluck('n', 'status');
        return [
            'pk' => $this->id, 'id' => $this->code, 'name' => $this->name,
            'dept' => $this->department?->name ?? '—', 'department_id' => $this->department_id,
            'total' => (int) $c->sum(), 'occupied' => (int) ($c['occupied'] ?? 0),
            'reserved' => (int) ($c['reserved'] ?? 0), 'maint' => (int) ($c['maintenance'] ?? 0),
            'nurse' => $this->nurse_in_charge ?? '—', 'color' => $this->color,
        ];
    }
}
