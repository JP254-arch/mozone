<?php

namespace App\Http\Controllers\Api;

use App\Models\{AuditLog, InsuranceClaim, Invoice, InvoiceItem, Patient, Payment};
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Billing. All amounts are Kenyan shillings (KSh).
 *
 * How the money is kept consistent:
 *   - an invoice's "paid" is the sum of its Completed payments, recalculated after every payment change;
 *   - an invoice's status is worked out from the money and the due date (Paid · Overdue · Partial · Pending),
 *     except Cancelled, which is set by hand and only when nothing has been paid;
 *   - an approved insurance claim can be applied to its invoice as an "Insurance" payment, and is reversed again if the claim stops being approved.
 */
class BillingController extends ApiController
{
    private function kes(float $n): string
    {
        return 'KSh ' . number_format($n, 2);
    }

    private function nextCode(string $model, string $prefix, int $pad, int $start = 1): string
    {
        $re = '/^' . preg_quote($prefix, '/') . '(\d+)$/';
        $max = $model::get(['code'])->map(fn($m) => preg_match($re, (string) $m->code, $x) ? (int) $x[1] : 0)->max() ?? 0;
        return $prefix . str_pad((string) max($start, $max + 1), $pad, '0', STR_PAD_LEFT);
    }

    private function patientIds(string $s): array
    {
        return Patient::where(function ($w) use ($s) {
            $w->where('code', 'like', "%$s%")->orWhere('phone', 'like', "%$s%")->orWhere(function ($n) use ($s) {
                foreach (preg_split('/\s+/', $s) as $tok) {
                    $n->where(fn($t) => $t->where('first_name', 'like', "%$tok%")->orWhere('last_name', 'like', "%$tok%"));
                }
            });
        })->limit(500)->get()->map(fn($p) => (string) $p->id)->all();
    }

    private function page(Request $request): array
    {
        $request->validate(['page' => 'nullable|integer|min:1', 'per_page' => 'nullable|integer|min:5|max:100', 'from' => 'nullable|date', 'to' => 'nullable|date']);
        return [(int) $request->query('page', 1), (int) $request->query('per_page', 10)];
    }

    // =============================== stats

    public function summary()
    {
        $invoices = Invoice::get(['total', 'paid', 'status', 'due_on', 'issued_on']);
        $live = $invoices->reject(fn($i) => $i->status === 'Cancelled');
        $state = $live->mapWithKeys(fn($i) => [(string) $i->id => $i->effectiveStatus()]);
        $balance = fn($i) => max(0, round((float) $i->total - (float) $i->paid, 2));

        $open = $live->filter(fn($i) => $state[(string) $i->id] !== 'Paid');
        $overdue = $open->filter(fn($i) => $state[(string) $i->id] === 'Overdue');
        $pending = $open->reject(fn($i) => $state[(string) $i->id] === 'Overdue');

        $payments = Payment::where('status', 'Completed')->get(['amount', 'paid_at', 'invoice_id']);
        $sum = fn($from, $to) => round((float) $payments->filter(fn($p) => $p->paid_at && $p->paid_at->between($from, $to))->sum('amount'), 2);
        $weekStart = now()->startOfWeek(Carbon::MONDAY);
        $monthStart = now()->startOfMonth();

        $lastPaid = $payments->groupBy(fn($p) => (string) $p->invoice_id)->map(fn($g) => $g->max('paid_at'));
        $paidWeek = $state->filter(fn($s) => $s === 'Paid')->keys()
            ->filter(fn($id) => ($lp = $lastPaid->get($id)) && $lp->gte($weekStart))->count();

        $claims = InsuranceClaim::get(['status', 'claimed', 'approved']);
        $waiting = $claims->whereIn('status', ['Pending', 'Submitted']);

        return [
            'hospital' => config('hms.hospital_name'),
            'revenue_today' => $sum(today(), now()->endOfDay()),
            'revenue_yesterday' => $sum(today()->subDay(), today()->subDay()->endOfDay()),
            'revenue_week' => $sum($weekStart, now()->endOfDay()),
            'revenue_month' => $sum($monthStart, now()->endOfDay()),
            'billed_month' => round((float) $live->filter(fn($i) => $i->issued_on && $i->issued_on->gte($monthStart->copy()->startOfDay()))->sum('total'), 2),
            'paid_week' => $paidWeek,
            'paid_total' => $state->filter(fn($s) => $s === 'Paid')->count(),
            'pending_amount' => round((float) $pending->sum($balance), 2),
            'pending_count' => $pending->count(),
            'overdue_amount' => round((float) $overdue->sum($balance), 2),
            'overdue_count' => $overdue->count(),
            'overdue_30' => $overdue->filter(fn($i) => $i->due_on && $i->due_on->lt(today()->subDays(30)))->count(),
            'outstanding' => round((float) $open->sum($balance), 2),
            'invoices' => $live->count(),
            'cancelled' => $invoices->count() - $live->count(),
            'claims_waiting' => $waiting->count(),
            'claims_waiting_amount' => round((float) $waiting->sum('claimed'), 2),
            'claims_approved_amount' => round((float) $claims->where('status', 'Approved')->sum('approved'), 2),
        ];
    }

    // =========================== invoices

    public function invoices(Request $request)
    {
        [$page, $per] = $this->page($request);
        $q = Invoice::orderByDesc('issued_on')->orderByDesc('id');
        if ($s = trim((string) $request->query('q'))) {
            $pids = $this->patientIds($s);
            $q->where(function ($w) use ($s, $pids) {
                $w->where('code', 'like', "%$s%");
                if ($pids)
                    $w->orWhereIn('patient_id', $pids);
            });
        }
        if ($t = $request->query('type'))
            $q->where('type', $t);
        if ($p = $request->query('patient_id'))
            $q->where('patient_id', (string) $p);
        if ($f = $request->query('from'))
            $q->where('issued_on', '>=', Carbon::parse($f)->startOfDay());
        if ($to = $request->query('to'))
            $q->where('issued_on', '<=', Carbon::parse($to)->endOfDay());

        $rows = $q->limit(5000)->get();
        if ($st = $request->query('status'))
            $rows = $rows->filter(fn($i) => $i->effectiveStatus() === $st)->values();

        $total = $rows->count();
        $live = $rows->reject(fn($i) => $i->status === 'Cancelled');
        $slice = $rows->slice(($page - 1) * $per, $per)->values();
        $slice->load(['patient', 'doctor']);

        return [
            'rows' => $slice->map->view()->values(),
            'total' => $total,
            'page' => $page,
            'per_page' => $per,
            'pages' => max(1, (int) ceil($total / $per)),
            'sum_billed' => round((float) $live->sum('total'), 2),
            'sum_balance' => round((float) $live->sum(fn($i) => $i->balance()), 2),
        ];
    }

    public function showInvoice(Invoice $invoice)
    {
        return $invoice->load(['patient', 'doctor', 'items', 'payments', 'claims'])->detail();
    }

    private function invoiceRules(bool $creating): array
    {
        $r = $creating ? 'required' : 'sometimes|required';
        return [
            'patient_id' => "$r|exists:patients,id",
            'doctor_id' => 'nullable|exists:doctors,id',
            'type' => "$r|in:" . implode(',', Invoice::TYPES),
            'issued_on' => "$r|date",
            'due_on' => "$r|date",
            'discount_pct' => 'nullable|numeric|between:0,100',
            'tax_rate' => 'nullable|numeric|between:0,100',
            'insurance_provider' => 'nullable|string|max:120',
            'insurance_number' => 'nullable|string|max:60',
            'insurance_covered' => 'nullable|numeric|min:0',
            'notes' => 'nullable|string|max:1000',
            'items' => "$r|array|min:1|max:100",
            'items.*.description' => 'required|string|max:200',
            'items.*.quantity' => 'required|numeric|min:0.01|max:100000',
            'items.*.unit_price' => 'required|numeric|min:0|max:100000000',
        ];
    }

    private function totals(array $items, float $discountPct, float $taxRate): array
    {
        $sub = round((float) collect($items)->sum(fn($i) => (float) $i['quantity'] * (float) $i['unit_price']), 2);
        $disc = round($sub * $discountPct / 100, 2);
        $tax = round(($sub - $disc) * $taxRate / 100, 2);
        return [$sub, $disc, $tax, round($sub - $disc + $tax, 2)];
    }

    private function saveItems(Invoice $inv, array $items): void
    {
        $inv->items()->delete();
        foreach ($items as $i) {
            InvoiceItem::create(['invoice_id' => (string) $inv->id, 'description' => $i['description'], 'quantity' => (float) $i['quantity'], 'unit_price' => (float) $i['unit_price']]);
        }
    }

    private function checkDates(array $data): void
    {
        if (isset($data['issued_on'], $data['due_on']) && Carbon::parse($data['due_on'])->lt(Carbon::parse($data['issued_on']))) {
            throw ValidationException::withMessages(['due_on' => 'The due date cannot be before the invoice date.']);
        }
    }

    private function recordPayment(Invoice $inv, float $amount, string $method, ?string $reference, ?string $by, $paidAt = null, string $status = 'Completed', ?string $notes = null): Payment
    {
        return Payment::create([
            'code' => $this->nextCode(Payment::class, '#PAY-', 4, 6601),
            'invoice_id' => (string) $inv->id,
            'patient_id' => (string) $inv->patient_id,
            'amount' => round($amount, 2),
            'method' => $method,
            'reference' => $reference,
            'paid_at' => $paidAt ? Carbon::parse($paidAt) : now(),
            'received_by' => $by,
            'status' => $status,
            'notes' => $notes,
        ]);
    }

    public function storeInvoice(Request $request)
    {
        $data = $request->validate($this->invoiceRules(true) + [
            'payment' => 'nullable|array',
            'payment.amount' => 'required_with:payment|numeric|min:0.01',
            'payment.method' => 'required_with:payment|in:' . implode(',', Payment::METHODS),
            'payment.reference' => 'nullable|string|max:80',
        ]);
        $this->checkDates($data);
        $taxRate = (float) ($data['tax_rate'] ?? config('hms.tax_rate', 0));
        [$sub, $disc, $tax, $total] = $this->totals($data['items'], (float) ($data['discount_pct'] ?? 0), $taxRate);
        if ($total <= 0)
            throw ValidationException::withMessages(['items' => 'The invoice total must be more than zero.']);
        $covered = round((float) ($data['insurance_covered'] ?? 0), 2);
        if ($covered > $total)
            throw ValidationException::withMessages(['insurance_covered' => 'Insurance cover cannot be more than the invoice total.']);
        if (!empty($data['payment']) && (float) $data['payment']['amount'] > $total + 0.001) {
            throw ValidationException::withMessages(['payment.amount' => 'The payment is more than the invoice total (' . $this->kes($total) . ').']);
        }
        $by = optional($request->user())->name;

        $inv = DB::transaction(function () use ($data, $sub, $disc, $tax, $total, $taxRate, $covered, $by) {
            $inv = Invoice::create([
                'code' => $this->nextCode(Invoice::class, '#INV-' . now()->year . '-', 4),
                'patient_id' => (string) $data['patient_id'],
                'doctor_id' => !empty($data['doctor_id']) ? (string) $data['doctor_id'] : null,
                'type' => $data['type'],
                'issued_on' => $data['issued_on'],
                'due_on' => $data['due_on'],
                'subtotal' => $sub,
                'discount_pct' => (float) ($data['discount_pct'] ?? 0),
                'discount_amount' => $disc,
                'tax_rate' => $taxRate,
                'tax' => $tax,
                'total' => $total,
                'paid' => 0,
                'status' => 'Pending',
                'insurance_provider' => $data['insurance_provider'] ?? null,
                'insurance_number' => $data['insurance_number'] ?? null,
                'insurance_covered' => $covered,
                'notes' => $data['notes'] ?? null,
                'created_by' => $by,
            ]);
            $this->saveItems($inv, $data['items']);
            if (!empty($data['payment'])) {
                $this->recordPayment($inv, (float) $data['payment']['amount'], $data['payment']['method'], $data['payment']['reference'] ?? null, $by);
            }
            $inv->refreshStatus();
            return $inv;
        });
        AuditLog::record("Created invoice {$inv->code} for " . $this->kes($total), 'accent');
        return $this->created($inv->load(['patient', 'doctor', 'items', 'payments', 'claims'])->detail());
    }

    public function updateInvoice(Request $request, Invoice $invoice)
    {
        if ($invoice->status === 'Cancelled')
            return $this->fail('A cancelled invoice cannot be edited. Reopen it first.', 422);
        $data = $request->validate($this->invoiceRules(false));
        $this->checkDates($data + ['issued_on' => $invoice->issued_on->toDateString(), 'due_on' => $invoice->due_on->toDateString()]);

        $items = $data['items'] ?? $invoice->items->map(fn($i) => ['quantity' => $i->quantity, 'unit_price' => $i->unit_price, 'description' => $i->description])->all();
        $taxRate = (float) ($data['tax_rate'] ?? $invoice->tax_rate);
        $discPct = (float) ($data['discount_pct'] ?? $invoice->discount_pct);
        [$sub, $disc, $tax, $total] = $this->totals($items, $discPct, $taxRate);
        if ($total <= 0)
            throw ValidationException::withMessages(['items' => 'The invoice total must be more than zero.']);

        $alreadyPaid = round((float) $invoice->payments()->where('status', 'Completed')->sum('amount'), 2);
        if ($total + 0.001 < $alreadyPaid) {
            throw ValidationException::withMessages(['items' => 'The new total (' . $this->kes($total) . ') is lower than the ' . $this->kes($alreadyPaid) . ' already paid. Refund or edit the payments first.']);
        }
        $covered = round((float) ($data['insurance_covered'] ?? $invoice->insurance_covered), 2);
        if ($covered > $total)
            throw ValidationException::withMessages(['insurance_covered' => 'Insurance cover cannot be more than the invoice total.']);

        DB::transaction(function () use ($invoice, $data, $items, $sub, $disc, $tax, $total, $taxRate, $discPct, $covered) {
            $fields = collect($data)->only(['patient_id', 'type', 'issued_on', 'due_on', 'insurance_provider', 'insurance_number', 'notes'])->all();
            if (array_key_exists('doctor_id', $data))
                $fields['doctor_id'] = $data['doctor_id'] ? (string) $data['doctor_id'] : null;
            if (isset($fields['patient_id']))
                $fields['patient_id'] = (string) $fields['patient_id'];
            $invoice->update($fields + ['subtotal' => $sub, 'discount_pct' => $discPct, 'discount_amount' => $disc, 'tax_rate' => $taxRate, 'tax' => $tax, 'total' => $total, 'insurance_covered' => $covered]);
            if (isset($data['items']))
                $this->saveItems($invoice, $items);
            $invoice->refreshStatus();
        });
        AuditLog::record("Updated invoice {$invoice->code}", 'accent');
        return $invoice->load(['patient', 'doctor', 'items', 'payments', 'claims'])->detail();
    }

    public function setStatus(Request $request, Invoice $invoice)
    {
        $data = $request->validate([
            'action' => 'required|in:pay_full,cancel,reopen',
            'method' => 'nullable|in:' . implode(',', Payment::METHODS),
            'reference' => 'nullable|string|max:80',
            'reason' => 'nullable|string|max:300',
        ]);
        $by = optional($request->user())->name;

        switch ($data['action']) {
            case 'pay_full':
                if ($invoice->status === 'Cancelled')
                    return $this->fail('This invoice is cancelled.', 422);
                $left = $invoice->balance();
                if ($left <= 0)
                    return $this->fail('Nothing is owed on this invoice.', 422);
                $this->recordPayment($invoice, $left, $data['method'] ?? 'Cash', $data['reference'] ?? null, $by);
                $invoice->refreshStatus();
                AuditLog::record("Marked invoice {$invoice->code} as paid in full ({$this->kes($left)})", 'green');
                break;
            case 'cancel':
                if ($invoice->status === 'Cancelled')
                    return $this->fail('This invoice is already cancelled.', 422);
                if ($invoice->payments()->where('status', 'Completed')->exists()) {
                    return $this->fail('Payments have been received on this invoice. Set them to Refunded on the Payments tab first, then cancel it.', 422);
                }
                $invoice->update(['status' => 'Cancelled', 'cancel_reason' => $data['reason'] ?? null]);
                AuditLog::record("Cancelled invoice {$invoice->code}", 'red');
                break;
            case 'reopen':
                if ($invoice->status !== 'Cancelled')
                    return $this->fail('Only a cancelled invoice can be reopened.', 422);
                $invoice->update(['status' => 'Pending', 'cancel_reason' => null]);
                $invoice->refreshStatus();
                AuditLog::record("Reopened invoice {$invoice->code}", 'amber');
                break;
        }
        return $invoice->fresh()->load(['patient', 'doctor', 'items', 'payments', 'claims'])->detail();
    }

    public function destroyInvoice(Invoice $invoice)
    {
        if ($invoice->payments()->where('status', 'Completed')->exists()) {
            return $this->fail('Payments have been received on this invoice, so it cannot be deleted. Cancel it instead (after refunding the payments).', 422);
        }
        DB::transaction(function () use ($invoice) {
            $invoice->items()->delete();
            $invoice->payments()->delete();
            InsuranceClaim::where('invoice_id', (string) $invoice->id)->update(['invoice_id' => null, 'payment_id' => null]);
            $invoice->delete();
        });
        AuditLog::record("Deleted invoice {$invoice->code}", 'red');
        return $this->deleted();
    }

    // ================================== payments

    public function payments(Request $request)
    {
        [$page, $per] = $this->page($request);
        $q = Payment::with(['patient', 'invoice'])->orderByDesc('paid_at')->orderByDesc('id');
        if ($s = trim((string) $request->query('q'))) {
            $pids = $this->patientIds($s);
            $iids = Invoice::where('code', 'like', "%$s%")->get()->map(fn($i) => (string) $i->id)->all();
            $q->where(function ($w) use ($s, $pids, $iids) {
                $w->where('code', 'like', "%$s%")->orWhere('reference', 'like', "%$s%");
                if ($pids)
                    $w->orWhereIn('patient_id', $pids);
                if ($iids)
                    $w->orWhereIn('invoice_id', $iids);
            });
        }
        if ($m = $request->query('method'))
            $q->where('method', $m);
        if ($st = $request->query('status'))
            $q->where('status', $st);
        if ($f = $request->query('from'))
            $q->where('paid_at', '>=', Carbon::parse($f)->startOfDay());
        if ($to = $request->query('to'))
            $q->where('paid_at', '<=', Carbon::parse($to)->endOfDay());

        $total = (clone $q)->count();
        $received = round((float) (clone $q)->where('status', 'Completed')->sum('amount'), 2);
        $rows = $q->skip(($page - 1) * $per)->take($per)->get()->map->view();
        return ['rows' => $rows, 'total' => $total, 'page' => $page, 'per_page' => $per, 'pages' => max(1, (int) ceil($total / $per)), 'sum_received' => $received];
    }

    /** { amount, method, reference?, paid_at?, status?: Completed|Pending, notes? } */
    public function pay(Request $request, Invoice $invoice)
    {
        $d = $request->validate([
            'amount' => 'required|numeric|min:0.01',
            'method' => 'required|in:' . implode(',', Payment::METHODS),
            'reference' => 'nullable|string|max:80',
            'paid_at' => 'nullable|date',
            'status' => 'nullable|in:Completed,Pending',
            'notes' => 'nullable|string|max:300',
        ]);
        if ($invoice->status === 'Cancelled')
            return $this->fail('This invoice is cancelled, so it cannot take payments.', 422);
        $balance = $invoice->balance();
        if ((float) $d['amount'] > $balance + 0.001) {
            throw ValidationException::withMessages(['amount' => 'Only ' . $this->kes($balance) . ' is still owed on this invoice.']);
        }
        $p = DB::transaction(function () use ($invoice, $d, $request) {
            $p = $this->recordPayment($invoice, (float) $d['amount'], $d['method'], $d['reference'] ?? null, optional($request->user())->name, $d['paid_at'] ?? null, $d['status'] ?? 'Completed', $d['notes'] ?? null);
            $invoice->refreshStatus();
            return $p;
        });
        AuditLog::record("Recorded payment {$p->code} of " . $this->kes((float) $p->amount) . " on {$invoice->code} ({$p->method})", 'green');
        return $this->created($invoice->fresh()->load(['patient', 'doctor', 'items', 'payments', 'claims'])->detail());
    }

    public function updatePayment(Request $request, Payment $payment)
    {
        $d = $request->validate([
            'amount' => 'sometimes|required|numeric|min:0.01',
            'method' => 'sometimes|required|in:' . implode(',', Payment::METHODS),
            'reference' => 'sometimes|nullable|string|max:80',
            'paid_at' => 'sometimes|nullable|date',
            'status' => 'sometimes|required|in:' . implode(',', Payment::STATUSES),
            'notes' => 'sometimes|nullable|string|max:300',
        ]);
        $invoice = Invoice::findOrFail($payment->invoice_id);
        if ($invoice->status === 'Cancelled' && ($d['status'] ?? $payment->status) === 'Completed') {
            return $this->fail('This invoice is cancelled. Reopen it before completing a payment on it.', 422);
        }
        $newAmount = (float) ($d['amount'] ?? $payment->amount);
        if (($d['status'] ?? $payment->status) === 'Completed') {
            $others = round((float) $invoice->payments()->get()->reject(fn($p) => (string) $p->id === (string) $payment->id)->where('status', 'Completed')->sum('amount'), 2);
            if ($others + $newAmount > (float) $invoice->total + 0.001) {
                throw ValidationException::withMessages(['amount' => 'Together with the other payments this is more than the invoice total (' . $this->kes((float) $invoice->total) . ').']);
            }
        }
        if (array_key_exists('paid_at', $d))
            $d['paid_at'] = $d['paid_at'] ? Carbon::parse($d['paid_at']) : $payment->paid_at;
        DB::transaction(function () use ($payment, $d, $invoice) {
            $payment->update($d);
            $invoice->refreshStatus();
        });
        AuditLog::record("Updated payment {$payment->code} ({$payment->status})", 'accent');
        return $payment->load(['patient', 'invoice'])->view();
    }

    public function destroyPayment(Payment $payment)
    {
        $invoice = Invoice::find($payment->invoice_id);
        DB::transaction(function () use ($payment, $invoice) {
            InsuranceClaim::where('payment_id', (string) $payment->id)->update(['payment_id' => null]);
            $payment->delete();
            $invoice?->refreshStatus();
        });
        AuditLog::record("Deleted payment {$payment->code}", 'red');
        return $this->deleted();
    }

    // ============= insurance claims

    public function claims(Request $request)
    {
        [$page, $per] = $this->page($request);
        $q = InsuranceClaim::with(['patient', 'invoice'])->orderByDesc('submitted_on')->orderByDesc('id');
        if ($s = trim((string) $request->query('q'))) {
            $pids = $this->patientIds($s);
            $q->where(function ($w) use ($s, $pids) {
                $w->where('code', 'like', "%$s%")->orWhere('insurer', 'like', "%$s%")->orWhere('policy_number', 'like', "%$s%");
                if ($pids)
                    $w->orWhereIn('patient_id', $pids);
            });
        }
        if ($i = $request->query('insurer'))
            $q->where('insurer', $i);
        if ($st = $request->query('status'))
            $q->where('status', $st);

        $total = (clone $q)->count();
        $rows = $q->skip(($page - 1) * $per)->take($per)->get()->map->view();
        return [
            'rows' => $rows,
            'total' => $total,
            'page' => $page,
            'per_page' => $per,
            'pages' => max(1, (int) ceil($total / $per)),
            'sum_claimed' => round((float) (clone $q)->sum('claimed'), 2),
            'sum_approved' => round((float) (clone $q)->where('status', 'Approved')->sum('approved'), 2),
        ];
    }

    private function claimRules(bool $creating): array
    {
        $r = $creating ? 'required' : 'sometimes|required';
        return [
            'patient_id' => "$r|exists:patients,id",
            'invoice_id' => 'nullable|exists:invoices,id',
            'insurer' => "$r|string|max:120",
            'policy_number' => 'nullable|string|max:60',
            'claimed' => "$r|numeric|min:0.01",
            'approved' => 'nullable|numeric|min:0',
            'submitted_on' => 'nullable|date',
            'status' => 'nullable|in:' . implode(',', InsuranceClaim::STATUSES),
            'notes' => 'nullable|string|max:500',
            'apply_payment' => 'nullable|boolean',
        ];
    }

    private function checkClaim(array $c, ?Invoice $invoice): void
    {
        if (isset($c['approved'], $c['claimed']) && $c['approved'] > $c['claimed'] + 0.001) {
            throw ValidationException::withMessages(['approved' => 'The approved amount cannot be more than the amount claimed.']);
        }
        if (($c['status'] ?? null) === 'Approved' && (!isset($c['approved']) || (float) $c['approved'] <= 0)) {
            throw ValidationException::withMessages(['approved' => 'Enter the approved amount.']);
        }
        if ($invoice && isset($c['patient_id']) && (string) $invoice->patient_id !== (string) $c['patient_id']) {
            throw ValidationException::withMessages(['invoice_id' => 'That invoice belongs to a different patient.']);
        }
    }

    private function syncClaimPayment(InsuranceClaim $claim, bool $apply, ?string $by): void
    {
        $payment = $claim->payment_id ? Payment::find($claim->payment_id) : null;
        $invoice = $claim->invoice_id ? Invoice::find($claim->invoice_id) : null;
        if (!$invoice)
            return;

        if ($claim->status === 'Approved' && (float) $claim->approved > 0 && ($apply || $payment)) {
            $others = round((float) $invoice->payments()->get()->reject(fn($p) => $payment && (string) $p->id === (string) $payment->id)->where('status', 'Completed')->sum('amount'), 2);
            if ($others + (float) $claim->approved > (float) $invoice->total + 0.001) {
                throw ValidationException::withMessages(['approved' => 'Applying ' . $this->kes((float) $claim->approved) . ' would be more than the invoice is owed (' . $this->kes(max(0, (float) $invoice->total - $others)) . ' left).']);
            }
            if ($payment) {
                $payment->update(['amount' => $claim->approved, 'status' => 'Completed', 'method' => 'Insurance']);
            } else {
                $payment = $this->recordPayment($invoice, (float) $claim->approved, 'Insurance', $claim->code, $by, null, 'Completed', "Insurance claim {$claim->code} ({$claim->insurer})");
                $claim->update(['payment_id' => (string) $payment->id]);
            }
        } elseif ($payment && $payment->status === 'Completed') {
            $payment->update(['status' => 'Refunded']);
        }
        $invoice->refreshStatus();
    }

    public function storeClaim(Request $request)
    {
        $d = $request->validate($this->claimRules(true));
        $invoice = !empty($d['invoice_id']) ? Invoice::find($d['invoice_id']) : null;
        $d['status'] = $d['status'] ?? 'Submitted';
        $this->checkClaim($d, $invoice);

        $claim = DB::transaction(function () use ($d, $request) {
            $claim = InsuranceClaim::create([
                'code' => $this->nextCode(InsuranceClaim::class, '#CLM-', 4, 8801),
                'patient_id' => (string) $d['patient_id'],
                'invoice_id' => !empty($d['invoice_id']) ? (string) $d['invoice_id'] : null,
                'insurer' => $d['insurer'],
                'policy_number' => $d['policy_number'] ?? null,
                'claimed' => round((float) $d['claimed'], 2),
                'approved' => isset($d['approved']) ? round((float) $d['approved'], 2) : null,
                'submitted_on' => $d['submitted_on'] ?? today(),
                'status' => $d['status'],
                'notes' => $d['notes'] ?? null,
            ]);
            $this->syncClaimPayment($claim, (bool) ($d['apply_payment'] ?? false), optional($request->user())->name);
            return $claim;
        });
        AuditLog::record("Created insurance claim {$claim->code} for " . $this->kes((float) $claim->claimed), 'accent');
        return $this->created($claim->load(['patient', 'invoice'])->view());
    }

    public function updateClaim(Request $request, InsuranceClaim $claim)
    {
        $d = $request->validate($this->claimRules(false));
        $merged = array_merge($claim->only(['patient_id', 'claimed', 'approved', 'status']), $d);
        $invoice = $claim->invoice_id ? Invoice::find($claim->invoice_id) : null;
        $this->checkClaim($merged, $invoice);

        DB::transaction(function () use ($claim, $d, $request) {
            $apply = (bool) ($d['apply_payment'] ?? false);
            unset($d['apply_payment'], $d['invoice_id'], $d['patient_id']);   // who and which invoice never change after creation
            if (array_key_exists('approved', $d))
                $d['approved'] = $d['approved'] === null ? null : round((float) $d['approved'], 2);
            $claim->update($d);
            $this->syncClaimPayment($claim->fresh(), $apply, optional($request->user())->name);
        });
        AuditLog::record("Updated insurance claim {$claim->code} ({$claim->fresh()->status})", 'accent');
        return $claim->fresh()->load(['patient', 'invoice'])->view();
    }

    public function destroyClaim(InsuranceClaim $claim)
    {
        $payment = $claim->payment_id ? Payment::find($claim->payment_id) : null;
        if ($payment && $payment->status === 'Completed') {
            return $this->fail('This claim has been paid into its invoice. Change its status away from Approved first (that reverses the payment), then delete it.', 422);
        }
        AuditLog::record("Deleted insurance claim {$claim->code}", 'red');
        $claim->delete();
        return $this->deleted();
    }

    public function patients(Request $request)
    {
        $s = trim((string) $request->query('q'));
        $found = $s === '' ? Patient::orderByDesc('id')->limit(10)->get()
            : (($ids = $this->patientIds($s)) ? Patient::whereIn('_id', array_slice($ids, 0, 25))->get() : collect());
        $owed = $found->isEmpty() ? collect() : Invoice::whereIn('patient_id', $found->map(fn($p) => (string) $p->id)->all())->get(['patient_id', 'total', 'paid', 'status'])
            ->groupBy(fn($i) => (string) $i->patient_id)->map(fn($g) => round((float) $g->sum(fn($i) => $i->balance()), 2));

        return $found->map(fn($p) => [
            'id' => (string) $p->id,
            'code' => $p->code,
            'name' => $p->name,
            'phone' => $p->phone,
            'insurance_provider' => $p->insurance_provider,
            'insurance_number' => $p->insurance_number,
            'balance' => (float) $owed->get((string) $p->id, 0),
        ])->values();
    }

    /** Insurer names already used on claims, invoices or patient records (for the filters). */
    public function insurers()
    {
        return collect()->merge(InsuranceClaim::get(['insurer'])->pluck('insurer'))
            ->merge(Invoice::get(['insurance_provider'])->pluck('insurance_provider'))
            ->merge(Patient::get(['insurance_provider'])->pluck('insurance_provider'))
            ->filter(fn($n) => $n && $n !== 'None')->unique()->sort()->values();
    }
}
