<?php

use App\Http\Controllers\Api\{
    AppointmentController,
    AuthController,
    BillingController,
    DashboardController,
    DoctorController,
    LabController,
    LeaveController,
    LookupController,
    PatientController,
    PharmacyController,
    ReportController,
    SettingsController,
    WardController
};
use Illuminate\Support\Facades\Route;


/*
|--------------------------------------------------------------------------
| Mozone HMS API — every route lives under /api
|--------------------------------------------------------------------------
| Request flow:  routes → middleware (json · auth · access) → controller → model → presenter → JSON envelope
|
|   api.auth              valid Bearer token required
|   access:<module>[,cap] the signed-in role must hold the capability on that module (default: view).
|                         Capabilities: view · create · edit · delete · manage  (see config/hms.php)
|
| Every write route names its capability explicitly, so permissions read straight off this file.
*/

// ---------------------------------------------------------------- public
Route::get('ping', fn() => ['app' => config('app.name'), 'status' => 'ok', 'time' => now()->toIso8601String()]);
Route::get('auth/options', [AuthController::class, 'options']);
Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:10,1');
Route::post('auth/register', [AuthController::class, 'register'])->middleware('throttle:5,1');

// ---------------------------------------------------------------- authenticated
Route::middleware(['api.auth', \App\Http\Middleware\MaintenanceMode::class])->group(function () {

    // ===== Account — any signed-in user =====
    Route::prefix('auth')->group(function () {
        Route::post('logout', [AuthController::class, 'logout']);
        Route::get('me', [AuthController::class, 'me']);
        Route::put('me', [AuthController::class, 'updateProfile']);
        Route::post('password', [AuthController::class, 'changePassword']);
        Route::delete('sessions', [AuthController::class, 'revokeOthers']);
    });
    Route::get('lookups', [LookupController::class, 'index']);

    // ===== Dashboard =====
    Route::get('dashboard', [DashboardController::class, 'index'])->middleware('access:dashboard,view');

    // ===== Patients =====
    Route::prefix('patients')->middleware('access:patients,view')->group(function () {
        Route::get('/', [PatientController::class, 'index']);
        Route::get('stats', [PatientController::class, 'stats']);
        Route::get('admitted', [PatientController::class, 'admitted']);
        Route::get('{patient}', [PatientController::class, 'show']);
        Route::post('/', [PatientController::class, 'store'])->middleware('access:patients,create');
        Route::put('{patient}', [PatientController::class, 'update'])->middleware('access:patients,edit');
        Route::delete('{patient}', [PatientController::class, 'destroy'])->middleware('access:patients,delete');
    });

    // ===== Appointments =====
    Route::prefix('appointments')->middleware('access:appointments,view')->group(function () {
        Route::get('/', [AppointmentController::class, 'index']);
        Route::get('stats', [AppointmentController::class, 'stats']);
        Route::get('calendar', [AppointmentController::class, 'calendar']);
        Route::get('availability', [AppointmentController::class, 'availability']);
        Route::get('patients', [AppointmentController::class, 'patients']);
        Route::get('{appointment}', [AppointmentController::class, 'show']);
        Route::post('/', [AppointmentController::class, 'store'])->middleware('access:appointments,create');
        Route::put('{appointment}', [AppointmentController::class, 'update'])->middleware('access:appointments,edit');
        Route::delete('{appointment}', [AppointmentController::class, 'destroy'])->middleware('access:appointments,delete');
    });

    // ===== Doctors & staff =====
    Route::prefix('doctors')->middleware('access:doctors,view')->group(function () {
        Route::get('/', [DoctorController::class, 'index']);
        Route::get('stats', [DoctorController::class, 'stats']);
        Route::get('me', [DoctorController::class, 'me']);
        Route::get('rota', [DoctorController::class, 'rota']);
        Route::get('schedule', [DoctorController::class, 'schedule']);
        Route::get('availability', [DoctorController::class, 'availability']);
        Route::get('accounts', [DoctorController::class, 'accounts'])->middleware('access:doctors,manage');

        Route::get('professions', [DoctorController::class, 'professions']);
        Route::post('professions', [DoctorController::class, 'storeProfession'])->middleware('access:doctors,manage');
        Route::put('professions/{profession}', [DoctorController::class, 'updateProfession'])->middleware('access:doctors,manage');
        Route::delete('professions/{profession}', [DoctorController::class, 'destroyProfession'])->middleware('access:doctors,manage');

        Route::get('departments', [DoctorController::class, 'departments']);

        Route::post('departments', [DoctorController::class, 'storeDepartment'])->middleware('access:doctors,manage');
        Route::put('departments/{department}', [DoctorController::class, 'updateDepartment'])->middleware('access:doctors,manage');
        Route::delete('departments/{department}', [DoctorController::class, 'destroyDepartment'])->middleware('access:doctors,manage');

        Route::get('leaves', [LeaveController::class, 'index']);
        Route::get('leaves/balance', [LeaveController::class, 'balance']);
        Route::post('leaves', [LeaveController::class, 'store']);
        Route::put('leaves/{leave}', [LeaveController::class, 'update']);
        Route::post('leaves/{leave}/decision', [LeaveController::class, 'decide']);
        Route::post('leaves/{leave}/cancel', [LeaveController::class, 'cancel']);
        Route::delete('leaves/{leave}', [LeaveController::class, 'destroy'])->middleware('access:doctors,manage');

        Route::get('{doctor}', [DoctorController::class, 'show']);
        Route::post('/', [DoctorController::class, 'store'])->middleware('access:doctors,create');
        Route::put('{doctor}', [DoctorController::class, 'update'])->middleware('access:doctors,edit');
        Route::put('{doctor}/schedule', [DoctorController::class, 'updateSchedule'])->middleware('access:doctors,edit');

        Route::delete('{doctor}', [DoctorController::class, 'destroy'])->middleware('access:doctors,delete');
    });

    // ===== Wards, beds & admissions =====
    Route::prefix('wards')->middleware('access:wards,view')->group(function () {
        Route::get('/', [WardController::class, 'index']);
        Route::get('stats', [WardController::class, 'stats']);
        Route::get('bedmap', [WardController::class, 'bedmap']);
        Route::get('admissions', [WardController::class, 'admissions']);
        Route::post('admissions', [WardController::class, 'admit'])->middleware('access:wards,edit');
        Route::put('admissions/{admission}', [WardController::class, 'updateAdmission'])->middleware('access:wards,edit');
        Route::post('admissions/{admission}/discharge', [WardController::class, 'discharge'])->middleware('access:wards,edit');
        Route::post('admissions/{admission}/transfer', [WardController::class, 'transfer'])->middleware('access:wards,edit');
        Route::get('{ward}/beds', [WardController::class, 'beds']);
        Route::post('/', [WardController::class, 'store'])->middleware('access:wards,manage');
        Route::put('{ward}', [WardController::class, 'update'])->middleware('access:wards,manage');
        Route::delete('{ward}', [WardController::class, 'destroy'])->middleware('access:wards,manage');
    });
    Route::put('beds/{bed}', [WardController::class, 'updateBed'])->middleware('access:wards,edit');

    // ===== Laboratory =====
    Route::prefix('lab')->middleware('access:laboratory,view')->group(function () {
        Route::get('stats', [LabController::class, 'stats']);
        Route::get('orders', [LabController::class, 'orders']);
        Route::post('orders', [LabController::class, 'storeOrder'])->middleware('access:laboratory,create');
        Route::put('orders/{order}', [LabController::class, 'updateOrder'])->middleware('access:laboratory,edit');
        Route::post('orders/{order}/result', [LabController::class, 'storeResult'])->middleware('access:laboratory,edit');
        Route::delete('orders/{order}/result', [LabController::class, 'destroyResult'])->middleware('access:laboratory,delete');
        Route::delete('orders/{order}', [LabController::class, 'destroyOrder'])->middleware('access:laboratory,delete');
        Route::get('results', [LabController::class, 'results']);
        Route::get('catalogue', [LabController::class, 'catalogue']);
        Route::post('catalogue', [LabController::class, 'storeTest'])->middleware('access:laboratory,create');
        Route::put('catalogue/{test}', [LabController::class, 'updateTest'])->middleware('access:laboratory,edit');
        Route::delete('catalogue/{test}', [LabController::class, 'destroyTest'])->middleware('access:laboratory,delete');
        Route::get('categories', [LabController::class, 'categories']);
        Route::post('categories', [LabController::class, 'storeCategory'])->middleware('access:laboratory,create');
        Route::put('categories/{category}', [LabController::class, 'updateCategory'])->middleware('access:laboratory,edit');
        Route::delete('categories/{category}', [LabController::class, 'destroyCategory'])->middleware('access:laboratory,delete');
    });

    // ===== Pharmacy =====
    Route::prefix('pharmacy')->middleware('access:pharmacy,view')->group(function () {
        Route::get('stats', [PharmacyController::class, 'stats']);
        Route::get('inventory', [PharmacyController::class, 'inventory']);
        Route::get('categories', [PharmacyController::class, 'categories']);
        Route::get('low-stock', [PharmacyController::class, 'lowStock']);
        Route::get('prescriptions', [PharmacyController::class, 'prescriptions']);
        Route::get('dispensing', [PharmacyController::class, 'dispensing']);
        Route::post('prescriptions', [PharmacyController::class, 'storePrescription'])->middleware('access:pharmacy,create');
        Route::post('prescriptions/{prescription}/dispense', [PharmacyController::class, 'dispense'])->middleware('access:pharmacy,edit');
        Route::post('prescriptions/{prescription}/cancel', [PharmacyController::class, 'cancelPrescription'])->middleware('access:pharmacy,edit');
        Route::post('inventory', [PharmacyController::class, 'storeMedicine'])->middleware('access:pharmacy,manage');
        Route::put('inventory/{medicine}', [PharmacyController::class, 'updateMedicine'])->middleware('access:pharmacy,manage');
        Route::post('inventory/{medicine}/restock', [PharmacyController::class, 'restock'])->middleware('access:pharmacy,manage');
        Route::delete('inventory/{medicine}', [PharmacyController::class, 'destroyMedicine'])->middleware('access:pharmacy,manage');
        Route::post('categories', [PharmacyController::class, 'storeCategory'])->middleware('access:pharmacy,manage');
        Route::put('categories/{category}', [PharmacyController::class, 'updateCategory'])->middleware('access:pharmacy,manage');
        Route::delete('categories/{category}', [PharmacyController::class, 'destroyCategory'])->middleware('access:pharmacy,manage');
    });

    // ===== Billing =====
    Route::prefix('billing')->middleware('access:billing,view')->group(function () {
        Route::get('summary', [BillingController::class, 'summary']);
        Route::get('invoices', [BillingController::class, 'invoices']);
        Route::get('invoices/{invoice}', [BillingController::class, 'showInvoice']);
        Route::get('payments', [BillingController::class, 'payments']);
        Route::get('claims', [BillingController::class, 'claims']);
        Route::get('insurers', [BillingController::class, 'insurers']);
        Route::get('patients', [BillingController::class, 'patients']);
        Route::post('invoices', [BillingController::class, 'storeInvoice'])->middleware('access:billing,create');
        Route::post('invoices/{invoice}/payments', [BillingController::class, 'pay'])->middleware('access:billing,create');
        Route::post('claims', [BillingController::class, 'storeClaim'])->middleware('access:billing,create');
        Route::put('invoices/{invoice}', [BillingController::class, 'updateInvoice'])->middleware('access:billing,edit');
        Route::post('invoices/{invoice}/status', [BillingController::class, 'setStatus'])->middleware('access:billing,edit');
        Route::put('payments/{payment}', [BillingController::class, 'updatePayment'])->middleware('access:billing,edit');
        Route::put('claims/{claim}', [BillingController::class, 'updateClaim'])->middleware('access:billing,edit');
        Route::delete('invoices/{invoice}', [BillingController::class, 'destroyInvoice'])->middleware('access:billing,delete');
        Route::delete('payments/{payment}', [BillingController::class, 'destroyPayment'])->middleware('access:billing,delete');
        Route::delete('claims/{claim}', [BillingController::class, 'destroyClaim'])->middleware('access:billing,delete');
    });

    // ===== Reports =====
    Route::prefix('reports')->middleware('access:reports,view')->group(function () {
        Route::get('meta', [ReportController::class, 'meta']);
        Route::get('analytics', [ReportController::class, 'analytics']);
        Route::get('datasets', [ReportController::class, 'datasets']);
        Route::get('dataset/{name}', [ReportController::class, 'dataset']);
        Route::get('saved', [ReportController::class, 'saved']);
        Route::get('saved/{report}', [ReportController::class, 'showSaved']);
        Route::post('saved', [ReportController::class, 'storeSaved'])->middleware('access:reports,create');
        Route::put('saved/{report}', [ReportController::class, 'updateSaved']);
        Route::delete('saved/{report}', [ReportController::class, 'destroySaved']);
    });

        // ===== My account (every signed-in person, only their own data) =====
    Route::prefix('account')->group(function () {
        Route::get('/', [AccountController::class, 'show']);
        Route::put('profile', [AccountController::class, 'updateProfile']);
        Route::post('avatar', [AccountController::class, 'setAvatar']);
        Route::delete('avatar', [AccountController::class, 'removeAvatar']);
        Route::put('preferences', [AccountController::class, 'savePrefs']);
        Route::delete('preferences', [AccountController::class, 'resetPrefs']);
        Route::get('sessions', [AccountController::class, 'sessions']);
        Route::delete('sessions/{id}', [AccountController::class, 'revokeSession']);
        Route::post('test-notification', [AccountController::class, 'testNotification']);
    });
    Route::prefix('notifications')->group(function () {
        Route::get('/', [NotificationController::class, 'index']);
        Route::post('read', [NotificationController::class, 'read']);
        Route::delete('/', [NotificationController::class, 'clear']);
    });

    // ===== Settings (each person's access is checked again inside the controller) =====
    Route::prefix('settings')->middleware('access:settings,view')->group(function () {
        Route::get('/', [SettingsController::class, 'show']);
        Route::put('/', [SettingsController::class, 'update']);
        Route::get('stats', [SettingsController::class, 'stats']);
        Route::post('hospital/logo', [SettingsController::class, 'setLogo']);
        Route::delete('hospital/logo', [SettingsController::class, 'removeLogo']);

        Route::get('departments', [SettingsController::class, 'departments']);
        Route::post('departments', [SettingsController::class, 'storeDepartment']);
        Route::put('departments/{department}', [SettingsController::class, 'updateDepartment']);
        Route::delete('departments/{department}', [SettingsController::class, 'destroyDepartment']);

        Route::get('roles', [SettingsController::class, 'roles']);

        Route::post('roles', [SettingsController::class, 'storeRole']);
        Route::put('roles/{role}', [SettingsController::class, 'updateRole']);
        Route::delete('roles/{role}', [SettingsController::class, 'destroyRole']);

        Route::get('users', [SettingsController::class, 'users']);
        Route::post('users', [SettingsController::class, 'storeUser']);
        Route::put('users/{user}', [SettingsController::class, 'updateUser']);
        Route::post('users/{user}/approve', [SettingsController::class, 'approveUser']);
        Route::post('users/{user}/reset-password', [SettingsController::class, 'resetPassword']);
        Route::delete('users/{user}', [SettingsController::class, 'destroyUser']);

        Route::get('audit', [SettingsController::class, 'audit']);
        Route::get('backup', [SettingsController::class, 'backup']);
        Route::get('export', [SettingsController::class, 'export']);
        Route::get('integrations', [SettingsController::class, 'integrations']);
        Route::post('integrations/test-email', [SettingsController::class, 'testEmail']);
        Route::post('danger', [SettingsController::class, 'danger']);
    });
});
