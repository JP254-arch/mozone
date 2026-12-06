<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('roles', function (Blueprint $t) {
            $t->id();
            $t->string('name');
            $t->string('slug')->unique();
            $t->string('pill_class')->default('pill-blue');
            $t->json('permissions');
            $t->timestamps();
        });

        Schema::create('departments', function (Blueprint $t) {
            $t->id();
            $t->string('name')->unique();
            $t->string('head_name')->nullable();
            $t->unsignedInteger('bed_capacity')->default(0);
            $t->string('status')->default('Active');
            $t->timestamps();
        });

        Schema::table('users', function (Blueprint $t) {
            $t->foreignId('role_id')->nullable()->after('password')->constrained('roles')->nullOnDelete();
            $t->foreignId('department_id')->nullable()->after('role_id')->constrained('departments')->nullOnDelete();
            $t->string('phone')->nullable();
            $t->string('status')->default('Active'); // Active | Inactive | Pending (self-registered, awaiting approval)
            $t->string('requested_role')->nullable();
            $t->timestamp('last_login_at')->nullable();
        });

        Schema::create('api_tokens', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->string('name')->default('web');
            $t->string('token', 64)->unique();
            $t->timestamp('last_used_at')->nullable();
            $t->timestamp('expires_at')->nullable();
            $t->timestamps();
        });

        Schema::create('settings', function (Blueprint $t) {
            $t->id();
            $t->string('key')->unique();
            $t->longText('value')->nullable();
            $t->timestamps();
        });

        Schema::create('audit_logs', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->string('actor')->default('System');
            $t->text('action');
            $t->string('level')->default('accent');
            $t->string('ip', 45)->nullable();
            $t->timestamp('created_at')->useCurrent();
            $t->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('audit_logs');
        Schema::dropIfExists('settings');
        Schema::dropIfExists('api_tokens');
        Schema::table('users', function (Blueprint $t) {
            $t->dropConstrainedForeignId('department_id');
            $t->dropConstrainedForeignId('role_id');
            $t->dropColumn(['phone', 'status', 'requested_role', 'last_login_at']);
        });
        Schema::dropIfExists('departments');
        Schema::dropIfExists('roles');
    }
};
