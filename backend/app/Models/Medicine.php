<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

class Medicine extends Model
{
    protected $guarded = [];
    protected $casts = [
        'stock' => 'integer', 'reorder_level' => 'integer', 'max_stock' => 'integer',
        'unit_price' => 'float', 'purchase_price' => 'float',
        'expiry' => 'date', 'manufactured_on' => 'date', 'last_ordered' => 'date',
    ];

    /** "Paracetamol 500mg" — name plus strength. Prescriptions and the dispense log store this text. */
    public function label(): string
    {
        return trim($this->name . ' ' . $this->strength);
    }

    public static function findByLabel(?string $label): ?self
    {
        if (!$label) return null;
        $label = trim($label);
        return static::get()->first(fn ($m) => $m->label() === $label);
    }

    /** Out of Stock (nothing left), Low Stock (below the reorder level) or In Stock. */
    public function stockStatus(): string
    {
        $stock = (int) $this->stock;
        return $stock <= 0 ? 'Out of Stock' : ($stock < (int) $this->reorder_level ? 'Low Stock' : 'In Stock');
    }

    public function view(): array
    {
        $stock = (int) $this->stock;
        $days = $this->expiry ? (int) round(today()->diffInDays($this->expiry->copy()->startOfDay(), false)) : null;
        // expiry only matters while there is stock to expire
        $state = ($stock > 0 && $days !== null) ? ($days < 0 ? 'expired' : ($days <= 30 ? 'soon' : 'ok')) : null;

        return [
            'pk' => $this->id, 'name' => $this->name, 'label' => $this->label(), 'generic_name' => $this->generic_name,
            'category' => $this->category, 'dosage' => $this->strength, 'dosage_form' => $this->dosage_form,
            'manufacturer' => $this->manufacturer,
            'stock' => $stock, 'reorder' => (int) $this->reorder_level, 'max_stock' => $this->max_stock,
            'price' => (float) $this->unit_price, 'purchase_price' => $this->purchase_price,
            'stock_value' => round($stock * (float) $this->unit_price, 2),
            'batch_number' => $this->batch_number, 'manufactured_on' => $this->manufactured_on?->toDateString(),
            'expiry' => $this->expiry?->format('M Y') ?? '—', 'expiry_date' => $this->expiry?->toDateString(),
            'days_to_expiry' => $days, 'expiry_state' => $state,
            'storage' => $this->storage, 'supplier' => $this->supplier, 'supplier_contact' => $this->supplier_contact,
            'notes' => $this->notes, 'last_ordered' => $this->last_ordered?->format('d M Y'),
            'status' => $this->stockStatus(),
        ];
    }

    /** Row for the low-stock list: how far below the reorder level, and a suggested order quantity. */
    public function lowView(): array
    {
        $stock = (int) $this->stock;
        $reorder = (int) $this->reorder_level;
        $target = $this->max_stock ? (int) $this->max_stock : $reorder * 2;
        return [
            'pk' => $this->id, 'name' => $this->label(), 'category' => $this->category,
            'stock' => $stock, 'reorder' => $reorder, 'deficit' => max(0, $reorder - $stock),
            'suggested' => max(1, $target - $stock), 'status' => $this->stockStatus(),
            'supplier' => $this->supplier ?: '—', 'supplier_contact' => $this->supplier_contact,
            'lastOrdered' => $this->last_ordered?->format('d M Y') ?? '—',
        ];
    }
}
