<?php

namespace App\Helpers;

use App\Models\{Appointment, Doctor, LeaveRequest, Profession};
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * One place that decides whether a doctor can be booked, used by the availability screens and by the booking rules.
 *
 * For every doctor and date it combines:
 *   - the recurring weekly schedule (on duty / on call / off / leave, with the working hours),
 *   - approved leave (pending leave is only flagged),
 *   - the appointments already booked (a visit blocks every 30-minute slot it overlaps),
 *   - the doctor's "max patients per day",
 *   - the clock (slots in the past).
 *
 * Slot states: free · booked · past · off · leave · oncall · outside (outside the working hours) · full (day limit reached)
 */
class Availability
{
    public const SLOT_MINUTES = 30;

    /** Active staff whose profession can be chosen as a doctor, with the relations needed here. */
    public static function clinicians(): Collection
    {
        $treat = Profession::treatMap();
        return Doctor::with(['department', 'schedules'])->orderBy('name')->get()
            ->filter(fn ($d) => $d->isActive() && ($treat[$d->profession ?: Doctor::guessProfession($d)] ?? false))->values();
    }

    /** Working window [from, to] in hours: read from a label such as "08–17", otherwise from the shift. */
    public static function hours(Doctor $d, ?string $label): array
    {
        if ($label && preg_match('/(\d{1,2})(?::\d{2})?\s*[–—-]\s*(\d{1,2})/u', $label, $m)) {
            return [(int) $m[1], ((int) $m[2]) ?: 24];
        }
        return match ($d->shift) {
            'Morning' => [7, 15], 'Afternoon' => [15, 23], 'Night' => [23, 7], default => [0, 24],
        };
    }

    private static function inside(float $hour, array $w): bool
    {
        [$from, $to] = $w;
        return $from < $to ? ($hour >= $from && $hour < $to) : ($hour >= $from || $hour < $to);
    }

    private static function overlaps(Collection $booked, Carbon $start, int $minutes): bool
    {
        $end = $start->copy()->addMinutes($minutes);
        return $booked->contains(function ($a) use ($start, $end) {
            $s = $a->scheduled_at;
            $e = $s->copy()->addMinutes((int) ($a->duration_minutes ?: self::SLOT_MINUTES));
            return $s->lt($end) && $e->gt($start);
        });
    }

    /**
     * Availability of several doctors over a date range.
     * Returns [doctorId => [ 'YYYY-MM-DD' => day ]] where a day is
     * { date, status: working|off|leave|oncall, label, note, pending_leave, booked, max, free, window, slots:[{t,state}] }.
     * $except = id of an appointment to ignore (the one being edited).
     */
    public static function build(Collection $doctors, Carbon $from, Carbon $to, ?string $except = null): array
    {
        $from = $from->copy()->startOfDay();
        $to = $to->copy()->endOfDay();

        $leaves = LeaveRequest::whereIn('status', ['Approved', 'Pending'])->get()
            ->filter(fn ($l) => $l->start_date && $l->end_date && $l->start_date->copy()->startOfDay()->lte($to) && $l->end_date->copy()->endOfDay()->gte($from))
            ->groupBy(fn ($l) => (string) $l->doctor_id);

        $appts = Appointment::whereBetween('scheduled_at', [$from, $to])->where('status', '!=', 'Cancelled')->get()
            ->reject(fn ($a) => $except && (string) $a->id === (string) $except)
            ->groupBy(fn ($a) => (string) $a->doctor_id);

        $now = now();
        $out = [];
        foreach ($doctors as $d) {
            $id = (string) $d->id;
            $mine = $appts->get($id, collect())->groupBy(fn ($a) => $a->scheduled_at->toDateString());
            $myLeaves = $leaves->get($id, collect());
            for ($date = $from->copy(); $date->lte($to); $date->addDay()) {
                $key = $date->toDateString();
                $out[$id][$key] = self::day($d, $date->copy(), $mine->get($key, collect()), $myLeaves, $now);
            }
        }
        return $out;
    }

    private static function day(Doctor $d, Carbon $date, Collection $booked, Collection $leaves, Carbon $now): array
    {
        $wd = $date->dayOfWeekIso - 1;   // 0 = Monday … 6 = Sunday, the same as DoctorSchedule.weekday
        $tpl = $d->schedules->first(fn ($s) => (int) $s->weekday === $wd);
        $type = $tpl->type ?? 'off';
        $label = $tpl->label ?? 'Off';
        $cover = $leaves->first(fn ($l) => $l->start_date->copy()->startOfDay()->lte($date) && $l->end_date->copy()->endOfDay()->gte($date));

        $status = 'working';
        $note = null;
        if ($cover && $cover->status === 'Approved') { $status = 'leave'; $note = 'On approved leave'; }
        elseif ($type === 'leave') { $status = 'leave'; $note = 'Marked as leave in the weekly schedule'; }
        elseif ($type === 'off') { $status = 'off'; $note = 'Not working this day'; }
        elseif ($type === 'oncall') { $status = 'oncall'; $note = 'On call — not taking routine appointments'; }

        $window = self::hours($d, $label);
        $max = $d->max_patients ? (int) $d->max_patients : null;
        $count = $booked->count();

        $slots = [];
        $free = 0;
        foreach (($d->slots ?? []) as $t) {
            [$h, $m] = array_map('intval', explode(':', $t));
            $start = $date->copy()->setTime($h, $m);
            if ($status !== 'working') $state = $status;
            elseif (!self::inside($h + $m / 60, $window)) $state = 'outside';
            elseif (self::overlaps($booked, $start, self::SLOT_MINUTES)) $state = 'booked';
            elseif ($start->lte($now)) $state = 'past';
            elseif ($max && $count >= $max) $state = 'full';
            else { $state = 'free'; $free++; }
            $slots[] = ['t' => $t, 'state' => $state];
        }

        return [
            'date' => $date->toDateString(), 'status' => $status, 'label' => $label, 'note' => $note,
            'pending_leave' => (bool) ($cover && $cover->status === 'Pending'),
            'booked' => $count, 'max' => $max, 'free' => $free, 'window' => $window, 'slots' => $slots,
        ];
    }

    /**
     * Can this doctor be booked at this moment for this long? Returns null when yes, otherwise a message saying why not.
     * $except = id of the appointment being rescheduled.
     */
    public static function check(Doctor $d, Carbon $when, int $minutes, ?string $except = null): ?string
    {
        $d->loadMissing('schedules');
        $name = $d->short();
        if (!$d->isActive()) return "{$name} is not active.";
        if (!(Profession::treatMap()[$d->profession ?: Doctor::guessProfession($d)] ?? false)) return "{$name} cannot be booked for appointments.";

        $day = self::build(collect([$d]), $when, $when, $except)[(string) $d->id][$when->toDateString()];
        $weekday = $when->format('l');
        switch ($day['status']) {
            case 'leave': return "{$name} is on leave on {$weekday} {$when->format('j M')}.";
            case 'off': return "{$name} is off on {$weekday}.";
            case 'oncall': return "{$name} is on call on {$weekday} and is not taking routine appointments.";
        }

        $time = $when->format('H:i');
        $slot = collect($day['slots'])->firstWhere('t', $time);
        if (!$slot) {
            return empty($d->slots) ? "No appointment slots are set up for {$name}." : "{$time} is not one of {$name}'s appointment slots.";
        }
        switch ($slot['state']) {
            case 'outside': return "{$name} works {$day['label']} that day; {$time} is outside those hours.";
            case 'past': return 'That time has already passed.';
            case 'booked': return "{$name} already has an appointment at {$time}.";
            case 'full': return "{$name} has reached the maximum of {$day['max']} patients for that day.";
        }

        // the whole visit has to fit, not only its first slot
        [$from, $to] = $day['window'];
        $endHour = $when->hour + $when->minute / 60 + $minutes / 60;
        if ($from < $to && $endHour > $to) return "A {$minutes}-minute visit at {$time} would run past the end of {$name}'s working hours.";

        $booked = Appointment::where('doctor_id', $d->id)->whereBetween('scheduled_at', [$when->copy()->startOfDay(), $when->copy()->endOfDay()])
            ->where('status', '!=', 'Cancelled')->get()->reject(fn ($a) => $except && (string) $a->id === (string) $except);
        if (self::overlaps($booked, $when, $minutes)) return "That visit would overlap another appointment of {$name}.";

        return null;
    }
}
