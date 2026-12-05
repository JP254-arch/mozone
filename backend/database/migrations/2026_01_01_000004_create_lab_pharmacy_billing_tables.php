<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // ---------- Laboratory ----------
        Schema::create('lab_tests', function (Blueprint $t) {
            $t->id();
            $t->string('name')->unique();
            $t->string('category');
            $t->string('sample')->nullable();
            $t->string('turnaround')->nullable();
            $t->string('reference_range')->nullable();
            $t->decimal('price', 8, 2)->default(0);
            $t->timestamps();
        });

        Schema::create('lab_orders', function (Blueprint $t) {
            $t->id();
            $t->string('code')->unique();
            $t->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $t->foreignId('lab_test_id')->constrained()->restrictOnDelete();
            $t->foreignId('doctor_id')->nullable()->constrained()->nullOnDelete();
            $t->string('priority')->default('Routine'); // Routine | Urgent | STAT
            $t->string('status')->default('Ordered');   // Ordered | Sample collected | Processing | Ready | Delivered
            $t->dateTime('ordered_at');
            $t->text('notes')->nullable();
            $t->timestamps();
            $t->index('status');
        });

        Schema::create('lab_results', function (Blueprint $t) {
            $t->id();
            $t->foreignId('lab_order_id')->unique()->constrained()->cascadeOnDelete();
            $t->boolean('critical')->default(false);
            $t->json('result_rows');
            $t->dateTime('reported_at')->nullable();
            $t->timestamps();
        });

        // ---------- Pharmacy ----------
        Schema::create('medicines', function (Blueprint $t) {
            $t->id();
            $t->string('name');
            $t->string('strength')->nullable();
            $t->string('category')->nullable();
            $t->integer('stock')->default(0);
            $t->integer('reorder_level')->default(0);
            $t->date('expiry')->nullable();
            $t->decimal('unit_price', 8, 2)->default(0);
            $t->string('supplier')->nullable();
            $t->date('last_ordered')->nullable();
            $t->timestamps();
            $t->unique(['name', 'strength']);
        });

        Schema::create('prescriptions', function (Blueprint $t) {
            $t->id();
            $t->string('code')->unique();
            $t->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $t->foreignId('doctor_id')->nullable()->constrained()->nullOnDelete();
            $t->string('status')->default('Pending'); // Pending | Partially dispensed | Dispensed | Cancelled
            $t->dateTime('prescribed_at');
            $t->text('notes')->nullable();
            $t->timestamps();
        });

        Schema::create('prescription_items', function (Blueprint $t) {
            $t->id();
            $t->foreignId('prescription_id')->constrained()->cascadeOnDelete();
            $t->foreignId('medicine_id')->nullable()->constrained()->nullOnDelete();
            $t->string('label');
            $t->unsignedInteger('quantity')->default(1);
            $t->unsignedInteger('dispensed')->default(0);
            $t->string('instructions')->nullable();
            $t->timestamps();
        });

        Schema::create('dispensings', function (Blueprint $t) {
            $t->id();
            $t->string('code')->unique();
            $t->foreignId('prescription_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $t->foreignId('medicine_id')->nullable()->constrained()->nullOnDelete();
            $t->string('medicine_label');
            $t->unsignedInteger('quantity');
            $t->foreignId('doctor_id')->nullable()->constrained()->nullOnDelete();
            $t->string('dispensed_by')->nullable();
            $t->dateTime('dispensed_at');
            $t->string('status')->default('Completed');
            $t->timestamps();
        });

        // ---------- Billing ----------
        Schema::create('invoices', function (Blueprint $t) {
            $t->id();
            $t->string('code')->unique();
            $t->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $t->foreignId('doctor_id')->nullable()->constrained()->nullOnDelete();
            $t->string('type')->default('Consultation');
            $t->date('issued_on');
            $t->date('due_on');
            $t->decimal('subtotal', 10, 2)->default(0);
            $t->decimal('tax', 10, 2)->default(0);
            $t->decimal('total', 10, 2)->default(0);
            $t->decimal('paid', 10, 2)->default(0);
            $t->string('insurance_provider')->nullable();
            $t->string('status')->default('Pending'); // Pending | Partial | Paid | Overdue
            $t->text('notes')->nullable();
            $t->timestamps();
            $t->index('status');
        });

        Schema::create('invoice_items', function (Blueprint $t) {
            $t->id();
            $t->foreignId('invoice_id')->constrained()->cascadeOnDelete();
            $t->string('description');
            $t->unsignedInteger('quantity')->default(1);
            $t->decimal('unit_price', 10, 2)->default(0);
            $t->timestamps();
        });

        Schema::create('payments', function (Blueprint $t) {
            $t->id();
            $t->string('code')->unique();
            $t->foreignId('invoice_id')->constrained()->cascadeOnDelete();
            $t->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $t->decimal('amount', 10, 2);
            $t->string('method')->default('Cash');
            $t->dateTime('paid_at');
            $t->string('received_by')->nullable();
            $t->string('status')->default('Completed');
            $t->timestamps();
        });

        Schema::create('insurance_claims', function (Blueprint $t) {
            $t->id();
            $t->string('code')->unique();
            $t->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $t->foreignId('invoice_id')->nullable()->constrained()->nullOnDelete();
            $t->string('insurer');
            $t->string('policy_number')->nullable();
            $t->decimal('claimed', 10, 2)->default(0);
            $t->decimal('approved', 10, 2)->nullable();
            $t->date('submitted_on');
            $t->string('status')->default('Submitted'); // Pending | Submitted | Approved | Rejected
            $t->timestamps();
        });
    }

    public function down(): void
    {
        foreach (['insurance_claims', 'payments', 'invoice_items', 'invoices', 'dispensings', 'prescription_items',
                  'prescriptions', 'medicines', 'lab_results', 'lab_orders', 'lab_tests'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
