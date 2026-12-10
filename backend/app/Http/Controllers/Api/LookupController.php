<?php

namespace App\Http\Controllers\Api;

use App\Models\{Department, Doctor, LabTest, Medicine, Patient, Role, Ward};

/** Small lists used to fill <select> boxes across the frontend. */
class LookupController extends ApiController
{
    public function index()
    {
        return [
            'departments' => Department::orderBy('name')->get(['id', 'name']),
            // Only active staff whose profession is marked "can be chosen as a doctor" (see Doctors & Staff → Setup).
            'doctors' => Doctor::clinicians()->map(fn ($d) => [
                'id' => $d->id, 'name' => $d->name, 'short' => $d->short(), 'department_id' => $d->department_id,
                'dept' => $d->department?->name, 'label' => $d->short() . ' — ' . ($d->department?->name ?? 'General'),
            ])->values(),
            'wards' => Ward::with('department')->orderBy('name')->get()->map(fn ($w) => [
                'id' => $w->id, 'name' => $w->name, 'department_id' => $w->department_id,
                'label' => $w->name . ' — ' . ($w->department?->name ?? 'General'),
            ]),
            'patients' => Patient::orderByDesc('id')->limit(1000)->get()->map(fn ($p) => [
                'id' => $p->id, 'code' => $p->code, 'name' => $p->name, 'label' => $p->name . ' — ' . $p->code,
            ]),
            'tests' => LabTest::orderBy('name')->get(['id', 'name', 'category', 'price']),
            'medicines' => Medicine::orderBy('name')->get()->map(fn ($m) => [
                'id' => $m->id, 'label' => $m->label(), 'stock' => $m->stock, 'price' => $m->unit_price,
            ]),
            'roles' => Role::orderBy('id')->get(['id', 'name', 'slug']),
        ];
    }
}
