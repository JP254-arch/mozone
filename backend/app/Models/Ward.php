<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

class Ward extends Model
{
    protected $guarded = [];

    public function department()
    {
        return $this->belongsTo(Department::class);
    }
    public function beds()
    {
        return $this->hasMany(Bed::class);
    }
    public function admissions()
    {
        return $this->hasMany(Admission::class);
    }

    private static function blank(): array
    {
        return ['total' => 0, 'occupied' => 0, 'available' => 0, 'reserved' => 0, 'maint' => 0, 'critical' => 0, 'doctors' => []];
    }

    /**
     * Live bed census, calculated from the beds and the open admissions (MongoDB-safe, no SQL).
     *   total / occupied / available / reserved / maint  — straight from the bed status
     *   critical  — occupied beds whose open admission is marked Critical (a subset of occupied)
     *   doctors   — doctors currently attending admitted patients in that ward, with their patient count
     *
     * Returns ['wards' => [wardId => counts], 'totals' => counts for the whole hospital].
     */
    public static function census(): array
    {
        $open = Admission::whereNull('discharged_at')->with('doctor')->get();
        $byBed = $open->filter(fn($a) => $a->bed_id)->keyBy(fn($a) => (string) $a->bed_id);

        $tally = function (array &$c, $bed) use ($byBed) {
            $c['total']++;
            switch ($bed->status) {
                case 'occupied':
                    $c['occupied']++;
                    if ($byBed->get((string) $bed->id)?->status === 'Critical')
                        $c['critical']++;
                    break;
                case 'reserved':
                    $c['reserved']++;
                    break;
                case 'maintenance':
                    $c['maint']++;
                    break;
                default:
                    $c['available']++;
            }
        };

        $wards = [];
        $totals = self::blank();
        foreach (Bed::get(['ward_id', 'status']) as $bed) {
            $w = (string) $bed->ward_id;
            $wards[$w] ??= self::blank();
            $tally($wards[$w], $bed);
            $tally($totals, $bed);
        }

        foreach ($open->groupBy(fn($a) => (string) $a->ward_id) as $w => $list) {
            $wards[$w] ??= self::blank();
            $wards[$w]['doctors'] = $list->filter(fn($a) => $a->doctor)
                ->groupBy(fn($a) => (string) $a->doctor_id)
                ->map(fn($g) => ['id' => (string) $g->first()->doctor_id, 'name' => $g->first()->doctor->short(), 'patients' => $g->count()])
                ->values()->all();
        }

        return ['wards' => $wards, 'totals' => $totals];
    }

    /** Pass a census you already built to avoid recalculating it for every ward. */
    public function view(?array $census = null): array
    {
        $c = ($census ?? static::census())['wards'][(string) $this->id] ?? self::blank();
        return [
            'pk' => $this->id,
            'id' => $this->code,
            'name' => $this->name,
            'dept' => $this->department?->name ?? '—',
            'department_id' => $this->department_id,
            'total' => $c['total'],
            'occupied' => $c['occupied'],
            'available' => $c['available'],
            'reserved' => $c['reserved'],
            'maint' => $c['maint'],
            'critical' => $c['critical'],
            'occupancy' => $c['total'] ? (int) round($c['occupied'] / $c['total'] * 100) : 0,
            'doctors' => $c['doctors'],
            'nurse' => $this->nurse_in_charge ?? '—',
            'color' => $this->color,
        ];
    }
}
