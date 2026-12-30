<?php

namespace App\Models;

use App\Helpers\Fmt;

use MongoDB\Laravel\Eloquent\Model;

/**
 * A report that is kept in the Reports module. Two kinds:
 *   snapshot — the numbers of one analytics section, calculated by the server on the day it was saved ("data")
 *   written  — a report a member of staff writes (shift handover, clinical, incident, daily summary ...)
 * Status flow: Draft → Submitted → Reviewed (reviewed by an administrator, the reports officer or the department head).
 * A reviewed report is locked for its author.
 */
class Report extends Model
{
    protected $guarded = [];
    protected $casts = ['period_from' => 'date', 'period_to' => 'date', 'data' => 'array', 'reviewed_at' => 'datetime'];

    public const CATEGORIES = ['Daily summary', 'Shift handover', 'Clinical', 'Incident', 'Equipment & maintenance', 'Staffing', 'Finance', 'Other'];
    public const STATUSES = ['Draft', 'Submitted', 'Reviewed'];

    public function view(array $flags = [], bool $withData = false): array
    {
        $dept = $this->department_id ? Department::find($this->department_id) : null;
        $out = [
            'pk' => $this->id,
            'id' => $this->code,
            'kind' => $this->kind,
            'title' => $this->title,
            'section' => $this->section,
            'category' => $this->category,
            'period_key' => $this->period_key,
            'period_label' => $this->period_label,
            'period_from' => $this->period_from?->toDateString(),
            'period_to' => $this->period_to?->toDateString(),
            'department_id' => $this->department_id ? (string) $this->department_id : null,
            'department' => $dept?->name,
            'summary' => $this->summary,
            'body' => $this->body,
            'status' => $this->status,
            'author' => $this->author_name,
            'author_role' => $this->author_role,
            'author_id' => (string) $this->author_id,
            'review_note' => $this->review_note,
            'reviewed_by' => $this->reviewed_by,
            'reviewed_at' => $this->reviewed_at?->toIso8601String(),
            'reviewed' => $this->reviewed_at ? Fmt::date($this->reviewed_at) : null,
            'created' => $this->created_at?->toIso8601String(),
            'created_label' => $this->created_at ? $this->created_at->format('d M Y · H:i') : '—',
            'updated_label' => $this->updated_at ? $this->updated_at->format('d M Y · H:i') : '—',
            'has_data' => !empty($this->data),
        ] + $flags;
        if ($withData)
            $out['data'] = $this->data;
        return $out;
    }
}
