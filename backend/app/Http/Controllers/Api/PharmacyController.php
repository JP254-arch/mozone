<?php

namespace App\Http\Controllers\Api;

use App\Helpers\Codes;
use App\Models\{AuditLog, Dispensing, Medicine, MedicineCategory, Prescription, PrescriptionItem};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PharmacyController extends ApiController
{
    private const RX_WITH = ['patient', 'doctor', 'items.medicine'];

    // ====================================================================== Stats

    /** Every figure is calculated from the medicines, prescriptions and dispense log in the database. */
    public function stats()
    {
        $meds = Medicine::get();
        $soon = today()->addDays(30);

        $low = $meds->filter(fn ($m) => (int) $m->stock < (int) $m->reorder_level);
        $inStock = $meds->filter(fn ($m) => (int) $m->stock > 0 && $m->expiry);
        $expired = $inStock->filter(fn ($m) => $m->expiry->copy()->startOfDay()->lt(today()))->count();
        $expiring = $inStock->filter(fn ($m) => $m->expiry->copy()->startOfDay()->gte(today()) && $m->expiry->copy()->startOfDay()->lte($soon))->count();

        $dispensed = Dispensing::whereDate('dispensed_at', today())->where('status', '!=', 'Reversed')->get(['quantity']);

        return [
            'medicines' => $meds->count(),
            'categories' => $meds->pluck('category')->filter()->unique()->count(),
            'stock_value' => round($meds->sum(fn ($m) => (int) $m->stock * (float) $m->unit_price), 2),
            'low_stock' => $low->count(),
            'out_of_stock' => $meds->filter(fn ($m) => (int) $m->stock <= 0)->count(),
            'expiring_soon' => $expiring,
            'expired' => $expired,
            'rx_today' => Prescription::whereDate('prescribed_at', today())->count(),
            'rx_yesterday' => Prescription::whereDate('prescribed_at', today()->subDay())->count(),
            'rx_pending' => Prescription::whereIn('status', ['Pending', 'Partially dispensed'])->count(),
            'dispenses_today' => $dispensed->count(),
            'dispensed_units_today' => (int) $dispensed->sum('quantity'),
        ];
    }

    // ====================================================================== Inventory

    public function inventory(Request $request)
    {
        $q = Medicine::orderBy('name');
        if ($s = trim((string) $request->query('q'))) {
            $q->where(fn ($w) => $w->where('name', 'like', "%$s%")->orWhere('generic_name', 'like', "%$s%")->orWhere('category', 'like', "%$s%"));
        }
        if ($c = $request->query('category')) $q->where('category', $c);
        $rows = $q->get()->map->view();
        if ($st = $request->query('status')) $rows = $rows->where('status', $st)->values();
        return $rows;
    }

    private function medRules(bool $creating): array
    {
        $req = $creating ? 'required' : 'sometimes|required';
        return [
            'name' => "$req|string|max:120", 'generic_name' => 'nullable|string|max:120', 'category' => "$req|string|max:60",
            'dosage_form' => "$req|string|max:40", 'strength' => 'nullable|string|max:40', 'manufacturer' => 'nullable|string|max:120',
            'stock' => "$req|integer|min:0|max:10000000", 'reorder_level' => "$req|integer|min:0|max:10000000", 'max_stock' => 'nullable|integer|min:0|max:10000000',
            'purchase_price' => 'nullable|numeric|min:0', 'unit_price' => "$req|numeric|min:0",
            'batch_number' => 'nullable|string|max:60', 'manufactured_on' => 'nullable|date', 'expiry' => "$req|date",
            'storage' => 'nullable|string|max:40', 'supplier' => 'nullable|string|max:120', 'supplier_contact' => 'nullable|string|max:120',
            'notes' => 'nullable|string',
        ];
    }

    private function assertUniqueMedicine(string $name, ?string $strength, ?string $form, ?Medicine $except = null): void
    {
        $norm = fn ($v) => strtolower(trim((string) $v));
        $dupe = Medicine::get()->first(fn ($m) => $norm($m->name) === $norm($name) && $norm($m->strength) === $norm($strength)
            && $norm($m->dosage_form) === $norm($form) && (!$except || (string) $m->id !== (string) $except->id));
        if ($dupe) {
            throw ValidationException::withMessages(['name' => 'This medicine (same name, strength and form) is already in the inventory.']);
        }
    }

    private function assertStockLimits(array $d): void
    {
        if (isset($d['max_stock'], $d['reorder_level']) && $d['max_stock'] < $d['reorder_level']) {
            throw ValidationException::withMessages(['max_stock' => 'Maximum stock cannot be below the reorder level.']);
        }
    }

    public function storeMedicine(Request $request)
    {
        $data = $request->validate($this->medRules(true));
        $this->requireCategory($data['category']);
        $this->assertUniqueMedicine($data['name'], $data['strength'] ?? null, $data['dosage_form'] ?? null);
        $this->assertStockLimits($data);
        $m = Medicine::create($data);
        AuditLog::record("Added medicine {$m->label()} to inventory", 'green');
        return $this->created($m->view());
    }

    public function updateMedicine(Request $request, Medicine $medicine)
    {
        $data = $request->validate($this->medRules(false));
        if (isset($data['category'])) $this->requireCategory($data['category']);
        $this->assertUniqueMedicine(
            $data['name'] ?? $medicine->name, array_key_exists('strength', $data) ? $data['strength'] : $medicine->strength,
            $data['dosage_form'] ?? $medicine->dosage_form, $medicine
        );
        $this->assertStockLimits($data + ['max_stock' => $medicine->max_stock, 'reorder_level' => $medicine->reorder_level]);
        $medicine->update($data);
        AuditLog::record("Updated medicine {$medicine->label()}", 'accent');
        return $medicine->view();
    }

    public function destroyMedicine(Medicine $medicine)
    {
        // A medicine still waiting on an open prescription cannot disappear.
        $open = PrescriptionItem::where('medicine_id', $medicine->id)->get()
            ->filter(fn ($i) => (int) $i->dispensed < (int) $i->quantity)->pluck('prescription_id')->unique();
        $blocking = $open->filter(fn ($id) => in_array(Prescription::find($id)?->status, ['Pending', 'Partially dispensed'], true))->count();
        if ($blocking > 0) {
            return $this->fail("{$medicine->label()} is on {$blocking} open prescription" . ($blocking === 1 ? '' : 's') . ' and cannot be deleted. Dispense or cancel them first.', 422);
        }
        AuditLog::record("Removed medicine {$medicine->label()}", 'red');
        $medicine->delete();
        return $this->deleted();
    }

    /** Receive stock: adds to the current stock and records the supplier / purchase price. */
    public function restock(Request $request, Medicine $medicine)
    {
        $data = $request->validate([
            'quantity' => 'required|integer|min:1|max:1000000', 'supplier' => 'nullable|string|max:120',
            'purchase_price' => 'nullable|numeric|min:0',
        ]);
        $update = ['last_ordered' => today(), 'supplier' => $data['supplier'] ?? $medicine->supplier];
        if (isset($data['purchase_price'])) $update['purchase_price'] = $data['purchase_price'];
        DB::transaction(function () use ($medicine, $data, $update) {
            $medicine->increment('stock', (int) $data['quantity']);
            $medicine->update($update);
        });
        AuditLog::record("Restocked {$medicine->label()} +{$data['quantity']}", 'green');
        return $medicine->fresh()->view();
    }

    /** Medicines below their reorder level, biggest shortfall first. */
    public function lowStock()
    {
        return Medicine::orderBy('name')->get()
            ->filter(fn ($m) => (int) $m->stock < (int) $m->reorder_level)
            ->sortByDesc(fn ($m) => (int) $m->reorder_level - (int) $m->stock)
            ->values()->map->lowView();
    }

    // ====================================================================== Categories

    /** Categories already used by medicines become real category records the first time they are needed. */
    private function syncCategories(): void
    {
        $have = MedicineCategory::get(['name'])->pluck('name')->all();
        Medicine::get(['category'])->pluck('category')->filter()->unique()->each(function ($name) use ($have) {
            if (!in_array($name, $have, true)) MedicineCategory::create(['name' => $name]);
        });
    }

    private function requireCategory(string $name): void
    {
        $this->syncCategories();
        if (!MedicineCategory::where('name', $name)->exists()) {
            throw ValidationException::withMessages(['category' => 'Choose an existing category, or add it under Categories first.']);
        }
    }

    private function assertUniqueCategory(string $name, ?MedicineCategory $except = null): void
    {
        $existing = MedicineCategory::where('name', $name)->first();
        if ($existing && (!$except || (string) $existing->id !== (string) $except->id)) {
            throw ValidationException::withMessages(['name' => 'A category with this name already exists.']);
        }
    }

    private function categoryView(MedicineCategory $c, $counts): array
    {
        return ['pk' => $c->id, 'name' => $c->name, 'description' => $c->description, 'medicines' => (int) $counts->get($c->name, 0)];
    }

    public function categories()
    {
        $this->syncCategories();
        $counts = Medicine::get(['category'])->countBy('category');
        return MedicineCategory::orderBy('name')->get()->map(fn ($c) => $this->categoryView($c, $counts));
    }

    public function storeCategory(Request $request)
    {
        $data = $request->validate(['name' => 'required|string|max:60', 'description' => 'nullable|string|max:200']);
        $this->syncCategories();
        $this->assertUniqueCategory($data['name']);
        $c = MedicineCategory::create($data);
        AuditLog::record("Added medicine category {$c->name}", 'green');
        return $this->created($this->categoryView($c, collect()));
    }

    /** Renaming a category renames it on every medicine that uses it. */
    public function updateCategory(Request $request, MedicineCategory $category)
    {
        $data = $request->validate(['name' => 'sometimes|required|string|max:60', 'description' => 'sometimes|nullable|string|max:200']);
        $old = $category->name;
        if (isset($data['name'])) $this->assertUniqueCategory($data['name'], $category);

        DB::transaction(function () use ($category, $data, $old) {
            $category->update($data);
            if (isset($data['name']) && $data['name'] !== $old) {
                Medicine::where('category', $old)->update(['category' => $data['name']]);
            }
        });
        AuditLog::record("Updated medicine category {$old}" . (isset($data['name']) && $data['name'] !== $old ? " → {$data['name']}" : ''), 'accent');
        return $this->categoryView($category->fresh(), Medicine::get(['category'])->countBy('category'));
    }

    public function destroyCategory(MedicineCategory $category)
    {
        $n = Medicine::where('category', $category->name)->count();
        if ($n > 0) {
            return $this->fail("This category still has {$n} medicine" . ($n === 1 ? '' : 's') . '. Move or delete them first.', 422);
        }
        AuditLog::record("Deleted medicine category {$category->name}", 'red');
        $category->delete();
        return $this->deleted();
    }

    // ====================================================================== Prescriptions

    public function prescriptions(Request $request)
    {
        $q = Prescription::with(self::RX_WITH)->orderByDesc('prescribed_at')->orderByDesc('id');
        if ($st = $request->query('status')) $q->where('status', $st);
        if ($s = trim((string) $request->query('q'))) {
            $q->where(fn ($w) => $w->where('code', 'like', "%$s%")
                ->orWhereHas('patient', fn ($p) => $p->where('first_name', 'like', "%$s%")->orWhere('last_name', 'like', "%$s%")));
        }
        return $q->limit(300)->get()->map->view();
    }

    private function validateRx(Request $request): array
    {
        $data = $request->validate([
            'patient_id' => 'required|exists:patients,id', 'doctor_id' => 'required|exists:doctors,id', 'notes' => 'nullable|string',
            'items' => 'required|array|min:1|max:30', 'items.*.medicine_id' => 'required|exists:medicines,id',
            'items.*.quantity' => 'required|integer|min:1|max:10000', 'items.*.instructions' => 'nullable|string|max:255',
        ]);
        $ids = collect($data['items'])->pluck('medicine_id')->map(fn ($i) => (string) $i);
        if ($ids->count() !== $ids->unique()->count()) {
            throw ValidationException::withMessages(['items' => 'Each medicine can appear only once. Increase the quantity instead.']);
        }
        return $data;
    }

    private function createItems(Prescription $rx, array $items): void
    {
        foreach ($items as $i) {
            $m = Medicine::findOrFail($i['medicine_id']);
            PrescriptionItem::create([
                'prescription_id' => $rx->id, 'medicine_id' => $m->id, 'label' => $m->label(),
                'quantity' => (int) $i['quantity'], 'dispensed' => 0, 'instructions' => $i['instructions'] ?? null,
            ]);
        }
    }

    /** Status follows the lines: all given → Dispensed, some → Partially dispensed, none → Pending (Cancelled stays Cancelled). */
    private function refreshStatus(Prescription $rx): void
    {
        if ($rx->status === 'Cancelled') return;
        $items = $rx->items()->get();
        $all = $items->isNotEmpty() && $items->every(fn ($i) => (int) $i->dispensed >= (int) $i->quantity);
        $some = $items->contains(fn ($i) => (int) $i->dispensed > 0);
        $rx->update(['status' => $all ? 'Dispensed' : ($some ? 'Partially dispensed' : 'Pending')]);
    }

    public function storePrescription(Request $request)
    {
        $data = $this->validateRx($request);
        $rx = DB::transaction(function () use ($data) {
            $rx = Prescription::create([
                'code' => Codes::next(Prescription::class, '#RX-', 4401), 'patient_id' => $data['patient_id'],
                'doctor_id' => $data['doctor_id'], 'status' => 'Pending', 'prescribed_at' => now(), 'notes' => $data['notes'] ?? null,
            ]);
            $this->createItems($rx, $data['items']);
            return $rx;
        });
        AuditLog::record("Created prescription {$rx->code}", 'accent');
        return $this->created($rx->load(self::RX_WITH)->view());
    }

    /** Only a prescription that is still Pending, with nothing dispensed, can be edited. */
    public function updatePrescription(Request $request, Prescription $prescription)
    {
        $started = $prescription->items()->get()->contains(fn ($i) => (int) $i->dispensed > 0);
        if ($prescription->status !== 'Pending' || $started) {
            return $this->fail('Only a pending prescription with nothing dispensed can be edited.', 422);
        }
        $data = $this->validateRx($request);
        DB::transaction(function () use ($prescription, $data) {
            $prescription->update(['patient_id' => $data['patient_id'], 'doctor_id' => $data['doctor_id'], 'notes' => $data['notes'] ?? null]);
            $prescription->items()->delete();
            $this->createItems($prescription, $data['items']);
        });
        AuditLog::record("Updated prescription {$prescription->code}", 'accent');
        return $prescription->load(self::RX_WITH)->view();
    }

    public function destroyPrescription(Prescription $prescription)
    {
        if ($prescription->items()->get()->contains(fn ($i) => (int) $i->dispensed > 0)) {
            return $this->fail('Medicine has already been dispensed on this prescription. Reverse the dispenses first, or cancel it instead.', 422);
        }
        DB::transaction(function () use ($prescription) {
            $prescription->items()->delete();
            $prescription->delete();
        });
        AuditLog::record("Deleted prescription {$prescription->code}", 'red');
        return $this->deleted();
    }

    /**
     * Dispense a prescription. Without a body it gives each line as much as the stock allows.
     * With { items:[{item_id, quantity}] } it dispenses exactly those quantities (never more than remaining or in stock).
     */
    public function dispense(Request $request, Prescription $prescription)
    {
        if (in_array($prescription->status, ['Dispensed', 'Cancelled'], true)) {
            return $this->fail("This prescription is already {$prescription->status}.", 422);
        }
        $data = $request->validate([
            'items' => 'nullable|array', 'items.*.item_id' => 'required|string', 'items.*.quantity' => 'required|integer|min:0|max:100000',
        ]);
        $requested = collect($data['items'] ?? [])->mapWithKeys(fn ($r) => [(string) $r['item_id'] => (int) $r['quantity']]);
        $by = optional($request->user())->name ?? 'Pharmacy';
        $given = 0;

        DB::transaction(function () use ($prescription, $requested, $by, &$given) {
            foreach ($prescription->items()->get() as $item) {
                $remaining = (int) $item->quantity - (int) $item->dispensed;
                if ($remaining <= 0) continue;

                $med = $item->medicine_id ? Medicine::find($item->medicine_id) : null;   // fresh copy every time
                $stock = $med ? max(0, (int) $med->stock) : 0;

                if ($requested->isNotEmpty()) {
                    $qty = (int) ($requested[(string) $item->id] ?? 0);
                    if ($qty > 0 && !$med) throw ValidationException::withMessages(['items' => "{$item->label} is no longer in the inventory."]);
                    if ($qty > $remaining) throw ValidationException::withMessages(['items' => "Only {$remaining} of {$item->label} remain on this prescription."]);
                    if ($qty > $stock) throw ValidationException::withMessages(['items' => "Only {$stock} of {$item->label} in stock."]);
                } else {
                    $qty = min($remaining, $stock);
                }
                if ($qty <= 0) continue;

                $med->decrement('stock', $qty);
                $item->increment('dispensed', $qty);
                Dispensing::create([
                    'code' => Codes::next(Dispensing::class, '#D-', 8801), 'prescription_id' => $prescription->id,
                    'patient_id' => $prescription->patient_id, 'medicine_id' => $item->medicine_id,
                    'medicine_label' => $item->label, 'quantity' => $qty, 'doctor_id' => $prescription->doctor_id,
                    'dispensed_by' => $by, 'dispensed_at' => now(), 'status' => $qty >= $remaining ? 'Completed' : 'Partial',
                ]);
                $given += $qty;
            }
            $this->refreshStatus($prescription);
        });

        if ($given === 0) {
            return $this->fail('Nothing was dispensed — enter a quantity, or the medicines are out of stock.', 422);
        }
        AuditLog::record("Dispensed prescription {$prescription->code} ({$prescription->fresh()->status})", 'green');
        return $prescription->load(self::RX_WITH)->view();
    }

    public function cancelPrescription(Prescription $prescription)
    {
        if ($prescription->status === 'Dispensed') {
            return $this->fail('A dispensed prescription cannot be cancelled.', 422);
        }
        if ($prescription->status === 'Cancelled') {
            return $this->fail('This prescription is already cancelled.', 422);
        }
        $prescription->update(['status' => 'Cancelled']);
        AuditLog::record("Cancelled prescription {$prescription->code}", 'amber');
        return $prescription->load(self::RX_WITH)->view();
    }

    // ====================================================================== Dispensing log

    public function dispensing()
    {
        return Dispensing::with(['patient', 'doctor', 'prescription'])->orderByDesc('dispensed_at')->limit(500)->get()->map->view();
    }

    /** Undo a dispense: the stock goes back, the prescription line is reopened and the log entry is marked Reversed. */
    public function reverseDispense(Dispensing $dispensing)
    {
        if ($dispensing->status === 'Reversed') {
            return $this->fail('This dispense has already been reversed.', 422);
        }
        DB::transaction(function () use ($dispensing) {
            $qty = (int) $dispensing->quantity;
            if ($dispensing->medicine_id && ($med = Medicine::find($dispensing->medicine_id))) {
                $med->increment('stock', $qty);
            }
            if ($dispensing->prescription_id && ($rx = Prescription::find($dispensing->prescription_id))) {
                $item = PrescriptionItem::where('prescription_id', $rx->id)->where('medicine_id', $dispensing->medicine_id)->first();
                if ($item) $item->update(['dispensed' => max(0, (int) $item->dispensed - $qty)]);
                $this->refreshStatus($rx);
            }
            $dispensing->update(['status' => 'Reversed']);
        });
        AuditLog::record("Reversed dispense {$dispensing->code} ({$dispensing->medicine_label} x{$dispensing->quantity})", 'amber');
        return $dispensing->load(['patient', 'doctor', 'prescription'])->view();
    }
}
