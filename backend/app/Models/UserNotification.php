<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

/** One notification for one person. "key" makes sure the same event is only ever announced once per person. */
class UserNotification extends Model
{
    protected $guarded = [];

    protected $casts = ['read_at' => 'datetime', 'emailed_at' => 'datetime'];

    public function view(): array
    {
        return [
            'pk' => $this->id, 'type' => $this->type, 'title' => $this->title, 'body' => $this->body, 'level' => $this->level, 'link' => $this->link,
            'read' => (bool) $this->read_at, 'created' => $this->created_at?->toIso8601String(), 'ago' => $this->created_at?->diffForHumans(),
        ];
    }
}
