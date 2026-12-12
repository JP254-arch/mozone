/* ==========================================================================
   MediCore HMS — Appointments page. Live data only: there is no mock or sample data here.
     GET  /appointments (paginated) · /appointments/stats · /appointments/calendar · /appointments/availability
     GET  /appointments/patients?q=   GET /appointments/{id}   GET /lookups (doctors, departments)
     POST /appointments   PUT /appointments/{id}   DELETE /appointments/{id}
   A doctor can only be booked when the weekly schedule, approved leave, working hours, existing bookings and the
   daily patient limit all allow it — the page greys everything else out and the server enforces the same rules.
   Helpers from js/shared.js and js/combo.js: switchTab, mcEsc, mcToast, mcRun, mcForm, fillSelect, mcModal, mcConfirm,
   mcCan, mcFirstError, initials, mcCombo, mcComboRefresh
   ========================================================================== */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = mcEsc;
  const mono = "font-family:'DM Mono',monospace;";

  const can = {
    create: () => mcCan('appointments', 'create'),
    edit: () => mcCan('appointments', 'edit'),
    del: () => mcCan('appointments', 'delete'),
  };
  const PILL = { Confirmed: 'pill-green', 'In Progress': 'pill-blue', Pending: 'pill-amber', Cancelled: 'pill-red', Completed: 'pill-gray' };
  const CHIP = { Confirmed: 'da-blue', Pending: 'da-amber', Cancelled: 'da-red', 'In Progress': 'da-green', Completed: 'da-green' };
  const STATE_LABEL = { working: 'At work', free: 'Free', booked: 'Booked', past: 'Past', off: 'Off', leave: 'On leave', oncall: 'On call', outside: 'Outside hours', full: 'Day full' };
  const STATE_TIP = {
    free: 'Available', booked: 'Already booked', past: 'This time has passed', off: 'The doctor is off this day', leave: 'The doctor is on leave',
    oncall: 'The doctor is on call and not taking routine appointments', outside: 'Outside the doctor\'s working hours', full: 'The doctor\'s daily patient limit is reached',
  };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const SIZES = { list: [10, 25, 50], avail: [9, 18, 36] };

  const pad = (n) => String(n).padStart(2, '0');
  const isoDate = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const todayIso = () => isoDate(new Date());
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const firstName = (p) => String(p || '').split(' ')[0];
  const fmtLong = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  function mondayOf(d) {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x;
  }
  const emptyRow = (cols, m) => '<tr><td colspan="' + cols + '" style="text-align:center;color:var(--muted);padding:28px 12px;">' + esc(m) + '</td></tr>';
  const emptyBox = (icon, m) => '<div class="empty-state"><i class="ti ti-' + icon + '"></i><p>' + esc(m) + '</p></div>';

  const now = new Date();
  const state = {
    stats: null, lookups: { doctors: [], departments: [] },
    list: { rows: [], total: 0, page: 1, per: 10, pages: 1 }, listSeq: 0,
    cal: { y: now.getFullYear(), m: now.getMonth(), days: {}, doctorDays: null, sel: todayIso() },
    av: { view: 'day', data: null, page: 1, size: 9, loaded: false },
    book: { editing: null, orig: null, avail: null, patient: null, seq: 0, patientSeq: 0 },
  };

  /* ---------------------------------------------------------------- pager (shared by the list and availability) */
  function pagerHtml(key, info) {
    if (!info.total) return '';
    const set = new Set([1, info.pages, info.page - 1, info.page, info.page + 1]), nums = [];
    Array.from(set).filter((n) => n >= 1 && n <= info.pages).sort((a, b) => a - b).forEach(function (n, i, arr) {
      if (i && n - arr[i - 1] > 1) nums.push('<span class="pg-gap">…</span>');
      nums.push('<button class="btn pg' + (n === info.page ? ' on' : '') + '" data-pgkey="' + key + '" data-pg="' + n + '">' + n + '</button>');
    });
    const size = key === 'list' ? state.list.per : state.av.size;
    const sizes = SIZES[key].map((n) => '<option value="' + n + '"' + (n === size ? ' selected' : '') + '>' + n + ' per page</option>').join('');
    return '<span class="pager-info">Showing ' + info.from + '–' + info.to + ' of ' + info.total + '</span><div class="pager-btns">' +
      '<button class="btn pg" data-pgkey="' + key + '" data-pg="' + (info.page - 1) + '"' + (info.page <= 1 ? ' disabled' : '') + '><i class="ti ti-chevron-left"></i></button>' + nums.join('') +
      '<button class="btn pg" data-pgkey="' + key + '" data-pg="' + (info.page + 1) + '"' + (info.page >= info.pages ? ' disabled' : '') + '><i class="ti ti-chevron-right"></i></button></div>' +
      '<select class="filter pg-size" data-sizekey="' + key + '">' + sizes + '</select>';
  }
  document.addEventListener('click', function (e) {
    const b = e.target.closest('button[data-pgkey]');
    if (!b || b.disabled) return;
    const n = parseInt(b.dataset.pg, 10);
    if (b.dataset.pgkey === 'list') { state.list.page = n; mcRun(null, loadList); }
    else { state.av.page = n; renderAvailability(); }
    const sa = $(b.dataset.pgkey === 'list' ? 'sec-list' : 'sec-availability').querySelector('.scroll-area');
    if (sa) sa.scrollTop = 0;
  });
  document.addEventListener('change', function (e) {
    const s = e.target.closest('select[data-sizekey]');
    if (!s) return;
    const n = parseInt(s.value, 10);
    if (s.dataset.sizekey === 'list') { state.list.per = n; state.list.page = 1; mcRun(null, loadList); }
    else { state.av.size = n; state.av.page = 1; renderAvailability(); }
  });

  /* ---------------------------------------------------------------- lookups + filters */
  async function loadLookups() {
    state.lookups = await api.get('/lookups');
    const L = state.lookups;
    ['calDept', 'listDept', 'avDept', 'bkDept'].forEach((id) => fillSelect('#' + id, L.departments, { value: 'id', label: 'name', placeholder: 'All departments' }));
    ['calDoctor', 'listDoctor'].forEach((id) => fillSelect('#' + id, L.doctors, { value: 'id', label: 'label', placeholder: 'All doctors' }));
    fillBookDoctors();
  }
  function fillBookDoctors() {
    const dept = $('bkDept').value;
    const list = state.lookups.doctors.filter((d) => !dept || String(d.department_id) === String(dept));
    fillSelect('#bkDoctor', list, { value: 'id', label: 'label', placeholder: 'Select doctor' });
  }

  /* ---------------------------------------------------------------- stats (pinned) */
  async function loadStats() { state.stats = await api.get('/appointments/stats'); renderStats(); }
  function renderStats() {
    const s = state.stats, set = (id, v) => { $(id).textContent = v; };
    set('stTotal', s.total);
    set('stTotalSub', s.upcoming + ' upcoming · ' + s.completed + ' completed · ' + s.cancelled + ' cancelled');
    set('stToday', s.today);
    set('stTodaySub', s.today_done + ' done · ' + s.today_remaining + ' remaining · ' + s.doctors_today + ' of ' + s.doctors_total + ' doctors at work' +
      (s.today_cancelled ? ' · ' + s.today_cancelled + ' cancelled' : ''));
    set('stConfirmed', s.today_confirmed);
    set('stConfirmedSub', s.today ? Math.round(s.today_confirmed / s.today * 100) + '% of today' : 'nothing booked today');
    set('stPending', s.pending);
    set('stPendingSub', s.today_pending + ' today · awaiting confirmation');
  }

  /* ---------------------------------------------------------------- appointment actions (shared by calendar, list and details) */
  function actionBtns(a) {
    const b = (act, icon, title, cls) => '<button class="btn ' + (cls || '') + '" data-aact="' + act + '" data-id="' + esc(a.pk) + '" title="' + title + '" style="padding:4px 8px;font-size:11px"><i class="ti ti-' + icon + '"></i></button>';
    let h = b('view', 'eye', 'View details');
    if (can.edit()) {
      if (a.status === 'Pending') h += b('confirm', 'check', 'Confirm', 'success');
      if (a.status === 'Confirmed') h += b('start', 'player-play', 'Start the visit');
      if (a.status === 'In Progress') h += b('complete', 'checks', 'Mark completed', 'success');
      if (a.status === 'Pending' || a.status === 'Confirmed') h += b('edit', 'edit', 'Reschedule or edit');
      if (a.status !== 'Completed' && a.status !== 'Cancelled') h += b('cancel', 'x', 'Cancel the appointment', 'danger');
      if (a.status === 'Cancelled') h += b('reopen', 'refresh', 'Reopen (re-checks the doctor\'s schedule)');
    }
    if (can.del()) h += b('delete', 'trash', 'Delete', 'danger');
    return h;
  }

  async function getAppt(pk) {
    try { return await api.get('/appointments/' + pk); } catch (e) { mcToast(mcFirstError(e), 'err'); return null; }
  }

  async function onApptAct(e) {
    const b = e.target.closest('button[data-aact]');
    if (!b) return;
    const pk = b.dataset.id;
    switch (b.dataset.aact) {
      case 'view': return viewAppt(pk);
      case 'edit': return startEdit(pk);
      case 'confirm': return setStatus(pk, 'Confirmed', 'confirmed');
      case 'start': return setStatus(pk, 'In Progress', 'started');
      case 'complete': return setStatus(pk, 'Completed', 'completed');
      case 'reopen': return setStatus(pk, 'Pending', 'reopened');
      case 'cancel': return cancelModal(pk);
      case 'delete': return deleteAppt(pk);
    }
  }

  async function setStatus(pk, status, word) {
    await mcRun(null, async function () {
      const r = await api.put('/appointments/' + pk, { status: status });
      mcToast('Appointment ' + r.id + ' ' + word + '.');
      await refreshAll();
    });
  }

  async function cancelModal(pk) {
    const a = await getAppt(pk);
    if (!a) return;
    mcModal({
      title: 'Cancel appointment ' + a.id, danger: true, submit: 'Cancel appointment',
      subtitle: a.patient + ' · ' + a.doctor + ' · ' + a.datetime,
      fields: [{ name: 'cancel_reason', label: 'Reason (optional)', type: 'textarea', rows: 3, value: '' }],
      onSubmit: async function (v) {
        await api.put('/appointments/' + pk, { status: 'Cancelled', cancel_reason: v.cancel_reason || null });
        mcToast('Appointment ' + a.id + ' cancelled. The time slot is free again.');
        await refreshAll();
      },
    });
  }

  async function deleteAppt(pk) {
    const a = await getAppt(pk);
    if (!a) return;
    if (!(await mcConfirm('Delete appointment ' + a.id + ' (' + a.patient + ', ' + a.datetime + ')? This cannot be undone.', { title: 'Delete appointment', confirm: 'Delete' }))) return;
    await mcRun(null, async function () {
      await api.del('/appointments/' + pk);
      mcToast('Appointment ' + a.id + ' deleted.');
      await refreshAll();
    });
  }

  async function viewAppt(pk) {
    const a = await getAppt(pk);
    if (!a) return;
    const rows = [
      ['Patient', a.patient + (a.patId ? ' · ' + a.patId : '')], ['Phone', a.patient_phone], ['Doctor', a.doctor_full || a.doctor], ['Department', a.dept],
      ['When', fmtLong(a.date) + ' · ' + a.time + ' (' + a.duration_minutes + ' min)'], ['Type', a.type], ['Status', a.status], ['Priority', a.priority],
      ['Referral', a.referral], ['Room', a.room], ['Reason', a.reason], ['Notes', a.notes], ['Cancelled because', a.cancel_reason],
    ];
    const m = mcModal({
      title: a.id, subtitle: a.status, cancel: 'Close', fields: [],
      intro: '<div class="info-list">' + rows.map((r) => '<span class="k">' + esc(r[0]) + '</span><span>' + esc(r[1] || '—') + '</span>').join('') + '</div>' +
        '<div style="display:flex;gap:6px;margin-top:14px;flex-wrap:wrap">' + actionBtns(a) + '</div>',
    });
    m.el.addEventListener('click', function (e) {
      const b = e.target.closest('button[data-aact]');
      if (!b) return;
      m.close();
      onApptAct(e);
    });
  }

  async function refreshAll() {
    await Promise.all([loadStats(), loadList(), loadCalendar(), state.av.loaded ? loadAvailability() : Promise.resolve()]);
  }

  /* ---------------------------------------------------------------- calendar */
  async function loadCalendar() {
    const c = state.cal;
    const r = await api.get('/appointments/calendar', { year: c.y, month: c.m + 1, department_id: $('calDept').value, doctor_id: $('calDoctor').value });
    c.days = r.days || {};
    c.doctorDays = r.doctor_days || null;
    renderCalendar();
    renderDayPanel();
  }
  window.reloadCalendar = function () { mcRun(null, loadCalendar); };

  function renderCalendar() {
    const c = state.cal, today = todayIso();
    $('calTitle').textContent = MONTHS[c.m] + ' ' + c.y;
    const first = new Date(c.y, c.m, 1).getDay(), dim = new Date(c.y, c.m + 1, 0).getDate(), prevDim = new Date(c.y, c.m, 0).getDate();
    let html = '';
    for (let i = 0; i < first; i++) html += '<div class="cal-day other"><div class="day-num">' + (prevDim - first + 1 + i) + '</div></div>';
    for (let d = 1; d <= dim; d++) {
      const key = c.y + '-' + pad(c.m + 1) + '-' + pad(d), items = c.days[key] || [], dd = c.doctorDays && c.doctorDays[key];
      const off = dd && dd.status !== 'working';
      const chips = items.slice(0, 3).map((a) => '<div class="day-appt ' + (CHIP[a.status] || 'da-blue') + '" title="' + esc(a.time + ' ' + a.patient + ' — ' + a.doctor + ' (' + a.status + ')') + '">' +
        esc(a.time) + ' ' + esc(firstName(a.patient)) + '</div>').join('');
      const note = dd ? (off ? '<div class="day-off">' + esc(STATE_LABEL[dd.status] || dd.status) + '</div>' : (dd.free ? '<div class="day-free">' + dd.free + ' free</div>' : '<div class="day-off">Full</div>')) : '';
      html += '<div class="cal-day' + (key === today ? ' today' : '') + (key === c.sel ? ' sel' : '') + (off ? ' unavailable' : '') + '" data-date="' + key + '">' +
        '<div class="day-num">' + d + '</div>' + chips + (items.length > 3 ? '<div class="day-more">+' + (items.length - 3) + ' more</div>' : '') + note + '</div>';
    }
    const rem = (7 - ((first + dim) % 7)) % 7;
    for (let i = 1; i <= rem; i++) html += '<div class="cal-day other"><div class="day-num">' + i + '</div></div>';
    $('calGrid').innerHTML = html;
  }
  $('calGrid').addEventListener('click', function (e) {
    const cell = e.target.closest('.cal-day[data-date]');
    if (!cell) return;
    state.cal.sel = cell.dataset.date;
    renderCalendar();
    renderDayPanel();
  });

  window.changeMonth = function (dir) {
    const c = state.cal;
    c.m += dir;
    if (c.m > 11) { c.m = 0; c.y++; }
    if (c.m < 0) { c.m = 11; c.y--; }
    const today = new Date();
    c.sel = (today.getFullYear() === c.y && today.getMonth() === c.m) ? todayIso() : c.y + '-' + pad(c.m + 1) + '-01';
    mcRun(null, loadCalendar);
  };
  window.calToday = function () {
    const t = new Date();
    state.cal.y = t.getFullYear();
    state.cal.m = t.getMonth();
    state.cal.sel = todayIso();
    mcRun(null, loadCalendar);
  };

  function renderDayPanel() {
    const c = state.cal, items = c.days[c.sel] || [], dd = c.doctorDays && c.doctorDays[c.sel];
    const docId = $('calDoctor').value, docName = docId ? (state.lookups.doctors.find((d) => String(d.id) === String(docId)) || {}).short : null;
    let info = '';
    if (dd) {
      info = dd.status === 'working'
        ? '<div class="panel-note ok">' + esc(docName || 'The doctor') + ' works ' + esc(dd.label) + ' · ' + plural(dd.free, 'free slot') + '</div>'
        : '<div class="panel-note off">' + esc(docName || 'The doctor') + ': ' + esc(STATE_LABEL[dd.status] || dd.status) + ' — cannot be booked this day</div>';
    }
    const bookable = can.create() && c.sel >= todayIso();
    $('dayPanel').innerHTML = '<h4><i class="ti ti-calendar-event" style="color:var(--accent)"></i>' + esc(fmtLong(c.sel)) + '</h4>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;margin:-6px 0 10px"><span style="font-size:12px;color:var(--muted)">' + plural(items.length, 'appointment') + '</span>' +
      (bookable ? '<button class="btn primary" style="padding:4px 10px;font-size:11px" onclick="bookOnDay()"><i class="ti ti-plus"></i> Book</button>' : '') + '</div>' + info +
      (items.length ? items.map((a) => '<div class="appt-card"><div class="appt-time">' + esc(a.time) + '</div><div style="display:flex;align-items:center;justify-content:space-between;gap:8px">' +
        '<div><div class="appt-name">' + esc(a.patient) + '</div><div class="appt-dept">' + esc(a.doctor) + ' · ' + esc(a.dept || '—') + '</div></div>' +
        '<span class="pill ' + (PILL[a.status] || 'pill-gray') + '">' + esc(a.status) + '</span></div>' +
        '<div style="display:flex;gap:4px;margin-top:8px;flex-wrap:wrap">' + actionBtns(a) + '</div></div>').join('')
        : '<div class="hint-empty">No appointments on this day.</div>');
  }
  $('dayPanel').addEventListener('click', onApptAct);
  window.bookOnDay = function () { startBook({ date: state.cal.sel, doctorId: $('calDoctor').value || undefined }); };

  /* ---------------------------------------------------------------- list (paginated on the server) */
  async function loadList() {
    const seq = ++state.listSeq, L = state.list;
    const r = await api.get('/appointments', {
      page: L.page, per_page: L.per, q: $('listSearch').value.trim(), status: $('listStatus').value, range: $('listRange').value,
      department_id: $('listDept').value, doctor_id: $('listDoctor').value, date: $('listDate').value,
    });
    if (seq !== state.listSeq) return;
    state.list = Object.assign(L, { rows: r.rows, total: r.total, page: r.page, pages: r.pages });
    renderList();
  }

  function renderList() {
    const L = state.list;
    $('apptTable').innerHTML = L.rows.length ? L.rows.map((a) => '<tr><td style="' + mono + 'font-size:11px;color:var(--muted)">' + esc(a.id) + '</td>' +
      '<td><div style="display:flex;align-items:center;gap:8px"><div class="av" style="background:' + a.bg + ';color:' + a.tc + '">' + esc(initials(a.patient)) + '</div>' + esc(a.patient) + '</div></td>' +
      '<td>' + esc(a.doctor) + '</td><td>' + esc(a.dept) + '</td><td style="' + mono + 'font-size:12px">' + esc(a.datetime) + '</td>' +
      '<td style="font-size:11px;color:var(--muted)">' + esc(a.type) + '</td><td><span class="pill ' + (PILL[a.status] || 'pill-gray') + '">' + esc(a.status) + '</span></td>' +
      '<td><div style="display:flex;gap:4px;flex-wrap:wrap">' + actionBtns(a) + '</div></td></tr>').join('')
      : emptyRow(8, 'No appointments match your filters.');
    const from = L.total ? (L.page - 1) * L.per + 1 : 0;
    $('pagerList').innerHTML = pagerHtml('list', { total: L.total, page: L.page, pages: L.pages, from: from, to: Math.min(L.total, L.page * L.per) });
  }
  $('apptTable').addEventListener('click', onApptAct);

  let listTimer;
  window.filterList = function (immediate) {
    state.list.page = 1;
    clearTimeout(listTimer);
    if (immediate) mcRun(null, loadList); else listTimer = setTimeout(function () { mcRun(null, loadList); }, 300);
  };

  /* ---------------------------------------------------------------- booking form: patient live search */
  function initPicker() {
    const inp = $('ppInput'), list = $('ppList');
    let timer;
    const search = async function () {
      const seq = ++state.book.patientSeq;
      try {
        const rows = await api.get('/appointments/patients', { q: inp.value.trim() });
        if (seq !== state.book.patientSeq) return;
        list._rows = rows;
        list.innerHTML = rows.length ? rows.map((p) => '<div class="pp-item" data-id="' + esc(p.id) + '"><b>' + esc(p.name) + '</b><span>' + esc(p.code) + (p.phone ? ' · ' + esc(p.phone) : '') + '</span></div>').join('')
          : '<div class="pp-empty">No patients found</div>';
        list.hidden = false;
      } catch (e) { mcToast(mcFirstError(e), 'err'); }
    };
    inp.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(search, 250); });
    inp.addEventListener('focus', search);
    inp.addEventListener('blur', function () { setTimeout(function () { list.hidden = true; }, 150); });
    list.addEventListener('mousedown', function (e) {
      const it = e.target.closest('.pp-item');
      if (!it) return;
      e.preventDefault();
      const p = (list._rows || []).find((x) => x.id === it.dataset.id);
      if (p) choosePatient(p);
    });
  }
  function choosePatient(p) {
    state.book.patient = p;
    $('ppValue').value = p.id;
    $('ppList').hidden = true;
    $('ppInput').style.display = 'none';
    const c = $('ppChosen');
    c.hidden = false;
    c.innerHTML = '<div><b>' + esc(p.name) + '</b><span>' + esc(p.code) + (p.phone ? ' · ' + esc(p.phone) : '') + '</span></div><button type="button" class="btn" onclick="changePatient()">Change</button>';
  }
  function clearPatient() {
    state.book.patient = null;
    $('ppValue').value = '';
    $('ppChosen').hidden = true;
    $('ppChosen').innerHTML = '';
    $('ppInput').style.display = '';
    $('ppInput').value = '';
  }
  window.changePatient = function () { clearPatient(); $('ppInput').focus(); };

  /* ---------------------------------------------------------------- booking form: doctor, date strip, slots */
  const hint = (m) => '<div class="slot-hint">' + esc(m) + '</div>';

  function resetBook() {
    state.book = { editing: null, orig: null, avail: null, patient: null, seq: state.book.seq + 1, patientSeq: state.book.patientSeq };
    mcForm.clearErrors($('bookForm'));
    mcForm.reset('#bookForm');
    clearPatient();
    $('bkDept').value = '';
    fillBookDoctors();
    document.querySelector('#bookForm [name="duration_minutes"]').value = '30';
    $('bkDate').min = todayIso();
    $('bkDate').value = '';
    $('bkTime').value = '';
    $('stripWrap').hidden = true;
    $('dayStrip').innerHTML = '';
    $('slotBanner').textContent = '';
    $('slotBanner').className = 'slot-banner';
    $('slotGrid').innerHTML = hint('Choose a doctor and a date to see the free times.');
    $('bookTabLabel').textContent = 'Book appointment';
    $('bookSubmitLabel').textContent = 'Book appointment';
    ['bkDept', 'bkDoctor'].forEach((id) => mcComboRefresh($(id)));
  }

  window.startBook = async function (opts) {
    opts = opts || {};
    if (!can.create()) return mcToast('Your role cannot book appointments.', 'warn');
    resetBook();
    switchTab('book');
    if (opts.doctorId) {
      const doc = state.lookups.doctors.find((d) => String(d.id) === String(opts.doctorId));
      if (doc && doc.department_id) { $('bkDept').value = doc.department_id; mcComboRefresh($('bkDept')); fillBookDoctors(); }
      $('bkDoctor').value = opts.doctorId;
      mcComboRefresh($('bkDoctor'));
    }
    if (opts.date) $('bkDate').value = opts.date;
    if (opts.doctorId) {
      await loadBookAvail(opts.date || '');
      if (opts.time) { $('bkTime').value = opts.time; renderSlots(); }
    }
  };

  window.cancelBook = function () { resetBook(); switchTab('list'); };

  async function startEdit(pk) {
    if (!can.edit()) return;
    const a = await getAppt(pk);
    if (!a) return;
    resetBook();
    state.book.editing = pk;
    state.book.orig = a;
    switchTab('book');
    $('bookTabLabel').textContent = 'Edit appointment';
    $('bookSubmitLabel').textContent = 'Save changes';
    choosePatient({ id: a.patient_id, name: a.patient, code: a.patId, phone: a.patient_phone });
    $('bkDept').value = a.department_id || '';
    fillBookDoctors();
    $('bkDoctor').value = a.doctor_id;
    ['bkDept', 'bkDoctor'].forEach((id) => mcComboRefresh($(id)));
    const set = (n, v) => { const el = document.querySelector('#bookForm [name="' + n + '"]'); if (el) el.value = v === null || v === undefined ? '' : v; };
    set('type', a.type); set('duration_minutes', a.duration_minutes); set('priority', a.priority); set('referral', a.referral);
    set('room', a.room); set('reason', a.reason); set('notes', a.notes);
    if (a.status === 'Pending' || a.status === 'Confirmed') set('status', a.status);
    $('bkDate').removeAttribute('min');
    $('bkDate').value = a.date;
    $('bkTime').value = a.time;
    await loadBookAvail(a.date);
  }

  /** The doctor's next 14 days, straight from the weekly schedule, leave and bookings. */
  async function loadBookAvail(start) {
    const doc = $('bkDoctor').value;
    if (!doc) { state.book.avail = null; renderStrip(); renderSlots(); return; }
    start = start || $('bkDate').value || todayIso();
    if (start < todayIso() && !state.book.editing) start = todayIso();
    const seq = ++state.book.seq;
    try {
      const r = await api.get('/appointments/availability', { doctor_id: doc, date: start, days: 14, except: state.book.editing || '' });
      if (seq !== state.book.seq) return;
      const d = r.doctors[0];
      state.book.avail = { start: start, days: d ? d.days : [], doctor: d || null };
      if (!$('bkDate').value) {
        const first = state.book.avail.days.find((x) => x.free > 0);
        if (first) $('bkDate').value = first.date;
      }
      renderStrip();
      renderSlots();
    } catch (e) { mcToast(mcFirstError(e), 'err'); }
  }

  function renderStrip() {
    const av = state.book.avail, wrap = $('stripWrap');
    if (!av || !av.days.length) { wrap.hidden = true; return; }
    wrap.hidden = false;
    const chosen = $('bkDate').value;
    $('dayStrip').innerHTML = av.days.map(function (d) {
      const dt = new Date(d.date + 'T00:00:00');
      let sub, cls;
      if (d.status !== 'working') { sub = STATE_LABEL[d.status] || d.status; cls = 'off'; }
      else if (d.free > 0) { sub = d.free + ' free'; cls = 'ok'; }
      else { sub = d.booked ? 'Full' : 'No slots'; cls = 'off'; }
      return '<button type="button" class="ds ' + cls + (d.date === chosen ? ' sel' : '') + '" data-date="' + d.date + '"' + (cls === 'off' ? ' disabled' : '') +
        ' title="' + esc(d.note || (d.free + ' free of ' + d.slots.length + ' slots')) + '"><b>' + DAYN[dt.getDay()] + ' ' + dt.getDate() + '</b><span>' + esc(sub) + '</span></button>';
    }).join('');
  }
  $('dayStrip').addEventListener('click', function (e) {
    const b = e.target.closest('.ds');
    if (!b || b.disabled) return;
    $('bkDate').value = b.dataset.date;
    $('bkTime').value = '';
    renderStrip();
    renderSlots();
  });
  window.shiftStrip = function (dir) {
    const av = state.book.avail;
    if (!av) return;
    const d = new Date(av.start + 'T00:00:00');
    d.setDate(d.getDate() + dir * 7);
    let s = isoDate(d);
    if (s < todayIso() && !state.book.editing) s = todayIso();
    loadBookAvail(s);
  };

  function renderSlots() {
    const av = state.book.avail, date = $('bkDate').value, grid = $('slotGrid'), banner = $('slotBanner');
    banner.textContent = '';
    banner.className = 'slot-banner';
    if (!$('bkDoctor').value) { grid.innerHTML = hint('Choose a doctor first.'); return; }
    if (!av || !av.doctor) { grid.innerHTML = hint('This doctor cannot be booked for appointments.'); return; }
    if (!date) { grid.innerHTML = hint('Pick a date.'); return; }
    const day = av.days.find((x) => x.date === date);
    if (!day) { grid.innerHTML = hint('Loading…'); return; }

    const name = av.doctor.short;
    if (day.status === 'working') {
      banner.textContent = name + ' works ' + day.label + ' on ' + fmtLong(date) + ' · ' + plural(day.free, 'free slot') +
        (day.max ? ' · limit ' + day.max + ' patients a day' : '') + (day.pending_leave ? ' · a leave request for this day is pending' : '');
      banner.className = 'slot-banner ok';
    } else {
      banner.textContent = name + ' cannot be booked on ' + fmtLong(date) + ': ' + (day.note || STATE_LABEL[day.status]);
      banner.className = 'slot-banner warn';
    }
    if (!av.doctor.has_slots) { grid.innerHTML = hint('No appointment slots are set up for this doctor.'); return; }
    const chosen = $('bkTime').value;
    grid.innerHTML = day.slots.map((s) => '<button type="button" class="slot ' + (s.state === 'free' ? 'free' : 'off') + (s.t === chosen && s.state === 'free' ? ' sel' : '') + '" data-t="' + s.t + '"' +
      (s.state === 'free' ? '' : ' disabled') + ' title="' + esc(STATE_TIP[s.state] || s.state) + '">' + s.t + '</button>').join('');
  }
  $('slotGrid').addEventListener('click', function (e) {
    const b = e.target.closest('.slot.free');
    if (!b) return;
    $('bkTime').value = b.dataset.t;
    renderSlots();
  });

  /* form listeners */
  $('bkDept').addEventListener('change', function () {
    const keep = $('bkDoctor').value;
    fillBookDoctors();
    if (keep && Array.prototype.some.call($('bkDoctor').options, (o) => o.value === keep)) $('bkDoctor').value = keep;
    mcComboRefresh($('bkDoctor'));
    if ($('bkDoctor').value !== keep) { $('bkTime').value = ''; loadBookAvail(); }
  });
  $('bkDoctor').addEventListener('change', function () {
    const doc = state.lookups.doctors.find((d) => String(d.id) === $('bkDoctor').value);
    if (doc && doc.department_id && !$('bkDept').value) { $('bkDept').value = doc.department_id; mcComboRefresh($('bkDept')); }
    $('bkTime').value = '';
    state.book.avail = null;
    loadBookAvail();
  });
  $('bkDate').addEventListener('change', function () {
    $('bkTime').value = '';
    const av = state.book.avail, v = $('bkDate').value;
    if (!$('bkDoctor').value) { renderSlots(); return; }
    if (!av || !av.days.some((x) => x.date === v)) loadBookAvail(v); else { renderStrip(); renderSlots(); }
  });

  window.submitBook = async function (btn) {
    const root = $('bookForm');
    mcForm.clearErrors(root);
    const d = mcForm.collect(root), errs = {};
    if (!d.patient_id) errs.patient_id = ['Search for and choose a patient.'];
    if (!d.doctor_id) errs.doctor_id = ['Choose a doctor.'];
    if (!d.date) errs.date = ['Pick a date.'];
    if (!d.time) errs.time = ['Choose one of the free time slots.'];
    if (Object.keys(errs).length) { mcForm.showErrors(root, errs); return mcToast('Complete the highlighted fields.', 'err'); }

    const editing = state.book.editing, orig = state.book.orig, dur = parseInt(d.duration_minutes || '30', 10);
    let body;
    if (!editing) {
      body = {
        patient_id: d.patient_id, doctor_id: d.doctor_id, department_id: d.department_id || null, date: d.date, time: d.time, duration_minutes: dur,
        type: d.type, status: d.status, priority: d.priority, referral: d.referral || null, room: d.room || null, reason: d.reason || null, notes: d.notes || null,
      };
    } else {   // only send the scheduling fields that really changed, so the schedule is only re-checked when it has to be
      body = { type: d.type, priority: d.priority, referral: d.referral || null, room: d.room || null, reason: d.reason || null, notes: d.notes || null, department_id: d.department_id || null };
      if (d.patient_id !== orig.patient_id) body.patient_id = d.patient_id;
      if (d.doctor_id !== orig.doctor_id) body.doctor_id = d.doctor_id;
      if (d.date !== orig.date) body.date = d.date;
      if (d.time !== orig.time) body.time = d.time;
      if (dur !== orig.duration_minutes) body.duration_minutes = dur;
      if ((orig.status === 'Pending' || orig.status === 'Confirmed') && d.status !== orig.status) body.status = d.status;
    }
    await mcRun(btn, async function () {
      let r;
      try { r = editing ? await api.put('/appointments/' + editing, body) : await api.post('/appointments', body); }
      catch (e) { if (e && e.errors) mcForm.showErrors(root, e.errors); await loadBookAvail(); throw e; }
      mcToast('Appointment ' + r.id + (editing ? ' updated.' : ' booked for ' + r.patient + ' on ' + r.datetime + '.'));
      resetBook();
      await refreshAll();
      switchTab('list');
    });
  };

  /* ---------------------------------------------------------------- doctor availability (day / week) */
  async function loadAvailability() {
    const v = state.av.view;
    let start = $('avDate').value || todayIso();
    if (v === 'week') start = isoDate(mondayOf(new Date(start + 'T00:00:00')));
    state.av.data = await api.get('/appointments/availability', { date: start, days: v === 'week' ? 7 : 1, department_id: $('avDept').value });
    state.av.loaded = true;
    renderAvailability(true);
  }
  window.openAvailability = async function () {
    switchTab('availability');
    if (!state.av.loaded) await mcRun(null, loadAvailability);
  };
  window.loadAvailabilityNow = function () { state.av.page = 1; mcRun(null, loadAvailability); };
  window.setAvView = function (v) {
    state.av.view = v;
    $('avDayBtn').classList.toggle('on', v === 'day');
    $('avWeekBtn').classList.toggle('on', v === 'week');
    loadAvailabilityNow();
  };
  window.shiftAv = function (dir) {
    const d = new Date(($('avDate').value || todayIso()) + 'T00:00:00');
    d.setDate(d.getDate() + dir * (state.av.view === 'week' ? 7 : 1));
    $('avDate').value = isoDate(d);
    loadAvailabilityNow();
  };
  window.avToday = function () { $('avDate').value = todayIso(); loadAvailabilityNow(); };

  function renderAvailability(reset) {
    const r = state.av.data;
    if (!r) return;
    if (reset) state.av.page = 1;
    const week = state.av.view === 'week', q = $('avSearch').value.trim().toLowerCase();
    let docs = r.doctors.filter((d) => !q || (d.name + ' ' + d.dept).toLowerCase().indexOf(q) !== -1);
    const works = (d) => d.days.some((x) => x.status === 'working');
    const atWork = docs.filter(works).length, total = docs.length;
    if ($('avOnlyWork').checked) docs = docs.filter(works);
    docs.sort((a, b) => (works(b) - works(a)) || a.name.localeCompare(b.name));

    $('avLegend').innerHTML = '<strong>' + atWork + ' of ' + plural(total, 'doctor') + ' at work ' + (week ? 'this week (' + fmtLong(r.from) + ' – ' + fmtLong(r.to) + ')' : 'on ' + fmtLong(r.from)) + '</strong>' +
      '<span class="av-key"><i class="lg free"></i>Free <i class="lg off"></i>Not available (off, leave, on call, booked, past)</span>';

    const size = state.av.size, pages = Math.max(1, Math.ceil(docs.length / size));
    if (state.av.page > pages) state.av.page = pages;
    const start = (state.av.page - 1) * size, items = docs.slice(start, start + size);
    $('pagerAvail').innerHTML = pagerHtml('avail', { total: docs.length, page: state.av.page, pages: pages, from: docs.length ? start + 1 : 0, to: Math.min(docs.length, start + size) });

    if (!items.length) { $('avBody').innerHTML = emptyBox('stethoscope', total ? 'No doctor is at work in this period. Untick "Only doctors at work" to see everyone.' : 'No doctors match.'); return; }
    $('avBody').innerHTML = week ? weekTable(r, items) : dayCards(items);
  }
  window.renderAvailability = renderAvailability;

  function dayCards(items) {
    return '<div class="doc-grid">' + items.map(function (d) {
      const day = d.days[0], working = day.status === 'working';
      const pill = working ? (day.free > 0 ? '<span class="pill pill-green">At work · ' + esc(day.label) + '</span>' : '<span class="pill pill-red">Fully booked</span>')
        : '<span class="pill ' + (day.status === 'leave' ? 'pill-red' : day.status === 'oncall' ? 'pill-amber' : 'pill-gray') + '">' + esc(STATE_LABEL[day.status] || day.status) + '</span>';
      const slots = !d.has_slots ? '<div class="slot-hint">No appointment slots are set up.</div>'
        : !working ? '<div class="slot-hint">' + esc(day.note || 'Not available') + '</div>'
          : '<div class="slots">' + day.slots.map((s) => '<button type="button" class="slot ' + (s.state === 'free' ? 'free' : 'off') + '" data-doc="' + esc(d.pk) + '" data-date="' + day.date + '" data-t="' + s.t + '"' +
            (s.state === 'free' && can.create() ? '' : ' disabled') + ' title="' + esc(STATE_TIP[s.state] || s.state) + '">' + s.t + '</button>').join('') + '</div>';
      return '<div class="doc-card' + (working ? '' : ' unavailable') + '"><div class="doc-header"><div class="doc-av" style="background:var(--accent-lt);color:var(--accent)">' + esc(initials(d.name)) + '</div>' +
        '<div><div class="doc-name">' + esc(d.short) + '</div><div class="doc-dept">' + esc(d.dept) + ' · ' + esc(d.profession) + '</div></div><span style="margin-left:auto">' + pill + '</span></div>' +
        (working ? '<div class="doc-meta">' + plural(day.booked, 'booking') + (day.max ? ' of ' + day.max : '') + ' · ' + day.free + ' free' + (day.pending_leave ? ' · leave pending' : '') + '</div>' : '') + slots + '</div>';
    }).join('') + '</div>';
  }

  function weekTable(r, items) {
    return '<div class="tbl-wrap"><table class="av-week"><thead><tr><th>Doctor</th>' + r.days.map((d) => '<th class="' + (d.today ? 'today' : '') + '">' + esc(d.label) + '</th>').join('') + '</tr></thead><tbody>' +
      items.map((d) => '<tr><td><strong>' + esc(d.short) + '</strong><div class="sub-line">' + esc(d.dept) + '</div></td>' + d.days.map(function (day) {
        if (day.status !== 'working') return '<td class="avc off" title="' + esc(day.note || '') + '">' + esc(STATE_LABEL[day.status] || day.status) + '</td>';
        const ok = day.free > 0 && can.create();
        return '<td class="avc ' + (day.free > 0 ? 'ok' : 'full') + '"' + (ok ? ' data-doc="' + esc(d.pk) + '" data-date="' + day.date + '"' : '') + '>' + esc(day.label) +
          '<div class="sub-line">' + (day.free > 0 ? day.free + ' free' : 'Full') + (day.pending_leave ? ' · leave pending' : '') + '</div></td>';
      }).join('') + '</tr>').join('') + '</tbody></table></div>';
  }

  $('avBody').addEventListener('click', function (e) {
    const t = e.target.closest('[data-doc]');
    if (!t || t.disabled) return;
    startBook({ doctorId: t.dataset.doc, date: t.dataset.date, time: t.dataset.t });
  });

  /* ---------------------------------------------------------------- boot */
  async function init() {
    $('apptTable').innerHTML = emptyRow(8, 'Loading appointments…');
    $('calGrid').innerHTML = '';
    $('avDate').value = todayIso();
    ['calDoctor', 'listDoctor', 'bkDept', 'bkDoctor'].forEach((id) => mcCombo($(id)));
    initPicker();
    resetBook();
    try {
      await loadLookups();
      await Promise.all([loadStats(), loadList(), loadCalendar()]);
    } catch (e) {
      $('apptTable').innerHTML = emptyRow(8, mcFirstError(e));
      throw e;
    }
    if (!can.create()) { $('topBookBtn').style.display = 'none'; $('tab-book').style.display = 'none'; }
    // keep the pinned numbers current without a reload
    setInterval(function () {
      if (document.hidden || document.querySelector('.mc-modal-bg')) return;
      loadStats().catch(function () { /* try again next time */ });
    }, 120000);
  }
  mcRun(null, init);
})();