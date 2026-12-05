<?php

namespace App\Http\Controllers\Api;

use App\Helpers\Codes;

use App\Models\{AuditLog, Dispensing, Medicine, Prescription, PrescriptionItem};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class PharmacyController extends ApiController
{
    // ---------- Inventory ----------
    public function inventory(Request $request)
    {
        $q = Medicine::orderBy('name');
        if ($s = trim((string) $request->query('q'))) $q->where(fn ($w) => $w->where('name', 'like', "%$s%")->orWhere('category', 'like', "%$s%"));
        if ($c = $request->query('category')) $q->where('category', $c);
        $rows = $q->get()->map->view();
        if ($st = $request->query('status')) $rows = $rows->where('status', $st)->values();
        return $rows;
    }

    private function medRules(bool $creating): array
    {
        $req = $creating ? 'required' : 'sometimes|required';
        return [
            'name' => "$req|string|max:120", 'strength' => 'nullable|string|max:40', 'category' => 'nullable|string|max:60',
            'stock' => 'nullable|integer|min:0', 'reorder_level' => 'nullable|integer|min:0', 'expiry' => 'nullable|date',
            'unit_price' => 'nullable|numeric|min:0', 'supplier' => 'nullable|string|max:120',
        ];
    }

    public function storeMedicine(Request $request)
    {
        $m = Medicine::create($request->validate($this->medRules(true)));
        AuditLog::record("Added medicine {$m->label()} to inventory", 'green');
        return $this->created($m->view());
    }

    public function updateMedicine(Request $request, Medicine $medicine)
    {
        $medicine->update($request->validate($this->medRules(false)));
        AuditLog::record("Updated medicine {$medicine->label()}", 'accent');
        return $medicine->view();
    }

    public function destroyMedicine(Medicine $medicine)
    {
        AuditLog::record("Removed medicine {$medicine->label()}", 'red');
        $medicine->delete();
        return $this->deleted();
    }

    public function restock(Request $request, Medicine $medicine)
    {
        $data = $request->validate(['quantity' => 'required|integer|min:1|max:100000', 'supplier' => 'nullable|string|max:120']);
        $medicine->update([
            'stock' => $medicine->stock + $data['quantity'], 'last_ordered' => today(),
            'supplier' => $data['supplier'] ?? $medicine->supplier,
        ]);
        AuditLog::record("Restocked {$medicine->label()} +{$data['quantity']}", 'green');
        return $medicine->view();
    }

    public function lowStock()
    {
        return Medicine::whereColumn('stock', '<', 'reorder_level')->orderByRaw('(reorder_level - stock) desc')->get()->map->lowView();
    }

    // ---------- Prescriptions ----------
    public function prescriptions(Request $request)
    {
        $q = Prescription::with(['patient', 'doctor', 'items'])->orderByDesc('prescribed_at')->orderByDesc('id');
        if ($st = $request->query('status')) $q->where('status', $st);
        if ($s = trim((string) $request->query('q'))) {
            $q->where(fn ($w) => $w->where('code', 'like', "%$s%")
                ->orWhereHas('patient', fn ($p) => $p->where('first_name', 'like', "%$s%")->orWhere('last_name', 'like', "%$s%")));
        }
        return $q->limit(300)->get()->map->view();
    }

    public function storePrescription(Request $request)
    {
        $data = $request->validate([
            'patient_id' => 'required|exists:patients,id', 'doctor_id' => 'nullable|exists:doctors,id', 'notes' => 'nullable|string',
            'items' => 'required|array|min:1', 'items.*.medicine_id' => 'required|exists:medicines,id',
            'items.*.quantity' => 'required|integer|min:1|max:10000', 'items.*.instructions' => 'nullable|string|max:255',
        ]);
        $rx = DB::transaction(function () use ($data) {
            $rx = Prescription::create([
                'code' => Codes::next(Prescription::class, '#RX-', 4401), 'patient_id' => $data['patient_id'],
                'doctor_id' => $data['doctor_id'] ?? null, 'status' => 'Pending', 'prescribed_at' => now(), 'notes' => $data['notes'] ?? null,
            ]);
            foreach ($data['items'] as $i) {
                $m = Medicine::find($i['medicine_id']);
                PrescriptionItem::create([
                    'prescription_id' => $rx->id, 'medicine_id' => $m->id, 'label' => $m->label(),
                    'quantity' => $i['quantity'], 'instructions' => $i['instructions'] ?? null,
                ]);
            }
            return $rx;
        });
        AuditLog::record("Created prescription {$rx->code}", 'accent');
        return $this->created($rx->load(['patient', 'doctor', 'items'])->view());
    }

    /** Dispense whatever stock allows for each outstanding line of a prescription. */
    public function dispense(Request $request, Prescription $prescription)
    {
        if (in_array($prescription->status, ['Dispensed', 'Cancelled'])) {
            return $this->fail("This prescription is already {$prescription->status}.", 422);
        }

        $given = 0;
        DB::transaction(function () use ($prescription, $request, &$given) {
            foreach ($prescription->items()->with('medicine')->get() as $item) {
                $remaining = $item->quantity - $item->dispensed;
                if ($remaining <= 0 || !$item->medicine) continue;
                $qty = min($remaining, max(0, $item->medicine->stock));
                if ($qty <= 0) continue;

                $item->medicine->decrement('stock', $qty);
                $item->increment('dispensed', $qty);
                Dispensing::create([
                    'code' => Codes::next(Dispensing::class, '#D-', 8801), 'prescription_id' => $prescription->id,
                    'patient_id' => $prescription->patient_id, 'medicine_id' => $item->medicine_id,
                    'medicine_label' => $item->label, 'quantity' => $qty, 'doctor_id' => $prescription->doctor_id,
                    'dispensed_by' => $request->user()->name, 'dispensed_at' => now(),
                    'status' => $qty >= $remaining ? 'Completed' : 'Partial',
                ]);
                $given += $qty;
            }
            $items = $prescription->items()->get();
            $all = $items->every(fn ($i) => $i->dispensed >= $i->quantity);
            $some = $items->contains(fn ($i) => $i->dispensed > 0);
            $prescription->update(['status' => $all ? 'Dispensed' : ($some ? 'Partially dispensed' : 'Pending')]);
        });

        if ($given === 0) {
            return $this->fail('Nothing could be dispensed — the medicines are out of stock.', 422);
        }
        AuditLog::record("Dispensed prescription {$prescription->code} ({$prescription->status})", 'green');
        return $prescription->load(['patient', 'doctor', 'items'])->view();
    }

    public function cancelPrescription(Prescription $prescription)
    {
        if ($prescription->status === 'Dispensed') {
            return $this->fail('A dispensed prescription cannot be cancelled.', 422);
        }
        $prescription->update(['status' => 'Cancelled']);
        AuditLog::record("Cancelled prescription {$prescription->code}", 'amber');
        return $prescription->load(['patient', 'doctor', 'items'])->view();
    }

    // ---------- Dispensing log ----------
    public function dispensing()
    {
        return Dispensing::with(['patient', 'doctor'])->orderByDesc('dispensed_at')->limit(300)->get()->map->view();
    }
}
