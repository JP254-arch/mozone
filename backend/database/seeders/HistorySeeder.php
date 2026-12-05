<?php

namespace Database\Seeders;

use App\Models\{Admission, Appointment, Bed, Department, Doctor, InvoiceItem, Invoice, LabOrder, LabResult, LabTest, OccupancySnapshot, Patient, Payment};
use Illuminate\Database\Seeder;

/**
 * Generates deterministic past activity (previous 4 months + earlier this month) so that the
 * Reports page has real figures to aggregate. Safe to skip: set HMS_SEED_HISTORY=false in .env.
 */
class HistorySeeder extends Seeder
{
    private const FIRST = ['Ada', 'Ben', 'Carla', 'Dan', 'Eve', 'Femi', 'Gina', 'Hugo', 'Ivy', 'Jon', 'Kemi', 'Liam', 'Mia', 'Noah', 'Ola', 'Pia', 'Quin', 'Rosa', 'Sam', 'Tara', 'Uzo', 'Vera', 'Will', 'Xena', 'Yara', 'Zane'];
    private const LAST = ['Adams', 'Brown', 'Chukwu', 'Diaz', 'Evans', 'Farah', 'Gomez', 'Hall', 'Ito', 'Jansen', 'Khan', 'Lopez', 'Mwangi', 'Nunez', 'Okoye', 'Perez', 'Quinn', 'Rossi', 'Singh', 'Tran', 'Usman', 'Vega', 'Wright', 'Xu', 'Young', 'Zhou'];
    private const COMPLAINTS = ['Hypertension', 'Diabetes Mellitus', 'Respiratory infection', 'Orthopaedic injury', 'Cardiac condition', 'Maternity care', 'Gastro-intestinal', 'Migraine / neurological'];
    private const TYPES = ['Consultation' => [60, 180], 'Admission' => [900, 4200], 'Laboratory' => [40, 260], 'Pharmacy' => [25, 400], 'Surgery' => [1500, 6000]];
    private const METHODS = ['Card', 'Cash', 'Insurance', 'Bank transfer'];

    public function run(): void
    {
        if (!filter_var(env('HMS_SEED_HISTORY', true), FILTER_VALIDATE_BOOLEAN)) return;
        mt_srand(2026);

        $docs = Doctor::where('code', 'like', '#D-%')->get();
        $depts = Department::whereIn('name', ['General Medicine', 'Cardiology', 'Orthopaedics', 'Maternity', 'Paediatrics', 'Neurology', 'ICU'])->get();
        $tests = LabTest::all();
        $wardBeds = Bed::with('ward')->where('status', 'available')->get();
        $seq = 9000;

        // spread activity from 4 months ago up to yesterday
        $start = now()->startOfMonth()->subMonths(4);
        $days = (int) $start->diffInDays(today());

        for ($n = 0; $n < 190; $n++) {
            $when = $start->copy()->addDays(mt_rand(0, max(1, $days - 1)))->setTime(mt_rand(8, 16), [0, 15, 30, 45][mt_rand(0, 3)]);
            if ($when->gte(today())) $when = today()->subDay()->setTime(10, 0);

            $doc = $docs->random();
            $dept = $doc->department ?? $depts->random();
            $patient = Patient::create([
                'code' => '#P-' . (++$seq), 'first_name' => self::FIRST[mt_rand(0, 25)], 'last_name' => self::LAST[mt_rand(0, 25)],
                'dob' => today()->subYears(mt_rand(1, 85))->subDays(mt_rand(0, 300)), 'gender' => mt_rand(0, 1) ? 'Male' : 'Female',
                'phone' => '+31 6 ' . mt_rand(1000, 9999) . ' ' . mt_rand(1000, 9999), 'department_id' => $dept->id, 'doctor_id' => $doc->id,
                'chief_complaint' => self::COMPLAINTS[mt_rand(0, 7)], 'status' => mt_rand(0, 2) ? 'Outpatient' : 'Discharged',
                'registered_on' => $when->toDateString(), 'visit_type' => 'Outpatient',
            ]);

            Appointment::create([
                'code' => 'H-A' . $seq, 'patient_id' => $patient->id, 'doctor_id' => $doc->id, 'department_id' => $dept->id,
                'scheduled_at' => $when, 'type' => ['Consultation', 'Follow-up', 'Routine check-up'][mt_rand(0, 2)],
                'status' => mt_rand(1, 10) === 1 ? 'Cancelled' : 'Completed',
            ]);

            if ($tests->isNotEmpty() && mt_rand(0, 2) === 0) {
                $order = LabOrder::create([
                    'code' => 'H-L' . $seq, 'patient_id' => $patient->id, 'lab_test_id' => $tests->random()->id, 'doctor_id' => $doc->id,
                    'priority' => 'Routine', 'status' => 'Delivered', 'ordered_at' => $when->copy()->addHour(),
                ]);
                LabResult::create(['lab_order_id' => $order->id, 'critical' => false, 'reported_at' => $when->copy()->addHours(5),
                    'result_rows' => [['param' => 'Result', 'value' => 'Within range', 'unit' => '', 'ref' => '', 'flag' => 'N']]]);
            }

            if (mt_rand(0, 3) === 0 && $wardBeds->isNotEmpty()) {
                $bed = $wardBeds->random();
                Admission::create([
                    'patient_id' => $patient->id, 'ward_id' => $bed->ward_id, 'bed_id' => null, 'doctor_id' => $doc->id,
                    'admission_type' => 'Planned admission', 'status' => 'Discharged', 'admitted_at' => $when,
                    'discharged_at' => $when->copy()->addDays(mt_rand(1, 6)), 'discharge_type' => 'Regular discharge — recovered',
                ]);
            }

            // invoice + payment
            $type = array_rand(self::TYPES);
            [$lo, $hi] = self::TYPES[$type];
            $total = round(mt_rand($lo * 100, $hi * 100) / 100, 2);
            $inv = Invoice::create([
                'code' => 'H-INV-' . $seq, 'patient_id' => $patient->id, 'doctor_id' => $doc->id, 'type' => $type,
                'issued_on' => $when->toDateString(), 'due_on' => $when->copy()->addDays(30)->toDateString(),
                'subtotal' => $total, 'tax' => 0, 'total' => $total, 'paid' => $total, 'status' => 'Paid',
            ]);
            InvoiceItem::create(['invoice_id' => $inv->id, 'description' => "$type services", 'quantity' => 1, 'unit_price' => $total]);
            Payment::create([
                'code' => 'H-PAY-' . $seq, 'invoice_id' => $inv->id, 'patient_id' => $patient->id, 'amount' => $total,
                'method' => self::METHODS[mt_rand(0, 3)], 'paid_at' => $when->copy()->addHours(2), 'received_by' => 'Finance Desk', 'status' => 'Completed',
            ]);
        }

        // tidy the synthetic codes into the normal formats
        foreach (['Appointment' => ['App\Models\Appointment', 'H-A', '#A-', 1001], 'LabOrder' => ['App\Models\LabOrder', 'H-L', '#L-', 4000],
                  'Invoice' => ['App\Models\Invoice', 'H-INV-', '#INV-HIST-', 1], 'Payment' => ['App\Models\Payment', 'H-PAY-', '#PAY-H', 1]] as [$model, $from, $to, $base]) {
            $i = $base;
            foreach ($model::where('code', 'like', $from . '%')->orderBy('id')->get() as $row) {
                $row->update(['code' => $to . str_pad((string) $i++, 4, '0', STR_PAD_LEFT)]);
            }
        }

        // occupancy snapshots: last 40 days, hovering around the real bed census
        $total = Bed::count();
        $occ = Bed::where('status', 'occupied')->count();
        for ($i = 40; $i >= 1; $i--) {
            $wobble = (int) round($total * (mt_rand(-6, 6) / 100));
            OccupancySnapshot::updateOrCreate(['snapshot_date' => today()->subDays($i)], ['occupied' => max(0, min($total, $occ + $wobble)), 'total' => $total]);
        }
        OccupancySnapshot::updateOrCreate(['snapshot_date' => today()], ['occupied' => $occ, 'total' => $total]);
    }
}
