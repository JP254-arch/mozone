<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AuditLog extends Model
{
    public $timestamps = false;
    protected $guarded = [];
    protected $casts = ['created_at' => 'datetime'];

    /** Record an action. $level is one of: red | green | accent | amber | muted */
    public static function record(string $action, string $level = 'accent', $user = null): void
    {
        $user = $user ?: request()->user();
        static::create([
            'user_id' => $user?->id, 'actor' => $user?->name ?? 'System', 'action' => $action,
            'level' => $level, 'ip' => request()->ip(), 'created_at' => now(),
        ]);
    }

    public function view(): array
    {
        $colors = ['red' => 'var(--red)', 'green' => 'var(--green)', 'amber' => 'var(--amber)',
                   'accent' => 'var(--accent)', 'muted' => 'var(--muted)'];
        return [
            'color' => $colors[$this->level] ?? 'var(--accent)',
            'time' => $this->created_at->format('d M · H:i'),
            'text' => $this->action, 'user' => $this->actor,
        ];
    }
}
