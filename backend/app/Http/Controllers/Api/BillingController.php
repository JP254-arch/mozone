<?php

namespace App\Http\Controllers\Api;

use App\Helpers\Fmt;
use App\Helpers\Codes;

use App\Models\{AuditLog, InsuranceClaim, Invoice, InvoiceItem, Patient, Payment};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class BillingController extends ApiController
{
    // ---------- Invoices ----------
    public function invoices(Request $request)
    {
        // Pending invoices past their due date become Overdue
        Invoice::where('status', 'Pending')->whereDate('due_on', '<', today())->update(['status' => 'Overdue']);

        $q = Invoice::with(['patient', 'doctor'])->orderByDesc('issued_on')->orderByDesc('id');
        if ($s = trim((string) $request->query('q'))) {
            $q->where(fn ($w) => $w->where('code', 'like', "%$s%")
                ->orWhereHas('patient', fn ($p) => $p->where('first_name', 'like', "%$s%")->orWhere('last_name', 'like', "%$s%")));
        }
        if ($st = $request->query('status')) $q->where('status', $st);
        if ($t = $request->query('type')) $q->where('type', $t);
        return $q->limit(500)->get()->map->view();
    }

    public function showInvoice(Invoice $invoice)
    {
        return $invoice->load(['patient', 'doctor', 'items'])->detail();
    }

    public function storeInvoice(Request $request)
    {
        $data = $request->validate([
            'patient_id' => 'required|exists:patients,id', 'doctor_id' => 'nullable|exists:doctors,id',
            'type' => 'nullable|string|max:40', 'due_on' => 'nullable|date|after_or_equal:today',
            'tax_rate' => 'nullable|numeric|between:0,100', 'insurance_provider' => 'nullable|string|max:120', 'notes' => 'nullable|string',
            'items' => 'required|array|min:1', 'items.*.description' => 'required|string|max:200',
            'items.*.quantity' => 'required|integer|min:1|max:10000', 'items.*.unit_price' => 'required|numeric|min:0',
        ]);

        $invoice = DB::transaction(function () use ($data) {
            $subtotal = collect($data['items'])->sum(fn ($i) => $i['quantity'] * $i['unit_price']);
            $tax = round($subtotal * (($data['tax_rate'] ?? 0) / 100), 2);
            $patient = Patient::find($data['patient_id']);
            $invoice = Invoice::create([
                'code' => Codes::next(Invoice::class, '#INV-' . date('Y') . '-', 1, 4),
                'patient_id' => $patient->id, 'doctor_id' => $data['doctor_id'] ?? $patient->doctor_id,
                'type' => $data['type'] ?? 'Consultation', 'issued_on' => today(), 'due_on' => $data['due_on'] ?? today()->addDays(30),
                'subtotal' => round($subtotal, 2), 'tax' => $tax, 'total' => round($subtotal + $tax, 2), 'paid' => 0,
                'insurance_provider' => $data['insurance_provider'] ?? $patient->insurance_provider, 'status' => 'Pending',
                'notes' => $data['notes'] ?? null,
            ]);
            foreach ($data['items'] as $i) {
                InvoiceItem::create(['invoice_id' => $invoice->id, 'description' => $i['description'],
                    'quantity' => $i['quantity'], 'unit_price' => $i['unit_price']]);
            }
            return $invoice;
        });
        AuditLog::record("Created invoice {$invoice->code} (" . Fmt::money($invoice->total) . ')', 'accent');
        return $this->created($invoice->load(['patient', 'doctor', 'items'])->detail());
    }

    public function updateInvoice(Request $request, Invoice $invoice)
    {
        $data = $request->validate(['due_on' => 'sometimes|date', 'notes' => 'nullable|string', 'insurance_provider' => 'nullable|string|max:120']);
        $invoice->update($data);
        $invoice->refreshStatus();
        return $invoice->load(['patient', 'doctor'])->view();
    }

    public function destroyInvoice(Invoice $invoice)
    {
        if ($invoice->payments()->exists()) {
            return $this->fail('An invoice with payments cannot be deleted.', 422);
        }
        AuditLog::record("Deleted invoice {$invoice->code}", 'red');
        $invoice->delete();
        return $this->deleted();
    }

    // ---------- Payments ----------
    public function payments()
    {
        return Payment::with(['invoice', 'patient'])->orderByDesc('paid_at')->limit(300)->get()->map->view();
    }

    public function pay(Request $request, Invoice $invoice)
    {
        $balance = round($invoice->total - $invoice->paid, 2);
        if ($balance <= 0) {
            return $this->fail('This invoice is already fully paid.', 422);
        }
        $data = $request->validate([
            'amount' => 'nullable|numeric|min:0.01', 'method' => 'nullable|in:Cash,Card,Insurance,Bank transfer,Mobile money',
        ]);
        $amount = round($data['amount'] ?? $balance, 2);
        if ($amount > $balance) {
            return response()->json(['message' => 'Payment exceeds the outstanding balance of ' . Fmt::money($balance) . '.',
                'errors' => ['amount' => ['Payment exceeds the outstanding balance.']]], 422);
        }
        $payment = Payment::create([
            'code' => Codes::next(Payment::class, '#PAY-', 6601), 'invoice_id' => $invoice->id, 'patient_id' => $invoice->patient_id,
            'amount' => $amount, 'method' => $data['method'] ?? 'Cash', 'paid_at' => now(),
            'received_by' => $request->user()->name, 'status' => 'Completed',
        ]);
        $invoice->refreshStatus();
        AuditLog::record("Recorded payment {$payment->code} of " . Fmt::money($amount) . " on {$invoice->code}", 'green');
        return $this->created(['payment' => $payment->load(['invoice', 'patient'])->view(), 'invoice' => $invoice->load(['patient', 'doctor'])->view()]);
    }

    // ---------- Insurance claims ----------
    public function claims()
    {
        return InsuranceClaim::with('patient')->orderByDesc('submitted_on')->orderByDesc('id')->limit(300)->get()->map->view();
    }

    public function storeClaim(Request $request)
    {
        $data = $request->validate([
            'patient_id' => 'required|exists:patients,id', 'invoice_id' => 'nullable|exists:invoices,id',
            'insurer' => 'required|string|max:120', 'policy_number' => 'nullable|string|max:60', 'claimed' => 'required|numeric|min:0',
        ]);
        $claim = InsuranceClaim::create($data + ['code' => Codes::next(InsuranceClaim::class, '#CLM-', 8801), 'submitted_on' => today(), 'status' => 'Submitted']);
        AuditLog::record("Submitted insurance claim {$claim->code}", 'accent');
        return $this->created($claim->load('patient')->view());
    }

    public function updateClaim(Request $request, InsuranceClaim $claim)
    {
        $data = $request->validate(['status' => 'required|in:Pending,Submitted,Approved,Rejected', 'approved' => 'nullable|numeric|min:0']);
        if ($data['status'] === 'Rejected') $data['approved'] = 0;
        $claim->update($data);
        AuditLog::record("Claim {$claim->code} → {$claim->status}", $claim->status === 'Rejected' ? 'red' : 'accent');
        return $claim->load('patient')->view();
    }

    // ---------- Summary cards ----------
    public function summary()
    {
        $open = Invoice::where('status', '!=', 'Paid')->get();
        return [
            'outstanding' => round($open->sum(fn ($i) => $i->total - $i->paid), 2),
            'outstanding_count' => $open->count(),
            'collected_today' => (float) Payment::whereDate('paid_at', today())->where('status', 'Completed')->sum('amount'),
            'overdue_total' => round($open->where('status', 'Overdue')->sum(fn ($i) => $i->total - $i->paid), 2),
            'overdue_count' => $open->where('status', 'Overdue')->count(),
            'pending_claims' => InsuranceClaim::whereIn('status', ['Pending', 'Submitted'])->count(),
            'invoiced_month' => (float) Invoice::whereYear('issued_on', now()->year)->whereMonth('issued_on', now()->month)->sum('total'),
        ];
    }
}
