<?php

namespace App\Http\Controllers\Api;

use App\Helpers\Codes;

use App\Models\{AuditLog, LabOrder, LabResult, LabTest};
use Illuminate\Http\Request;

class LabController extends ApiController
{
    // ---------- Orders ----------
    public function orders(Request $request)
    {
        $q = LabOrder::with(['patient', 'test', 'doctor'])->orderByDesc('ordered_at')->orderByDesc('id');
        if ($s = trim((string) $request->query('q'))) {
            $q->where(fn ($w) => $w->where('code', 'like', "%$s%")
                ->orWhereHas('patient', fn ($p) => $p->where('first_name', 'like', "%$s%")->orWhere('last_name', 'like', "%$s%"))
                ->orWhereHas('test', fn ($t) => $t->where('name', 'like', "%$s%")));
        }
        if ($t = $request->query('type')) $q->whereHas('test', fn ($w) => $w->where('category', $t));
        if ($st = $request->query('status')) $q->where('status', $st);
        return $q->limit(500)->get()->map->view();
    }

    /** Create one order per selected test:  { patient_id, lab_test_ids:[…] | lab_test_id, doctor_id?, priority?, notes? } */
    public function storeOrder(Request $request)
    {
        $data = $request->validate([
            'patient_id' => 'required|exists:patients,id',
            'lab_test_id' => 'required_without:lab_test_ids|exists:lab_tests,id',
            'lab_test_ids' => 'required_without:lab_test_id|array|min:1|max:20', 'lab_test_ids.*' => 'exists:lab_tests,id',
            'doctor_id' => 'nullable|exists:doctors,id', 'priority' => 'nullable|in:Routine,Urgent,STAT', 'notes' => 'nullable|string',
        ]);
        $testIds = $data['lab_test_ids'] ?? [$data['lab_test_id']];

        $orders = \Illuminate\Support\Facades\DB::transaction(function () use ($data, $testIds) {
            return collect($testIds)->unique()->map(fn ($testId) => LabOrder::create([
                'code' => Codes::next(LabOrder::class, '#L-', 5501), 'patient_id' => $data['patient_id'], 'lab_test_id' => $testId,
                'doctor_id' => $data['doctor_id'] ?? null, 'priority' => $data['priority'] ?? 'Routine',
                'notes' => $data['notes'] ?? null, 'ordered_at' => now(), 'status' => 'Ordered',
            ]));
        });
        AuditLog::record('Created lab order ' . $orders->pluck('code')->implode(', '), 'accent');

        $views = $orders->map(fn ($o) => $o->load(['patient', 'test', 'doctor'])->view())->values();
        return $this->created($views->count() === 1 ? $views->first() : $views);
    }

    public function updateOrder(Request $request, LabOrder $order)
    {
        $data = $request->validate([
            'status' => 'sometimes|in:Ordered,Sample collected,Processing,Ready,Delivered',
            'priority' => 'sometimes|in:Routine,Urgent,STAT', 'notes' => 'nullable|string',
        ]);
        $order->update($data);
        AuditLog::record("Lab order {$order->code} → " . $order->status, 'accent');
        return $order->load(['patient', 'test', 'doctor'])->view();
    }

    public function destroyOrder(LabOrder $order)
    {
        AuditLog::record("Deleted lab order {$order->code}", 'red');
        $order->delete();
        return $this->deleted();
    }

    // ---------- Results ----------
    public function results()
    {
        return LabOrder::with(['patient', 'test', 'doctor', 'result'])->whereHas('result')
            ->orderByDesc('ordered_at')->limit(100)->get()->map->resultView();
    }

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
        $critical = $data['critical'] ?? collect($rows)->contains(fn ($r) => $r['flag'] !== 'N');

        LabResult::updateOrCreate(['lab_order_id' => $order->id], [
            'critical' => $critical, 'result_rows' => $rows, 'reported_at' => now(),
        ]);
        if (!in_array($order->status, ['Ready', 'Delivered'])) $order->update(['status' => 'Ready']);
        AuditLog::record("Recorded results for {$order->code}" . ($critical ? ' (critical flag)' : ''), $critical ? 'red' : 'green');
        return $order->load(['patient', 'test', 'doctor', 'result'])->resultView();
    }

    // ---------- Catalogue ----------
    public function catalogue()
    {
        return LabTest::orderBy('category')->orderBy('name')->get()->map->view();
    }

    private function testRules(bool $creating, ?int $id = null): array
    {
        $req = $creating ? 'required' : 'sometimes|required';
        return [
            'name' => "$req|string|max:120|unique:lab_tests,name" . ($id ? ",$id" : ''),
            'category' => "$req|string|max:60", 'sample' => 'nullable|string|max:60', 'turnaround' => 'nullable|string|max:40',
            'reference_range' => 'nullable|string|max:120', 'price' => 'nullable|numeric|min:0',
        ];
    }

    public function storeTest(Request $request)
    {
        $t = LabTest::create($request->validate($this->testRules(true)));
        AuditLog::record("Added lab test {$t->name}", 'green');
        return $this->created($t->view());
    }

    public function updateTest(Request $request, LabTest $test)
    {
        $test->update($request->validate($this->testRules(false, $test->id)));
        AuditLog::record("Updated lab test {$test->name}", 'accent');
        return $test->view();
    }

    public function destroyTest(LabTest $test)
    {
        if ($test->id && LabOrder::where('lab_test_id', $test->id)->exists()) {
            return $this->fail('This test has orders against it and cannot be deleted.', 422);
        }
        AuditLog::record("Deleted lab test {$test->name}", 'red');
        $test->delete();
        return $this->deleted();
    }

    public function stats()
    {
        return [
            'pending' => LabOrder::whereIn('status', ['Ordered', 'Sample collected', 'Processing'])->count(),
            'ready' => LabOrder::where('status', 'Ready')->count(),
            'critical' => LabResult::where('critical', true)->whereHas('order', fn ($o) => $o->where('status', 'Ready'))->count(),
            'today' => LabOrder::whereDate('ordered_at', today())->count(),
        ];
    }
}
