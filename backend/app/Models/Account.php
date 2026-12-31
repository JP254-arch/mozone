<?php

namespace App\Helpers;

use App\Models\{Role, Setting, User};

/**
 * Everything that belongs to ONE signed-in account (stored in the settings collection under "user.<id>.*"):
 *   preferences (theme, language, notifications ...), profile extras, profile picture.
 * Also the single place that decides who may see or change what in Settings (access()).
 */
class Account
{
    public const DEFAULTS = [
        'theme' => 'light', 'accent' => 'blue', 'auto_theme' => false, 'density' => 'comfortable', 'animations' => true, 'sticky_headers' => true,
        'font_size' => 14, 'reduce_motion' => false, 'screen_reader' => false, 'focus_rings' => true, 'color_blind' => false,
        'language' => 'en', 'timezone' => 'Africa/Nairobi', 'date_format' => 'DD MMM YYYY', 'time_format' => '24h', 'week_start' => 'monday', 'number_format' => 'en-KE',
        'session_timeout' => 30,
        'notify' => [
            'capacity' => true, 'critical_lab' => true, 'low_stock' => true, 'new_appointment' => true, 'cancellations' => false, 'daily_summary' => true,
            'overdue_invoices' => true, 'leave_requests' => true, 'account_requests' => true, 'report_reviews' => true,
        ],
        'channels' => ['in_app' => true, 'email' => false, 'desktop' => false],
    ];

    private static function key(User $u, string $what): string { return 'user.' . $u->id . '.' . $what; }

    public static function prefs(User $u): array
    {
        $saved = Setting::get(self::key($u, 'prefs'), []);
        return array_replace_recursive(self::DEFAULTS, is_array($saved) ? $saved : []);
    }

    public static function savePrefs(User $u, array $partial): array
    {
        $merged = array_replace_recursive(self::prefs($u), $partial);
        Setting::put(self::key($u, 'prefs'), $merged);
        return $merged;
    }

    public static function resetPrefs(User $u): array
    {
        Setting::forget(self::key($u, 'prefs'));
        return self::DEFAULTS;
    }

    public static function avatar(User $u): ?string { return Setting::get(self::key($u, 'avatar')); }

    public static function setAvatar(User $u, ?string $dataUrl): void
    {
        $dataUrl ? Setting::put(self::key($u, 'avatar'), $dataUrl) : Setting::forget(self::key($u, 'avatar'));
    }

    public static function extra(User $u): array
    {
        $saved = Setting::get(self::key($u, 'profile'), []);
        return array_merge(['job_title' => null, 'registration_number' => null, 'dob' => null, 'bio' => null], is_array($saved) ? $saved : []);
    }

    public static function setExtra(User $u, array $extra): void { Setting::put(self::key($u, 'profile'), $extra); }

    public static function role(User $u): ?Role { return $u->role_id ? Role::find($u->role_id) : null; }

    /** Super Admin, or any role with "admin" in its name. */
    public static function isAdmin(User $u): bool
    {
        $r = self::role($u);
        return $r && str_contains(strtolower($r->name . ' ' . $r->slug), 'admin');
    }

    /** Hospital name and logo: what administrators saved in Settings, otherwise the value from config. */
    public static function hospital(): array
    {
        return ['name' => Setting::get('hospital.name') ?: config('hms.hospital_name'), 'logo' => Setting::get('hospital.logo')];
    }

    /**
     * What this person may do in Settings. The server checks these again on every request; the page only uses them to hide or lock things.
     *   Account and Appearance      everyone, their own account only
     *   Hospital profile            view: Settings "view" · edit: administrators only
     *   Departments                 view / create / edit / delete follow the role's Settings level
     *   Roles & permissions         view: Settings "view" · change: Settings "manage"
     *   System users                Settings "manage"
     *   System (integrations, backup, audit log, advanced, danger zone)    administrators only
     */
    public static function access(User $u): array
    {
        $admin = self::isAdmin($u);
        $can = fn (string $cap) => $admin || $u->hasCapability('settings', $cap);
        $view = $can('view');
        $manage = $can('manage');
        return [
            'admin' => $admin,
            'hospital' => ['view' => $view, 'edit' => $admin],
            'departments' => ['view' => $view, 'create' => $can('create'), 'edit' => $can('edit'), 'delete' => $can('delete')],
            'roles' => ['view' => $view, 'create' => $manage, 'edit' => $manage, 'delete' => $manage],
            'users' => ['view' => $manage, 'create' => $manage, 'edit' => $manage, 'delete' => $manage],
            'system' => $admin,
            'modules' => collect(config('hms.modules'))->filter(fn ($m) => $admin || $u->hasCapability($m, 'view'))->values()->all(),
        ];
    }

    /** "Chrome on Windows" from a browser's user-agent text. */
    public static function device(?string $ua): string
    {
        $ua = (string) $ua;
        if ($ua === '') return 'Unknown device';
        $browser = str_contains($ua, 'Edg/') ? 'Edge' : (str_contains($ua, 'OPR/') ? 'Opera' : (str_contains($ua, 'Firefox') ? 'Firefox' : (str_contains($ua, 'Chrome') ? 'Chrome' : (str_contains($ua, 'Safari') ? 'Safari' : 'Browser'))));
        $os = str_contains($ua, 'Android') ? 'Android' : (preg_match('/iPhone|iPad/', $ua) ? 'iOS' : (str_contains($ua, 'Windows') ? 'Windows' : (str_contains($ua, 'Mac OS') ? 'macOS' : (str_contains($ua, 'Linux') ? 'Linux' : 'unknown system'))));
        return "$browser on $os";
    }
}
