<?php

namespace App\Http\Controllers\Api;

use App\Helpers\Account;
use App\Models\Admission;
use App\Models\Appointment;
use App\Models\AuditLog;
use App\Models\Doctor;
use App\Models\Invoice;
use App\Models\LabOrder;
use App\Models\LeaveRequest;
use App\Models\Medicine;
use App\Models\Patient;
use App\Models\Payment;
use App\Models\Prescription;
use App\Models\Profession;
use App\Models\Setting;
use App\Models\User;
use App\Models\Ward;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/**
 * The dashboard. Every block is worked out from the live records, and ONLY for the modules the signed-in role can open:
 *   an administrator sees the whole hospital; finance sees money; the lab sees the lab; a doctor sees their own work
 *   (with a switch to the hospital-wide numbers their role allows) and so on. A block the role cannot see is not even calculated.
 * Each block is guarded on its own, so one failing query never empties the whole page.
 */
class DashboardController extends ApiController
{
    private function pct($now, $before): ?int
    {
        return $before > 0 ? (int) round(($now - $before) / $before * 100) : null;
    }

    private function ago(?Carbon $t): string
    {
        return $t ? $t->diffForHumans() : '';
    }

    public function index(Request $request)
    {
        $u = $request->user();
        $admin = Account::isAdmin($u);
        $can = fn (string $m) => $admin || $u->hasCapability($m, 'view');
        $cap = fn (string $m, string $c) => $admin || $u->hasCapability($m, $c);
        $safe = function (callable $fn, $default = null) {
            try {
                return $fn();
            } catch (\Throwable $e) {
                report($e);

                return $default;
            }
        };

        // a clinician linked to a staff record gets "My work" by default
        $staff = Doctor::where('user_id', (string) $u->id)->first();
        $clinician = $staff && (Profession::treatMap()[$staff->profession ?: Doctor::guessProfession($staff)] ?? false);
        $canToggle = (bool) ($clinician && ! $admin);
        $scope = $canToggle ? ($request->query('scope') === 'all' ? 'all' : 'mine') : 'all';
        $mine = $scope === 'mine';
        $sid = $staff ? (string) $staff->id : null;
        $forMe = fn ($q) => $mine ? $q->where('doctor_id', $sid) : $q;

        $now = now();
        $day = fn (Carbon $d) => [$d->copy()->startOfDay(), $d->copy()->endOfDay()];
        $apQ = fn (Carbon $d) => $forMe(Appointment::whereBetween('scheduled_at', $day($d)));
        $ids = fn ($rows) => collect($rows)->map(fn ($x) => (string) $x)->filter()->unique();

        $cards = [];
        $card = function (string $key, string $label, $value, string $icon, string $tone, ?string $sub = null, ?int $delta = null, ?string $link = null, array $x = []) use (&$cards) {
            $cards[] = ['key' => $key, 'label' => $label, 'value' => $value, 'icon' => $icon, 'tone' => $tone, 'sub' => $sub, 'delta' => $delta, 'link' => $link] + $x;
        };
        $alerts = [];
        $alert = function (string $key, string $icon, string $tone, string $text, string $sub, ?string $link, int $sort) use (&$alerts) {
            $alerts[] = ['key' => $key.':'.today()->toDateString(), 'icon' => $icon, 'tone' => $tone, 'text' => $text, 'sub' => $sub, 'link' => $link, 'sort' => $sort];
        };

        // ------------------------------------------------------------- patients & appointments
        $appointmentsToday = null;
        $apTrend = null;
        if ($can('patients') || $can('appointments')) {
            $safe(function () use ($mine, $sid, $day, $ids, $apQ, $card, &$appointmentsToday, &$apTrend) {
                $seen = function (Carbon $d) use ($mine, $sid, $day, $ids, $apQ) {
                    $p = $ids($apQ($d)->where('status', '!=', 'Cancelled')->get(['patient_id'])->pluck('patient_id'));
                    $adm = Admission::whereBetween('admitted_at', $day($d));
                    if ($mine) {
                        $adm->where('doctor_id', $sid);
                    }
                    $p = $p->merge($ids($adm->get(['patient_id'])->pluck('patient_id')));
                    if (! $mine) {
                        $p = $p->merge($ids(Patient::whereBetween('registered_on', $day($d))->get(['_id'])->map(fn ($x) => (string) $x->id)));
                    }

                    return $p->unique()->count();
                };
                $n = $seen(today());
                $card('patients_today', $mine ? 'My patients today' : 'Patients today', $n, 'users', 'accent', 'seen, registered or admitted today', $this->pct($n, $seen(today()->subDay())), 'patients.html');
            });
        }

        if ($can('appointments')) {
            $safe(function () use ($apQ, $card, $mine, &$appointmentsToday) {
                $today = $apQ(today())->with(['patient', 'doctor', 'department'])->orderBy('scheduled_at')->get();
                $live = $today->reject(fn ($a) => $a->status === 'Cancelled');
                $done = $live->where('status', 'Completed')->count();
                $card('appointments_today', $mine ? 'My appointments today' : 'Appointments today', $live->count(), 'calendar', 'amber',
                    $done.' done · '.($live->count() - $done).' to go'.($today->count() - $live->count() ? ' · '.($today->count() - $live->count()).' cancelled' : ''),
                    $this->pct($live->count(), $apQ(today()->subDay())->where('status', '!=', 'Cancelled')->count()), 'appointments.html');
                $appointmentsToday = $today->take(8)->map(fn ($a) => [
                    'id' => $a->code, 'time' => $a->scheduled_at->format('H:i'), 'patient' => $a->patient?->name ?? '—', 'doctor' => $a->doctor?->short() ?? '—',
                    'dept' => $a->department?->name ?? '—', 'type' => $a->type, 'status' => $a->status,
                ])->values();
            });
        }

        // ------------------------------------------------------------- wards & beds
        $occupancy = null;
        $admissionsRecent = null;
        $flowTrend = null;
        if ($can('wards')) {
            $safe(function () use ($mine, $forMe, $card, $alert, &$occupancy, &$admissionsRecent, &$flowTrend) {
                $census = Ward::census();
                $t = $census['totals'];
                $open = $forMe(Admission::whereNull('discharged_at'));
                $openRows = $open->get(['status', 'admission_type']);
                $crit = $openRows->where('status', 'Critical')->count();
                $emergency = $openRows->filter(fn ($a) => $a->status === 'Critical' || str_starts_with((string) $a->admission_type, 'Emergency'))->count();
                if ($mine) {
                    $card('my_inpatients', 'My inpatients', $openRows->count(), 'bed', 'green', $crit.' critical', null, 'wards.html');
                } else {
                    $card('beds', 'Beds occupied', $t['occupied'], 'bed', 'green', ($t['total'] ? (int) round($t['occupied'] / $t['total'] * 100) : 0).'% occupancy · '.$t['available'].' free', null, 'wards.html', ['of' => $t['total']]);
                }
                $card('critical', $mine ? 'My critical patients' : 'Emergency & critical', $mine ? $crit : $emergency, 'heart-rate-monitor', 'red', $mine ? 'needs close attention' : $crit.' critical', null, 'wards.html', ['inverse' => true]);

                $occupancy = Ward::with('department')->orderBy('name')->get()->map(function ($w) use ($census, $alert) {
                    $c = $census['wards'][(string) $w->id] ?? ['total' => 0, 'occupied' => 0];
                    $pct = $c['total'] ? (int) round($c['occupied'] / $c['total'] * 100) : 0;
                    if ($pct >= 90) {
                        $alert('capacity:'.$w->id, 'alert-circle', 'red', "{$w->name} at {$pct}% capacity", $c['occupied'].' of '.$c['total'].' beds · Wards', 'wards.html', 0);
                    }

                    return ['name' => $w->name, 'dept' => $w->department?->name, 'pct' => $pct, 'occupied' => $c['occupied'], 'total' => $c['total'], 'color' => $w->color ?: '#185FA5'];
                })->filter(fn ($w) => $w['total'] > 0)->values();

                $admissionsRecent = $forMe(Admission::with(['patient', 'doctor', 'ward.department'])->orderByDesc('admitted_at'))->limit(6)->get()
                    ->map(fn ($a) => [
                        'code' => $a->patient?->code, 'patient' => $a->patient?->name ?? '—', 'dept' => $a->ward?->department?->name ?? $a->ward?->name ?? '—', 'doctor' => $a->doctor?->short() ?? '—',
                        'date' => $a->admitted_at?->format('d M'), 'status' => $a->discharged_at ? 'Discharged' : ($a->status ?: 'Admitted'),
                    ])->values();

                $from = today()->subDays(6);
                $adm = $forMe(Admission::whereBetween('admitted_at', [$from, now()->endOfDay()]))->get()->groupBy(fn ($a) => $a->admitted_at->toDateString());
                $dis = $forMe(Admission::whereBetween('discharged_at', [$from, now()->endOfDay()]))->get()->groupBy(fn ($a) => $a->discharged_at->toDateString());
                $days = collect(range(6, 0))->map(fn ($i) => today()->subDays($i));
                $flowTrend = ['labels' => $days->map->format('D d')->all(), 'admissions' => $days->map(fn ($d) => count($adm[$d->toDateString()] ?? []))->all(), 'discharges' => $days->map(fn ($d) => count($dis[$d->toDateString()] ?? []))->all()];
            });
        }

        // ------------------------------------------------------------- appointments trend (7 days)
        if ($can('appointments')) {
            $safe(function () use ($forMe, &$apTrend) {
                $rows = $forMe(Appointment::whereBetween('scheduled_at', [today()->subDays(6), now()->endOfDay()]))->get()->reject(fn ($a) => $a->status === 'Cancelled')->groupBy(fn ($a) => $a->scheduled_at->toDateString());
                $days = collect(range(6, 0))->map(fn ($i) => today()->subDays($i));
                $apTrend = ['labels' => $days->map->format('D d')->all(), 'booked' => $days->map(fn ($d) => count($rows[$d->toDateString()] ?? []))->all(),
                    'completed' => $days->map(fn ($d) => collect($rows[$d->toDateString()] ?? [])->where('status', 'Completed')->count())->all()];
            });
        }

        // ------------------------------------------------------------- billing (finance)
        $billing = null;
        $revTrend = null;
        if ($can('billing') && ! $mine) {
            $safe(function () use ($card, $alert, &$billing, &$revTrend) {
                $pays = Payment::with('patient')->where('status', 'Completed')->whereBetween('paid_at', [today()->subDays(6), now()->endOfDay()])->get();
                $sum = fn (Carbon $d) => round((float) $pays->filter(fn ($p) => $p->paid_at && $p->paid_at->isSameDay($d))->sum('amount'), 2);
                $tod = $sum(today());
                $card('revenue_today', 'Revenue collected today', $tod, 'cash', 'green', 'payments received today', $this->pct($tod, $sum(today()->subDay())), 'billing.html', ['format' => 'money']);
                $open = Invoice::with('patient')->limit(5000)->get()->filter(fn ($i) => $i->status !== 'Cancelled' && $i->balance() > 0)->values();
                $over = $open->filter(fn ($i) => $i->effectiveStatus() === 'Overdue');
                $card('outstanding', 'Outstanding balance', round((float) $open->sum(fn ($i) => $i->balance()), 2), 'receipt', 'amber', $open->count().' open · '.$over->count().' overdue', null, 'billing.html', ['format' => 'money', 'inverse' => true]);
                if ($over->isNotEmpty()) {
                    $alert('overdue', 'receipt', 'amber', $over->count().' overdue invoice'.($over->count() === 1 ? '' : 's'), 'KSh '.number_format((float) $over->sum(fn ($i) => $i->balance()), 2).' owed · Billing', 'billing.html', 3);
                }
                $days = collect(range(6, 0))->map(fn ($i) => today()->subDays($i));
                $revTrend = ['labels' => $days->map->format('D d')->all(), 'data' => $days->map(fn ($d) => $sum($d))->all()];
                $billing = [
                    'payments' => $pays->sortByDesc('paid_at')->take(5)->map(fn ($p) => ['patient' => $p->patient?->name ?? '—', 'amount' => (float) $p->amount, 'method' => $p->method, 'when' => $p->paid_at?->format('D H:i')])->values(),
                    'overdue' => $over->sortBy('due_on')->take(5)->map(fn ($i) => ['code' => $i->code, 'patient' => $i->patient?->name ?? '—', 'balance' => $i->balance(), 'days' => (int) $i->due_on->copy()->startOfDay()->diffInDays(today())])->values(),
                ];
            });
        }

        // ------------------------------------------------------------- laboratory
        $lab = null;
        if ($can('laboratory')) {
            $safe(function () use ($forMe, $card, $alert, $mine, &$lab) {
                $orders = $forMe(LabOrder::with(['patient', 'test', 'doctor', 'result'])->orderByDesc('ordered_at')->limit(400))->get();
                $pending = $orders->filter(fn ($o) => ! $o->result && $o->status !== 'Cancelled')->values();
                $urgent = $pending->filter(fn ($o) => in_array(strtolower((string) $o->priority), ['urgent', 'stat', 'emergency'], true));
                $critical = $orders->filter(fn ($o) => $o->result && $o->result->critical && $o->result->created_at && $o->result->created_at->gte(now()->subDay()))->values();
                $card('lab_pending', $mine ? 'My lab orders waiting' : 'Lab tests waiting', $pending->count(), 'microscope', 'teal', $urgent->count().' urgent', null, 'laboratory.html');
                if ($critical->isNotEmpty()) {
                    $alert('critlab', 'microscope', 'red', $critical->count().' critical lab result'.($critical->count() === 1 ? '' : 's').' in 24 hours', 'Laboratory', 'laboratory.html', 0);
                }
                $lab = [
                    'pending' => $pending->sortByDesc(fn ($o) => in_array(strtolower((string) $o->priority), ['urgent', 'stat', 'emergency'], true))->take(6)->map(fn ($o) => [
                        'code' => $o->code, 'patient' => $o->patient?->name ?? '—', 'test' => $o->test?->name ?? '—', 'priority' => $o->priority ?: 'Routine', 'ago' => $this->ago($o->ordered_at),
                    ])->values(),
                    'critical' => $critical->take(5)->map(fn ($o) => ['code' => $o->code, 'patient' => $o->patient?->name ?? '—', 'test' => $o->test?->name ?? '—', 'ago' => $this->ago($o->result->created_at)])->values(),
                ];
            });
        }

        // ------------------------------------------------------------- pharmacy
        $pharmacy = null;
        if ($can('pharmacy')) {
            $safe(function () use ($forMe, $card, $alert, $mine, &$pharmacy) {
                $rx = $forMe(Prescription::with(['patient', 'doctor', 'items'])->whereIn('status', ['Pending', 'Partially dispensed'])->orderBy('prescribed_at')->limit(200))->get();
                $card('rx_waiting', $mine ? 'My prescriptions waiting' : 'Prescriptions waiting', $rx->count(), 'pill', 'amber', $rx->where('status', 'Partially dispensed')->count().' partly dispensed', null, 'pharmacy.html');
                $low = $expiring = collect();
                if (! $mine) {
                    $meds = Medicine::get();
                    $low = $meds->filter(fn ($m) => (int) $m->stock < (int) $m->reorder_level)->sortBy(fn ($m) => (int) $m->stock - (int) $m->reorder_level)->values();
                    $expiring = $meds->filter(fn ($m) => (int) $m->stock > 0 && $m->expiry && $m->expiry->copy()->startOfDay()->lte(today()->addDays(30)))->values();
                    $card('low_stock', 'Low or out of stock', $low->count(), 'packages', 'red', $meds->filter(fn ($m) => (int) $m->stock <= 0)->count().' out of stock · '.$expiring->count().' expiring soon', null, 'pharmacy.html', ['inverse' => true]);
                    foreach ($low->take(2) as $m) {
                        $alert('stock:'.$m->id, 'pill', (int) $m->stock <= 0 ? 'red' : 'amber', $m->label().((int) $m->stock <= 0 ? ' is out of stock' : ' is below its reorder level'), (int) $m->stock.' left · Pharmacy', 'pharmacy.html', 1);
                    }
                    if ($expiring->isNotEmpty()) {
                        $alert('expiry', 'calendar-time', 'amber', $expiring->count().' medicine'.($expiring->count() === 1 ? '' : 's').' expire within 30 days', 'Pharmacy', 'pharmacy.html', 2);
                    }
                }
                $pharmacy = [
                    'rx' => $rx->take(6)->map(fn ($r) => ['code' => $r->code, 'patient' => $r->patient?->name ?? '—', 'items' => $r->items->count(), 'doctor' => $r->doctor?->short() ?? '—', 'status' => $r->status, 'ago' => $this->ago($r->prescribed_at)])->values(),
                    'low' => $low->take(5)->map(fn ($m) => ['name' => $m->label(), 'stock' => (int) $m->stock, 'reorder' => (int) $m->reorder_level, 'expiry' => $m->expiry?->format('d M Y')])->values(),
                ];
            });
        }

        // ------------------------------------------------------------- staff
        $staffBlock = null;
        if ($can('doctors') && ! $mine) {
            $safe(function () use ($card, $alert, &$staffBlock) {
                $ctx = Doctor::dutyContext();
                $all = Doctor::with('department')->get()->filter(fn ($d) => $d->isActive());
                $duty = $all->map(fn ($d) => ['d' => $d, 's' => $d->duty($ctx)]);
                $on = $duty->filter(fn ($x) => in_array($x['s'], ['On Duty', 'On Call'], true));
                $leave = $duty->filter(fn ($x) => $x['s'] === 'On Leave');
                $card('staff_on_duty', 'Staff on duty now', $on->where('s', 'On Duty')->count(), 'stethoscope', 'accent', $on->where('s', 'On Call')->count().' on call · '.$leave->count().' on leave', null, 'doctors.html', ['of' => $all->count()]);
                if ($leave->isNotEmpty()) {
                    $alert('leave', 'beach', 'amber', $leave->count().' staff member'.($leave->count() === 1 ? ' is' : 's are').' on leave today', $leave->take(3)->map(fn ($x) => $x['d']->short())->implode(', ').' · Doctors & Staff', 'doctors.html', 4);
                }
                $staffBlock = ['on_duty' => $on->take(8)->map(fn ($x) => ['name' => $x['d']->name, 'profession' => $x['d']->profession, 'dept' => $x['d']->department?->name ?? '—', 'status' => $x['s']])->values(), 'total' => $all->count()];
            });
        }

        // ------------------------------------------------------------- approvals and activity (administrators)
        $approvals = null;
        $activity = null;
        if ($admin) {
            $safe(function () use ($card, $alert, &$approvals, &$activity) {
                $accounts = User::where('status', 'Pending')->orderByDesc('created_at')->get();
                $leaves = LeaveRequest::with('doctor')->where('status', 'Pending')->orderBy('start_date')->limit(20)->get();
                $card('approvals', 'Waiting for your approval', $accounts->count() + $leaves->count(), 'user-check', $accounts->count() + $leaves->count() ? 'red' : 'green', $accounts->count().' account'.($accounts->count() === 1 ? '' : 's').' · '.$leaves->count().' leave', null, $accounts->count() ? 'settings.html#roles' : 'doctors.html', ['inverse' => true]);
                if ($accounts->isNotEmpty()) {
                    $alert('accounts', 'user-plus', 'red', $accounts->count().' account request'.($accounts->count() === 1 ? '' : 's').' waiting for approval', 'Settings · Users', 'settings.html#roles', 0);
                }
                if ($leaves->isNotEmpty()) {
                    $alert('leaves', 'beach', 'amber', $leaves->count().' leave request'.($leaves->count() === 1 ? '' : 's').' waiting for a decision', 'Doctors & Staff', 'doctors.html', 2);
                }
                if (in_array(config('mail.default'), ['log', 'array'], true)) {
                    $alert('mail', 'mail', 'amber', 'Email is not set up', 'Notifications are not reaching inboxes · Settings · Integrations', 'settings.html#integrations', 5);
                }
                $approvals = [
                    'accounts' => $accounts->take(5)->map(fn ($x) => ['name' => $x->name, 'email' => $x->email, 'wants' => $x->requested_role, 'ago' => $this->ago($x->created_at)])->values(),
                    'leaves' => $leaves->take(5)->map(fn ($l) => ['name' => $l->doctor?->name ?? '—', 'type' => $l->type, 'from' => $l->start_date->format('d M'), 'to' => $l->end_date->format('d M')])->values(),
                ];
                $activity = AuditLog::orderByDesc('created_at')->limit(8)->get()->map(fn ($a) => ['text' => $a->action, 'user' => $a->actor, 'level' => $a->level, 'ago' => $this->ago($a->created_at)])->values();
                if (Setting::get('system.maintenance', false)) {
                    $alert('maintenance', 'tool', 'red', 'Maintenance mode is ON', 'Only administrators can use the system · Settings · Advanced', 'settings.html#advanced', 0);
                }
            });
        }

        // pending appointments today (anyone who can see appointments)
        if ($can('appointments') && $appointmentsToday) {
            $pendingToday = collect($appointmentsToday)->where('status', 'Pending')->count();
            if ($pendingToday) {
                $alert('pending_appts', 'clock', 'amber', $pendingToday.' appointment'.($pendingToday === 1 ? '' : 's').' today not confirmed yet', 'Appointments', 'appointments.html', 3);
            }
        }

        $quick = collect([
            ['Register patient', 'user-plus', 'patients.html', $cap('patients', 'create')], ['Book appointment', 'calendar-plus', 'appointments.html', $cap('appointments', 'create')],
            ['Admit patient', 'bed', 'wards.html', $cap('wards', 'edit')], ['New lab order', 'microscope', 'laboratory.html', $cap('laboratory', 'create')],
            ['New prescription', 'pill', 'pharmacy.html', $cap('pharmacy', 'create')], ['New invoice', 'receipt', 'billing.html', $cap('billing', 'create')],
            ['Reports', 'chart-bar', 'reports.html', $can('reports')],
        ])->filter(fn ($q) => $q[3])->map(fn ($q) => ['label' => $q[0], 'icon' => $q[1], 'href' => $q[2]])->values();

        $h = $now->hour;

        return [
            'greeting' => $h < 12 ? 'Good morning' : ($h < 17 ? 'Good afternoon' : 'Good evening'),
            'name' => $u->name, 'role' => Account::role($u)?->name, 'hospital' => Account::hospital()['name'],
            'date' => $now->format('l, j F Y'), 'time' => $now->format('H:i'),
            'scope' => $scope, 'can_toggle' => $canToggle, 'staff' => $staff ? ['name' => $staff->name, 'profession' => $staff->profession] : null,
            'cards' => $cards, 'occupancy' => $occupancy, 'appointments' => $appointmentsToday, 'admissions' => $admissionsRecent,
            'charts' => ['appointments' => $apTrend, 'flow' => $flowTrend, 'revenue' => $revTrend],
            'lab' => $lab, 'pharmacy' => $pharmacy, 'billing' => $billing, 'staff_block' => $staffBlock, 'approvals' => $approvals, 'activity' => $activity,
            'alerts' => collect($alerts)->sortBy('sort')->values(), 'quick' => $quick,
        ];
    }
}
