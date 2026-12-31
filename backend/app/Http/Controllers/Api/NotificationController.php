<?php

namespace App\Http\Controllers\Api;

use App\Models\UserNotification;
use App\Services\NotificationEngine;
use Illuminate\Http\Request;

/** A person only ever sees their own notifications. */
class NotificationController extends ApiController
{
    /** GET /notifications?limit=30&sync=1 — refreshes first (unless sync=0), then returns the latest and the unread count. */
    public function index(Request $request)
    {
        $u = $request->user();
        $new = $request->query('sync', '1') === '0' ? collect() : NotificationEngine::sync($u);
        $limit = min(max((int) $request->query('limit', 30), 1), 100);
        $mine = fn () => UserNotification::where('user_id', (string) $u->id);
        return [
            'unread' => $mine()->whereNull('read_at')->count(), 'new' => $new->count(),
            'items' => $mine()->orderByDesc('created_at')->limit($limit)->get()->map->view()->values(),
        ];
    }

    /** POST /notifications/read  { ids: [...] }  or  { all: true } */
    public function read(Request $request)
    {
        $d = $request->validate(['ids' => 'nullable|array|max:200', 'ids.*' => 'string', 'all' => 'nullable|boolean']);
        $q = UserNotification::where('user_id', (string) $request->user()->id)->whereNull('read_at');
        if (empty($d['all'])) $q->whereIn('_id', $d['ids'] ?? []);
        $q->get()->each(fn ($n) => $n->update(['read_at' => now()]));
        return ['unread' => UserNotification::where('user_id', (string) $request->user()->id)->whereNull('read_at')->count()];
    }

    /** DELETE /notifications — remove my read notifications (or all of them with ?all=1). */
    public function clear(Request $request)
    {
        $q = UserNotification::where('user_id', (string) $request->user()->id);
        if (!$request->boolean('all')) $q->whereNotNull('read_at');
        $q->get()->each->delete();
        return $this->deleted();
    }
}
