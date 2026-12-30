<?php

namespace App\Http\Controllers\Api;

use App\Helpers\StaffActor;
use App\Models\{Admission, Appointment, AuditLog, Department, Dispensing, Doctor, InsuranceClaim, Invoice, InvoiceItem, LabOrder, LeaveRequest, Medicine, OccupancySnapshot, Patient, Payment, Prescription, Report, Role, Ward};
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Reports. Everything is calculated from the database when the page asks for it; amounts are Kenyan shillings (KSh).
 *
 * WHO SEES WHAT
 *   full access   = an administrator (Super Admin) or any role with the "manage" capability on Reports (the reports officer).
 *                   They see every section, every dataset and every saved report.
 *   everyone else = only the sections of the modules their role can view (finance: Finance; doctors: Patients, Wards & beds,
 *                   Appointments, ...), their own "My activity" report if they are linked to a staff record, and their own saved reports
 *                   (a department head also sees the reports written in the department).
 *
 * FILTERS  period (today · week · month · quarter · year · custom from/to) and department_id.
 *   The previous period used for the "vs" comparison is the same stretch one week / month / year earlier (or the same length before).
 *   Department filter: patients and appointments by their department; admissions by the ward's department;
 *   invoices, payments, lab orders and prescriptions by the department of the doctor on them.
 */
class ReportController extends ApiController
{
    private const SECTIONS = [
        'overview' => ['label' => 'Overview', 'module' => null, 'full' => true],
        'patients' => ['label' => 'Patients', 'module' => 'patients'],
        'wards' => ['label' => 'Wards & beds', 'module' => 'wards'],
        'appointments' => ['label' => 'Appointments', 'module' => 'appointments'],
        'finance' => ['label' => 'Finance', 'module' => 'billing'],
        'laboratory' => ['label' => 'Laboratory', 'module' => 'laboratory'],
        'pharmacy' => ['label' => 'Pharmacy', 'module' => 'pharmacy'],
        'staff' => ['label' => 'Staff', 'module' => null, 'full' => true],
        'me' => ['label' => 'My activity', 'module' => null, 'self' => true],
    ];

    private const DATASETS = [
        'patients' => ['Patients', 'patients'], 'appointments' => ['Appointments', 'appointments'], 'admissions' => ['Admissions & discharges', 'wards'],
        'invoices' => ['Invoices', 'billing'], 'payments' => ['Payments', 'billing'], 'claims' => ['Insurance claims', 'billing'],
        'lab_orders' => ['Laboratory orders', 'laboratory'], 'prescriptions' => ['Prescriptions', 'pharmacy'], 'dispensing' => ['Dispensing log', 'pharmacy'],
        'inventory' => ['Pharmacy inventory', 'pharmacy'], 'staff' => ['Staff directory', null], 'leave' => ['Leave requests', null],
    ];

    // ====================================================================== access

    private function who(Request $r): array
    {
        $a = StaffActor::resolve($r);
        $u = $a['user'];
        $full = (bool) ($a['admin'] || ($u && $u->hasCapability('reports', 'manage')));
        return [$a, $u, $full];
    }

    /** section key => label for the sections this user may open */
    private function allowedSections(Request $r): array
    {
        [$a, $u, $full] = $this->who($r);
        $out = [];
        foreach (self::SECTIONS as $key => $s) {
            $ok = match (true) {
                $key === 'me' => (bool) $a['staff'],
                !empty($s['full']) => $full,
                default => $full || ($u && $u->hasCapability($s['module'], 'view')),
            };
            if ($ok) $out[$key] = $s['label'];
        }
        return $out;
    }

    private function allowedDatasets(Request $r): array
    {
        [, $u, $full] = $this->who($r);
        $out = [];
        foreach (self::DATASETS as $key => [$label, $module]) {
            if ($full || ($module && $u && $u->hasCapability($module, 'view'))) $out[$key] = $label;
        }
        return $out;
    }

    public function meta(Request $request)
    {
        [$a, $u, $full] = $this->who($request);
        $sections = $this->allowedSections($request);
        return [
            'full' => $full, 'hospital' => config('hms.hospital_name'),
            'user' => ['name' => $u?->name, 'role' => $u ? Role::find($u->role_id)?->name : null, 'staff' => $a['staff']?->name],
            'sections' => collect($sections)->map(fn ($label, $key) => ['key' => $key, 'label' => $label])->values(),
            'datasets' => collect($this->allowedDatasets($request))->map(fn ($label, $key) => ['key' => $key, 'label' => $label])->values(),
            'departments' => Department::orderBy('name')->get()->map(fn ($d) => ['id' => (string) $d->id, 'name' => $d->name])->values(),
            'categories' => Report::CATEGORIES,
            'can_create' => (bool) ($u && $u->hasCapability('reports', 'create')),
            'heads' => $a['heads'],
        ];
    }

    // ====================================================================== period, filters, helpers

    private function period(Request $r): array
    {
        $key = $r->input('period', 'month');
        $now = now();
        $eod = $now->copy()->endOfDay();
        switch ($key) {
            case 'today':
                $from = today(); $to = $eod; $pf = today()->subDay(); $pt = $pf->copy()->endOfDay();
                break;
            case 'week':
                $from = $now->copy()->startOfWeek(Carbon::MONDAY)->startOfDay(); $to = $eod; $pf = $from->copy()->subWeek(); $pt = $to->copy()->subWeek();
                break;
            case 'quarter':
                $from = $now->copy()->subMonths(3)->addDay()->startOfDay(); $to = $eod;
                $span = (int) $from->copy()->startOfDay()->diffInDays($to->copy()->startOfDay()) + 1;
                $pf = $from->copy()->subDays($span); $pt = $from->copy()->subSecond();
                break;
            case 'year':
                $from = $now->copy()->startOfYear(); $to = $eod; $pf = $from->copy()->subYear(); $pt = $to->copy()->subYear();
                break;
            case 'custom':
                $from = Carbon::parse($r->input('from', today()->toDateString()))->startOfDay();
                $to = Carbon::parse($r->input('to', today()->toDateString()))->endOfDay();
                if ($to->lt($from)) [$from, $to] = [$to->copy()->startOfDay(), $from->copy()->endOfDay()];
                if ($from->diffInDays($to) > 1830) $from = $to->copy()->subDays(1830)->startOfDay();
                $span = (int) $from->copy()->startOfDay()->diffInDays($to->copy()->startOfDay()) + 1;
                $pf = $from->copy()->subDays($span); $pt = $from->copy()->subSecond();
                break;
            default:
                $key = 'month';
                $from = $now->copy()->startOfMonth(); $to = $eod; $pf = $from->copy()->subMonthNoOverflow(); $pt = $to->copy()->subMonthNoOverflow();
                if ($pt->gt($pf->copy()->endOfMonth())) $pt = $pf->copy()->endOfMonth();
        }
        $label = fn (Carbon $f, Carbon $t) => $f->isSameDay($t) ? $f->format('d M Y') : $f->format('d M Y') . ' – ' . $t->format('d M Y');
        return [
            'key' => $key, 'from' => $from, 'to' => $to, 'pf' => $pf, 'pt' => $pt,
            'days' => (int) $from->copy()->startOfDay()->diffInDays($to->copy()->startOfDay()) + 1,
            'label' => $label($from, $to), 'prev_label' => $label($pf, $pt),
        ];
    }

    private function buckets(Carbon $from, Carbon $to): array
    {
        $days = (int) $from->copy()->startOfDay()->diffInDays($to->copy()->startOfDay()) + 1;
        $out = [];
        if ($days <= 1) {
            for ($h = 0; $h < 24; $h++) $out[] = ['key' => sprintf('%02d', $h), 'label' => sprintf('%02d:00', $h)];
            return ['hour', $out];
        }
        if ($days <= 62) {
            for ($d = $from->copy()->startOfDay(); $d->lte($to); $d->addDay()) $out[] = ['key' => $d->format('Y-m-d'), 'label' => $d->format($days <= 14 ? 'D d' : 'd M')];
            return ['day', $out];
        }
        if ($days <= 200) {
            for ($d = $from->copy()->startOfWeek(Carbon::MONDAY); $d->lte($to); $d->addWeek()) $out[] = ['key' => $d->format('Y-m-d'), 'label' => $d->format('d M')];
            return ['week', $out];
        }
        for ($d = $from->copy()->startOfMonth(); $d->lte($to); $d->addMonth()) $out[] = ['key' => $d->format('Y-m'), 'label' => $d->format('M y')];
        return ['month', $out];
    }

    private function ctx(Request $r): array
    {
        $p = $this->period($r);
        $dept = $r->input('department_id') ?: null;
        $ids = fn ($rows) => $rows->map(fn ($m) => (string) $m->id)->all();
        [$gran, $buckets] = $this->buckets($p['from'], $p['to']);
        return $p + [
            'dept' => $dept, 'gran' => $gran, 'buckets' => $buckets,
            'docIds' => $dept ? $ids(Doctor::where('department_id', $dept)->get(['_id'])) : null,
            'wardIds' => $dept ? $ids(Ward::where('department_id', $dept)->get(['_id'])) : null,
        ];
    }

    private function bucketKey(Carbon $d, string $gran): string
    {
        return match ($gran) {
            'hour' => $d->format('H'), 'day' => $d->format('Y-m-d'),
            'week' => $d->copy()->startOfWeek(Carbon::MONDAY)->format('Y-m-d'), default => $d->format('Y-m'),
        };
    }

    /** One number per time bucket: a count, or the sum of $valFn. */
    private function series($items, callable $dateFn, array $c, ?callable $valFn = null): array
    {
        $sums = [];
        foreach ($items as $i) {
            $d = $dateFn($i);
            if (!$d) continue;
            $k = $this->bucketKey(Carbon::parse($d), $c['gran']);
            $sums[$k] = ($sums[$k] ?? 0) + ($valFn ? (float) $valFn($i) : 1);
        }
        return array_map(fn ($b) => round($sums[$b['key']] ?? 0, 2), $c['buckets']);
    }

    private function labels(array $c): array { return array_column($c['buckets'], 'label'); }

    private function pct($now, $before): ?float
    {
        return $before > 0 ? round(($now - $before) / $before * 100, 1) : null;
    }

    private function kpi(string $label, $value, string $format = 'number', $prev = null, ?string $sub = null, bool $inverse = false): array
    {
        $delta = null; $unit = '%';
        if ($prev !== null) {
            if ($format === 'percent') { $delta = round($value - $prev, 1); $unit = 'pts'; }
            else $delta = $this->pct($value, $prev);
        }
        return ['label' => $label, 'value' => is_float($value) ? round($value, 2) : $value, 'format' => $format, 'delta' => $delta, 'delta_unit' => $unit, 'sub' => $sub, 'inverse' => $inverse];
    }

    private function chart(string $id, string $title, string $type, array $labels, array $datasets, string $format = 'number', ?string $sub = null): array
    {
        return ['id' => $id, 'title' => $title, 'sub' => $sub, 'type' => $type, 'labels' => array_values($labels), 'datasets' => $datasets, 'format' => $format];
    }

    private function ds(string $label, array $data): array { return ['label' => $label, 'data' => array_values($data)]; }

    private function col(string $key, string $label, string $type = 'text'): array { return ['key' => $key, 'label' => $label, 'type' => $type]; }

    private function table(string $id, string $title, array $columns, $rows, ?string $note = null): array
    {
        return ['id' => $id, 'title' => $title, 'columns' => $columns, 'rows' => collect($rows)->values()->all(), 'note' => $note];
    }

    /** keys and values of a Collection of counts / sums, biggest first, as chart labels + data */
    private function topN(Collection $c, int $n = 8): array
    {
        $c = $c->sortDesc()->take($n);
        return [$c->keys()->map(fn ($k) => (string) $k)->all(), $c->values()->map(fn ($v) => round((float) $v, 2))->all()];
    }

    // ---- period queries (each takes a window so the same code serves the previous period) ----

    private function pats(array $c, $from, $to): Collection
    {
        $q = Patient::with('department')->whereBetween('registered_on', [$from, $to]);
        if ($c['dept']) $q->where('department_id', $c['dept']);
        return $q->get();
    }

    private function appts(array $c, $from, $to): Collection
    {
        $q = Appointment::whereBetween('scheduled_at', [$from, $to]);
        if ($c['dept']) $q->where('department_id', $c['dept']);
        return $q->get();
    }

    private function adms(array $c, $from, $to, string $field = 'admitted_at'): Collection
    {
        $q = Admission::whereBetween($field, [$from, $to]);
        if ($c['wardIds'] !== null) $q->whereIn('ward_id', $c['wardIds']);
        return $q->get();
    }

    private function invs(array $c, $from, $to): Collection
    {
        $q = Invoice::whereBetween('issued_on', [$from, $to]);
        if ($c['docIds'] !== null) $q->whereIn('doctor_id', $c['docIds']);
        return $q->get()->reject(fn ($i) => $i->status === 'Cancelled')->values();
    }

    private function pays(array $c, $from, $to, string $status = 'Completed'): Collection
    {
        $q = Payment::where('status', $status)->whereBetween('paid_at', [$from, $to]);
        if ($c['docIds'] !== null) {
            $ids = Invoice::whereIn('doctor_id', $c['docIds'])->get(['_id'])->map(fn ($i) => (string) $i->id)->all();
            $q->whereIn('invoice_id', $ids);
        }
        return $q->get();
    }

    private function labs(array $c, $from, $to): Collection
    {
        $q = LabOrder::with(['test', 'result', 'doctor'])->whereBetween('ordered_at', [$from, $to]);
        if ($c['docIds'] !== null) $q->whereIn('doctor_id', $c['docIds']);
        return $q->get();
    }

    private function rxs(array $c, $from, $to): Collection
    {
        $q = Prescription::with(['items', 'doctor'])->whereBetween('prescribed_at', [$from, $to]);
        if ($c['docIds'] !== null) $q->whereIn('doctor_id', $c['docIds']);
        return $q->get();
    }

    private function disp(array $c, $from, $to): Collection
    {
        $q = Dispensing::where('status', '!=', 'Reversed')->whereBetween('dispensed_at', [$from, $to]);
        if ($c['docIds'] !== null) $q->whereIn('doctor_id', $c['docIds']);
        return $q->get();
    }

    private function openInvoices(array $c): Collection
    {
        $q = Invoice::query();
        if ($c['docIds'] !== null) $q->whereIn('doctor_id', $c['docIds']);
        return $q->get()->filter(fn ($i) => $i->status !== 'Cancelled' && $i->balance() > 0)->values();
    }

    /** [total beds, occupied, critical, percent] right now (limited to the department's wards when one is chosen) */
    private function occupancyNow(array $c): array
    {
        $census = Ward::census();
        if ($c['wardIds'] === null) { $t = $census['totals']; }
        else {
            $t = ['total' => 0, 'occupied' => 0, 'available' => 0, 'reserved' => 0, 'maint' => 0, 'critical' => 0];
            foreach ($c['wardIds'] as $id) foreach ($t as $k => $_) $t[$k] += $census['wards'][$id][$k] ?? 0;
        }
        return [$t['total'], $t['occupied'], $t['critical'], $t['total'] ? round($t['occupied'] / $t['total'] * 100, 1) : 0.0];
    }

    private function ageOf($dob): ?int
    {
        try { return $dob ? Carbon::parse($dob)->age : null; } catch (\Throwable $e) { return null; }
    }

    // ====================================================================== analytics

    public function analytics(Request $request)
    {
        $request->validate([
            'section' => 'required|string', 'period' => 'nullable|in:today,week,month,quarter,year,custom',
            'from' => 'nullable|date', 'to' => 'nullable|date', 'department_id' => 'nullable|string|max:40',
        ]);
        $section = $request->input('section');
        $allowed = $this->allowedSections($request);
        if (!isset($allowed[$section])) return $this->fail('Your role cannot see this report.', 403);
        $c = $this->ctx($request);
        [$a] = $this->who($request);

        $body = match ($section) {
            'overview' => $this->overview($c), 'patients' => $this->patientsSection($c), 'wards' => $this->wardsSection($c),
            'appointments' => $this->appointmentsSection($c), 'finance' => $this->finance($c), 'laboratory' => $this->laboratory($c),
            'pharmacy' => $this->pharmacy($c), 'staff' => $this->staffSection($c), 'me' => $this->me($c, $a['staff']),
        };
        return $this->envelope($section, $allowed[$section], $c, $body);
    }

    private function envelope(string $section, string $title, array $c, array $body): array
    {
        return [
            'section' => $section, 'title' => $title, 'hospital' => config('hms.hospital_name'),
            'period' => ['key' => $c['key'], 'label' => $c['label'], 'prev_label' => $c['prev_label'], 'from' => $c['from']->toDateString(), 'to' => $c['to']->toDateString(), 'days' => $c['days'], 'granularity' => $c['gran']],
            'department_id' => $c['dept'], 'department' => $c['dept'] ? Department::find($c['dept'])?->name : null,
            'generated_at' => now()->toIso8601String(),
        ] + $body + ['kpis' => [], 'charts' => [], 'tables' => [], 'notes' => []];
    }

    // ---------------------------------------------------------------------- overview (administrators and the reports officer)

    private function overview(array $c): array
    {
        $pats = $this->pats($c, $c['from'], $c['to']); $patsP = $this->pats($c, $c['pf'], $c['pt'])->count();
        $pays = $this->pays($c, $c['from'], $c['to']); $paysP = (float) $this->pays($c, $c['pf'], $c['pt'])->sum('amount');
        $appts = $this->appts($c, $c['from'], $c['to']); $apptsP = $this->appts($c, $c['pf'], $c['pt'])->count();
        $adm = $this->adms($c, $c['from'], $c['to']); $admP = $this->adms($c, $c['pf'], $c['pt'])->count();
        $dis = $this->adms($c, $c['from'], $c['to'], 'discharged_at');
        $labs = $this->labs($c, $c['from'], $c['to']); $labsP = $this->labs($c, $c['pf'], $c['pt'])->count();
        $rxs = $this->rxs($c, $c['from'], $c['to']); $rxsP = $this->rxs($c, $c['pf'], $c['pt'])->count();
        $invs = $this->invs($c, $c['from'], $c['to']);
        [$beds, $occupied, , $occPct] = $this->occupancyNow($c);
        $open = $this->openInvoices($c);
        $revenue = (float) $pays->sum('amount');

        $kpis = [
            $this->kpi('Revenue collected', $revenue, 'money', $paysP),
            $this->kpi('New patients', $pats->count(), 'number', $patsP),
            $this->kpi('Admissions', $adm->count(), 'number', $admP, $dis->count() . ' discharged'),
            $this->kpi('Appointments', $appts->count(), 'number', $apptsP, $appts->where('status', 'Completed')->count() . ' completed'),
            $this->kpi('Bed occupancy (now)', $occPct, 'percent', null, "$occupied of $beds beds"),
            $this->kpi('Lab tests ordered', $labs->count(), 'number', $labsP),
            $this->kpi('Prescriptions', $rxs->count(), 'number', $rxsP),
            $this->kpi('Outstanding balance', round((float) $open->sum(fn ($i) => $i->balance()), 2), 'money', null, $open->count() . ' open invoices', true),
        ];

        // occupancy trend from the daily snapshots
        $snaps = OccupancySnapshot::whereBetween('snapshot_date', [$c['from'], $c['to']])->get();
        $occTrend = array_map(function ($b) use ($snaps, $c) {
            $in = $snaps->filter(fn ($s) => $this->bucketKey(Carbon::parse($s->snapshot_date), $c['gran']) === $b['key']);
            return $in->sum('total') ? round($in->sum('occupied') / $in->sum('total') * 100, 1) : null;
        }, $c['buckets']);

        $byType = $invs->groupBy(fn ($i) => $i->type ?: 'Other')->map(fn ($g) => $g->sum('total'));
        [$tl, $td] = $this->topN($byType, 8);
        $dept = $pats->groupBy(fn ($p) => $p->department?->name ?? 'No department')->map->count();
        [$dl, $dd] = $this->topN($dept, 8);
        $st = $appts->groupBy(fn ($a) => $a->status ?: 'Unknown')->map->count();

        $charts = [
            $this->chart('revenue', 'Revenue collected', 'line', $this->labels($c), [$this->ds('Collected', $this->series($pays, fn ($p) => $p->paid_at, $c, fn ($p) => $p->amount))], 'money', $c['label']),
            $this->chart('flow', 'Admissions vs discharges', 'bar', $this->labels($c), [
                $this->ds('Admissions', $this->series($adm, fn ($a) => $a->admitted_at, $c)), $this->ds('Discharges', $this->series($dis, fn ($a) => $a->discharged_at, $c)),
            ], 'number', $c['label']),
            $this->chart('appt_status', 'Appointment status', 'doughnut', $st->keys()->all(), [$this->ds('Appointments', $st->values()->all())]),
            $this->chart('rev_type', 'Invoiced by service type', 'doughnut', $tl, [$this->ds('Invoiced', $td)], 'money'),
            $this->chart('pat_dept', 'New patients by department', 'bar', $dl, [$this->ds('Patients', $dd)]),
        ];
        if ($snaps->isNotEmpty()) $charts[] = $this->chart('occupancy', 'Bed occupancy trend', 'line', $this->labels($c), [$this->ds('Occupancy %', $occTrend)], 'percent', 'From the daily occupancy snapshots');

        // department summary
        $apptBy = $appts->groupBy(fn ($a) => (string) $a->department_id)->map->count();
        $patBy = $pats->groupBy(fn ($p) => (string) $p->department_id)->map->count();
        $docDept = Doctor::get(['department_id'])->groupBy(fn ($d) => (string) $d->department_id)->map->count();
        $docOf = Doctor::get(['department_id'])->keyBy(fn ($d) => (string) $d->id);
        $invBy = $invs->groupBy(fn ($i) => (string) ($docOf->get((string) $i->doctor_id)?->department_id ?? ''))->map(fn ($g) => $g->sum('total'));
        $wardDept = Ward::get(['department_id'])->keyBy(fn ($w) => (string) $w->id);
        $admBy = $adm->groupBy(fn ($a) => (string) ($wardDept->get((string) $a->ward_id)?->department_id ?? ''))->map->count();
        $rows = Department::orderBy('name')->get()->filter(fn ($d) => !$c['dept'] || (string) $d->id === (string) $c['dept'])->map(fn ($d) => [
            'department' => $d->name, 'patients' => (int) $patBy->get((string) $d->id, 0), 'appointments' => (int) $apptBy->get((string) $d->id, 0),
            'admissions' => (int) $admBy->get((string) $d->id, 0), 'staff' => (int) $docDept->get((string) $d->id, 0), 'invoiced' => round((float) $invBy->get((string) $d->id, 0), 2),
        ]);

        return ['kpis' => $kpis, 'charts' => $charts, 'tables' => [
            $this->table('departments', 'Department summary', [
                $this->col('department', 'Department'), $this->col('patients', 'New patients', 'number'), $this->col('appointments', 'Appointments', 'number'),
                $this->col('admissions', 'Admissions', 'number'), $this->col('staff', 'Staff', 'number'), $this->col('invoiced', 'Invoiced', 'money'),
            ], $rows, 'Invoiced is attributed to the department of the doctor on the invoice.'),
        ], 'notes' => ['Every figure is calculated from the live records for the selected period; "vs" compares with ' . $c['prev_label'] . '.']];
    }

    // ---------------------------------------------------------------------- patients

    private function patientsSection(array $c): array
    {
        $new = $this->pats($c, $c['from'], $c['to']); $newP = $this->pats($c, $c['pf'], $c['pt'])->count();
        $allQ = Patient::with('department');
        if ($c['dept']) $allQ->where('department_id', $c['dept']);
        $all = $allQ->get();

        $openQ = Admission::whereNull('discharged_at');
        if ($c['wardIds'] !== null) $openQ->whereIn('ward_id', $c['wardIds']);
        $admittedNow = $openQ->count();
        $adm = $this->adms($c, $c['from'], $c['to']);
        $dis = $this->adms($c, $c['from'], $c['to'], 'discharged_at'); $disP = $this->adms($c, $c['pf'], $c['pt'], 'discharged_at')->count();

        // readmission: admitted again within 30 days of a previous discharge
        $prior = Admission::whereNotNull('discharged_at')->whereBetween('discharged_at', [$c['from']->copy()->subDays(30), $c['to']])->get()->groupBy(fn ($a) => (string) $a->patient_id);
        $readm = $adm->filter(fn ($a) => $prior->get((string) $a->patient_id, collect())->contains(
            fn ($p) => (string) $p->id !== (string) $a->id && $p->discharged_at->lte($a->admitted_at) && $p->discharged_at->gte($a->admitted_at->copy()->subDays(30))
        ))->count();
        $deaths = $dis->filter(fn ($a) => preg_match('/death|deceas|died|mortuary/i', (string) $a->discharge_type))->count();
        $stays = $dis->map(fn ($a) => $a->daysStayed());

        $kpis = [
            $this->kpi('New registrations', $new->count(), 'number', $newP), $this->kpi('Total registered', $all->count(), 'number', null, $c['dept'] ? 'in this department' : 'all time'),
            $this->kpi('Admitted now', $admittedNow), $this->kpi('Discharged', $dis->count(), 'number', $disP),
            $this->kpi('Critical now', $all->where('status', 'Critical')->count(), 'number', null, null, true),
            $this->kpi('Avg length of stay (days)', $stays->count() ? round($stays->avg(), 1) : 0.0, 'decimal'),
            $this->kpi('Readmissions (30 days)', $adm->count() ? round($readm / $adm->count() * 100, 1) : 0.0, 'percent', null, "$readm of {$adm->count()} admissions", true),
            $this->kpi('Deaths recorded', $deaths, 'number', null, 'from discharge type', true),
        ];

        $gender = $all->groupBy(fn ($p) => $p->gender ?: 'Unknown')->map->count();
        $bands = ['Under 5' => 0, '5–17' => 0, '18–39' => 0, '40–59' => 0, '60+' => 0, 'Unknown' => 0];
        foreach ($all as $p) {
            $a = $this->ageOf($p->dob);
            $k = $a === null ? 'Unknown' : ($a < 5 ? 'Under 5' : ($a < 18 ? '5–17' : ($a < 40 ? '18–39' : ($a < 60 ? '40–59' : '60+'))));
            $bands[$k]++;
        }
        if (!$bands['Unknown']) unset($bands['Unknown']);
        $ins = $all->groupBy(fn ($p) => ($p->insurance_provider && $p->insurance_provider !== 'None') ? 'Insured' : 'Self-pay')->map->count();
        $dept = $all->groupBy(fn ($p) => $p->department?->name ?? 'No department')->map->count();
        $complaints = $new->pluck('chief_complaint')->filter()->map(fn ($x) => Str::title(trim($x)))->filter()->countBy()->sortDesc()->take(8);
        $cTotal = max(1, $complaints->sum());
        $discTypes = $dis->groupBy(fn ($a) => $a->discharge_type ?: 'Not recorded')->map->count()->sortDesc();
        [$dl, $dd] = $this->topN($dept, 8);

        $charts = [
            $this->chart('registrations', 'New registrations', 'bar', $this->labels($c), [$this->ds('New patients', $this->series($new, fn ($p) => $p->registered_on, $c))], 'number', $c['label']),
            $this->chart('gender', 'Gender', 'doughnut', $gender->keys()->all(), [$this->ds('Patients', $gender->values()->all())], 'number', 'All registered patients'),
            $this->chart('age', 'Age groups', 'bar', array_keys($bands), [$this->ds('Patients', array_values($bands))], 'number', 'All registered patients'),
            $this->chart('dept', 'Patients by department', 'bar', $dl, [$this->ds('Patients', $dd)], 'number', 'All registered patients'),
            $this->chart('insurance', 'Insured vs self-pay', 'doughnut', $ins->keys()->all(), [$this->ds('Patients', $ins->values()->all())]),
            $this->chart('complaints', 'Top complaints', 'hbar', $complaints->keys()->all(), [$this->ds('Patients', $complaints->values()->all())], 'number', 'Chief complaint of patients registered in the period'),
        ];

        $tables = [
            $this->table('complaints', 'Top complaints / conditions', [$this->col('name', 'Complaint'), $this->col('count', 'Patients', 'number'), $this->col('share', 'Share', 'percent')],
                $complaints->map(fn ($n, $name) => ['name' => $name, 'count' => $n, 'share' => round($n / $cTotal * 100, 1)])),
            $this->table('discharges', 'Discharges by type', [$this->col('type', 'Discharge type'), $this->col('count', 'Patients', 'number')],
                $discTypes->map(fn ($n, $t) => ['type' => $t, 'count' => $n])),
            $this->table('recent', 'Latest registrations', [
                $this->col('code', 'ID'), $this->col('name', 'Patient'), $this->col('age', 'Age', 'number'), $this->col('gender', 'Gender'),
                $this->col('dept', 'Department'), $this->col('status', 'Status'), $this->col('date', 'Registered', 'date'),
            ], $new->sortByDesc(fn ($p) => $p->registered_on)->take(15)->map(fn ($p) => [
                'code' => $p->code, 'name' => $p->name, 'age' => $this->ageOf($p->dob), 'gender' => $p->gender, 'dept' => $p->department?->name ?? '—',
                'status' => $p->status, 'date' => $p->registered_on?->toDateString(),
            ])),
        ];
        return ['kpis' => $kpis, 'charts' => $charts, 'tables' => $tables, 'notes' => [
            'Demographics (gender, age, department, insurance) describe all registered patients; registrations and complaints describe the selected period.',
            'A readmission is an admission within 30 days of a previous discharge of the same patient.',
        ]];
    }

    // ---------------------------------------------------------------------- wards & beds

    private function wardsSection(array $c): array
    {
        [$beds, $occupied, $critical, $occPct] = $this->occupancyNow($c);
        $census = Ward::census();
        $wardsQ = Ward::with('department')->orderBy('name');
        if ($c['dept']) $wardsQ->where('department_id', $c['dept']);
        $wards = $wardsQ->get();

        $adm = $this->adms($c, $c['from'], $c['to'])->load('ward'); $admP = $this->adms($c, $c['pf'], $c['pt'])->count();
        $dis = $this->adms($c, $c['from'], $c['to'], 'discharged_at'); $disP = $this->adms($c, $c['pf'], $c['pt'], 'discharged_at')->count();
        $stays = $dis->map(fn ($a) => $a->daysStayed());
        $staysP = $this->adms($c, $c['pf'], $c['pt'], 'discharged_at')->map(fn ($a) => $a->daysStayed());
        $openQ = Admission::whereNull('discharged_at')->with(['patient', 'ward', 'bed', 'doctor']);
        if ($c['wardIds'] !== null) $openQ->whereIn('ward_id', $c['wardIds']);
        $open = $openQ->get();

        $kpis = [
            $this->kpi('Total beds', $beds), $this->kpi('Occupied now', $occupied, 'number', null, "$occPct% occupancy"),
            $this->kpi('Available now', max(0, $beds - $occupied)), $this->kpi('Critical patients', $critical, 'number', null, null, true),
            $this->kpi('Admissions', $adm->count(), 'number', $admP), $this->kpi('Discharges', $dis->count(), 'number', $disP),
            $this->kpi('Avg length of stay (days)', $stays->count() ? round($stays->avg(), 1) : 0.0, 'decimal', $staysP->count() ? round($staysP->avg(), 1) : null),
            $this->kpi('Bed turnover', $beds ? round($dis->count() / $beds, 2) : 0.0, 'decimal', null, 'discharges per bed'),
        ];

        $byWardAdm = $adm->groupBy(fn ($a) => $a->ward?->name ?? '—')->map->count();
        $types = $adm->groupBy(fn ($a) => $a->admission_type ?: 'Not recorded')->map->count();
        $bins = ['0–1 days' => 0, '2–3 days' => 0, '4–7 days' => 0, '8–14 days' => 0, '15+ days' => 0];
        foreach ($stays as $d) $bins[$d <= 1 ? '0–1 days' : ($d <= 3 ? '2–3 days' : ($d <= 7 ? '4–7 days' : ($d <= 14 ? '8–14 days' : '15+ days')))]++;
        $snaps = OccupancySnapshot::whereBetween('snapshot_date', [$c['from'], $c['to']])->get();
        $occTrend = array_map(function ($b) use ($snaps, $c) {
            $in = $snaps->filter(fn ($s) => $this->bucketKey(Carbon::parse($s->snapshot_date), $c['gran']) === $b['key']);
            return $in->sum('total') ? round($in->sum('occupied') / $in->sum('total') * 100, 1) : null;
        }, $c['buckets']);

        $charts = [
            $this->chart('flow', 'Admissions vs discharges', 'bar', $this->labels($c), [
                $this->ds('Admissions', $this->series($adm, fn ($a) => $a->admitted_at, $c)), $this->ds('Discharges', $this->series($dis, fn ($a) => $a->discharged_at, $c)),
            ], 'number', $c['label']),
            $this->chart('occ_ward', 'Occupancy by ward (now)', 'bar', $wards->pluck('name')->all(),
                [$this->ds('Occupancy %', $wards->map(fn ($w) => ($t = $census['wards'][(string) $w->id]['total'] ?? 0) ? round(($census['wards'][(string) $w->id]['occupied'] ?? 0) / $t * 100, 1) : 0)->all())], 'percent'),
            $this->chart('adm_ward', 'Admissions by ward', 'bar', $byWardAdm->keys()->all(), [$this->ds('Admissions', $byWardAdm->values()->all())], 'number', $c['label']),
            $this->chart('types', 'Admission type', 'doughnut', $types->keys()->all(), [$this->ds('Admissions', $types->values()->all())]),
            $this->chart('los', 'Length of stay', 'bar', array_keys($bins), [$this->ds('Discharged patients', array_values($bins))], 'number', 'Patients discharged in the period'),
        ];
        if ($snaps->isNotEmpty()) $charts[] = $this->chart('occ_trend', 'Bed occupancy trend', 'line', $this->labels($c), [$this->ds('Occupancy %', $occTrend)], 'percent');

        $admWard = $adm->groupBy(fn ($a) => (string) $a->ward_id);
        $disWard = $dis->groupBy(fn ($a) => (string) $a->ward_id);
        $wardRows = $wards->map(function ($w) use ($census, $admWard, $disWard) {
            $x = $census['wards'][(string) $w->id] ?? ['total' => 0, 'occupied' => 0, 'available' => 0, 'reserved' => 0, 'maint' => 0, 'critical' => 0];
            $d = $disWard->get((string) $w->id, collect());
            return [
                'ward' => $w->name, 'dept' => $w->department?->name ?? '—', 'beds' => $x['total'], 'occupied' => $x['occupied'], 'available' => $x['available'],
                'reserved' => $x['reserved'], 'maintenance' => $x['maint'], 'occupancy' => $x['total'] ? round($x['occupied'] / $x['total'] * 100, 1) : 0.0,
                'critical' => $x['critical'], 'admissions' => $admWard->get((string) $w->id, collect())->count(),
                'avg_stay' => $d->count() ? round($d->map(fn ($a) => $a->daysStayed())->avg(), 1) : null,
            ];
        });
        $tables = [
            $this->table('wards', 'Ward summary', [
                $this->col('ward', 'Ward'), $this->col('dept', 'Department'), $this->col('beds', 'Beds', 'number'), $this->col('occupied', 'Occupied', 'number'),
                $this->col('available', 'Available', 'number'), $this->col('reserved', 'Reserved', 'number'), $this->col('maintenance', 'Maintenance', 'number'),
                $this->col('occupancy', 'Occupancy', 'percent'), $this->col('critical', 'Critical', 'number'), $this->col('admissions', 'Admissions (period)', 'number'),
                $this->col('avg_stay', 'Avg stay (days)', 'decimal'),
            ], $wardRows, 'Beds and occupancy are the current position; admissions and stay are for the selected period.'),
            $this->table('inpatients', 'Longest-staying current inpatients', [
                $this->col('patient', 'Patient'), $this->col('ward', 'Ward'), $this->col('bed', 'Bed'), $this->col('doctor', 'Doctor'),
                $this->col('days', 'Days', 'number'), $this->col('status', 'Status'),
            ], $open->sortByDesc(fn ($a) => $a->daysStayed())->take(15)->map(fn ($a) => [
                'patient' => $a->patient?->name, 'ward' => $a->ward?->name, 'bed' => $a->bed ? 'Bed ' . $a->bed->number : '—', 'doctor' => $a->doctor?->short() ?? '—',
                'days' => $a->daysStayed(), 'status' => $a->status,
            ])),
        ];
        return ['kpis' => $kpis, 'charts' => $charts, 'tables' => $tables, 'notes' => ['Bed turnover = discharges in the period ÷ total beds.']];
    }

    // ---------------------------------------------------------------------- appointments

    private function appointmentsSection(array $c): array
    {
        $ap = $this->appts($c, $c['from'], $c['to'])->load(['doctor', 'department']); $apP = $this->appts($c, $c['pf'], $c['pt']);
        $done = $ap->where('status', 'Completed')->count(); $doneP = $apP->where('status', 'Completed')->count();
        $cancel = $ap->where('status', 'Cancelled')->count(); $cancelP = $apP->where('status', 'Cancelled')->count();
        $rate = $ap->count() ? round($done / $ap->count() * 100, 1) : 0.0;
        $rateP = $apP->count() ? round($doneP / $apP->count() * 100, 1) : null;
        $live = $ap->reject(fn ($a) => $a->status === 'Cancelled');

        $kpis = [
            $this->kpi('Appointments booked', $ap->count(), 'number', $apP->count()), $this->kpi('Completed', $done, 'number', $doneP),
            $this->kpi('Cancelled', $cancel, 'number', $cancelP, null, true), $this->kpi('Completion rate', $rate, 'percent', $rateP),
            $this->kpi('Upcoming', $ap->filter(fn ($a) => $a->scheduled_at->isFuture() && in_array($a->status, ['Pending', 'Confirmed'], true))->count()),
            $this->kpi('Unique patients', $live->pluck('patient_id')->map(fn ($i) => (string) $i)->unique()->count()),
            $this->kpi('Average per day', round($ap->count() / max(1, $c['days']), 1), 'decimal'),
        ];

        $st = $ap->groupBy(fn ($a) => $a->status ?: 'Unknown')->map->count();
        $type = $ap->groupBy(fn ($a) => $a->type ?: 'Other')->map->count();
        $dept = $ap->groupBy(fn ($a) => $a->department?->name ?? 'No department')->map->count();
        $wd = array_fill_keys(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], 0);
        foreach ($live as $a) $wd[$a->scheduled_at->format('D')]++;
        $hours = [];
        foreach (range(7, 18) as $h) $hours[sprintf('%02d:00', $h)] = 0;
        foreach ($live as $a) { $k = $a->scheduled_at->format('H') . ':00'; if (isset($hours[$k])) $hours[$k]++; }
        [$dl, $dd] = $this->topN($dept, 8);

        $charts = [
            $this->chart('trend', 'Appointments over time', 'line', $this->labels($c), [
                $this->ds('Booked', $this->series($ap, fn ($a) => $a->scheduled_at, $c)),
                $this->ds('Completed', $this->series($ap->where('status', 'Completed'), fn ($a) => $a->scheduled_at, $c)),
            ], 'number', $c['label']),
            $this->chart('status', 'Status', 'doughnut', $st->keys()->all(), [$this->ds('Appointments', $st->values()->all())]),
            $this->chart('type', 'Appointment type', 'bar', $type->keys()->all(), [$this->ds('Appointments', $type->values()->all())]),
            $this->chart('dept', 'By department', 'bar', $dl, [$this->ds('Appointments', $dd)]),
            $this->chart('weekday', 'Busiest weekdays', 'bar', array_keys($wd), [$this->ds('Appointments', array_values($wd))], 'number', 'Excluding cancelled'),
            $this->chart('hours', 'Busiest hours', 'bar', array_keys($hours), [$this->ds('Appointments', array_values($hours))], 'number', 'Excluding cancelled'),
        ];

        $byDoc = $ap->groupBy(fn ($a) => (string) $a->doctor_id);
        $docRows = $byDoc->map(function ($g) {
            $d = $g->first()->doctor; $done = $g->where('status', 'Completed')->count();
            return [
                'doctor' => $d?->name ?? 'Unassigned', 'dept' => $d?->department?->name ?? '—', 'total' => $g->count(), 'completed' => $done,
                'cancelled' => $g->where('status', 'Cancelled')->count(), 'rate' => $g->count() ? round($done / $g->count() * 100, 1) : 0.0,
                'patients' => $g->reject(fn ($a) => $a->status === 'Cancelled')->pluck('patient_id')->map(fn ($i) => (string) $i)->unique()->count(),
            ];
        })->sortByDesc('total');
        $deptRows = $ap->groupBy(fn ($a) => $a->department?->name ?? 'No department')->map(function ($g, $name) {
            $done = $g->where('status', 'Completed')->count();
            return ['dept' => $name, 'total' => $g->count(), 'completed' => $done, 'cancelled' => $g->where('status', 'Cancelled')->count(), 'rate' => $g->count() ? round($done / $g->count() * 100, 1) : 0.0];
        })->sortByDesc('total');
        $tables = [
            $this->table('doctors', 'Appointments by doctor', [
                $this->col('doctor', 'Doctor'), $this->col('dept', 'Department'), $this->col('total', 'Booked', 'number'), $this->col('completed', 'Completed', 'number'),
                $this->col('cancelled', 'Cancelled', 'number'), $this->col('rate', 'Completion', 'percent'), $this->col('patients', 'Patients', 'number'),
            ], $docRows),
            $this->table('depts', 'Appointments by department', [
                $this->col('dept', 'Department'), $this->col('total', 'Booked', 'number'), $this->col('completed', 'Completed', 'number'),
                $this->col('cancelled', 'Cancelled', 'number'), $this->col('rate', 'Completion', 'percent'),
            ], $deptRows),
        ];
        return ['kpis' => $kpis, 'charts' => $charts, 'tables' => $tables, 'notes' => ['Completion rate = completed ÷ all booked in the period.']];
    }

    // ---------------------------------------------------------------------- finance

    private function finance(array $c): array
    {
        $inv = $this->invs($c, $c['from'], $c['to']); $invP = $this->invs($c, $c['pf'], $c['pt']);
        $pays = $this->pays($c, $c['from'], $c['to']); $paysP = $this->pays($c, $c['pf'], $c['pt']);
        $refunds = $this->pays($c, $c['from'], $c['to'], 'Refunded');
        $open = $this->openInvoices($c);
        $overdue = $open->filter(fn ($i) => $i->effectiveStatus() === 'Overdue');
        $claims = InsuranceClaim::whereBetween('submitted_on', [$c['from'], $c['to']])->get();

        $billed = (float) $inv->sum('total'); $billedP = (float) $invP->sum('total');
        $collected = (float) $pays->sum('amount'); $collectedP = (float) $paysP->sum('amount');
        $rate = $billed > 0 ? round((float) $inv->sum('paid') / $billed * 100, 1) : 0.0;
        $rateP = $billedP > 0 ? round((float) $invP->sum('paid') / $billedP * 100, 1) : null;
        $approved = $claims->where('status', 'Approved');

        $kpis = [
            $this->kpi('Collected (cash in)', $collected, 'money', $collectedP, $pays->count() . ' payments'),
            $this->kpi('Invoiced', $billed, 'money', $billedP, $inv->count() . ' invoices'),
            $this->kpi('Collection rate', $rate, 'percent', $rateP, 'of what was invoiced in the period'),
            $this->kpi('Outstanding (all open invoices)', round((float) $open->sum(fn ($i) => $i->balance()), 2), 'money', null, $open->count() . ' invoices', true),
            $this->kpi('Overdue', round((float) $overdue->sum(fn ($i) => $i->balance()), 2), 'money', null, $overdue->count() . ' invoices', true),
            $this->kpi('Average invoice', $inv->count() ? round($billed / $inv->count(), 2) : 0.0, 'money', $invP->count() ? round($billedP / $invP->count(), 2) : null),
            $this->kpi('Discounts given', round((float) $inv->sum('discount_amount'), 2), 'money', null, null, true),
            $this->kpi('Tax charged', round((float) $inv->sum('tax'), 2), 'money'),
            $this->kpi('Refunded / reversed', round((float) $refunds->sum('amount'), 2), 'money', null, $refunds->count() . ' payments', true),
            $this->kpi('Insurance approved', round((float) $approved->sum('approved'), 2), 'money', null, $claims->count() . ' claims submitted'),
        ];

        // breakdowns
        $byType = $inv->groupBy(fn ($i) => $i->type ?: 'Other');
        $byMethod = $pays->groupBy(fn ($p) => $p->method ?: 'Other');
        $statusCount = $inv->groupBy(fn ($i) => $i->effectiveStatus())->map->count();
        $today = today();
        $bucketOf = function ($i) use ($today) {
            if (!$i->due_on || $i->due_on->copy()->startOfDay()->gte($today)) return 'Not yet due';
            $d = (int) $i->due_on->copy()->startOfDay()->diffInDays($today);
            return $d <= 30 ? '1–30 days' : ($d <= 60 ? '31–60 days' : ($d <= 90 ? '61–90 days' : '90+ days'));
        };
        $aging = array_fill_keys(['Not yet due', '1–30 days', '31–60 days', '61–90 days', '90+ days'], ['n' => 0, 'amt' => 0.0]);
        foreach ($open as $i) { $b = $bucketOf($i); $aging[$b]['n']++; $aging[$b]['amt'] += $i->balance(); }

        $ids = $inv->map(fn ($i) => (string) $i->id)->all();
        $items = $ids ? InvoiceItem::whereIn('invoice_id', $ids)->get() : collect();
        $services = $items->groupBy(fn ($i) => Str::lower(trim($i->description)))->map(fn ($g) => [
            'name' => $g->first()->description, 'qty' => (float) $g->sum('quantity'), 'revenue' => round((float) $g->sum(fn ($i) => $i->quantity * $i->unit_price), 2),
        ])->sortByDesc('revenue')->take(10);

        $docs = Doctor::with('department')->get()->keyBy(fn ($d) => (string) $d->id);
        $byDoc = $inv->groupBy(fn ($i) => (string) $i->doctor_id);
        $payInv = $pays->groupBy(fn ($p) => (string) $p->invoice_id);
        $deptRev = $inv->groupBy(fn ($i) => $docs->get((string) $i->doctor_id)?->department?->name ?? 'No doctor / department')->map(fn ($g) => $g->sum('total'));
        [$drl, $drd] = $this->topN($deptRev, 8);
        [$tl, $td] = $this->topN($byType->map(fn ($g) => $g->sum('total')), 8);
        [$sl, $sd] = $this->topN($services->mapWithKeys(fn ($s) => [$s['name'] => $s['revenue']]), 10);

        $insurers = $claims->groupBy('insurer')->map(function ($g, $name) {
            $a = $g->where('status', 'Approved'); $r = $g->where('status', 'Rejected');
            return ['insurer' => $name, 'claims' => $g->count(), 'claimed' => round((float) $g->sum('claimed'), 2), 'approved' => round((float) $a->sum('approved'), 2),
                'rejected' => $r->count(), 'rate' => ($a->count() + $r->count()) ? round($a->count() / ($a->count() + $r->count()) * 100, 1) : null];
        })->sortByDesc('claimed');

        $patNames = Patient::whereIn('_id', $open->pluck('patient_id')->map(fn ($i) => (string) $i)->unique()->values()->all())->get()->keyBy(fn ($p) => (string) $p->id);
        $debtors = $open->groupBy(fn ($i) => (string) $i->patient_id)->map(function ($g, $pid) use ($patNames, $today) {
            $oldest = $g->map(fn ($i) => $i->due_on ? (int) $i->due_on->copy()->startOfDay()->diffInDays($today, false) : 0)->max();
            return ['patient' => $patNames->get($pid)?->name ?? 'Unknown', 'invoices' => $g->count(), 'owed' => round((float) $g->sum(fn ($i) => $i->balance()), 2), 'overdue_days' => max(0, (int) $oldest)];
        })->sortByDesc('owed')->take(10);

        $charts = [
            $this->chart('trend', 'Invoiced vs collected', 'line', $this->labels($c), [
                $this->ds('Invoiced', $this->series($inv, fn ($i) => $i->issued_on, $c, fn ($i) => $i->total)),
                $this->ds('Collected', $this->series($pays, fn ($p) => $p->paid_at, $c, fn ($p) => $p->amount)),
            ], 'money', $c['label']),
            $this->chart('type', 'Invoiced by service type', 'doughnut', $tl, [$this->ds('Invoiced', $td)], 'money'),
            $this->chart('method', 'Collected by payment method', 'doughnut', $byMethod->keys()->all(), [$this->ds('Collected', $byMethod->map(fn ($g) => round((float) $g->sum('amount'), 2))->values()->all())], 'money'),
            $this->chart('dept', 'Invoiced by department', 'bar', $drl, [$this->ds('Invoiced', $drd)], 'money', 'By the doctor\'s department'),
            $this->chart('services', 'Top services by revenue', 'hbar', $sl, [$this->ds('Revenue', $sd)], 'money'),
            $this->chart('status', 'Invoice status', 'doughnut', $statusCount->keys()->all(), [$this->ds('Invoices', $statusCount->values()->all())]),
            $this->chart('aging', 'Receivables ageing', 'bar', array_keys($aging), [$this->ds('Owed', array_map(fn ($a) => round($a['amt'], 2), array_values($aging)))], 'money', 'All open invoices today'),
        ];
        if ($claims->isNotEmpty()) {
            $charts[] = $this->chart('insurers', 'Insurance claims by insurer', 'bar', $insurers->keys()->all(), [$this->ds('Claimed', $insurers->pluck('claimed')->all()), $this->ds('Approved', $insurers->pluck('approved')->all())], 'money');
        }

        // ledger per time bucket
        $sInv = $this->series($inv, fn ($i) => $i->issued_on, $c, fn ($i) => $i->total);
        $sCol = $this->series($pays, fn ($p) => $p->paid_at, $c, fn ($p) => $p->amount);
        $sRef = $this->series($refunds, fn ($p) => $p->paid_at, $c, fn ($p) => $p->amount);
        $ledger = [];
        foreach ($c['buckets'] as $k => $b) $ledger[] = ['period' => $b['label'], 'invoiced' => $sInv[$k], 'collected' => $sCol[$k], 'refunds' => $sRef[$k], 'net' => round($sCol[$k] - $sRef[$k], 2)];

        $tables = [
            $this->table('types', 'Revenue by service type', [
                $this->col('type', 'Service type'), $this->col('invoices', 'Invoices', 'number'), $this->col('billed', 'Invoiced', 'money'), $this->col('paid', 'Paid', 'money'),
                $this->col('owed', 'Outstanding', 'money'), $this->col('avg', 'Average invoice', 'money'), $this->col('share', 'Share', 'percent'),
            ], $byType->map(fn ($g, $t) => [
                'type' => $t, 'invoices' => $g->count(), 'billed' => round((float) $g->sum('total'), 2), 'paid' => round((float) $g->sum('paid'), 2),
                'owed' => round((float) $g->sum(fn ($i) => $i->balance()), 2), 'avg' => round((float) $g->avg('total'), 2), 'share' => $billed ? round((float) $g->sum('total') / $billed * 100, 1) : 0.0,
            ])->sortByDesc('billed')),
            $this->table('methods', 'Payments by method', [$this->col('method', 'Method'), $this->col('count', 'Payments', 'number'), $this->col('amount', 'Amount', 'money'), $this->col('share', 'Share', 'percent')],
                $byMethod->map(fn ($g, $m) => ['method' => $m, 'count' => $g->count(), 'amount' => round((float) $g->sum('amount'), 2), 'share' => $collected ? round((float) $g->sum('amount') / $collected * 100, 1) : 0.0])->sortByDesc('amount')),
            $this->table('services', 'Top 10 services', [$this->col('name', 'Service / item'), $this->col('qty', 'Quantity', 'number'), $this->col('revenue', 'Revenue', 'money')], $services),
            $this->table('aging', 'Receivables ageing', [$this->col('bucket', 'Overdue by'), $this->col('invoices', 'Invoices', 'number'), $this->col('amount', 'Amount owed', 'money')],
                collect($aging)->map(fn ($a, $k) => ['bucket' => $k, 'invoices' => $a['n'], 'amount' => round($a['amt'], 2)])),
            $this->table('debtors', 'Top 10 outstanding balances', [$this->col('patient', 'Patient'), $this->col('invoices', 'Open invoices', 'number'), $this->col('owed', 'Owed', 'money'), $this->col('overdue_days', 'Days overdue', 'number')], $debtors),
            $this->table('doctors', 'Revenue by doctor', [
                $this->col('doctor', 'Doctor'), $this->col('dept', 'Department'), $this->col('invoices', 'Invoices', 'number'), $this->col('billed', 'Invoiced', 'money'), $this->col('paid', 'Paid', 'money'),
            ], $byDoc->map(fn ($g, $id) => [
                'doctor' => $docs->get($id)?->name ?? 'No doctor', 'dept' => $docs->get($id)?->department?->name ?? '—', 'invoices' => $g->count(),
                'billed' => round((float) $g->sum('total'), 2), 'paid' => round((float) $g->sum('paid'), 2),
            ])->sortByDesc('billed')),
            $this->table('insurers', 'Insurance claims by insurer', [
                $this->col('insurer', 'Insurer'), $this->col('claims', 'Claims', 'number'), $this->col('claimed', 'Claimed', 'money'), $this->col('approved', 'Approved', 'money'),
                $this->col('rejected', 'Rejected', 'number'), $this->col('rate', 'Approval rate', 'percent'),
            ], $insurers),
            $this->table('ledger', 'Collections ledger', [
                $this->col('period', 'Period'), $this->col('invoiced', 'Invoiced', 'money'), $this->col('collected', 'Collected', 'money'), $this->col('refunds', 'Refunds', 'money'), $this->col('net', 'Net collected', 'money'),
            ], $ledger),
        ];
        return ['kpis' => $kpis, 'charts' => $charts, 'tables' => $tables, 'notes' => [
            'Collected = payments received in the period (cash basis). Invoiced = invoices issued in the period; cancelled invoices are left out.',
            'Collection rate = amount paid ÷ amount invoiced, for the invoices issued in the period.',
            'Outstanding, overdue and ageing describe every open invoice as at today, whatever its issue date.',
            'Expenses and payroll are not recorded in the system, so profit is not shown.',
        ]];
    }

    // ---------------------------------------------------------------------- laboratory

    private function laboratory(array $c): array
    {
        $labs = $this->labs($c, $c['from'], $c['to']); $labsP = $this->labs($c, $c['pf'], $c['pt']);
        $hours = fn ($o) => ($o->result?->reported_at && $o->ordered_at) ? abs($o->ordered_at->diffInMinutes($o->result->reported_at)) / 60 : null;
        $resulted = $labs->filter(fn ($o) => (bool) $o->result);
        $tat = $resulted->map($hours)->filter(fn ($h) => $h !== null);
        $tatP = $labsP->filter(fn ($o) => (bool) $o->result)->map($hours)->filter(fn ($h) => $h !== null);
        $critical = $resulted->filter(fn ($o) => (bool) $o->result->critical);
        $urgent = $labs->filter(fn ($o) => in_array(strtolower((string) $o->priority), ['urgent', 'stat', 'emergency'], true));
        $price = fn ($o) => (float) ($o->test?->price ?? 0);

        $kpis = [
            $this->kpi('Tests ordered', $labs->count(), 'number', $labsP->count()), $this->kpi('Results delivered', $resulted->count(), 'number', $labsP->filter(fn ($o) => (bool) $o->result)->count()),
            $this->kpi('Awaiting result', $labs->count() - $resulted->count(), 'number', null, null, true), $this->kpi('Critical results', $critical->count(), 'number', null, null, true),
            $this->kpi('Avg turnaround (hours)', $tat->count() ? round($tat->avg(), 1) : 0.0, 'decimal', $tatP->count() ? round($tatP->avg(), 1) : null, null, true),
            $this->kpi('Urgent orders', $urgent->count(), 'number', null, $labs->count() ? round($urgent->count() / $labs->count() * 100) . '% of orders' : null),
            $this->kpi('Value of tests ordered', round((float) $labs->sum($price), 2), 'money', round((float) $labsP->sum($price), 2)),
        ];

        $cat = $labs->groupBy(fn ($o) => $o->test?->category ?? 'Other')->map->count();
        $status = $labs->groupBy(fn ($o) => $o->status ?: 'Unknown')->map->count();
        $prio = $labs->groupBy(fn ($o) => $o->priority ?: 'Routine')->map->count();
        $tests = $labs->groupBy(fn ($o) => $o->test?->name ?? 'Unknown test');
        [$tl, $td] = $this->topN($tests->map->count(), 10);
        $tatCat = $resulted->groupBy(fn ($o) => $o->test?->category ?? 'Other')->map(fn ($g) => ($h = $g->map($hours)->filter(fn ($x) => $x !== null))->count() ? round($h->avg(), 1) : 0);

        $charts = [
            $this->chart('trend', 'Tests ordered', 'bar', $this->labels($c), [$this->ds('Orders', $this->series($labs, fn ($o) => $o->ordered_at, $c))], 'number', $c['label']),
            $this->chart('cat', 'Tests by category', 'doughnut', $cat->keys()->all(), [$this->ds('Tests', $cat->values()->all())]),
            $this->chart('status', 'Order status', 'doughnut', $status->keys()->all(), [$this->ds('Orders', $status->values()->all())]),
            $this->chart('priority', 'Priority', 'doughnut', $prio->keys()->all(), [$this->ds('Orders', $prio->values()->all())]),
            $this->chart('top', 'Most ordered tests', 'hbar', $tl, [$this->ds('Orders', $td)]),
            $this->chart('tat', 'Average turnaround by category', 'bar', $tatCat->keys()->all(), [$this->ds('Hours', $tatCat->values()->all())], 'decimal', 'Hours from order to reported result'),
        ];
        $tables = [
            $this->table('tests', 'Tests', [
                $this->col('test', 'Test'), $this->col('cat', 'Category'), $this->col('ordered', 'Ordered', 'number'), $this->col('done', 'Resulted', 'number'),
                $this->col('critical', 'Critical', 'number'), $this->col('tat', 'Avg turnaround (h)', 'decimal'), $this->col('value', 'Value', 'money'),
            ], $tests->map(function ($g, $name) use ($hours, $price) {
                $r = $g->filter(fn ($o) => (bool) $o->result); $h = $r->map($hours)->filter(fn ($x) => $x !== null);
                return ['test' => $name, 'cat' => $g->first()->test?->category ?? '—', 'ordered' => $g->count(), 'done' => $r->count(), 'critical' => $r->filter(fn ($o) => (bool) $o->result->critical)->count(),
                    'tat' => $h->count() ? round($h->avg(), 1) : null, 'value' => round((float) $g->sum($price), 2)];
            })->sortByDesc('ordered')),
            $this->table('doctors', 'Orders by requesting doctor', [$this->col('doctor', 'Doctor'), $this->col('orders', 'Orders', 'number'), $this->col('urgent', 'Urgent', 'number')],
                $labs->groupBy(fn ($o) => $o->doctor?->name ?? 'Unassigned')->map(fn ($g, $n) => [
                    'doctor' => $n, 'orders' => $g->count(), 'urgent' => $g->filter(fn ($o) => in_array(strtolower((string) $o->priority), ['urgent', 'stat', 'emergency'], true))->count(),
                ])->sortByDesc('orders')),
            $this->table('critical', 'Critical results', [$this->col('code', 'Order'), $this->col('patient', 'Patient'), $this->col('test', 'Test'), $this->col('doctor', 'Doctor'), $this->col('date', 'Ordered', 'date')],
                $critical->take(20)->map(fn ($o) => ['code' => $o->code, 'patient' => $o->patient?->name ?? '—', 'test' => $o->test?->name, 'doctor' => $o->doctor?->short() ?? '—', 'date' => $o->ordered_at?->toDateString()])),
        ];
        return ['kpis' => $kpis, 'charts' => $charts, 'tables' => $tables, 'notes' => ['Turnaround is the time from the order to the reported result. The value of tests uses the current catalogue price.']];
    }

    // ---------------------------------------------------------------------- pharmacy

    private function pharmacy(array $c): array
    {
        $rx = $this->rxs($c, $c['from'], $c['to']); $rxP = $this->rxs($c, $c['pf'], $c['pt']);
        $dp = $this->disp($c, $c['from'], $c['to']); $dpP = $this->disp($c, $c['pf'], $c['pt']);
        $meds = Medicine::get(); $medMap = $meds->keyBy(fn ($m) => (string) $m->id);
        $retail = fn ($d) => (int) $d->quantity * (float) ($medMap->get((string) $d->medicine_id)?->unit_price ?? 0);
        $cost = fn ($d) => (int) $d->quantity * (float) ($medMap->get((string) $d->medicine_id)?->purchase_price ?? 0);
        $value = (float) $dp->sum($retail); $valueP = (float) $dpP->sum($retail); $costV = (float) $dp->sum($cost);

        $low = $meds->filter(fn ($m) => (int) $m->stock < (int) $m->reorder_level);
        $soon = today()->addDays(30);
        $stocked = $meds->filter(fn ($m) => (int) $m->stock > 0 && $m->expiry);
        $expired = $stocked->filter(fn ($m) => $m->expiry->copy()->startOfDay()->lt(today()));
        $expiring = $stocked->filter(fn ($m) => $m->expiry->copy()->startOfDay()->gte(today()) && $m->expiry->copy()->startOfDay()->lte($soon));

        $kpis = [
            $this->kpi('Prescriptions issued', $rx->count(), 'number', $rxP->count()), $this->kpi('Fully dispensed', $rx->where('status', 'Dispensed')->count()),
            $this->kpi('Waiting to be dispensed', $rx->whereIn('status', ['Pending', 'Partially dispensed'])->count(), 'number', null, null, true),
            $this->kpi('Units dispensed', (int) $dp->sum('quantity'), 'number', (int) $dpP->sum('quantity')), $this->kpi('Dispensed value (retail)', round($value, 2), 'money', round($valueP, 2)),
            $this->kpi('Estimated margin', round($value - $costV, 2), 'money', null, 'retail minus purchase price'),
            $this->kpi('Stock value (retail, now)', round((float) $meds->sum(fn ($m) => (int) $m->stock * (float) $m->unit_price), 2), 'money'),
            $this->kpi('Low / out of stock', $low->count(), 'number', null, $meds->filter(fn ($m) => (int) $m->stock <= 0)->count() . ' out of stock', true),
            $this->kpi('Expiring in 30 days', $expiring->count(), 'number', null, $expired->count() . ' already expired', true),
        ];

        $byMed = $dp->groupBy(fn ($d) => $d->medicine_label ?: 'Unknown')->map(fn ($g) => ['units' => (int) $g->sum('quantity'), 'value' => round((float) $g->sum($retail), 2)]);
        [$ml, $md] = $this->topN($byMed->map(fn ($x) => $x['units']), 10);
        $st = $rx->groupBy(fn ($r) => $r->status ?: 'Unknown')->map->count();
        $catVal = $meds->groupBy(fn ($m) => $m->category ?: 'Other')->map(fn ($g) => round((float) $g->sum(fn ($m) => (int) $m->stock * (float) $m->unit_price), 2));
        [$cl, $cd] = $this->topN($catVal, 8);

        $charts = [
            $this->chart('rx', 'Prescriptions issued', 'bar', $this->labels($c), [$this->ds('Prescriptions', $this->series($rx, fn ($r) => $r->prescribed_at, $c))], 'number', $c['label']),
            $this->chart('units', 'Units dispensed', 'line', $this->labels($c), [$this->ds('Units', $this->series($dp, fn ($d) => $d->dispensed_at, $c, fn ($d) => $d->quantity))], 'number', $c['label']),
            $this->chart('top', 'Most dispensed medicines', 'hbar', $ml, [$this->ds('Units', $md)]),
            $this->chart('status', 'Prescription status', 'doughnut', $st->keys()->all(), [$this->ds('Prescriptions', $st->values()->all())]),
            $this->chart('stock', 'Stock value by category (now)', 'bar', $cl, [$this->ds('Retail value', $cd)], 'money'),
        ];
        $alerts = $meds->filter(fn ($m) => (int) $m->stock < (int) $m->reorder_level || $expired->contains('id', $m->id) || $expiring->contains('id', $m->id))->take(40);
        $tables = [
            $this->table('top', 'Medicines dispensed', [$this->col('medicine', 'Medicine'), $this->col('units', 'Units', 'number'), $this->col('value', 'Retail value', 'money')],
                $byMed->map(fn ($x, $n) => ['medicine' => $n] + $x)->sortByDesc('units')),
            $this->table('alerts', 'Stock and expiry alerts (now)', [
                $this->col('name', 'Medicine'), $this->col('category', 'Category'), $this->col('stock', 'Stock', 'number'), $this->col('reorder', 'Reorder level', 'number'),
                $this->col('expiry', 'Expiry', 'date'), $this->col('alert', 'Alert'),
            ], $alerts->map(fn ($m) => [
                'name' => $m->label(), 'category' => $m->category, 'stock' => (int) $m->stock, 'reorder' => (int) $m->reorder_level, 'expiry' => $m->expiry?->toDateString(),
                'alert' => (int) $m->stock <= 0 ? 'Out of stock' : ($expired->contains('id', $m->id) ? 'Expired' : ($expiring->contains('id', $m->id) ? 'Expiring soon' : 'Low stock')),
            ])),
            $this->table('prescribers', 'Prescriptions by doctor', [$this->col('doctor', 'Doctor'), $this->col('count', 'Prescriptions', 'number'), $this->col('dispensed', 'Fully dispensed', 'number')],
                $rx->groupBy(fn ($r) => $r->doctor?->name ?? 'Unassigned')->map(fn ($g, $n) => ['doctor' => $n, 'count' => $g->count(), 'dispensed' => $g->where('status', 'Dispensed')->count()])->sortByDesc('count')),
        ];
        return ['kpis' => $kpis, 'charts' => $charts, 'tables' => $tables, 'notes' => [
            'Dispensed value uses the medicine\'s current retail price; the margin estimate subtracts its recorded purchase price. Reversed dispenses are left out.',
            'Stock value, low stock and expiry describe the inventory as it is now, whatever period is chosen.',
        ]];
    }

    // ---------------------------------------------------------------------- staff (administrators and the reports officer)

    private function leaveDays(LeaveRequest $l, array $c): int
    {
        $s = $l->start_date->copy()->startOfDay()->max($c['from']->copy()->startOfDay());
        $e = $l->end_date->copy()->startOfDay()->min($c['to']->copy()->startOfDay());
        return $e->lt($s) ? 0 : (int) $s->diffInDays($e) + 1;
    }

    private function staffSection(array $c): array
    {
        $q = Doctor::with('department');
        if ($c['dept']) $q->where('department_id', $c['dept']);
        $staff = $q->get()->filter(fn ($d) => $d->isActive())->values();
        $treat = \App\Models\Profession::treatMap();
        $isDoc = fn ($d) => $treat[$d->profession ?: Doctor::guessProfession($d)] ?? false;
        $ctx = Doctor::dutyContext();
        $duty = $staff->mapWithKeys(fn ($d) => [(string) $d->id => $d->duty($ctx)]);

        $ap = $this->appts($c, $c['from'], $c['to'])->groupBy(fn ($a) => (string) $a->doctor_id);
        $ad = $this->adms($c, $c['from'], $c['to'])->groupBy(fn ($a) => (string) $a->doctor_id);
        $lb = $this->labs($c, $c['from'], $c['to'])->groupBy(fn ($o) => (string) $o->doctor_id);
        $rx = $this->rxs($c, $c['from'], $c['to'])->groupBy(fn ($r) => (string) $r->doctor_id);
        $iv = $this->invs($c, $c['from'], $c['to'])->groupBy(fn ($i) => (string) $i->doctor_id);
        $leaves = LeaveRequest::where('status', 'Approved')->get()->filter(fn ($l) => $l->start_date->lte($c['to']) && $l->end_date->gte($c['from']));
        $leaveBy = $leaves->groupBy(fn ($l) => (string) $l->doctor_id)->map(fn ($g) => $g->sum(fn ($l) => $this->leaveDays($l, $c)));
        $pending = LeaveRequest::where('status', 'Pending')->count();

        $kpis = [
            $this->kpi('Active staff', $staff->count()), $this->kpi('Doctors / clinicians', $staff->filter($isDoc)->count()),
            $this->kpi('On duty now', $duty->filter(fn ($s) => $s === 'On Duty')->count()), $this->kpi('On leave now', $duty->filter(fn ($s) => $s === 'On Leave')->count()),
            $this->kpi('Leave days in period', (int) $leaveBy->sum(), 'number', null, 'approved leave'), $this->kpi('Leave requests waiting', $pending, 'number', null, null, true),
        ];
        $prof = $staff->groupBy(fn ($d) => $d->profession ?: Doctor::guessProfession($d))->map->count();
        $dept = $staff->groupBy(fn ($d) => $d->department?->name ?? 'No department')->map->count();
        $shift = $staff->groupBy(fn ($d) => $d->shift ?: 'Not set')->map->count();
        $leaveType = $leaves->groupBy('type')->map(fn ($g) => $g->sum(fn ($l) => $this->leaveDays($l, $c)));
        $work = $staff->filter($isDoc)->map(fn ($d) => ['n' => $d->short(), 'v' => ($ap->get((string) $d->id, collect())->where('status', 'Completed')->count()) + $ad->get((string) $d->id, collect())->count()])->sortByDesc('v')->take(10);

        $charts = [
            $this->chart('prof', 'Staff by profession', 'doughnut', $prof->keys()->all(), [$this->ds('Staff', $prof->values()->all())]),
            $this->chart('dept', 'Staff by department', 'bar', $dept->keys()->all(), [$this->ds('Staff', $dept->values()->all())]),
            $this->chart('shift', 'Staff by shift', 'doughnut', $shift->keys()->all(), [$this->ds('Staff', $shift->values()->all())]),
            $this->chart('leave', 'Leave days by type', 'bar', $leaveType->keys()->all(), [$this->ds('Days', $leaveType->values()->all())], 'number', $c['label']),
            $this->chart('work', 'Clinical workload', 'hbar', $work->pluck('n')->all(), [$this->ds('Completed appointments + admissions', $work->pluck('v')->all())], 'number', $c['label']),
        ];
        $rows = $staff->map(fn ($d) => [
            'name' => $d->name, 'profession' => $d->profession ?: Doctor::guessProfession($d), 'dept' => $d->department?->name ?? '—', 'shift' => $d->shift ?: '—',
            'appts' => $ap->get((string) $d->id, collect())->count(), 'completed' => $ap->get((string) $d->id, collect())->where('status', 'Completed')->count(),
            'admissions' => $ad->get((string) $d->id, collect())->count(), 'labs' => $lb->get((string) $d->id, collect())->count(), 'rx' => $rx->get((string) $d->id, collect())->count(),
            'billed' => round((float) $iv->get((string) $d->id, collect())->sum('total'), 2), 'leave' => (int) $leaveBy->get((string) $d->id, 0), 'today' => $duty->get((string) $d->id),
        ])->sortByDesc('appts');
        $tables = [
            $this->table('activity', 'Staff activity report', [
                $this->col('name', 'Staff member'), $this->col('profession', 'Profession'), $this->col('dept', 'Department'), $this->col('shift', 'Shift'),
                $this->col('appts', 'Appointments', 'number'), $this->col('completed', 'Completed', 'number'), $this->col('admissions', 'Admissions', 'number'),
                $this->col('labs', 'Lab orders', 'number'), $this->col('rx', 'Prescriptions', 'number'), $this->col('billed', 'Invoiced', 'money'),
                $this->col('leave', 'Leave days', 'number'), $this->col('today', 'Today'),
            ], $rows),
            $this->table('leave', 'Leave in the period', [
                $this->col('staff', 'Staff member'), $this->col('type', 'Type'), $this->col('start', 'From', 'date'), $this->col('end', 'To', 'date'), $this->col('days', 'Days in period', 'number'),
            ], $leaves->map(fn ($l) => ['staff' => $l->doctor?->name ?? '—', 'type' => $l->type, 'start' => $l->start_date->toDateString(), 'end' => $l->end_date->toDateString(), 'days' => $this->leaveDays($l, $c)])->sortBy('start')),
        ];
        return ['kpis' => $kpis, 'charts' => $charts, 'tables' => $tables, 'notes' => ['Activity counts appointments, admissions, lab orders, prescriptions and invoices that name the staff member as the doctor.']];
    }

    // ---------------------------------------------------------------------- my activity (any staff member)

    private function me(array $c, ?Doctor $d): array
    {
        if (!$d) return ['notes' => ['Your login account is not linked to a staff record, so there is no personal report. Ask an administrator to link it on the Doctors & Staff page.']];
        $id = (string) $d->id;
        $mine = fn ($col) => $col->filter(fn ($x) => (string) $x->doctor_id === $id)->values();
        $ap = Appointment::where('doctor_id', $id)->whereBetween('scheduled_at', [$c['from'], $c['to']])->with('patient')->get();
        $apP = Appointment::where('doctor_id', $id)->whereBetween('scheduled_at', [$c['pf'], $c['pt']])->count();
        $ad = Admission::where('doctor_id', $id)->whereBetween('admitted_at', [$c['from'], $c['to']])->get();
        $lb = LabOrder::where('doctor_id', $id)->whereBetween('ordered_at', [$c['from'], $c['to']])->count();
        $rx = Prescription::where('doctor_id', $id)->whereBetween('prescribed_at', [$c['from'], $c['to']])->count();
        $iv = Invoice::where('doctor_id', $id)->whereBetween('issued_on', [$c['from'], $c['to']])->get()->reject(fn ($i) => $i->status === 'Cancelled');
        $live = $ap->reject(fn ($a) => $a->status === 'Cancelled');
        $leave = LeaveRequest::where('doctor_id', $id)->where('status', 'Approved')->get()->filter(fn ($l) => $l->start_date->lte($c['to']) && $l->end_date->gte($c['from']))->sum(fn ($l) => $this->leaveDays($l, $c));

        $kpis = [
            $this->kpi('My appointments', $ap->count(), 'number', $apP), $this->kpi('Completed', $ap->where('status', 'Completed')->count()),
            $this->kpi('Cancelled', $ap->where('status', 'Cancelled')->count(), 'number', null, null, true),
            $this->kpi('Patients seen', $live->pluck('patient_id')->map(fn ($i) => (string) $i)->unique()->count()), $this->kpi('Admissions', $ad->count()),
            $this->kpi('Lab tests ordered', $lb), $this->kpi('Prescriptions', $rx),
            $this->kpi('Invoiced', round((float) $iv->sum('total'), 2), 'money'), $this->kpi('Leave days taken', (int) $leave),
        ];
        $st = $ap->groupBy(fn ($a) => $a->status ?: 'Unknown')->map->count();
        $charts = [
            $this->chart('trend', 'My appointments over time', 'bar', $this->labels($c), [$this->ds('Appointments', $this->series($ap, fn ($a) => $a->scheduled_at, $c))], 'number', $c['label']),
            $this->chart('status', 'Status', 'doughnut', $st->keys()->all(), [$this->ds('Appointments', $st->values()->all())]),
        ];
        $upcoming = Appointment::with('patient')->where('doctor_id', $id)->where('scheduled_at', '>=', now())->where('status', '!=', 'Cancelled')->orderBy('scheduled_at')->limit(10)->get();
        $inpatients = Admission::with(['patient', 'ward', 'bed'])->where('doctor_id', $id)->whereNull('discharged_at')->get();
        $tables = [
            $this->table('upcoming', 'My next appointments', [$this->col('when', 'When'), $this->col('patient', 'Patient'), $this->col('type', 'Type'), $this->col('status', 'Status')],
                $upcoming->map(fn ($a) => ['when' => $a->scheduled_at->format('D d M · H:i'), 'patient' => $a->patient?->name, 'type' => $a->type, 'status' => $a->status])),
            $this->table('inpatients', 'My current inpatients', [$this->col('patient', 'Patient'), $this->col('ward', 'Ward'), $this->col('bed', 'Bed'), $this->col('days', 'Days', 'number'), $this->col('status', 'Status')],
                $inpatients->map(fn ($a) => ['patient' => $a->patient?->name, 'ward' => $a->ward?->name, 'bed' => $a->bed ? 'Bed ' . $a->bed->number : '—', 'days' => $a->daysStayed(), 'status' => $a->status])),
        ];
        return ['kpis' => $kpis, 'charts' => $charts, 'tables' => $tables, 'notes' => ['This report covers only the work recorded under your name (' . $d->name . ').']];
    }

    // ====================================================================== export datasets

    public function datasets(Request $request)
    {
        return collect($this->allowedDatasets($request))->map(fn ($label, $key) => ['key' => $key, 'label' => $label])->values();
    }

    public function dataset(Request $request, string $name)
    {
        $allowed = $this->allowedDatasets($request);
        if (!isset($allowed[$name])) return $this->fail('Your role cannot export this data.', 403);
        $request->validate(['period' => 'nullable|in:today,week,month,quarter,year,custom', 'from' => 'nullable|date', 'to' => 'nullable|date', 'department_id' => 'nullable|string|max:40']);
        $c = $this->ctx($request);
        $f = $c['from']; $t = $c['to'];
        $col = $this->col(...);
        $cap = 20000;

        switch ($name) {
            case 'patients':
                $cols = [$col('code', 'ID'), $col('name', 'Name'), $col('gender', 'Gender'), $col('age', 'Age', 'number'), $col('phone', 'Phone'), $col('dept', 'Department'), $col('status', 'Status'), $col('registered', 'Registered', 'date'), $col('insurance', 'Insurance')];
                $rows = $this->pats($c, $f, $t)->take($cap)->map(fn ($p) => ['code' => $p->code, 'name' => $p->name, 'gender' => $p->gender, 'age' => $this->ageOf($p->dob), 'phone' => $p->phone, 'dept' => $p->department?->name, 'status' => $p->status, 'registered' => $p->registered_on?->toDateString(), 'insurance' => $p->insurance_provider]);
                break;
            case 'appointments':
                $cols = [$col('code', 'ID'), $col('patient', 'Patient'), $col('doctor', 'Doctor'), $col('dept', 'Department'), $col('date', 'Date', 'date'), $col('time', 'Time'), $col('type', 'Type'), $col('status', 'Status')];
                $rows = $this->appts($c, $f, $t)->load(['patient', 'doctor', 'department'])->take($cap)->map(fn ($a) => ['code' => $a->code, 'patient' => $a->patient?->name, 'doctor' => $a->doctor?->name, 'dept' => $a->department?->name, 'date' => $a->scheduled_at->toDateString(), 'time' => $a->scheduled_at->format('H:i'), 'type' => $a->type, 'status' => $a->status]);
                break;
            case 'admissions':
                $cols = [$col('patient', 'Patient'), $col('ward', 'Ward'), $col('bed', 'Bed'), $col('doctor', 'Doctor'), $col('admitted', 'Admitted', 'date'), $col('discharged', 'Discharged', 'date'), $col('days', 'Days', 'number'), $col('type', 'Type'), $col('status', 'Status'), $col('outcome', 'Discharge type')];
                $rows = $this->adms($c, $f, $t)->load(['patient', 'ward', 'bed', 'doctor'])->take($cap)->map(fn ($a) => ['patient' => $a->patient?->name, 'ward' => $a->ward?->name, 'bed' => $a->bed?->number, 'doctor' => $a->doctor?->name, 'admitted' => $a->admitted_at?->toDateString(), 'discharged' => $a->discharged_at?->toDateString(), 'days' => $a->daysStayed(), 'type' => $a->admission_type, 'status' => $a->status, 'outcome' => $a->discharge_type]);
                break;
            case 'invoices':
                $cols = [$col('code', 'Invoice'), $col('patient', 'Patient'), $col('type', 'Type'), $col('doctor', 'Doctor'), $col('issued', 'Issued', 'date'), $col('due', 'Due', 'date'), $col('subtotal', 'Subtotal', 'money'), $col('discount', 'Discount', 'money'), $col('tax', 'Tax', 'money'), $col('total', 'Total', 'money'), $col('paid', 'Paid', 'money'), $col('balance', 'Balance', 'money'), $col('status', 'Status'), $col('insurance', 'Insurance')];
                $q = Invoice::with(['patient', 'doctor'])->whereBetween('issued_on', [$f, $t]);
                if ($c['docIds'] !== null) $q->whereIn('doctor_id', $c['docIds']);
                $rows = $q->get()->take($cap)->map(fn ($i) => ['code' => $i->code, 'patient' => $i->patient?->name, 'type' => $i->type, 'doctor' => $i->doctor?->name, 'issued' => $i->issued_on?->toDateString(), 'due' => $i->due_on?->toDateString(), 'subtotal' => (float) $i->subtotal, 'discount' => (float) $i->discount_amount, 'tax' => (float) $i->tax, 'total' => (float) $i->total, 'paid' => (float) $i->paid, 'balance' => $i->balance(), 'status' => $i->effectiveStatus(), 'insurance' => $i->insurance_provider]);
                break;
            case 'payments':
                $cols = [$col('code', 'Payment'), $col('invoice', 'Invoice'), $col('patient', 'Patient'), $col('amount', 'Amount', 'money'), $col('method', 'Method'), $col('reference', 'Reference'), $col('paid', 'Paid at'), $col('by', 'Received by'), $col('status', 'Status')];
                $q = Payment::with(['patient', 'invoice'])->whereBetween('paid_at', [$f, $t]);
                if ($c['docIds'] !== null) $q->whereIn('invoice_id', Invoice::whereIn('doctor_id', $c['docIds'])->get(['_id'])->map(fn ($i) => (string) $i->id)->all());
                $rows = $q->get()->take($cap)->map(fn ($p) => ['code' => $p->code, 'invoice' => $p->invoice?->code, 'patient' => $p->patient?->name, 'amount' => (float) $p->amount, 'method' => $p->method, 'reference' => $p->reference, 'paid' => $p->paid_at?->format('Y-m-d H:i'), 'by' => $p->received_by, 'status' => $p->status]);
                break;
            case 'claims':
                $cols = [$col('code', 'Claim'), $col('patient', 'Patient'), $col('insurer', 'Insurer'), $col('policy', 'Policy'), $col('invoice', 'Invoice'), $col('claimed', 'Claimed', 'money'), $col('approved', 'Approved', 'money'), $col('submitted', 'Submitted', 'date'), $col('status', 'Status')];
                $rows = InsuranceClaim::with(['patient', 'invoice'])->whereBetween('submitted_on', [$f, $t])->get()->take($cap)->map(fn ($x) => ['code' => $x->code, 'patient' => $x->patient?->name, 'insurer' => $x->insurer, 'policy' => $x->policy_number, 'invoice' => $x->invoice?->code, 'claimed' => (float) $x->claimed, 'approved' => $x->approved === null ? null : (float) $x->approved, 'submitted' => $x->submitted_on?->toDateString(), 'status' => $x->status]);
                break;
            case 'lab_orders':
                $cols = [$col('code', 'Order'), $col('patient', 'Patient'), $col('test', 'Test'), $col('cat', 'Category'), $col('doctor', 'Doctor'), $col('priority', 'Priority'), $col('status', 'Status'), $col('ordered', 'Ordered'), $col('reported', 'Reported'), $col('critical', 'Critical'), $col('price', 'Price', 'money')];
                $rows = $this->labs($c, $f, $t)->load('patient')->take($cap)->map(fn ($o) => ['code' => $o->code, 'patient' => $o->patient?->name, 'test' => $o->test?->name, 'cat' => $o->test?->category, 'doctor' => $o->doctor?->name, 'priority' => $o->priority, 'status' => $o->status, 'ordered' => $o->ordered_at?->format('Y-m-d H:i'), 'reported' => $o->result?->reported_at?->format('Y-m-d H:i'), 'critical' => $o->result?->critical ? 'Yes' : 'No', 'price' => (float) ($o->test?->price ?? 0)]);
                break;
            case 'prescriptions':
                $cols = [$col('code', 'Prescription'), $col('patient', 'Patient'), $col('doctor', 'Doctor'), $col('date', 'Date', 'date'), $col('items', 'Medicines'), $col('status', 'Status')];
                $rows = $this->rxs($c, $f, $t)->load('patient')->take($cap)->map(fn ($r) => ['code' => $r->code, 'patient' => $r->patient?->name, 'doctor' => $r->doctor?->name, 'date' => $r->prescribed_at?->toDateString(), 'items' => $r->items->map(fn ($i) => $i->label . ' x' . $i->quantity)->implode('; '), 'status' => $r->status]);
                break;
            case 'dispensing':
                $cols = [$col('code', 'Ref'), $col('patient', 'Patient'), $col('medicine', 'Medicine'), $col('qty', 'Quantity', 'number'), $col('by', 'Dispensed by'), $col('date', 'Date'), $col('status', 'Status')];
                $q = Dispensing::with('patient')->whereBetween('dispensed_at', [$f, $t]);
                if ($c['docIds'] !== null) $q->whereIn('doctor_id', $c['docIds']);
                $rows = $q->get()->take($cap)->map(fn ($d) => ['code' => $d->code, 'patient' => $d->patient?->name, 'medicine' => $d->medicine_label, 'qty' => (int) $d->quantity, 'by' => $d->dispensed_by, 'date' => $d->dispensed_at?->format('Y-m-d H:i'), 'status' => $d->status]);
                break;
            case 'inventory':
                $cols = [$col('name', 'Medicine'), $col('category', 'Category'), $col('form', 'Form'), $col('stock', 'Stock', 'number'), $col('reorder', 'Reorder level', 'number'), $col('price', 'Unit price', 'money'), $col('cost', 'Purchase price', 'money'), $col('expiry', 'Expiry', 'date'), $col('status', 'Status'), $col('supplier', 'Supplier')];
                $rows = Medicine::orderBy('name')->get()->take($cap)->map(fn ($m) => ['name' => $m->label(), 'category' => $m->category, 'form' => $m->dosage_form, 'stock' => (int) $m->stock, 'reorder' => (int) $m->reorder_level, 'price' => (float) $m->unit_price, 'cost' => $m->purchase_price === null ? null : (float) $m->purchase_price, 'expiry' => $m->expiry?->toDateString(), 'status' => $m->stockStatus(), 'supplier' => $m->supplier]);
                break;
            case 'staff':
                $cols = [$col('code', 'ID'), $col('name', 'Name'), $col('profession', 'Profession'), $col('dept', 'Department'), $col('shift', 'Shift'), $col('phone', 'Phone'), $col('email', 'Email'), $col('exp', 'Experience (yrs)', 'number'), $col('active', 'Active')];
                $rows = Doctor::with('department')->orderBy('code')->get()->take($cap)->map(fn ($d) => ['code' => $d->code, 'name' => $d->name, 'profession' => $d->profession ?: Doctor::guessProfession($d), 'dept' => $d->department?->name, 'shift' => $d->shift, 'phone' => $d->phone, 'email' => $d->email, 'exp' => (int) $d->experience_years, 'active' => $d->isActive() ? 'Yes' : 'No']);
                break;
            default: // leave
                $cols = [$col('code', 'Request'), $col('staff', 'Staff member'), $col('type', 'Type'), $col('start', 'From', 'date'), $col('end', 'To', 'date'), $col('days', 'Days', 'number'), $col('status', 'Status'), $col('by', 'Decided by')];
                $rows = LeaveRequest::with('doctor')->get()->filter(fn ($l) => $l->start_date->lte($t) && $l->end_date->gte($f))->take($cap)->map(fn ($l) => ['code' => $l->code, 'staff' => $l->doctor?->name, 'type' => $l->type, 'start' => $l->start_date->toDateString(), 'end' => $l->end_date->toDateString(), 'days' => (int) $l->days, 'status' => $l->status, 'by' => $l->decided_by]);
        }
        $rows = $rows->values();
        $dated = !in_array($name, ['inventory', 'staff'], true);
        return [
            'name' => $name, 'title' => $allowed[$name], 'hospital' => config('hms.hospital_name'), 'columns' => $cols, 'rows' => $rows->all(), 'total' => $rows->count(),
            'truncated' => $rows->count() >= $cap, 'period' => $dated ? $c['label'] : 'Current records', 'generated_at' => now()->toIso8601String(),
            'department' => $c['dept'] ? Department::find($c['dept'])?->name : null,
        ];
    }

    // ====================================================================== saved and written reports

    private function canSee(Report $rep, Request $r): bool
    {
        [$a, $u, $full] = $this->who($r);
        if ($full) return true;
        if (!$u) return false;
        if ((string) $rep->author_id === (string) $u->id) return true;
        return $rep->department_id && in_array((string) $rep->department_id, $a['heads'], true);
    }

    private function flags(Report $rep, Request $r): array
    {
        [$a, $u, $full] = $this->who($r);
        $mine = $u && (string) $rep->author_id === (string) $u->id;
        $head = $rep->department_id && in_array((string) $rep->department_id, $a['heads'], true);
        $locked = $rep->status === 'Reviewed';
        return ['mine' => (bool) $mine, 'can_edit' => $full || ($mine && !$locked), 'can_delete' => $full || ($mine && !$locked), 'can_review' => $full || $head];
    }

    public function saved(Request $request)
    {
        [$a, $u, $full] = $this->who($request);
        $request->validate(['page' => 'nullable|integer|min:1', 'per_page' => 'nullable|integer|min:5|max:100']);
        $q = Report::orderByDesc('created_at')->orderByDesc('id');
        if (!$full) {
            $q->where(function ($w) use ($u, $a) {
                $w->where('author_id', (string) ($u?->id));
                if ($a['heads']) $w->orWhereIn('department_id', $a['heads']);
            });
        }
        if ($s = trim((string) $request->query('q'))) $q->where(fn ($w) => $w->where('title', 'like', "%$s%")->orWhere('code', 'like', "%$s%")->orWhere('author_name', 'like', "%$s%"));
        foreach (['kind', 'section', 'status', 'category'] as $f) if ($v = $request->query($f)) $q->where($f, $v);
        if ($request->query('mine') && $u) $q->where('author_id', (string) $u->id);

        $page = (int) $request->query('page', 1); $per = (int) $request->query('per_page', 10);
        $total = (clone $q)->count();
        $rows = $q->skip(($page - 1) * $per)->take($per)->get()->map(fn ($r) => $r->view($this->flags($r, $request)));
        return ['rows' => $rows, 'total' => $total, 'page' => $page, 'per_page' => $per, 'pages' => max(1, (int) ceil($total / $per))];
    }

    public function showSaved(Request $request, Report $report)
    {
        if (!$this->canSee($report, $request)) return $this->fail('You cannot open this report.', 403);
        return $report->view($this->flags($report, $request), true);
    }

    /** kind=snapshot: the server calculates the section again (you cannot save numbers the server did not produce). kind=written: a report you write. */
    public function storeSaved(Request $request)
    {
        $d = $request->validate([
            'kind' => 'required|in:snapshot,written', 'title' => 'required|string|max:160', 'section' => 'nullable|string|max:30', 'category' => 'nullable|string|max:60',
            'period' => 'nullable|in:today,week,month,quarter,year,custom', 'from' => 'nullable|date', 'to' => 'nullable|date', 'department_id' => 'nullable|string|max:40',
            'summary' => 'nullable|string|max:2000', 'body' => 'nullable|string|max:20000', 'status' => 'nullable|in:Draft,Submitted',
        ]);
        [$a, $u] = $this->who($request);
        if (!$u) return $this->fail('Sign in again.', 401);

        $data = null; $section = 'general'; $dept = $d['department_id'] ?? null;
        $c = $this->ctx($request);
        if ($d['kind'] === 'snapshot') {
            $section = $d['section'] ?? '';
            $allowed = $this->allowedSections($request);
            if (!isset($allowed[$section])) throw ValidationException::withMessages(['section' => 'Choose one of your report sections.']);
            $body = match ($section) {
                'overview' => $this->overview($c), 'patients' => $this->patientsSection($c), 'wards' => $this->wardsSection($c), 'appointments' => $this->appointmentsSection($c),
                'finance' => $this->finance($c), 'laboratory' => $this->laboratory($c), 'pharmacy' => $this->pharmacy($c), 'staff' => $this->staffSection($c), 'me' => $this->me($c, $a['staff']),
            };
            $data = $this->envelope($section, $allowed[$section], $c, $body);
            if (strlen(json_encode($data)) > 2000000) return $this->fail('This report is too large to save. Narrow the period.', 422);
        } else {
            $dept = $a['staff']?->department_id ? (string) $a['staff']->department_id : $dept;
        }

        $report = Report::create([
            'code' => $this->nextCode(), 'kind' => $d['kind'], 'title' => $d['title'], 'section' => $section, 'category' => $d['category'] ?? null,
            'period_key' => $d['kind'] === 'snapshot' ? $c['key'] : null, 'period_label' => $d['kind'] === 'snapshot' ? $c['label'] : null,
            'period_from' => $d['kind'] === 'snapshot' ? $c['from'] : null, 'period_to' => $d['kind'] === 'snapshot' ? $c['to'] : null,
            'department_id' => $dept ?: null, 'summary' => $d['summary'] ?? null, 'body' => $d['body'] ?? null,
            'status' => $d['status'] ?? ($d['kind'] === 'snapshot' ? 'Submitted' : 'Draft'), 'data' => $data,
            'author_id' => (string) $u->id, 'author_name' => $u->name, 'author_role' => Role::find($u->role_id)?->name,
        ]);
        AuditLog::record("Saved report {$report->code}: {$report->title}", 'accent');
        return $this->created($report->view($this->flags($report, $request)));
    }

    private function nextCode(): string
    {
        $max = Report::get(['code'])->map(fn ($r) => preg_match('/^#RPT-(\d+)$/', (string) $r->code, $m) ? (int) $m[1] : 0)->max() ?? 0;
        return '#RPT-' . str_pad((string) ($max + 1), 4, '0', STR_PAD_LEFT);
    }

    public function updateSaved(Request $request, Report $report)
    {
        if (!$this->canSee($report, $request)) return $this->fail('You cannot open this report.', 403);
        $f = $this->flags($report, $request);
        $d = $request->validate([
            'title' => 'sometimes|required|string|max:160', 'category' => 'sometimes|nullable|string|max:60', 'summary' => 'sometimes|nullable|string|max:2000',
            'body' => 'sometimes|nullable|string|max:20000', 'status' => 'sometimes|in:Draft,Submitted,Reviewed', 'review_note' => 'sometimes|nullable|string|max:1000',
        ]);
        $content = array_intersect_key($d, array_flip(['title', 'category', 'summary', 'body']));
        if ($content && !$f['can_edit']) return $this->fail('You cannot edit this report. A reviewed report is locked.', 403);

        $set = $content;
        if (isset($d['status']) || array_key_exists('review_note', $d)) {
            $new = $d['status'] ?? $report->status;
            $touchesReview = $new === 'Reviewed' || $report->status === 'Reviewed' || array_key_exists('review_note', $d);
            if ($touchesReview && !$f['can_review']) return $this->fail('Only an administrator, the reports officer or the department head can review a report.', 403);
            if (!$touchesReview && !$f['can_edit']) return $this->fail('You cannot change the status of this report.', 403);
            $set['status'] = $new;
            if (array_key_exists('review_note', $d)) $set['review_note'] = $d['review_note'];
            if ($new === 'Reviewed') { $u = $request->user(); $set += ['reviewed_by' => $u?->name, 'reviewed_at' => now()]; }
            elseif ($report->status === 'Reviewed') $set += ['reviewed_by' => null, 'reviewed_at' => null];
        }
        $report->update($set);
        AuditLog::record("Updated report {$report->code}" . (isset($set['status']) ? " ({$set['status']})" : ''), 'accent');
        return $report->fresh()->view($this->flags($report->fresh(), $request));
    }

    public function destroySaved(Request $request, Report $report)
    {
        if (!$this->canSee($report, $request) || !$this->flags($report, $request)['can_delete']) return $this->fail('You cannot delete this report.', 403);
        AuditLog::record("Deleted report {$report->code}: {$report->title}", 'red');
        $report->delete();
        return $this->deleted();
    }
}
