<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('doctors', function (Blueprint $t) {
            $t->id();
            $t->string('code')->unique();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->string('name');
            $t->string('role')->nullable();
            $t->foreignId('department_id')->nullable()->constrained()->nullOnDelete();
            $t->string('shift')->default('Morning');
            $t->string('phone')->nullable();
            $t->string('email')->nullable();
            $t->string('status')->default('On Duty');
            $t->decimal('rating', 2, 1)->default(0);
            $t->unsignedSmallInteger('experience_years')->default(0);
            $t->json('slots')->nullable();
            $t->timestamps();
        });

        Schema::create('doctor_schedules', function (Blueprint $t) {
            $t->id();
            $t->foreignId('doctor_id')->constrained()->cascadeOnDelete();
            $t->unsignedTinyInteger('weekday'); // 0 = Monday … 6 = Sunday
            $t->string('type')->default('off'); // avail | off | oncall | leave
            $t->string('label')->default('Off');
            $t->timestamps();
            $t->unique(['doctor_id', 'weekday']);
        });

        Schema::create('patients', function (Blueprint $t) {
            $t->id();
            $t->string('code')->unique();
            $t->string('first_name');
            $t->string('last_name');
            $t->date('dob')->nullable();
            $t->string('gender')->nullable();
            $t->string('national_id')->nullable();
            $t->string('blood_group')->nullable();
            $t->string('phone')->nullable();
            $t->string('email')->nullable();
            $t->string('address')->nullable();
            $t->string('emergency_name')->nullable();
            $t->string('emergency_relationship')->nullable();
            $t->string('emergency_phone')->nullable();
            $t->string('emergency_email')->nullable();
            $t->foreignId('department_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('doctor_id')->nullable()->constrained()->nullOnDelete();
            $t->string('visit_type')->nullable();
            $t->string('insurance_provider')->nullable();
            $t->string('insurance_number')->nullable();
            $t->string('allergies')->nullable();
            $t->text('chief_complaint')->nullable();
            $t->text('medical_history')->nullable();
            $t->text('current_medications')->nullable();
            $t->string('blood_pressure')->nullable();
            $t->unsignedSmallInteger('heart_rate')->nullable();
            $t->decimal('temperature', 4, 1)->nullable();
            $t->decimal('weight', 5, 1)->nullable();
            $t->decimal('height', 5, 1)->nullable();
            $t->unsignedTinyInteger('spo2')->nullable();
            $t->string('status')->default('Outpatient');
            $t->date('registered_on')->nullable();
            $t->timestamps();
            $t->index('status');
            $t->index(['last_name', 'first_name']);
        });

        Schema::create('appointments', function (Blueprint $t) {
            $t->id();
            $t->string('code')->unique();
            $t->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $t->foreignId('doctor_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('department_id')->nullable()->constrained()->nullOnDelete();
            $t->dateTime('scheduled_at');
            $t->string('type')->default('Consultation');
            $t->string('status')->default('Pending');
            $t->text('reason')->nullable();
            $t->text('notes')->nullable();
            $t->timestamps();
            $t->index('scheduled_at');
            $t->index('status');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('appointments');
        Schema::dropIfExists('patients');
        Schema::dropIfExists('doctor_schedules');
        Schema::dropIfExists('doctors');
    }
};
