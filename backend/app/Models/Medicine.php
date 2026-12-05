<?php

namespace App\Models;

use App\Helpers\Fmt;

use Illuminate\Database\Eloquent\Model;

class Medicine extends Model
{
    protected $guarded = [];
    protected $casts = ['expiry' => 'date', 'last_ordered' => 'date', 'unit_price' => 'float'];

    public function label(): string
    {
        return trim($this->name . ' ' . $this->strength);
    }

    public function stockStatus(): string
    {
        if ($this->stock <= 0) return 'Out of Stock';
        return $this->stock < $this->reorder_level ? 'Low Stock' : 'In Stock';
    }

    public static function findByLabel(?string $label): ?self
    {
        foreach (static::all() as $m) {
            if ($m->label() === trim((string) $label)) return $m;
        }
        return null;
    }

    public function view(): array
    {
        return [
            'pk' => $this->id, 'name' => $this->name, 'dosage' => $this->strength ?? '—', 'category' => $this->category ?? '—',
            'stock' => (int) $this->stock, 'reorder' => (int) $this->reorder_level,
            'expiry' => $this->expiry ? $this->expiry->format('M Y') : '—',
            'price' => (float) $this->unit_price, 'status' => $this->stockStatus(),
        ];
    }

    public function lowView(): array
    {
        return [
            'pk' => $this->id, 'name' => $this->label(), 'category' => $this->category ?? '—', 'stock' => (int) $this->stock,
            'reorder' => (int) $this->reorder_level, 'deficit' => max(0, $this->reorder_level - $this->stock),
            'supplier' => $this->supplier ?? '—', 'lastOrdered' => Fmt::date($this->last_ordered),
        ];
    }
}
