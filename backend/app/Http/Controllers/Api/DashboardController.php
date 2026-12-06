<?php

namespace App\Http\Controllers\Api;

use App\Models\{Admission, Appointment, Bed, Invoice, LabOrder, Medicine, Patient, Ward};

class DashboardController extends ApiController
{
    private function pct($now, $before): ?int
    {
        return $before > 0 ? (int) round(($now - $before) / $before * 100) : null;
    }

    private function patientsOn($day): int
    {
        return collect(Appointment::whereDate('scheduled_at', $day)->pluck('patient_id'))
            ->merge(Patient::whereDate('registered_on', $day)->pluck('id'))
            ->merge(Admission::whereDate('admitted_at', $day)->pluck('patient_id'))->unique()->count();
    }

    public function index()
    {
        $beds = Bed::selectRaw('status, count(*) as n')->groupBy('status')->pluck('n', 'status');
        $totalBeds = (int) $beds->sum();
        $occupied = (int) ($beds['occupied'] ?? 0);

        $pt = $this->patientsOn(today());
        $at = Appointment::whereDate('scheduled_at', today())->count();
        $active = Admission::whereNull('discharged_at');
        $critical = (clone $active)->where('status', 'Critical')->count();
        $emergency = (clone $active)->where(fn ($q) => $q->where('admission_type', 'like', 'Emergency%')->orWhere('status', 'Critical'))->count();

        $wards = Ward::with('department')->get()->map(function ($w) {
            $v = $w->view();
            return ['name' => $w->department?->name ?? $w->name, 'ward' => $w->name, 'pct' => $v['total'] ? (int) round($v['occupied'] / $v['total'] * 100) : 0, 'color' => $w->color];
        });

        $alerts = [];
        foreach ($wards as $w) {
            if ($w['pct'] >= 90) $alerts[] = ['icon' => 'alert-circle', 'tone' => 'red', 'text' => "{$w['ward']} at {$w['pct']}% capacity", 'sub' => 'Emergency', 'sort' => 0];
        }
        $low = Medicine::whereColumn('stock', '<', 'reorder_level')->orderByRaw('(reorder_level - stock) desc')->get();
        foreach ($low->take(2) as $m) {
            $alerts[] = ['icon' => 'pill', 'tone' => 'amber', 'text' => $m->label() . ($m->stock <= 0 ? ' is out of stock' : ' below reorder level'), 'sub' => 'Pharmacy · ' . $m->updated_at->diffForHumans(), 'sort' => 1];
        }
        if ($n = LabOrder::where('status', 'Ready')->count()) {
            $alerts[] = ['icon' => 'microscope', 'tone' => 'green', 'text' => "$n lab result" . ($n > 1 ? 's' : '') . ' ready', 'sub' => 'Laboratory', 'sort' => 2];
        }
        if ($n = Invoice::whereIn('status', ['Pending', 'Overdue'])->count()) {
            $alerts[] = ['icon' => 'receipt', 'tone' => 'accent', 'text' => "$n invoice" . ($n > 1 ? 's' : '') . ' awaiting payment', 'sub' => 'Billing', 'sort' => 3];
        }

        if (request()->user()?->hasCapability('settings', 'view') && ($n = \App\Models\User::where('status', 'Pending')->count())) {
            $alerts[] = ['icon' => 'user-plus', 'tone' => 'accent', 'text' => "$n account request" . ($n > 1 ? 's' : '') . ' awaiting approval', 'sub' => 'Settings · Users', 'sort' => 4];
        }

        return [
            'date' => now()->format('l, j F Y'),
            'stats' => [
                'patients_today' => $pt, 'patients_change' => $this->pct($pt, $this->patientsOn(today()->subDay())),
                'beds_occupied' => $occupied, 'beds_total' => $totalBeds, 'occupancy_pct' => $totalBeds ? (int) round($occupied / $totalBeds * 100) : 0,
                'appointments_today' => $at, 'appointments_change' => $this->pct($at, Appointment::whereDate('scheduled_at', today()->subDay())->count()),
                'emergency_cases' => $emergency, 'critical' => $critical,
            ],
            'departments' => $wards->values(),
            'appointments' => Appointment::with(['patient', 'department'])->whereDate('scheduled_at', today())->orderBy('scheduled_at')->limit(6)->get()->map->view(),
            'admissions' => Admission::with(['patient.department', 'doctor', 'ward.department', 'bed'])->orderByDesc('admitted_at')->limit(5)->get()->map->view(),
            'alerts' => collect($alerts)->sortBy('sort')->values(),
            'low_stock' => $low->take(3)->map->label()->values(),
        ];
    }
}
