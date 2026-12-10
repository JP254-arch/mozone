<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

/**
 * A staff profession (Doctor, Nurse, Pharmacist, …).
 *   title            prefix put in front of the staff name ("Dr.", "Nurse") — empty for none
 *   prefix           letter used in the staff ID (#D-001, #N-004)
 *   treats_patients  true = can be chosen as the treating / prescribing / requesting doctor in the other modules
 */
class Profession extends Model
{
    protected $guarded = [];
    protected $casts = ['treats_patients' => 'boolean'];

    /** Starting set, created once when the list is empty. Everything is editable afterwards. */
    public const DEFAULTS = [
        ['name' => 'Staff', 'title' => null, 'prefix' => 'S', 'treats_patients' => false],
        ['name' => 'Intern', 'title' => 'Dr.', 'prefix' => 'D', 'treats_patients' => true],
        ['name' => 'Doctor', 'title' => 'Dr.', 'prefix' => 'D', 'treats_patients' => true],
        ['name' => 'Surgeon', 'title' => 'Dr.', 'prefix' => 'D', 'treats_patients' => true],
        ['name' => 'Specialist', 'title' => 'Dr.', 'prefix' => 'D', 'treats_patients' => true],
        ['name' => 'Nurse', 'title' => 'Nurse', 'prefix' => 'N', 'treats_patients' => false],
        ['name' => 'Paramedic', 'title' => null, 'prefix' => 'M', 'treats_patients' => false],
        ['name' => 'Lab Technician', 'title' => null, 'prefix' => 'L', 'treats_patients' => false],
        ['name' => 'Pharmacist', 'title' => null, 'prefix' => 'P', 'treats_patients' => false],
        ['name' => 'Receptionist', 'title' => null, 'prefix' => 'R', 'treats_patients' => false],
        ['name' => 'Administrator', 'title' => null, 'prefix' => 'A', 'treats_patients' => false],
        ['name' => 'Other', 'title' => null, 'prefix' => 'O', 'treats_patients' => false],
    ];

    /** name => can this profession be chosen as a doctor? (falls back to the defaults while the list is empty) */
    public static function treatMap(): array
    {
        $rows = static::get();
        $src = $rows->isEmpty()
            ? collect(self::DEFAULTS)
            : $rows->map(fn ($p) => ['name' => $p->name, 'treats_patients' => (bool) $p->treats_patients]);
        return $src->mapWithKeys(fn ($p) => [$p['name'] => (bool) $p['treats_patients']])->all();
    }
}
