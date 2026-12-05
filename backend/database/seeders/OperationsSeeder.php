<?php

namespace Database\Seeders;

use App\Models\{AuditLog, Dispensing, InsuranceClaim, Invoice, InvoiceItem, LabOrder, LabResult, LabTest, Medicine, Patient, Payment, Prescription, PrescriptionItem};
use Illuminate\Database\Seeder;

class OperationsSeeder extends Seeder
{
    public function run(): void
    {
        $this->lab();
        $this->pharmacy();
        $this->billing();
        $this->audit();
    }

    private function lab(): void
    {
        foreach (Demo::data('catalogue') as $t) {
            LabTest::updateOrCreate(['name' => $t['name']], [
                'category' => $t['cat'], 'sample' => $t['sample'], 'turnaround' => $t['tat'], 'reference_range' => $t['ref'], 'price' => $t['price'],
            ]);
        }
        $n = 0;
        foreach (Demo::data('orders') as $o) {
            $test = LabTest::firstOrCreate(['name' => $o['test']], ['category' => $o['type']]);
            LabOrder::updateOrCreate(['code' => $o['id']], [
                'patient_id' => Demo::patient($o['patient'])->id, 'lab_test_id' => $test->id,
                'doctor_id' => Demo::doctor($o['doctor'])?->id, 'priority' => $o['priority'], 'status' => $o['status'],
                'ordered_at' => Demo::dt($o['date'])->setTime(8 + $n++, 15),
            ]);
        }
        foreach (Demo::data('labResults') as $r) {
            if ($order = LabOrder::where('code', $r['id'])->first()) {
                LabResult::updateOrCreate(['lab_order_id' => $order->id], [
                    'critical' => $r['critical'], 'result_rows' => $r['rows'], 'reported_at' => $order->ordered_at->copy()->addHours(3),
                ]);
            }
        }
    }

    private function pharmacy(): void
    {
        $low = collect(Demo::data('lowStock'))->keyBy('name');
        foreach (Demo::data('inventory') as $m) {
            $label = trim($m['name'] . ' ' . $m['dosage']);
            $extra = $low[$label] ?? null;
            Medicine::updateOrCreate(['name' => $m['name'], 'strength' => $m['dosage']], [
                'category' => $m['category'], 'stock' => $m['stock'], 'reorder_level' => $m['reorder'],
                'expiry' => Demo::monthYear($m['expiry']), 'unit_price' => $m['price'],
                'supplier' => $extra['supplier'] ?? 'PharmaDist NL',
                'last_ordered' => $extra ? Demo::dt($extra['lastOrdered']) : null,
            ]);
        }

        foreach (Demo::data('prescriptions') as $rx) {
            $p = Prescription::updateOrCreate(['code' => $rx['id']], [
                'patient_id' => Demo::patient($rx['patient'])->id, 'doctor_id' => Demo::doctor($rx['doctor'])?->id,
                'status' => $rx['status'], 'prescribed_at' => Demo::dt($rx['date'])->setTime(9, 0),
            ]);
            if ($p->items()->exists()) continue;
            foreach ($rx['drugs'] as $i => $drug) {
                preg_match('/^(.*) x(\d+)$/', $drug, $m);
                $label = trim($m[1] ?? $drug);
                $qty = (int) ($m[2] ?? 1);
                $done = $rx['status'] === 'Dispensed' || ($rx['status'] === 'Partially dispensed' && $i === 0);
                PrescriptionItem::create([
                    'prescription_id' => $p->id, 'medicine_id' => Medicine::findByLabel($label)?->id, 'label' => $label,
                    'quantity' => $qty, 'dispensed' => $done ? $qty : 0,
                ]);
            }
        }

        foreach (Demo::data('dispensing') as $d) {
            Dispensing::updateOrCreate(['code' => $d['ref']], [
                'patient_id' => Demo::patient($d['patient'])->id, 'medicine_id' => Medicine::findByLabel($d['medicine'])?->id,
                'medicine_label' => $d['medicine'], 'quantity' => $d['qty'], 'doctor_id' => Demo::doctor($d['doctor'])?->id,
                'dispensed_by' => $d['by'], 'dispensed_at' => Demo::todayAt($d['time']), 'status' => $d['status'],
            ]);
        }
    }

    private function billing(): void
    {
        $paidBy = collect(Demo::data('payments'))->groupBy('inv');
        foreach (Demo::data('invoices') as $i) {
            $total = Demo::money($i['amount']);
            $patient = Demo::patient($i['patient']);
            $inv = Invoice::updateOrCreate(['code' => $i['id']], [
                'patient_id' => $patient->id, 'doctor_id' => Demo::doctor($i['doctor'])?->id, 'type' => $i['type'],
                'issued_on' => Demo::dt($i['issued'])->toDateString(), 'due_on' => Demo::dt($i['due'])->toDateString(),
                'subtotal' => $total, 'tax' => 0, 'total' => $total, 'paid' => 0,
                'insurance_provider' => $i['insurance'] === 'None' ? null : $i['insurance'], 'status' => $i['status'],
            ]);
            if (!$inv->items()->exists()) {
                InvoiceItem::create(['invoice_id' => $inv->id, 'description' => $i['type'] . ' services', 'quantity' => 1, 'unit_price' => $total]);
            }
            if ($i['insurance'] !== 'None' && !$patient->insurance_provider) $patient->update(['insurance_provider' => $i['insurance']]);

            foreach ($paidBy[$i['id']] ?? [] as $p) {
                Payment::updateOrCreate(['code' => $p['ref']], [
                    'invoice_id' => $inv->id, 'patient_id' => $patient->id, 'amount' => Demo::money($p['amount']), 'method' => $p['method'],
                    'paid_at' => Demo::dt($p['datetime']), 'received_by' => $p['by'], 'status' => $p['status'],
                ]);
            }
            // A "Paid" invoice with no payment row (sample data) gets one so the books balance.
            if ($i['status'] === 'Paid' && !$inv->payments()->exists()) {
                Payment::create(['code' => 'SEED-' . $inv->id, 'invoice_id' => $inv->id, 'patient_id' => $patient->id, 'amount' => $total,
                    'method' => 'Card', 'paid_at' => Demo::dt($i['issued'])->setTime(14, 30), 'received_by' => 'Finance Desk', 'status' => 'Completed']);
            }
            $inv->forceFill(['paid' => (float) $inv->payments()->where('status', 'Completed')->sum('amount')])->save();
        }
        // fix the placeholder code on synthesised payments
        Payment::where('code', 'like', 'SEED-%')->get()->each(fn ($p, $k) => $p->update(['code' => '#PAY-' . (6590 - $k)]));

        foreach (Demo::data('insurance') as $c) {
            InsuranceClaim::updateOrCreate(['code' => $c['id']], [
                'patient_id' => Demo::patient($c['patient'])->id, 'insurer' => $c['insurer'], 'policy_number' => $c['policy'],
                'claimed' => Demo::money($c['claimed']), 'approved' => $c['approved'] === '—' ? null : Demo::money($c['approved']),
                'submitted_on' => Demo::dt($c['submitted'])->toDateString(), 'status' => $c['status'],
            ]);
        }
    }

    private function audit(): void
    {
        $levels = ['var(--red)' => 'red', 'var(--green)' => 'green', 'var(--amber)' => 'amber', 'var(--accent)' => 'accent', 'var(--muted)' => 'muted'];
        foreach (array_reverse(Demo::data('auditEntries')) as $e) {
            AuditLog::create([
                'actor' => $e['user'], 'action' => $e['text'], 'level' => $levels[$e['color']] ?? 'accent',
                'ip' => null, 'created_at' => Demo::dt($e['time']),
            ]);
        }
    }
}
