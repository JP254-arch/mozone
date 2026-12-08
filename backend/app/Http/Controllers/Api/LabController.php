<?php

namespace App\Http\Controllers\Api;

use App\Helpers\Codes;
use App\Models\{AuditLog, LabCategory, LabOrder, LabResult, LabTest};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class LabController extends ApiController
{
    private const OPEN = ['Ordered', 'Sample collected', 'Processing'];
    private const WITH = ['patient', 'test', 'doctor', 'result'];

    // ====================================================================== Orders

    public function orders(Request $request)
    {
        $q = LabOrder::with(self::WITH)->orderByDesc('ordered_at')->orderByDesc('id');
        if ($s = trim((string) $request->query('q'))) {
            $q->where(fn ($w) => $w->where('code', 'like', "%$s%")
                ->orWhereHas('patient', fn ($p) => $p->where('first_name', 'like', "%$s%")->orWhere('last_name', 'like', "%$s%"))
                ->orWhereHas('test', fn ($t) => $t->where('name', 'like', "%$s%")));
        }
        if ($t = $request->query('type')) $q->whereHas('test', fn ($w) => $w->where('category', $t));
        if ($st = $request->query('status')) $q->where('status', $st);
        return $q->limit(500)->get()->map->view();
    }

    /** One order per selected test: { patient_id, lab_test_ids:[…] | lab_test_id, doctor_id?, priority?, notes?, diagnosis?, collected_at? } */
    public function storeOrder(Request $request)
    {
        $data = $request->validate([
            'patient_id' => 'required|exists:patients,id',
            'lab_test_id' => 'required_without:lab_test_ids|exists:lab_tests,id',
            'lab_test_ids' => 'required_without:lab_test_id|array|min:1|max:20', 'lab_test_ids.*' => 'exists:lab_tests,id',
            'doctor_id' => 'nullable|exists:doctors,id', 'priority' => 'nullable|in:Routine,Urgent,STAT',
            'notes' => 'nullable|string', 'diagnosis' => 'nullable|string|max:160', 'collected_at' => 'nullable|date',
        ]);
        $testIds = $data['lab_test_ids'] ?? [$data['lab_test_id']];

        $orders = DB::transaction(function () use ($data, $testIds) {
            return collect($testIds)->unique()->map(fn ($testId) => LabOrder::create([
                'code' => Codes::next(LabOrder::class, '#L-', 5501), 'patient_id' => $data['patient_id'], 'lab_test_id' => $testId,
                'doctor_id' => $data['doctor_id'] ?? null, 'priority' => $data['priority'] ?? 'Routine',
                'notes' => $data['notes'] ?? null, 'diagnosis' => $data['diagnosis'] ?? null, 'collected_at' => $data['collected_at'] ?? null,
                'ordered_at' => now(), 'status' => 'Ordered',
            ]));
        });
        AuditLog::record('Created lab order ' . $orders->pluck('code')->implode(', '), 'accent');

        $views = $orders->map(fn ($o) => $o->load(self::WITH)->view())->values();
        return $this->created($views->count() === 1 ? $views->first() : $views);
    }

    /** Edit any part of an order. Patient and test are locked once results exist; status must agree with the results. */
    public function updateOrder(Request $request, LabOrder $order)
    {
        $data = $request->validate([
            'patient_id' => 'sometimes|exists:patients,id', 'lab_test_id' => 'sometimes|exists:lab_tests,id',
            'doctor_id' => 'sometimes|nullable|exists:doctors,id',
            'status' => 'sometimes|in:Ordered,Sample collected,Processing,Ready,Delivered',
            'priority' => 'sometimes|in:Routine,Urgent,STAT',
            'notes' => 'sometimes|nullable|string', 'diagnosis' => 'sometimes|nullable|string|max:160', 'collected_at' => 'sometimes|nullable|date',
        ]);
        $hasResult = $order->result()->exists();

        $changesPatient = isset($data['patient_id']) && (string) $data['patient_id'] !== (string) $order->patient_id;
        $changesTest = isset($data['lab_test_id']) && (string) $data['lab_test_id'] !== (string) $order->lab_test_id;
        if (($changesPatient || $changesTest) && $hasResult) {
            return $this->fail('Results are already recorded. Delete the results first to change the patient or the test.', 422);
        }
        if (isset($data['status'])) {
            $done = in_array($data['status'], ['Ready', 'Delivered'], true);
            if ($done && !$hasResult) return $this->fail('Enter the results before marking this order Ready or Delivered.', 422);
            if (!$done && $hasResult) return $this->fail('Results are already recorded. Delete the results first to move the order back.', 422);
        }

        $order->update($data);
        AuditLog::record("Updated lab order {$order->code} ({$order->status})", 'accent');
        return $order->load(self::WITH)->view();
    }

    public function destroyOrder(LabOrder $order)
    {
        DB::transaction(function () use ($order) {
            $order->result()->delete();   // never leave an orphan result behind
            $order->delete();
        });
        AuditLog::record("Deleted lab order {$order->code}", 'red');
        return $this->deleted();
    }

    // ====================================================================== Results

    public function results()
    {
        return LabOrder::with(self::WITH)->whereHas('result')
            ->orderByDesc('ordered_at')->limit(200)->get()->map->resultView();
    }

    /** Record or replace the results of an order. { critical?:bool, rows:[{param,value,unit?,ref?,flag?}] } */
    public function storeResult(Request $request, LabOrder $order)
    {
        $data = $request->validate([
            'critical' => 'nullable|boolean',
            'rows' => 'required|array|min:1',
            'rows.*.param' => 'required|string|max:80', 'rows.*.value' => 'required|string|max:40',
            'rows.*.unit' => 'nullable|string|max:40', 'rows.*.ref' => 'nullable|string|max:60',
            'rows.*.flag' => 'nullable|in:H,L,N',
        ]);
        $rows = collect($data['rows'])->map(fn ($r) => [
            'param' => $r['param'], 'value' => $r['value'], 'unit' => $r['unit'] ?? '', 'ref' => $r['ref'] ?? '', 'flag' => $r['flag'] ?? 'N',
        ])->all();
        $critical = (bool) ($data['critical'] ?? false);   // critical is an explicit decision, abnormal values alone do not set it

        LabResult::updateOrCreate(['lab_order_id' => $order->id], [
            'critical' => $critical, 'result_rows' => $rows, 'reported_at' => now(),
        ]);
        if (!in_array($order->status, ['Ready', 'Delivered'], true)) $order->update(['status' => 'Ready']);
        AuditLog::record("Recorded results for {$order->code}" . ($critical ? ' (critical flag)' : ''), $critical ? 'red' : 'green');
        return $order->load(self::WITH)->resultView();
    }

    /** Remove the results of an order; the order goes back to Processing. */
    public function destroyResult(LabOrder $order)
    {
        if (!$order->result()->exists()) return $this->fail('This order has no results recorded.', 422);
        $order->result()->delete();
        $order->update(['status' => 'Processing']);
        AuditLog::record("Deleted results for {$order->code}", 'red');
        return $order->load(self::WITH)->view();
    }

    // ====================================================================== Test catalogue

    public function catalogue()
    {
        $used = LabOrder::get(['lab_test_id'])->countBy(fn ($o) => (string) $o->lab_test_id);
        return LabTest::orderBy('category')->orderBy('name')->get()
            ->map(fn ($t) => $t->view() + ['orders' => (int) $used->get((string) $t->id, 0)]);
    }

    private function testRules(bool $creating): array
    {
        $req = $creating ? 'required' : 'sometimes|required';
        return [
            'name' => "$req|string|max:120", 'category' => "$req|string|max:60",
            'sample' => 'nullable|string|max:60', 'turnaround' => 'nullable|string|max:40',
            'reference_range' => 'nullable|string|max:120', 'price' => 'nullable|numeric|min:0',
        ];
    }

    private function assertUniqueTest(string $name, ?LabTest $except = null): void
    {
        $existing = LabTest::where('name', $name)->first();
        if ($existing && (!$except || (string) $existing->id !== (string) $except->id)) {
            throw ValidationException::withMessages(['name' => 'A test with this name already exists.']);
        }
    }

    private function requireCategory(string $name): void
    {
        $this->syncCategories();
        if (!LabCategory::where('name', $name)->exists()) {
            throw ValidationException::withMessages(['category' => 'Choose an existing category, or add it under Categories first.']);
        }
    }

    public function storeTest(Request $request)
    {
        $data = $request->validate($this->testRules(true));
        $this->assertUniqueTest($data['name']);
        $this->requireCategory($data['category']);
        $t = LabTest::create($data);
        AuditLog::record("Added lab test {$t->name}", 'green');
        return $this->created($t->view() + ['orders' => 0]);
    }

    public function updateTest(Request $request, LabTest $test)
    {
        $data = $request->validate($this->testRules(false));
        if (isset($data['name'])) $this->assertUniqueTest($data['name'], $test);
        if (isset($data['category'])) $this->requireCategory($data['category']);
        $test->update($data);
        AuditLog::record("Updated lab test {$test->name}", 'accent');
        return $test->view();
    }

    public function destroyTest(LabTest $test)
    {
        $n = LabOrder::where('lab_test_id', $test->id)->count();
        if ($n > 0) {
            return $this->fail("This test has {$n} order" . ($n === 1 ? '' : 's') . ' against it and cannot be deleted.', 422);
        }
        AuditLog::record("Deleted lab test {$test->name}", 'red');
        $test->delete();
        return $this->deleted();
    }

    // ====================================================================== Categories

    /** Categories already used by tests become real category records the first time they are needed. */
    private function syncCategories(): void
    {
        $have = LabCategory::get(['name'])->pluck('name')->all();
        LabTest::get(['category'])->pluck('category')->filter()->unique()->each(function ($name) use ($have) {
            if (!in_array($name, $have, true)) LabCategory::create(['name' => $name]);
        });
    }

    private function assertUniqueCategory(string $name, ?LabCategory $except = null): void
    {
        $existing = LabCategory::where('name', $name)->first();
        if ($existing && (!$except || (string) $existing->id !== (string) $except->id)) {
            throw ValidationException::withMessages(['name' => 'A category with this name already exists.']);
        }
    }

    private function categoryView(LabCategory $c, $counts): array
    {
        return ['pk' => $c->id, 'name' => $c->name, 'description' => $c->description, 'tests' => (int) $counts->get($c->name, 0)];
    }

    public function categories()
    {
        $this->syncCategories();
        $counts = LabTest::get(['category'])->countBy('category');
        return LabCategory::orderBy('name')->get()->map(fn ($c) => $this->categoryView($c, $counts));
    }

    public function storeCategory(Request $request)
    {
        $data = $request->validate(['name' => 'required|string|max:60', 'description' => 'nullable|string|max:200']);
        $this->syncCategories();
        $this->assertUniqueCategory($data['name']);
        $c = LabCategory::create($data);
        AuditLog::record("Added lab category {$c->name}", 'green');
        return $this->created($this->categoryView($c, collect()));
    }

    /** Renaming a category renames it on every test that uses it. */
    public function updateCategory(Request $request, LabCategory $category)
    {
        $data = $request->validate(['name' => 'sometimes|required|string|max:60', 'description' => 'sometimes|nullable|string|max:200']);
        $old = $category->name;
        if (isset($data['name'])) $this->assertUniqueCategory($data['name'], $category);

        DB::transaction(function () use ($category, $data, $old) {
            $category->update($data);
            if (isset($data['name']) && $data['name'] !== $old) {
                LabTest::where('category', $old)->update(['category' => $data['name']]);
            }
        });
        AuditLog::record("Updated lab category {$old}" . (isset($data['name']) && $data['name'] !== $old ? " → {$data['name']}" : ''), 'accent');
        return $this->categoryView($category->fresh(), LabTest::get(['category'])->countBy('category'));
    }

    public function destroyCategory(LabCategory $category)
    {
        $n = LabTest::where('category', $category->name)->count();
        if ($n > 0) {
            return $this->fail("This category still has {$n} test" . ($n === 1 ? '' : 's') . '. Move or delete them first.', 422);
        }
        AuditLog::record("Deleted lab category {$category->name}", 'red');
        $category->delete();
        return $this->deleted();
    }

    // ====================================================================== Stats

    /** Every figure comes straight from the orders and results in the database. */
    public function stats()
    {
        return [
            'today' => LabOrder::whereDate('ordered_at', today())->count(),
            'yesterday' => LabOrder::whereDate('ordered_at', today()->subDay())->count(),
            'ordered' => LabOrder::where('status', 'Ordered')->count(),
            'collected' => LabOrder::where('status', 'Sample collected')->count(),
            'processing' => LabOrder::where('status', 'Processing')->count(),
            'pending' => LabOrder::whereIn('status', self::OPEN)->count(),
            'urgent_open' => LabOrder::whereIn('status', self::OPEN)->whereIn('priority', ['Urgent', 'STAT'])->count(),
            'ready' => LabOrder::where('status', 'Ready')->count(),
            'delivered' => LabOrder::where('status', 'Delivered')->count(),
            'critical' => LabResult::where('critical', true)->whereHas('order', fn ($o) => $o->where('status', 'Ready'))->count(),
            'tests' => LabTest::count(),
        ];
    }
}
