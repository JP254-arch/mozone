<?php

namespace App\Http\Controllers\Api;

use App\Models\{Admission, Appointment, Department, Doctor, Invoice, LabOrder, OccupancySnapshot, Patient, Payment};
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

class ReportController extends ApiController
{
    private function monthsBack(int $n): array
    {
        return collect(range($n - 1, 0))->map(fn ($i) => now()->startOfMonth()->subMonths($i))->all();
    }

    public function index(Request $request)
    {
        $request->validate(['month' => 'nullable|date_format:Y-m']);
        $month = Carbon::createFromFormat('Y-m-d', ($request->query('month') ?: now()->format('Y-m')) . '-01')->startOfMonth();
        $end = (clone $month)->endOfMonth();
        $prev = (clone $month)->subMonth();

        // --- revenue by day in the selected month ---
        $byDay = Payment::whereBetween('paid_at', [$month, $end])->where('status', 'Completed')->get()
            ->groupBy(fn ($p) => $p->paid_at->day)->map->sum('amount');
        $revDays = range(1, $month->daysInMonth);
        $revenueMonth = (float) $byDay->sum();
        $revenuePrev = (float) Payment::whereBetween('paid_at', [$prev, (clone $prev)->endOfMonth()])->where('status', 'Completed')->sum('amount');

        // --- admissions & discharges: last 7 days ---
        $days7 = collect(range(6, 0))->map(fn ($i) => today()->subDays($i));
        $adm = Admission::where('admitted_at', '>=', today()->subDays(6))->get()->groupBy(fn ($a) => $a->admitted_at->toDateString());
        $dis = Admission::where('discharged_at', '>=', today()->subDays(6))->get()->groupBy(fn ($a) => $a->discharged_at->toDateString());

        // --- patients by department ---
        $deptShare = Department::withCount('patients')->get()->filter(fn ($d) => $d->patients_count > 0)->sortByDesc('patients_count')->values();

        // --- appointment status (selected month) ---
        $apptStatus = Appointment::whereBetween('scheduled_at', [$month, $end])->get()->groupBy('status')->map->count();

        // --- weekly occupancy (5 weeks) ---
        $weeks = collect(range(4, 0))->map(function ($i) {
            $from = today()->subWeeks($i + 1)->addDay();
            $to = today()->subWeeks($i);
            $snaps = OccupancySnapshot::whereBetween('snapshot_date', [$from, $to])->get();
            $pct = $snaps->sum('total') ? round($snaps->sum('occupied') / $snaps->sum('total') * 100) : null;
            return ['label' => 'W' . (5 - $i), 'pct' => $pct];
        });

        // --- new patients by month (5) ---
        $months5 = $this->monthsBack(5);
        $regs = array_map(fn ($m) => Patient::whereBetween('registered_on', [$m, (clone $m)->endOfMonth()])->count(), $months5);

        // --- top conditions (by chief complaint) ---
        $complaints = Patient::whereNotNull('chief_complaint')->where('chief_complaint', '!=', '')->pluck('chief_complaint')
            ->map(fn ($c) => trim($c))->countBy()->sortDesc()->take(7);
        $totalComp = max(1, $complaints->sum());

        // --- revenue by category / trend ---
        $invMonth = Invoice::whereBetween('issued_on', [$month, $end])->get();
        $revCat = $invMonth->groupBy('type')->map->sum('total')->sortDesc();
        $trend = array_map(fn ($m) => (float) Invoice::whereBetween('issued_on', [$m, (clone $m)->endOfMonth()])->sum('total'), $months5);

        // --- lab tests by category ---
        $labCat = LabOrder::with('test')->whereBetween('ordered_at', [$month, $end])->get()->groupBy(fn ($o) => $o->test?->category ?? 'Other')->map->count()->sortDesc();

        // --- patients seen per doctor ---
        $docs = Doctor::where('code', 'like', '#D-%')->get()->map(function ($d) use ($month, $end) {
            $n = Appointment::where('doctor_id', $d->id)->whereBetween('scheduled_at', [$month, $end])->where('status', '!=', 'Cancelled')->count()
               + Admission::where('doctor_id', $d->id)->whereBetween('admitted_at', [$month, $end])->count();
            return ['name' => $d->short(), 'n' => $n];
        })->sortByDesc('n')->take(6)->values();

        // --- KPIs ---
        $invAll = Invoice::whereBetween('issued_on', [$month, $end])->get();
        $paidPct = $invAll->sum('total') > 0 ? (int) round($invAll->sum('paid') / $invAll->sum('total') * 100) : 0;
        $admMonth = Admission::whereBetween('admitted_at', [$month, $end]);
        $stays = Admission::whereNotNull('discharged_at')->whereBetween('discharged_at', [$month, $end])->get()
            ->map(fn ($a) => max(0, $a->admitted_at->diffInDays($a->discharged_at)));

        return [
            'month' => $month->format('Y-m'), 'month_label' => $month->format('F Y'),
            'kpis' => [
                'revenue' => $revenueMonth, 'revenue_change' => $revenuePrev > 0 ? (int) round(($revenueMonth - $revenuePrev) / $revenuePrev * 100) : null,
                'new_patients' => Patient::whereBetween('registered_on', [$month, $end])->count(),
                'admissions' => (clone $admMonth)->count(),
                'discharges' => Admission::whereBetween('discharged_at', [$month, $end])->count(),
                'avg_stay' => $stays->count() ? round($stays->avg(), 1) : 0,
                'appointments' => Appointment::whereBetween('scheduled_at', [$month, $end])->count(),
                'lab_tests' => LabOrder::whereBetween('ordered_at', [$month, $end])->count(),
                'collection_rate' => $paidPct,
                'outstanding' => round(Invoice::where('status', '!=', 'Paid')->get()->sum(fn ($i) => $i->total - $i->paid), 2),
            ],
            'revenue_daily' => ['labels' => array_map('strval', $revDays), 'data' => array_map(fn ($d) => (float) ($byDay[$d] ?? 0), $revDays)],
            'admissions_week' => [
                'labels' => $days7->map->format('D')->all(),
                'admissions' => $days7->map(fn ($d) => count($adm[$d->toDateString()] ?? []))->all(),
                'discharges' => $days7->map(fn ($d) => count($dis[$d->toDateString()] ?? []))->all(),
            ],
            'dept_share' => ['labels' => $deptShare->pluck('name')->all(), 'data' => $deptShare->pluck('patients_count')->all()],
            'appt_status' => ['labels' => $apptStatus->keys()->all(), 'data' => $apptStatus->values()->all()],
            'occupancy' => ['labels' => $weeks->pluck('label')->all(), 'data' => $weeks->pluck('pct')->all()],
            'registrations' => ['labels' => array_map(fn ($m) => $m->format('M'), $months5), 'data' => $regs],
            'diagnoses' => $complaints->map(fn ($n, $name) => ['name' => $name, 'pct' => (int) round($n / $totalComp * 100)])->values(),
            'revenue_by_category' => ['labels' => $revCat->keys()->all(), 'data' => $revCat->values()->map(fn ($v) => round($v, 2))->all()],
            'revenue_trend' => ['labels' => array_map(fn ($m) => $m->format('M'), $months5), 'data' => $trend],
            'lab_by_category' => ['labels' => $labCat->keys()->all(), 'data' => $labCat->values()->all()],
            'doctors' => ['labels' => $docs->pluck('name')->all(), 'data' => $docs->pluck('n')->all()],
        ];
    }
}
