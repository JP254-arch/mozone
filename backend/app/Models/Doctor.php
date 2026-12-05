<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

class Doctor extends Model
{
    protected $guarded = [];
    protected $casts = ['slots' => 'array', 'rating' => 'float'];

    public function department() { return $this->belongsTo(Department::class); }
    public function schedules() { return $this->hasMany(DoctorSchedule::class); }
    public function appointments() { return $this->hasMany(Appointment::class); }
    public function admissions() { return $this->hasMany(Admission::class); }

    /** "Dr. Kweku Mensah" => "Dr. Mensah" */
    public function short(): string
    {
        $parts = preg_split('/\s+/', trim($this->name));
        return count($parts) > 1 ? $parts[0] . ' ' . end($parts) : $this->name;
    }

    public static function findByShort(?string $short): ?self
    {
        if (!$short) return null;
        $last = trim(substr(strrchr(' ' . $short, ' '), 1));
        return static::where('name', 'like', '%' . $last)->first();
    }

    public function patientsToday(): int
    {
        return $this->appointments()->whereDate('scheduled_at', today())->whereNotIn('status', ['Cancelled'])->count()
            + $this->admissions()->whereNull('discharged_at')->count();
    }

    public function view(): array
    {
        return [
            'pk' => $this->id, 'id' => $this->code, 'name' => $this->name, 'role' => $this->role ?? '—',
            'dept' => $this->department?->name ?? '—', 'department_id' => $this->department_id,
            'shift' => $this->shift, 'patients' => $this->patientsToday(), 'phone' => $this->phone ?? '—',
            'email' => $this->email, 'status' => $this->status, 'rating' => (float) $this->rating,
            'exp' => $this->experience_years . ' yrs', 'experience_years' => $this->experience_years,
            'short' => $this->short(),
        ];
    }
}
