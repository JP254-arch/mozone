<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $this->call([
            CoreSeeder::class,        // departments, roles, users
            ClinicalSeeder::class,    // doctors, patients, appointments, wards, beds, admissions
            OperationsSeeder::class,  // laboratory, pharmacy, billing, audit log
            HistorySeeder::class,     // 5 months of past activity so reports have something to show
        ]);
    }
}
