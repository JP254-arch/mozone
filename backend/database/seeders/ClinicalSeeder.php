<?php

namespace Database\Seeders;

use App\Models\{Admission, Appointment, Bed, Doctor, DoctorSchedule, Patient, User, Ward};
use Illuminate\Database\Seeder;

class ClinicalSeeder extends Seeder
{
    public function run(): void
    {
        $this->doctors();
        $this->patients();
        $this->appointments();
        $this->wards();
    }

    private function doctors(): void
    {
        $slots = collect(Demo::data('doctorSlots'))->keyBy('name');
        $sched = collect(Demo::data('scheduleData'))->keyBy('name');
        $map = ['sg-avail' => 'avail', 'sg-off' => 'off', 'sg-oncall' => 'oncall', 'sg-leave' => 'leave'];

        foreach (Demo::data('staff') as $s) {
            $doc = Doctor::updateOrCreate(['code' => $s['id']], [
                'name' => $s['name'], 'role' => $s['role'], 'department_id' => Demo::dept($s['dept'])?->id,
                'shift' => $s['shift'], 'phone' => $s['phone'], 'status' => $s['status'], 'rating' => $s['rating'],
                'experience_years' => (int) $s['exp'],
                'email' => strtolower(preg_replace('/[^a-z]/i', '', explode(' ', trim($s['name']))[count(explode(' ', trim($s['name']))) - 1])) . '@medicorehms.nl',
            ]);
            $short = $doc->short();
            if (isset($slots[$short])) $doc->update(['slots' => $slots[$short]['slots']]);
            if (isset($sched[$short])) {
                foreach ($sched[$short]['days'] as $i => $cls) {
                    DoctorSchedule::updateOrCreate(['doctor_id' => $doc->id, 'weekday' => $i], [
                        'type' => $map[$cls] ?? 'off', 'label' => $sched[$short]['labels'][$i],
                    ]);
                }
            }
            if ($u = User::where('name', $short)->first()) $doc->update(['user_id' => $u->id]);
        }
    }

    private function patients(): void
    {
        foreach (Demo::data('patients') as $p) {
            $parts = preg_split('/\s+/', $p['name'], 2);
            Patient::updateOrCreate(['code' => $p['id']], [
                'first_name' => $parts[0], 'last_name' => $parts[1] ?? '', 'gender' => $p['gender'],
                'dob' => today()->subYears($p['age'])->subDays(40), 'department_id' => Demo::dept($p['dept'])?->id,
                'doctor_id' => Demo::doctor($p['doctor'])?->id, 'status' => $p['status'],
                'registered_on' => Demo::dt($p['date'])->toDateString(),
                'phone' => '+31 6 ' . (1000 + crc32($p['name']) % 8999) . ' ' . (1000 + crc32(strrev($p['name'])) % 8999),
                'visit_type' => $p['status'] === 'Outpatient' ? 'Outpatient' : 'Inpatient (Admission)',
            ]);
        }
    }

    private function appointments(): void
    {
        foreach (Demo::data('appointments') as $a) {
            $dept = Demo::dept($a['dept']);
            Appointment::updateOrCreate(['code' => $a['id']], [
                'patient_id' => Demo::patient($a['patient'], $a['patId'])->id,
                'doctor_id' => Demo::doctor($a['doctor'])?->id, 'department_id' => $dept?->id,
                'scheduled_at' => Demo::dt($a['datetime']), 'type' => $a['type'], 'status' => $a['status'],
            ]);
        }
    }

    private function wards(): void
    {
        foreach (Demo::data('wards') as $w) {
            $ward = Ward::updateOrCreate(['code' => $w['id']], [
                'name' => $w['name'], 'department_id' => Demo::dept($w['dept'])?->id,
                'nurse_in_charge' => $w['nurse'], 'color' => $w['color'],
            ]);
            for ($i = 1; $i <= $w['total']; $i++) {
                $status = 'available';
                if ($i <= $w['occupied']) $status = 'occupied';
                elseif ($i <= $w['occupied'] + $w['reserved']) $status = 'reserved';
                elseif ($i > $w['total'] - $w['maint']) $status = 'maintenance';
                Bed::updateOrCreate(['ward_id' => $ward->id, 'number' => $i], ['status' => $status]);
            }
        }

        foreach (Demo::data('admissions') as $a) {
            $patient = Demo::patient($a['patient'], $a['id']);
            $ward = Ward::where('name', $a['ward'])->first();
            $bed = $ward ? Bed::where('ward_id', $ward->id)->where('number', (int) preg_replace('/\D/', '', $a['bed']))->first() : null;
            Admission::updateOrCreate(['patient_id' => $patient->id, 'admitted_at' => Demo::dt($a['date'])->setTime(8, 30)], [
                'ward_id' => $ward?->id, 'bed_id' => $bed?->id, 'doctor_id' => Demo::doctor($a['doctor'])?->id,
                'admission_type' => $a['status'] === 'Critical' ? 'Emergency admission' : 'Planned admission', 'status' => $a['status'],
            ]);
        }
    }
}
