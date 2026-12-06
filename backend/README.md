# MediCore HMS — Backend API

A Laravel REST API for the MediCore Hospital Management System: patients, appointments, doctors & rota,
wards/beds/admissions, laboratory, pharmacy, billing & insurance, reports and administration — with token
sign-in and role-based access on every route.

> **93 endpoints · 25 models · 12 controllers · 5 middleware · 3 helpers** — documented in [`docs/API.md`](docs/API.md)
> and importable into Postman from [`docs/MediCore-HMS.postman_collection.json`](docs/MediCore-HMS.postman_collection.json).

## How a request flows

```
 frontend  ── fetch('/api/patients', Bearer token) ──►  routes/api.php
                                                              │
        ForceJsonResponse ► SecurityHeaders ► ApiAuth ► ModuleAccess ► Controller ► Model ► MySQL
              (always JSON)   (nosniff, no-store)  token→user   role→module→capability?   validate +      Eloquent +
                                                   (SHA-256)                              business rules   view() presenter
                                                              │
        ◄── ApiEnvelope  { success, message, data }  ◄───────┘
        errors anywhere ─► App\Exceptions\ApiExceptions ─► { success:false, message, errors }
```

## Project layout

```
backend/
├── routes/
│   ├── api.php                  every endpoint grouped by module; each write route names its capability
│   ├── web.php                  "API is running" landing JSON
│   └── console.php              scheduled jobs (nightly bed-census snapshot, token pruning)
├── app/
│   ├── Helpers/
│   │   ├── ApiResponse.php        the one place that shapes success / error JSON
│   │   ├── Codes.php              sequential record codes  (#P-10042, #INV-2026-0094 …)
│   │   └── Fmt.php                money / date / name formatting used by every presenter
│   ├── Http/
│   │   ├── Middleware/
│   │   │   ├── ForceJsonResponse.php  every /api call is treated as JSON (no HTML error pages)
│   │   │   ├── SecurityHeaders.php    nosniff · frame deny · no-store
│   │   │   ├── ApiAuth.php            Bearer-token authentication
│   │   │   ├── ModuleAccess.php       role → module → capability check   (access:wards,edit)
│   │   │   └── ApiEnvelope.php        wraps replies in { success, message, data }
│   │   └── Controllers/Api/
│   │       ├── ApiController.php      base class: ok() created() deleted() fail() limit()
│   │       ├── AuthController         login · logout · me · profile · password · sessions
│   │       ├── LookupController       dropdown data for every form
│   │       ├── DashboardController    KPIs · bed occupancy · today's appointments · live alerts
│   │       ├── PatientController      CRUD + search + full patient profile
│   │       ├── AppointmentController  list · stats · calendar · booking with clash detection
│   │       ├── DoctorController       staff CRUD · weekly rota · slot availability
│   │       ├── WardController         wards · beds · admit · discharge · transfer
│   │       ├── LabController          orders (multi-test) · results · test catalogue
│   │       ├── PharmacyController     inventory · prescriptions · stock-aware dispensing · low stock
│   │       ├── BillingController      invoices · partial payments · insurance claims · summary
│   │       ├── ReportController       every report dataset, aggregated from live tables
│   │       └── SettingsController     departments · roles & permissions · users · audit log · export
│   ├── Models/                  25 Eloquent models — relations, casts and a view() presenter each
│   ├── Exceptions/ApiExceptions.php   one handler → uniform JSON errors (401/403/404/405/422/429/500)
│   └── Console/Commands/        hms:snapshot-occupancy · hms:prune-tokens
├── config/                      hms.php (permission levels) · cors.php
├── database/
│   ├── migrations/              4 files → 28 tables
│   └── seeders/                 Core · Clinical · Operations · History  (+ data/*.json — your original page data)
├── docs/                        API.md · Postman collection
└── bootstrap/app.php            middleware aliases + exception wiring
```

## Security model

* **Tokens** — `POST /api/auth/login` returns a random 64-char token; only its SHA-256 hash is stored (`api_tokens`).
  Tokens expire after `HMS_TOKEN_DAYS` (default 7). Logout deletes the token; changing a password signs out every other device.
* **Passwords** — bcrypt. Login is throttled to 10 attempts per minute.
* **Roles** — each role maps every module to a *level*; a level grants *capabilities* (view · create · edit · delete · manage).
  Routes declare the capability they need — e.g. nurses can *dispense* (pharmacy `edit`) but not *prescribe* (pharmacy `create`).
* **Rules enforced server-side** — no double-booking a doctor, no admitting into an occupied bed, no overpaying an invoice,
  no dispensing beyond stock, no deleting the last Super Admin, no deleting a patient who is still admitted.
* **Audit trail** — every meaningful write is recorded in `audit_logs` with the actor and IP.

### Seeded role matrix (editable later in Settings → Roles)

| Role | dashboard | patients | appointments | doctors | wards | laboratory | pharmacy | billing | reports | settings |
|---|---|---|---|---|---|---|---|---|---|---|
| **Super Admin** | Full | Full | Full | Full | Full | Full | Full | Full | Full | Full |
| **Doctor** | View | Full | Full | View | View+Edit | View+Create | Prescribe | View | Own | None |
| **Nurse** | View | View+Edit | View+Edit | View | View+Edit | View | Dispense | None | None | None |
| **Receptionist** | View | Register | Full | View | View | None | None | View | None | None |
| **Billing Staff** | View | View | View | View | View | None | None | Full | Finance | None |
| **Lab Technician** | View | View | View | View | View | Full | None | None | Lab | None |

## Sign-up and approval

The sign-in page has a **Create account** tab backed by two public routes: `GET /api/auth/options` and `POST /api/auth/register`.

* A new account is created as **Pending** with **no role** — it cannot sign in or call anything until approved.
* People can only *request* a role (Doctor, Nurse, Receptionist, Billing Staff, Lab Technician); an administrator decides the real one.
* The administrator opens **Settings → Users**, assigns a role and sets the status to **Active**
  (`PUT /api/settings/users/{id}` with `role_id` and `status`). Activating without a role is refused.
* Admins also see an "account requests awaiting approval" alert on the dashboard.
* Passwords need 8+ characters with upper and lower case letters and a number. Sign-up is throttled to 5 requests per minute.
* Switch it off entirely with `HMS_ALLOW_REGISTRATION=false` in `.env`.

## Demo accounts (created by the seeder)

| Email | Role | Password |
|---|---|---|
| `admin@medicorehms.nl` | Super Admin | `Admin@12345` |
| every other seeded user | their role | `Password@123` |

Change both in `.env` (`HMS_ADMIN_PASSWORD`, `HMS_DEFAULT_PASSWORD`) **before seeding anything real**.

## Setup

**Requirements:** PHP 8.2+ (Laravel 12) (pdo_mysql, mbstring, openssl, tokenizer, xml, ctype, json), Composer 2, MySQL 8 / MariaDB 10.6+.

```bash
cd backend
composer install        # no composer.lock is shipped, so this resolves the latest Laravel 12 packages
cp .env.example .env   # Windows: copy .env.example .env
php artisan key:generate
```

Then set `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` in `.env`.

**The database step** — do this last, once the routes are confirmed:

```bash
# 1. an empty database
mysql -u root -p -e "CREATE DATABASE medicore CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
# 2. build every table and load the demo data
php artisan migrate --seed
# 3. run the API
php artisan serve            # → http://localhost:8000/api/ping
```

`php artisan migrate:fresh --seed` rebuilds from scratch. Skip the generated 5-month history with `HMS_SEED_HISTORY=false`.
Seeded dates are shifted so the sample "7 May" becomes **today**, so the dashboard always has "today" data.

For the Reports occupancy trend, add one cron line: `* * * * * php /path/to/backend/artisan schedule:run >> /dev/null 2>&1`

## Confirming the routes

1. Import `docs/MediCore-HMS.postman_collection.json` into Postman.
2. Run **Authentication & account → POST /auth/login** — it stores the token in `{{token}}` automatically.
3. Walk each folder; request bodies are pre-filled from the real validation rules.

## Connecting the frontend

Set `API_URL` in `frontend/js/config.js` (default `http://localhost:8000/api`) and add the frontend's origin to
`CORS_ALLOWED_ORIGINS` in `.env`. `frontend/js/api.js` already unwraps the `{ success, data }` envelope.

## Honest status

* All 85 PHP files pass a syntax parse and every class import was cross-checked.
* **The code has not been executed** — the environment it was written in has no PHP runtime. The first
  `php artisan migrate --seed` and the Postman walk-through are the real tests; expect a few first-run fixes.
  That is exactly what the route-confirmation step is for.
