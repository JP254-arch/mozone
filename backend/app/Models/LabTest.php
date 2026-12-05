<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class LabTest extends Model
{
    protected $guarded = [];
    protected $casts = ['price' => 'float'];

    public function view(): array
    {
        return [
            'pk' => $this->id, 'name' => $this->name, 'cat' => $this->category, 'sample' => $this->sample ?? '—',
            'tat' => $this->turnaround ?? '—', 'ref' => $this->reference_range ?? '—', 'price' => (float) $this->price,
        ];
    }
}
