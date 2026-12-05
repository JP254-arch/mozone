<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('wards', function (Blueprint $t) {
            $t->id();
            $t->string('code')->unique();
            $t->string('name');
            $t->foreignId('department_id')->nullable()->constrained()->nullOnDelete();
            $t->string('nurse_in_charge')->nullable();
            $t->string('color')->default('#185FA5');
            $t->timestamps();
        });

        Schema::create('beds', function (Blueprint $t) {
            $t->id();
            $t->foreignId('ward_id')->constrained()->cascadeOnDelete();
            $t->unsignedSmallInteger('number');
            $t->string('status')->default('available'); // available | occupied | reserved | maintenance
            $t->timestamps();
            $t->unique(['ward_id', 'number']);
            $t->index('status');
        });

        Schema::create('admissions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $t->foreignId('ward_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('bed_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('doctor_id')->nullable()->constrained()->nullOnDelete();
            $t->string('admission_type')->default('Planned admission');
            $t->string('status')->default('Monitoring'); // Monitoring | Critical | Observation | Stable | Discharged
            $t->dateTime('admitted_at');
            $t->dateTime('discharged_at')->nullable();
            $t->string('discharge_type')->nullable();
            $t->date('follow_up_date')->nullable();
            $t->text('discharge_summary')->nullable();
            $t->text('notes')->nullable();
            $t->timestamps();
            $t->index('status');
            $t->index('admitted_at');
        });

        Schema::create('occupancy_snapshots', function (Blueprint $t) {
            $t->id();
            $t->date('snapshot_date')->unique();
            $t->unsignedInteger('occupied');
            $t->unsignedInteger('total');
            $t->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('occupancy_snapshots');
        Schema::dropIfExists('admissions');
        Schema::dropIfExists('beds');
        Schema::dropIfExists('wards');
    }
};
