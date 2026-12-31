<?php

namespace App\Http\Controllers\Api;

use App\Helpers\Account;
use App\Models\AuditLog;
use App\Models\Doctor;
use App\Models\UserNotification;
use App\Services\NotificationEngine;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

/**
 * "My account": every signed-in person, and only their OWN data. Nothing here takes a user id from the request.
 */
class AccountController extends ApiController
{
    private function bundle(Request $request): array
    {
        $u = $request->user()->fresh()->load('role', 'department');
        $staff = Doctor::where('user_id', (string) $u->id)->first();

        return [
            'profile' => [
                'name' => $u->name, 'email' => $u->email, 'phone' => $u->phone, 'role' => Account::role($u)?->name, 'department' => $u->department?->name,
                'status' => $u->status, 'last_login' => $u->last_login_at ? Carbon::parse($u->last_login_at)->format('d M Y · H:i') : null,
                'member_since' => $u->created_at?->format('d M Y'),
            ] + Account::extra($u),
            'staff' => $staff ? ['name' => $staff->name, 'code' => $staff->code, 'profession' => $staff->profession] : null,
            'avatar' => Account::avatar($u), 'prefs' => Account::prefs($u), 'access' => Account::access($u), 'hospital' => Account::hospital(),
            'email_ready' => ! in_array(config('mail.default'), ['log', 'array'], true),
        ];
    }

    public function show(Request $request)
    {
        return $this->bundle($request);
    }

    public function updateProfile(Request $request)
    {
        $u = $request->user();
        $d = $request->validate([
            'name' => 'required|string|min:3|max:120', 'email' => 'required|email|max:120|unique:users,email,'.$u->id, 'phone' => 'nullable|string|max:40',
            'job_title' => 'nullable|string|max:80', 'registration_number' => 'nullable|string|max:60', 'dob' => 'nullable|date|before:today', 'bio' => 'nullable|string|max:600',
            'current_password' => 'nullable|string',
        ]);
        if (strtolower($d['email']) !== strtolower((string) $u->email)) {   // changing the sign-in address needs the password
            if (empty($d['current_password']) || ! Hash::check($d['current_password'], $u->password)) {
                throw ValidationException::withMessages(['current_password' => 'Enter your current password to change your email address.']);
            }
        }
        $u->update(['name' => $d['name'], 'email' => $d['email'], 'phone' => $d['phone'] ?? null]);
        Account::setExtra($u, array_intersect_key($d, array_flip(['job_title', 'registration_number', 'dob', 'bio'])));
        AuditLog::record('Updated own profile', 'accent');

        return $this->bundle($request);
    }

    /** { image: "data:image/jpeg;base64,..." } — the browser shrinks the picture first; the server checks it really is a small image. */
    public function setAvatar(Request $request)
    {
        $img = (string) $request->validate(['image' => 'required|string'])['image'];
        if (! preg_match('#^data:image/(jpeg|png|webp);base64,#', $img)) {
            throw ValidationException::withMessages(['image' => 'Choose a JPG, PNG or WebP picture.']);
        }
        $raw = base64_decode(substr($img, strpos($img, ',') + 1), true);
        if ($raw === false || strlen($raw) > 300000 || @getimagesizefromstring($raw) === false) {
            throw ValidationException::withMessages(['image' => 'That picture could not be used. Try a smaller one.']);
        }
        Account::setAvatar($request->user(), $img);
        AuditLog::record('Changed own profile picture', 'accent');

        return $this->bundle($request);
    }

    public function removeAvatar(Request $request)
    {
        Account::setAvatar($request->user(), null);

        return $this->bundle($request);
    }

    private function prefRules(): array
    {
        $r = [
            'prefs' => 'required|array', 'prefs.theme' => 'sometimes|in:light,dark,high-contrast', 'prefs.accent' => 'sometimes|in:blue,teal,purple,rose,amber,green',
            'prefs.auto_theme' => 'sometimes|boolean', 'prefs.density' => 'sometimes|in:comfortable,compact,spacious', 'prefs.animations' => 'sometimes|boolean',
            'prefs.sticky_headers' => 'sometimes|boolean', 'prefs.font_size' => 'sometimes|integer|between:12,20', 'prefs.reduce_motion' => 'sometimes|boolean',
            'prefs.screen_reader' => 'sometimes|boolean', 'prefs.focus_rings' => 'sometimes|boolean', 'prefs.color_blind' => 'sometimes|boolean',
            'prefs.language' => 'sometimes|in:en,sw,fr,de,es,nl,ar', 'prefs.timezone' => 'sometimes|timezone',
            'prefs.date_format' => 'sometimes|in:DD MMM YYYY,DD/MM/YYYY,MM/DD/YYYY,YYYY-MM-DD', 'prefs.time_format' => 'sometimes|in:24h,12h',
            'prefs.week_start' => 'sometimes|in:monday,sunday,saturday', 'prefs.number_format' => 'sometimes|in:en-KE,en-US,de-DE',
            'prefs.session_timeout' => 'sometimes|integer|in:0,5,15,30,60,120', 'prefs.notify' => 'sometimes|array', 'prefs.channels' => 'sometimes|array',
        ];
        foreach (array_keys(Account::DEFAULTS['notify']) as $k) {
            $r["prefs.notify.$k"] = 'sometimes|boolean';
        }
        foreach (array_keys(Account::DEFAULTS['channels']) as $k) {
            $r["prefs.channels.$k"] = 'sometimes|boolean';
        }

        return $r;
    }

    public function savePrefs(Request $request)
    {
        $d = $request->validate($this->prefRules());

        return ['prefs' => Account::savePrefs($request->user(), $d['prefs'])];
    }

    public function resetPrefs(Request $request)
    {
        return ['prefs' => Account::resetPrefs($request->user())];
    }

    // ---------- where I am signed in ----------

    public function sessions(Request $request)
    {
        $current = $request->attributes->get('api_token');

        return $request->user()->tokens()->get()
            ->filter(fn ($t) => ! $t->expires_at || Carbon::parse($t->expires_at)->isFuture())
            ->sortByDesc(fn ($t) => $t->created_at)->values()
            ->map(fn ($t) => [
                'id' => (string) $t->id, 'current' => $current && (string) $current->id === (string) $t->id, 'device' => Account::device($t->agent ?? null),
                'ip' => $t->ip ?? null, 'signed_in' => $t->created_at?->format('d M Y · H:i'), 'expires' => $t->expires_at ? Carbon::parse($t->expires_at)->format('d M Y') : null,
            ]);
    }

    public function revokeSession(Request $request, string $id)
    {
        $current = $request->attributes->get('api_token');
        if ($current && (string) $current->id === $id) {
            return $this->fail('That is this device. Use Sign out instead.', 422);
        }
        $t = $request->user()->tokens()->get()->first(fn ($x) => (string) $x->id === $id);
        if (! $t) {
            return $this->fail('Session not found.', 404);
        }
        $t->delete();

        return $this->deleted();
    }

    /** Sends one test notification to myself (pop-up, bell and — if switched on — email). */
    public function testNotification(Request $request)
    {
        $u = $request->user();
        $n = UserNotification::create([
            'user_id' => (string) $u->id, 'key' => 'test:'.now()->timestamp.':'.$u->id, 'type' => 'test', 'title' => 'Test notification',
            'body' => 'If you can read this, notifications are working for '.$u->name.'.', 'level' => 'info', 'link' => 'settings.html',
        ]);
        $emailed = false;
        $emailNote = null;
        if (Account::prefs($u)['channels']['email'] ?? false) {
            if (in_array(config('mail.default'), ['log', 'array'], true)) {
                $emailNote = 'Email is not set up on the server yet, so no email was sent (an administrator can set it up under System → Integrations).';
            } else {
                NotificationEngine::email($u, collect([$n]));
                $emailed = true;
            }
        }

        return ['sent' => true, 'emailed' => $emailed, 'email_note' => $emailNote];
    }
}
