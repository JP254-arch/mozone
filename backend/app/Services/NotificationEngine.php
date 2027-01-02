<?php

namespace App\Services;

use App\Helpers\Account;
use App\Models\Appointment;
use App\Models\Department;
use App\Models\Doctor;
use App\Models\Invoice;
use App\Models\LabOrder;
use App\Models\LabResult;
use App\Models\LeaveRequest;
use App\Models\Medicine;
use App\Models\Report;
use App\Models\User;
use App\Models\UserNotification;
use App\Models\Ward;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Mail;

/**
 * Looks at the live data and, for ONE person, creates the notifications they should have but do not have yet.
 * It only considers what that person's role can see and what they switched on in Settings → Notifications.
 * Each event has a unique key, so it is announced once per person however often this runs.
 *
 *   sync($user)    called when the person's browser asks for notifications (about once a minute)
 *   syncAll()      called by:  php artisan hms:notify   (schedule it, so emails go out even when nobody is signed in)
 */
class NotificationEngine
{
    public static function sync(User $u): Collection
    {
        $p = Account::prefs($u);
        $n = $p['notify'];
        $admin = Account::isAdmin($u);
        $can = fn (string $m) => $admin || $u->hasCapability($m, 'view');
        $staff = Doctor::where('user_id', (string) $u->id)->first();
        $new = collect();

        $add = function (string $key, string $type, string $title, string $body, string $level = 'info', ?string $link = null) use ($u, &$new) {
            if (UserNotification::where('user_id', (string) $u->id)->where('key', $key)->exists()) {
                return;
            }
            $new->push(UserNotification::create([
                'user_id' => (string) $u->id, 'key' => $key, 'type' => $type, 'title' => $title, 'body' => $body, 'level' => $level, 'link' => $link,
            ]));
        };

        $run = function (callable $fn) {
            try {
                $fn();
            } catch (\Throwable $e) {
                report($e);
            }
        };

        // a ward 90% full or more
        if ($n['capacity'] && $can('wards')) {
            $run(function () use ($add) {
                $census = Ward::census();
                foreach (Ward::get() as $w) {
                    $c = $census['wards'][(string) $w->id] ?? null;
                    if (! $c || ! $c['total']) {
                        continue;
                    }
                    $pct = (int) round($c['occupied'] / $c['total'] * 100);
                    if ($pct >= 90) {
                        $add("capacity:{$w->id}:".today()->toDateString(), 'capacity', "{$w->name} is at {$pct}% capacity", "{$c['occupied']} of {$c['total']} beds are occupied.", $pct >= 100 ? 'err' : 'warn', 'wards.html');
                    }
                }
            });
        }

        // critical lab results from the last 24 hours
        if ($n['critical_lab'] && $can('laboratory')) {
            $run(function () use ($add) {
                foreach (LabResult::where('critical', true)->where('created_at', '>=', now()->subDay())->limit(20)->get() as $r) {
                    $o = LabOrder::with(['patient', 'test'])->find($r->lab_order_id);
                    $add("critlab:{$r->id}", 'critical_lab', 'Critical lab result', ($o?->patient?->name ?? 'A patient').' — '.($o?->test?->name ?? 'test'), 'err', 'laboratory.html');
                }
            });
        }

        // medicines below their reorder level
        if ($n['low_stock'] && $can('pharmacy')) {
            $run(function () use ($add) {
                foreach (Medicine::get()->filter(fn ($m) => (int) $m->stock < (int) $m->reorder_level)->take(15) as $m) {
                    $out = (int) $m->stock <= 0;
                    $add("stock:{$m->id}:".($out ? 'out' : 'low'), 'low_stock', $m->label().($out ? ' is out of stock' : ' is running low'), (int) $m->stock.' left (reorder at '.(int) $m->reorder_level.').', $out ? 'err' : 'warn', 'pharmacy.html');
                }
            });
        }

        // new appointments (a doctor sees their own; reception and administrators see all)
        if ($n['new_appointment'] && $can('appointments')) {
            $run(function () use ($add, $staff, $admin) {
                $q = Appointment::with(['patient', 'doctor'])->where('created_at', '>=', now()->subDay())->whereIn('status', ['Pending', 'Confirmed']);
                if ($staff && ! $admin) {
                    $q->where('doctor_id', (string) $staff->id);
                }
                foreach ($q->limit(10)->get() as $a) {
                    $add("appt:{$a->id}", 'new_appointment', 'New appointment '.$a->code, ($a->patient?->name ?? 'Patient').' with '.($a->doctor?->short() ?? 'a doctor').' · '.$a->scheduled_at->format('D d M, H:i'), 'info', 'appointments.html');
                }
            });
        }

        if ($n['cancellations'] && $can('appointments')) {
            $run(function () use ($add, $staff, $admin) {
                $q = Appointment::with(['patient', 'doctor'])->where('status', 'Cancelled')->where('updated_at', '>=', now()->subDay());
                if ($staff && ! $admin) {
                    $q->where('doctor_id', (string) $staff->id);
                }
                foreach ($q->limit(10)->get() as $a) {
                    $add("apptcancel:{$a->id}", 'cancellations', 'Appointment cancelled '.$a->code, ($a->patient?->name ?? 'Patient').' · '.$a->scheduled_at->format('D d M, H:i'), 'warn', 'appointments.html');
                }
            });
        }

        // today's schedule, once a day after 07:00
        if ($n['daily_summary'] && $can('appointments') && now()->hour >= 7) {
            $run(function () use ($add, $staff, $admin) {
                $q = Appointment::whereBetween('scheduled_at', [today(), now()->endOfDay()])->where('status', '!=', 'Cancelled');
                if ($staff && ! $admin) {
                    $q->where('doctor_id', (string) $staff->id);
                }
                $c = $q->count();
                if ($c > 0) {
                    $add('daily:'.today()->toDateString(), 'daily_summary', "Today: {$c} appointment".($c === 1 ? '' : 's'), ($staff && ! $admin ? 'Your schedule for ' : 'The hospital schedule for ').now()->format('l d M').'.', 'info', 'appointments.html');
                }
            });
        }

        // invoices past their due date, once a day
        if ($n['overdue_invoices'] && $can('billing')) {
            $run(function () use ($add) {
                $over = Invoice::get(['total', 'paid', 'status', 'due_on'])->filter(fn ($i) => $i->effectiveStatus() === 'Overdue');
                if ($over->isNotEmpty()) {
                    $add('overdue:'.today()->toDateString(), 'overdue_invoices', $over->count().' overdue invoice'.($over->count() === 1 ? '' : 's'), 'KSh '.number_format((float) $over->sum(fn ($i) => $i->balance()), 2).' is still owed.', 'warn', 'billing.html');
                }
            });
        }

        // leave requests waiting for this person's decision (administrators, and heads of department for their own staff)
        if ($n['leave_requests']) {
            $run(function () use ($add, $staff, $admin) {
                $depts = $staff ? Department::where('head_id', (string) $staff->id)->get()->map(fn ($d) => (string) $d->id)->all() : [];
                if (! $admin && ! $depts) {
                    return;
                }
                foreach (LeaveRequest::with('doctor')->where('status', 'Pending')->limit(20)->get() as $l) {
                    if (! $admin && ! in_array((string) $l->doctor?->department_id, $depts, true)) {
                        continue;
                    }
                    $add("leave:{$l->id}", 'leave_requests', 'Leave request from '.($l->doctor?->name ?? 'a staff member'), ($l->type ?? 'Leave').' · '.$l->start_date->format('d M').' – '.$l->end_date->format('d M'), 'info', 'doctors.html');
                }
            });
        }

        // people who signed up and are waiting for approval
        if ($n['account_requests'] && $admin) {
            $run(function () use ($add) {
                foreach (User::where('status', 'Pending')->limit(20)->get() as $x) {
                    $add("acct:{$x->id}", 'account_requests', 'New account request', "{$x->name} ({$x->email}) wants ".($x->requested_role ?: 'access').'.', 'info', 'settings.html#roles');
                }
            });
        }

        // one of my reports was reviewed
        if ($n['report_reviews'] && $can('reports')) {
            $run(function () use ($add, $u) {
                foreach (Report::where('author_id', (string) $u->id)->where('status', 'Reviewed')->where('reviewed_at', '>=', now()->subDays(3))->get() as $r) {
                    $add("report:{$r->id}:reviewed", 'report_reviews', 'Your report was reviewed', "{$r->code} {$r->title}".($r->reviewed_by ? ' — by '.$r->reviewed_by : ''), 'info', 'reports.html');
                }
            });
        }

        if ($new->isNotEmpty() && ($p['channels']['email'] ?? false) && $u->email) {
            self::email($u, $new);
        }

        return $new;
    }

    public static function syncAll(): int
    {
        $count = 0;
        User::where('status', 'Active')->get()->each(function ($u) use (&$count) {
            $count += self::sync($u)->count();
        });

        return $count;
    }

    /**
     * Called the moment someone signs up: every administrator (and Super Admin) gets a notification straight away —
     * they do not have to be signed in or polling — and an email if they switched email on.
     */
    public static function accountRequest(User $new): void
    {
        foreach (User::where('status', 'Active')->get() as $u) {
            if (! Account::isAdmin($u)) {
                continue;
            }
            $p = Account::prefs($u);
            if (! ($p['notify']['account_requests'] ?? true)) {
                continue;
            }
            $key = "acct:{$new->id}";
            if (UserNotification::where('user_id', (string) $u->id)->where('key', $key)->exists()) {
                continue;
            }
            $n = UserNotification::create([
                'user_id' => (string) $u->id, 'key' => $key, 'type' => 'account_requests', 'title' => 'New account request',
                'body' => "{$new->name} ({$new->email}) wants ".($new->requested_role ?: 'access').'.', 'level' => 'info', 'link' => 'settings.html#roles',
            ]);
            if (($p['channels']['email'] ?? false) && $u->email) {
                self::email($u, collect([$n]));
            }
        }
    }

    /** One email listing everything new. In a web request it is sent after the page has been answered. */
    public static function email(User $u, Collection $items): void
    {
        $send = function () use ($u, $items) {
            try {
                $hospital = Account::hospital()['name'];
                $lines = $items->map(fn ($n) => '- '.$n->title.($n->body ? ' — '.$n->body : ''))->implode("\n");
                Mail::raw("Hello {$u->name},\n\nYou have {$items->count()} new notification".($items->count() === 1 ? '' : 's')." in {$hospital}:\n\n{$lines}\n\nSign in to see more.\n",
                    fn ($m) => $m->to($u->email)->subject("[{$hospital}] {$items->count()} new notification".($items->count() === 1 ? '' : 's')));
                $items->each(fn ($i) => $i->update(['emailed_at' => now()]));
            } catch (\Throwable $e) {
                report($e);
            }
        };
        app()->runningInConsole() ? $send() : app()->terminating($send);
    }
}
