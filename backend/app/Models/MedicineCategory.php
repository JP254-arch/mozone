<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

/** A medicine category (Analgesic, Antibiotic, …). Medicines keep the category *name*, so a rename updates every medicine. */
class MedicineCategory extends Model
{
    protected $guarded = [];
}
