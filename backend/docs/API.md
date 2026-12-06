# MediCore HMS — API reference

_Generated from `routes/api.php` and the controllers' validation rules — it always matches the code._

**Base URL** `http://localhost:8000/api` · **Format** JSON · **Auth** `Authorization: Bearer <token>`

## Response envelope

```json
// success
{ "success": true, "message": null, "data": { } }

// failure
{ "success": false, "message": "Please correct the highlighted fields.", "errors": { "email": ["The email field is required."] } }
```

| HTTP | Meaning |
|---|---|
| 200 / 201 | OK / created (`data` holds the record or list) |
| 204 | Deleted (no body) |
| 401 | Missing, expired or invalid token — sign in again |
| 403 | Your role lacks the capability on that module |
| 404 | Record or endpoint not found |
| 422 | Validation failed (`errors` is keyed by field) or a business rule refused the action |
| 429 | Too many login attempts |
| 500 | Unexpected server error |

## Capabilities

Each role has a *level* per module (`config/hms.php`); a level grants capabilities: `Full` = view·create·edit·delete·manage, `View+Edit` = view·edit, `View+Create`/`Register`/`Prescribe` = view·create, `Dispense` = view·edit, `View`/`Own`/`Finance`/`Lab` = view, `None` = nothing. The *Access* column below shows `module,capability` a route requires.

### Role matrix (seeded defaults — editable in Settings → Roles)

| Role | dashboard | patients | appointments | doctors | wards | laboratory | pharmacy | billing | reports | settings |
|---|---|---|---|---|---|---|---|---|---|---|
| **Super Admin** | Full | Full | Full | Full | Full | Full | Full | Full | Full | Full |
| **Doctor** | View | Full | Full | View | View+Edit | View+Create | Prescribe | View | Own | None |
| **Nurse** | View | View+Edit | View+Edit | View | View+Edit | View | Dispense | None | None | None |
| **Receptionist** | View | Register | Full | View | View | None | None | View | None | None |
| **Billing Staff** | View | View | View | View | View | None | None | Full | Finance | None |
| **Lab Technician** | View | View | View | View | View | Full | None | None | Lab | None |

## Endpoints

### Health

| Method | URL | Access | What it does |
|---|---|---|---|
| `GET` | `/api/ping` | public | Health check (no auth) |

### Authentication & account

| Method | URL | Access | What it does |
|---|---|---|---|
| `POST` | `/api/auth/login` | public | Sign in → returns a bearer token and the user profile with permissions |
| `GET` | `/api/auth/options` | public | Public: sign-up options (roles, departments, whether registration is on) |
| `POST` | `/api/auth/register` | public | Public: request an account — created as Pending until an admin approves |
| `POST` | `/api/auth/logout` | token only | Invalidate the current token |
| `GET` | `/api/auth/me` | token only | Current user + role permissions |
| `PUT` | `/api/auth/me` | token only | Update own name / email / phone |
| `POST` | `/api/auth/password` | token only | Change own password (signs out other devices) |
| `DELETE` | `/api/auth/sessions` | token only | Sign out all other devices |

<details><summary><code>POST /api/auth/login</code> — body</summary>

| Field | Rules |
|---|---|
| `email` | required|email |
| `password` | required|string |

</details>

<details><summary><code>POST /api/auth/register</code> — body</summary>

| Field | Rules |
|---|---|
| `name` | required|string|min:3|max:120 |
| `email` | required|email|max:120|unique:users,email |
| `phone` | nullable|string|max:40 |
| `department_id` | nullable|exists:departments,id |
| `requested_role` | required|in: |

</details>

<details><summary><code>PUT /api/auth/me</code> — body</summary>

| Field | Rules |
|---|---|
| `name` | sometimes|required|string|max:120 |
| `email` | sometimes|required|email|unique:users,email, |
| `phone` | sometimes|nullable|string|max:40 |

</details>

<details><summary><code>POST /api/auth/password</code> — body</summary>

| Field | Rules |
|---|---|
| `current_password` | required|string |
| `password` | required|string|min:8|confirmed |

</details>

### Lookups

| Method | URL | Access | What it does |
|---|---|---|---|
| `GET` | `/api/lookups` | token only | Dropdown data for every form |

### Dashboard

| Method | URL | Access | What it does |
|---|---|---|---|
| `GET` | `/api/dashboard` | `dashboard,view` | Dashboard payload |

### Patients

| Method | URL | Access | What it does |
|---|---|---|---|
| `GET` | `/api/patients` | `patients,view` | List / search |
| `GET` | `/api/patients/{patient}` | `patients,view` | Single record |
| `POST` | `/api/patients` | `patients,create` | Create |
| `PUT` | `/api/patients/{patient}` | `patients,edit` | Update |
| `DELETE` | `/api/patients/{patient}` | `patients,delete` | Delete |

<details><summary><code>POST /api/patients</code> — body</summary>

| Field | Rules |
|---|---|
| `first_name` | required|string|max:80 |
| `last_name` | required|string|max:80 |
| `dob` | required|date|before_or_equal:today |
| `gender` | required|in:Male,Female,Other |
| `phone` | required|string|max:40 |
| `national_id` | nullable|string|max:60 |
| `blood_group` | nullable|string|max:10 |
| `email` | nullable|email|max:120 |
| `address` | nullable|string|max:255 |
| `emergency_name` | nullable|string|max:120 |
| `emergency_relationship` | nullable|string|max:40 |
| `emergency_phone` | nullable|string|max:40 |
| `emergency_email` | nullable|email|max:120 |
| `department_id` | nullable|exists:departments,id |
| `doctor_id` | nullable|exists:doctors,id |
| `visit_type` | nullable|string|max:60 |
| `insurance_provider` | nullable|string|max:120 |
| `insurance_number` | nullable|string|max:60 |
| `allergies` | nullable|string|max:255 |
| `chief_complaint` | nullable|string |
| `medical_history` | nullable|string |
| `current_medications` | nullable|string |
| `blood_pressure` | nullable|string|max:20 |
| `heart_rate` | nullable|integer|between:10,300 |
| `temperature` | nullable|numeric|between:25,45 |
| `weight` | nullable|numeric|between:0.3,500 |
| `height` | nullable|numeric|between:20,260 |
| `spo2` | nullable|integer|between:0,100 |
| `status` | sometimes|in:Admitted,Outpatient,Discharged,Critical |

</details>

<details><summary><code>PUT /api/patients/{patient}</code> — body</summary>

| Field | Rules |
|---|---|
| `first_name` | sometimes|required|string|max:80 |
| `last_name` | sometimes|required|string|max:80 |
| `dob` | sometimes|required|date|before_or_equal:today |
| `gender` | sometimes|required|in:Male,Female,Other |
| `phone` | sometimes|required|string|max:40 |
| `national_id` | nullable|string|max:60 |
| `blood_group` | nullable|string|max:10 |
| `email` | nullable|email|max:120 |
| `address` | nullable|string|max:255 |
| `emergency_name` | nullable|string|max:120 |
| `emergency_relationship` | nullable|string|max:40 |
| `emergency_phone` | nullable|string|max:40 |
| `emergency_email` | nullable|email|max:120 |
| `department_id` | nullable|exists:departments,id |
| `doctor_id` | nullable|exists:doctors,id |
| `visit_type` | nullable|string|max:60 |
| `insurance_provider` | nullable|string|max:120 |
| `insurance_number` | nullable|string|max:60 |
| `allergies` | nullable|string|max:255 |
| `chief_complaint` | nullable|string |
| `medical_history` | nullable|string |
| `current_medications` | nullable|string |
| `blood_pressure` | nullable|string|max:20 |
| `heart_rate` | nullable|integer|between:10,300 |
| `temperature` | nullable|numeric|between:25,45 |
| `weight` | nullable|numeric|between:0.3,500 |
| `height` | nullable|numeric|between:20,260 |
| `spo2` | nullable|integer|between:0,100 |
| `status` | sometimes|in:Admitted,Outpatient,Discharged,Critical |

</details>

### Appointments

| Method | URL | Access | What it does |
|---|---|---|---|
| `GET` | `/api/appointments` | `appointments,view` | List / search |
| `GET` | `/api/appointments/stats` | `appointments,view` | KPI numbers for the page header cards |
| `GET` | `/api/appointments/calendar` | `appointments,view` | Month view of appointments (?year=&month=) |
| `GET` | `/api/appointments/availability` | `appointments,view` | Appointment slots + busy flags for a date (?date=YYYY-MM-DD) |
| `POST` | `/api/appointments` | `appointments,create` | Create |
| `PUT` | `/api/appointments/{appointment}` | `appointments,edit` | Update |
| `DELETE` | `/api/appointments/{appointment}` | `appointments,delete` | Delete |

<details><summary><code>POST /api/appointments</code> — body</summary>

| Field | Rules |
|---|---|
| `patient_id` | required|exists:patients,id |
| `doctor_id` | required|exists:doctors,id |
| `department_id` | nullable|exists:departments,id |
| `date` | required_without:scheduled_at|date |
| `time` | required_without:scheduled_at|date_format:H:i |
| `scheduled_at` | nullable|date |
| `type` | nullable|string|max:60 |
| `status` | nullable|in: |
| `reason` | nullable|string |
| `notes` | nullable|string |

</details>

<details><summary><code>PUT /api/appointments/{appointment}</code> — body</summary>

| Field | Rules |
|---|---|
| `doctor_id` | sometimes|exists:doctors,id |
| `date` | sometimes|date |
| `time` | sometimes|date_format:H:i |
| `type` | sometimes|string|max:60 |
| `status` | sometimes|in: |
| `reason` | nullable|string |
| `notes` | nullable|string |

</details>

### Doctors & staff

| Method | URL | Access | What it does |
|---|---|---|---|
| `GET` | `/api/doctors` | `doctors,view` | List / search |
| `GET` | `/api/doctors/schedule` | `doctors,view` | Weekly rota grid for all doctors |
| `GET` | `/api/doctors/availability` | `doctors,view` | Appointment slots + busy flags for a date (?date=YYYY-MM-DD) |
| `GET` | `/api/doctors/{doctor}` | `doctors,view` | Single record |
| `POST` | `/api/doctors` | `doctors,create` | Create |
| `PUT` | `/api/doctors/{doctor}` | `doctors,edit` | Update |
| `PUT` | `/api/doctors/{doctor}/schedule` | `doctors,edit` | Replace a doctor's weekly schedule |
| `DELETE` | `/api/doctors/{doctor}` | `doctors,delete` | Delete |

<details><summary><code>POST /api/doctors</code> — body</summary>

| Field | Rules |
|---|---|
| `name` | required|string|max:120 |
| `role` | nullable|string|max:80 |
| `department_id` | nullable|exists:departments,id |
| `shift` | nullable|in:Morning,Afternoon,Night,Rotating |
| `phone` | nullable|string|max:40 |
| `email` | nullable|email|max:120 |
| `status` | nullable|in:On Duty,Off Duty,On Leave |
| `experience_years` | nullable|integer|between:0,60 |
| `rating` | nullable|numeric|between:0,5 |

</details>

<details><summary><code>PUT /api/doctors/{doctor}</code> — body</summary>

| Field | Rules |
|---|---|
| `name` | sometimes|required|string|max:120 |
| `role` | nullable|string|max:80 |
| `department_id` | nullable|exists:departments,id |
| `shift` | nullable|in:Morning,Afternoon,Night,Rotating |
| `phone` | nullable|string|max:40 |
| `email` | nullable|email|max:120 |
| `status` | nullable|in:On Duty,Off Duty,On Leave |
| `experience_years` | nullable|integer|between:0,60 |
| `rating` | nullable|numeric|between:0,5 |

</details>

<details><summary><code>PUT /api/doctors/{doctor}/schedule</code> — body</summary>

| Field | Rules |
|---|---|
| `days` | required|array|min:1|max:7 |
| `days.*.weekday` | required|integer|between:0,6 |
| `days.*.type` | required|in:avail,off,oncall,leave |
| `days.*.label` | required|string|max:20 |

</details>

### Wards, beds & admissions

| Method | URL | Access | What it does |
|---|---|---|---|
| `GET` | `/api/wards` | `wards,view` | List / search |
| `GET` | `/api/wards/admissions` | `wards,view` | Current admissions (?all=1 includes discharged) |
| `POST` | `/api/wards/admissions` | `wards,edit` | Admit a patient to a bed |
| `PUT` | `/api/wards/admissions/{admission}` | `wards,edit` | Change clinical status (Monitoring/Critical/Observation/Stable) |
| `POST` | `/api/wards/admissions/{admission}/discharge` | `wards,edit` | Discharge a patient and free the bed |
| `POST` | `/api/wards/admissions/{admission}/transfer` | `wards,edit` | Move a patient to another ward/bed |
| `GET` | `/api/wards/{ward}/beds` | `wards,view` | Beds of a ward (?available=1 for free beds only) |
| `POST` | `/api/wards` | `wards,manage` | Create |
| `PUT` | `/api/wards/{ward}` | `wards,manage` | Update |
| `DELETE` | `/api/wards/{ward}` | `wards,manage` | Delete |

<details><summary><code>POST /api/wards/admissions</code> — body</summary>

| Field | Rules |
|---|---|
| `patient_id` | required|exists:patients,id |
| `ward_id` | required|exists:wards,id |
| `bed_id` | required|exists:beds,id |
| `doctor_id` | nullable|exists:doctors,id |
| `admission_type` | nullable|string|max:60 |
| `admitted_at` | nullable|date |
| `notes` | nullable|string |

</details>

<details><summary><code>PUT /api/wards/admissions/{admission}</code> — body</summary>

| Field | Rules |
|---|---|
| `status` | required|in:Monitoring,Critical,Observation,Stable |

</details>

<details><summary><code>POST /api/wards/admissions/{admission}/discharge</code> — body</summary>

| Field | Rules |
|---|---|
| `discharge_date` | nullable|date |
| `discharge_type` | nullable|string|max:80 |
| `follow_up_date` | nullable|date |
| `discharge_summary` | nullable|string |

</details>

<details><summary><code>POST /api/wards/admissions/{admission}/transfer</code> — body</summary>

| Field | Rules |
|---|---|
| `ward_id` | required|exists:wards,id |
| `bed_id` | required|exists:beds,id |

</details>

<details><summary><code>POST /api/wards</code> — body</summary>

| Field | Rules |
|---|---|
| `name` | required|string|max:60 |
| `department_id` | nullable|exists:departments,id |
| `nurse_in_charge` | nullable|string|max:120 |
| `color` | nullable|string|max:9 |
| `total_beds` | required|integer|between:1,200 |

</details>

<details><summary><code>PUT /api/wards/{ward}</code> — body</summary>

| Field | Rules |
|---|---|
| `name` | sometimes|required|string|max:60 |
| `department_id` | nullable|exists:departments,id |
| `nurse_in_charge` | nullable|string|max:120 |
| `color` | nullable|string|max:9 |

</details>

### Beds

| Method | URL | Access | What it does |
|---|---|---|---|
| `PUT` | `/api/beds/{bed}` | `wards,edit` | Reserve / release / maintenance a bed |

<details><summary><code>PUT /api/beds/{bed}</code> — body</summary>

| Field | Rules |
|---|---|
| `status` | required|in:available,reserved,maintenance |

</details>

### Laboratory

| Method | URL | Access | What it does |
|---|---|---|---|
| `GET` | `/api/lab/stats` | `laboratory,view` | KPI numbers for the page header cards |
| `GET` | `/api/lab/orders` | `laboratory,view` | List lab orders |
| `POST` | `/api/lab/orders` | `laboratory,create` | Create lab order(s) — accepts lab_test_ids[] for several tests |
| `PUT` | `/api/lab/orders/{order}` | `laboratory,edit` | Update order status / priority |
| `POST` | `/api/lab/orders/{order}/result` | `laboratory,edit` | Record results (rows[]) and mark the order Ready |
| `DELETE` | `/api/lab/orders/{order}` | `laboratory,delete` | Delete a lab order |
| `GET` | `/api/lab/results` | `laboratory,view` | Orders that have results |
| `GET` | `/api/lab/catalogue` | `laboratory,view` | Test catalogue |
| `POST` | `/api/lab/catalogue` | `laboratory,manage` | Add catalogue test |
| `PUT` | `/api/lab/catalogue/{test}` | `laboratory,manage` | Edit catalogue test |
| `DELETE` | `/api/lab/catalogue/{test}` | `laboratory,manage` | Delete catalogue test |

<details><summary><code>POST /api/lab/orders</code> — body</summary>

| Field | Rules |
|---|---|
| `patient_id` | required|exists:patients,id |
| `lab_test_id` | required_without:lab_test_ids|exists:lab_tests,id |
| `lab_test_ids` | required_without:lab_test_id|array|min:1|max:20 |
| `lab_test_ids.*` | exists:lab_tests,id |
| `doctor_id` | nullable|exists:doctors,id |
| `priority` | nullable|in:Routine,Urgent,STAT |
| `notes` | nullable|string |

</details>

<details><summary><code>PUT /api/lab/orders/{order}</code> — body</summary>

| Field | Rules |
|---|---|
| `status` | sometimes|in:Ordered,Sample collected,Processing,Ready,Delivered |
| `priority` | sometimes|in:Routine,Urgent,STAT |
| `notes` | nullable|string |

</details>

<details><summary><code>POST /api/lab/orders/{order}/result</code> — body</summary>

| Field | Rules |
|---|---|
| `critical` | nullable|boolean |
| `rows` | required|array|min:1 |
| `rows.*.param` | required|string|max:80 |
| `rows.*.value` | required|string|max:40 |
| `rows.*.unit` | nullable|string|max:40 |
| `rows.*.ref` | nullable|string|max:60 |
| `rows.*.flag` | nullable|in:H,L,N |

</details>

<details><summary><code>POST /api/lab/catalogue</code> — body</summary>

| Field | Rules |
|---|---|
| `name` | required|string|max:120|unique:lab_tests,name |
| `category` | required|string|max:60 |
| `sample` | nullable|string|max:60 |
| `turnaround` | nullable|string|max:40 |
| `reference_range` | nullable|string|max:120 |
| `price` | nullable|numeric|min:0 |

</details>

<details><summary><code>PUT /api/lab/catalogue/{test}</code> — body</summary>

| Field | Rules |
|---|---|
| `name` | sometimes|required|string|max:120|unique:lab_tests,name |
| `category` | sometimes|required|string|max:60 |
| `sample` | nullable|string|max:60 |
| `turnaround` | nullable|string|max:40 |
| `reference_range` | nullable|string|max:120 |
| `price` | nullable|numeric|min:0 |

</details>

### Pharmacy

| Method | URL | Access | What it does |
|---|---|---|---|
| `GET` | `/api/pharmacy/inventory` | `pharmacy,view` | Medicine inventory (?q= &category= &status=) |
| `GET` | `/api/pharmacy/low-stock` | `pharmacy,view` | Medicines below reorder level |
| `GET` | `/api/pharmacy/prescriptions` | `pharmacy,view` | List prescriptions |
| `GET` | `/api/pharmacy/dispensing` | `pharmacy,view` | Dispensing log |
| `POST` | `/api/pharmacy/prescriptions` | `pharmacy,create` | Create prescription (items[]) |
| `POST` | `/api/pharmacy/prescriptions/{prescription}/dispense` | `pharmacy,edit` | Dispense a prescription (decrements stock, writes dispensing log) |
| `POST` | `/api/pharmacy/prescriptions/{prescription}/cancel` | `pharmacy,edit` | Cancel a pending prescription |
| `POST` | `/api/pharmacy/inventory` | `pharmacy,manage` | Add medicine |
| `PUT` | `/api/pharmacy/inventory/{medicine}` | `pharmacy,manage` | Edit medicine |
| `POST` | `/api/pharmacy/inventory/{medicine}/restock` | `pharmacy,manage` | Add stock to a medicine |
| `DELETE` | `/api/pharmacy/inventory/{medicine}` | `pharmacy,manage` | Remove medicine |

<details><summary><code>POST /api/pharmacy/prescriptions</code> — body</summary>

| Field | Rules |
|---|---|
| `patient_id` | required|exists:patients,id |
| `doctor_id` | nullable|exists:doctors,id |
| `notes` | nullable|string |
| `items` | required|array|min:1 |
| `items.*.medicine_id` | required|exists:medicines,id |
| `items.*.quantity` | required|integer|min:1|max:10000 |
| `items.*.instructions` | nullable|string|max:255 |

</details>

<details><summary><code>POST /api/pharmacy/inventory</code> — body</summary>

| Field | Rules |
|---|---|
| `name` | required|string|max:120 |
| `strength` | nullable|string|max:40 |
| `category` | nullable|string|max:60 |
| `stock` | nullable|integer|min:0 |
| `reorder_level` | nullable|integer|min:0 |
| `expiry` | nullable|date |
| `unit_price` | nullable|numeric|min:0 |
| `supplier` | nullable|string|max:120 |

</details>

<details><summary><code>PUT /api/pharmacy/inventory/{medicine}</code> — body</summary>

| Field | Rules |
|---|---|
| `name` | sometimes|required|string|max:120 |
| `strength` | nullable|string|max:40 |
| `category` | nullable|string|max:60 |
| `stock` | nullable|integer|min:0 |
| `reorder_level` | nullable|integer|min:0 |
| `expiry` | nullable|date |
| `unit_price` | nullable|numeric|min:0 |
| `supplier` | nullable|string|max:120 |

</details>

<details><summary><code>POST /api/pharmacy/inventory/{medicine}/restock</code> — body</summary>

| Field | Rules |
|---|---|
| `quantity` | required|integer|min:1|max:100000 |
| `supplier` | nullable|string|max:120 |

</details>

### Billing

| Method | URL | Access | What it does |
|---|---|---|---|
| `GET` | `/api/billing/summary` | `billing,view` | Billing summary cards |
| `GET` | `/api/billing/invoices` | `billing,view` | List invoices |
| `GET` | `/api/billing/invoices/{invoice}` | `billing,view` | Invoice with line items |
| `GET` | `/api/billing/payments` | `billing,view` | List payments |
| `GET` | `/api/billing/claims` | `billing,view` | Insurance claims |
| `POST` | `/api/billing/invoices` | `billing,create` | Create invoice (items[]) |
| `POST` | `/api/billing/invoices/{invoice}/payments` | `billing,create` | Record a payment (partial allowed) |
| `POST` | `/api/billing/claims` | `billing,create` | Submit claim |
| `PUT` | `/api/billing/invoices/{invoice}` | `billing,edit` | Edit due date / notes |
| `PUT` | `/api/billing/claims/{claim}` | `billing,edit` | Approve / reject claim |
| `DELETE` | `/api/billing/invoices/{invoice}` | `billing,delete` | Delete an unpaid invoice |

<details><summary><code>POST /api/billing/invoices</code> — body</summary>

| Field | Rules |
|---|---|
| `patient_id` | required|exists:patients,id |
| `doctor_id` | nullable|exists:doctors,id |
| `type` | nullable|string|max:40 |
| `due_on` | nullable|date|after_or_equal:today |
| `tax_rate` | nullable|numeric|between:0,100 |
| `insurance_provider` | nullable|string|max:120 |
| `notes` | nullable|string |
| `items` | required|array|min:1 |
| `items.*.description` | required|string|max:200 |
| `items.*.quantity` | required|integer|min:1|max:10000 |
| `items.*.unit_price` | required|numeric|min:0 |

</details>

<details><summary><code>POST /api/billing/invoices/{invoice}/payments</code> — body</summary>

| Field | Rules |
|---|---|
| `amount` | nullable|numeric|min:0.01 |
| `method` | nullable|in:Cash,Card,Insurance,Bank transfer,Mobile money |

</details>

<details><summary><code>POST /api/billing/claims</code> — body</summary>

| Field | Rules |
|---|---|
| `patient_id` | required|exists:patients,id |
| `invoice_id` | nullable|exists:invoices,id |
| `insurer` | required|string|max:120 |
| `policy_number` | nullable|string|max:60 |
| `claimed` | required|numeric|min:0 |

</details>

<details><summary><code>PUT /api/billing/invoices/{invoice}</code> — body</summary>

| Field | Rules |
|---|---|
| `due_on` | sometimes|date |
| `notes` | nullable|string |
| `insurance_provider` | nullable|string|max:120 |

</details>

<details><summary><code>PUT /api/billing/claims/{claim}</code> — body</summary>

| Field | Rules |
|---|---|
| `status` | required|in:Pending,Submitted,Approved,Rejected |
| `approved` | nullable|numeric|min:0 |

</details>

### Reports

| Method | URL | Access | What it does |
|---|---|---|---|
| `GET` | `/api/reports` | `reports,view` | All report datasets for a month (?month=YYYY-MM) |

### Settings & administration

| Method | URL | Access | What it does |
|---|---|---|---|
| `GET` | `/api/settings` | `settings,view` | All key/value settings |
| `PUT` | `/api/settings` | `settings,edit` | Save key/value settings { settings:{key:value} } |
| `GET` | `/api/settings/export` | `settings,manage` | Download a JSON backup |
| `GET` | `/api/settings/audit` | `settings,view` | Audit log (?q= &level= &limit=) |
| `GET` | `/api/settings/departments` | `settings,view` | List departments |
| `POST` | `/api/settings/departments` | `settings,create` | Create department |
| `PUT` | `/api/settings/departments/{department}` | `settings,edit` | Edit department |
| `DELETE` | `/api/settings/departments/{department}` | `settings,delete` | Delete department |
| `GET` | `/api/settings/roles` | `settings,view` | Roles + permission levels |
| `POST` | `/api/settings/roles` | `settings,create` | Create role |
| `PUT` | `/api/settings/roles/{role}` | `settings,edit` | Change a role's permissions |
| `DELETE` | `/api/settings/roles/{role}` | `settings,delete` | Delete role |
| `GET` | `/api/settings/users` | `settings,view` | List users |
| `POST` | `/api/settings/users` | `settings,create` | Create user (returns a temporary password if none given) |
| `PUT` | `/api/settings/users/{user}` | `settings,edit` | Edit user / activate / deactivate |
| `POST` | `/api/settings/users/{user}/reset-password` | `settings,edit` | Generate a new temporary password |
| `DELETE` | `/api/settings/users/{user}` | `settings,delete` | Delete user |

<details><summary><code>PUT /api/settings</code> — body</summary>

| Field | Rules |
|---|---|
| `settings` | required|array|max:300 |

</details>

<details><summary><code>POST /api/settings/departments</code> — body</summary>

| Field | Rules |
|---|---|
| `name` | required|string|max:80|unique:departments,name |
| `head_name` | nullable|string|max:120 |
| `bed_capacity` | nullable|integer|min:0|max:2000 |
| `status` | nullable|in:Active,Maintenance,Inactive |

</details>

<details><summary><code>PUT /api/settings/departments/{department}</code> — body</summary>

| Field | Rules |
|---|---|
| `name` | sometimes|required|string|max:80|unique:departments,name, |
| `head_name` | nullable|string|max:120 |
| `bed_capacity` | nullable|integer|min:0|max:2000 |
| `status` | nullable|in:Active,Maintenance,Inactive |

</details>

<details><summary><code>POST /api/settings/roles</code> — body</summary>

| Field | Rules |
|---|---|
| `name` | required|string|max:60|unique:roles,name |
| `pill_class` | nullable|string|max:20 |

</details>

<details><summary><code>PUT /api/settings/roles/{role}</code> — body</summary>

| Field | Rules |
|---|---|
| `name` | required|string|max:60|unique:roles,name |
| `pill_class` | nullable|string|max:20 |

</details>

<details><summary><code>POST /api/settings/users</code> — body</summary>

| Field | Rules |
|---|---|
| `name` | required|string|max:120 |
| `email` | required|email|unique:users,email |
| `role_id` | required|exists:roles,id |
| `department_id` | nullable|exists:departments,id |
| `phone` | nullable|string|max:40 |
| `status` | nullable|in:Active,Inactive |
| `password` | nullable|string|min:8 |

</details>

<details><summary><code>PUT /api/settings/users/{user}</code> — body</summary>

| Field | Rules |
|---|---|
| `name` | sometimes|required|string|max:120 |
| `email` | sometimes|required|email|unique:users,email, |
| `role_id` | sometimes|nullable|exists:roles,id |
| `department_id` | nullable|exists:departments,id |
| `phone` | nullable|string|max:40 |
| `status` | sometimes|in:Active,Inactive,Pending |

</details>
