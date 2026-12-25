/* ==========================================================================
   MediCore HMS — Pharmacy page. Live data only: there is no mock or sample data here.
     GET  /pharmacy/stats · inventory · low-stock · prescriptions · dispensing · categories
     POST/PUT/DELETE on inventory, categories and prescriptions; dispense, cancel and reverse
     GET  /lookups   patients and doctors for the prescription form
   Helpers from js/shared.js: switchTab, mcEsc, mcMoney, mcToast, mcRun, mcForm, fillSelect, mcModal, mcConfirm, mcCan, mcFirstError, initials
   ========================================================================== */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = mcEsc;
  const mono = "font-family:'DM Mono',monospace;";

  const PILL = {
    'In Stock': 'pill-green', 'Low Stock': 'pill-amber', 'Out of Stock': 'pill-red',
    Pending: 'pill-amber', Dispensed: 'pill-green', Completed: 'pill-green', Partial: 'pill-blue',
    'Partially dispensed': 'pill-blue', Cancelled: 'pill-red', Reversed: 'pill-gray',
  };
  const can = {
    create: () => mcCan('pharmacy', 'create'),
    edit: () => mcCan('pharmacy', 'edit'),
    del: () => mcCan('pharmacy', 'delete'),
    manage: () => mcCan('pharmacy', 'manage'),
  };

  const MED_FIELDS = ['name', 'generic_name', 'category', 'dosage_form', 'strength', 'manufacturer', 'stock', 'reorder_level', 'max_stock',
    'purchase_price', 'unit_price', 'batch_number', 'manufactured_on', 'expiry', 'storage', 'supplier', 'supplier_contact', 'notes'];
  const MED_REQUIRED = ['name', 'category', 'dosage_form', 'strength', 'stock', 'reorder_level', 'purchase_price', 'unit_price', 'expiry'];

  const state = {
    stats: null, meds: [], low: [], rx: [], disp: [], categories: [],
    lookups: { patients: [], doctors: [] },
    editing: null,   // pk of the medicine being edited in the form (null = adding)
  };

  /* ---------------------------------------------------------------- helpers */
  const emptyRow = (cols, m) => '<tr><td colspan="' + cols + '" style="text-align:center;color:var(--muted);padding:28px 12px;">' + esc(m) + '</td></tr>';
  const emptyBox = (icon, m) => '<div class="empty-state"><i class="ti ti-' + icon + '"></i><p>' + esc(m) + '</p></div>';
  const fmtDate = (v) => {
    if (!v) return '—';
    const d = new Date(String(v).length === 10 ? v + 'T00:00:00' : v);
    return isNaN(d) ? '—' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  const clean = (v) => { const o = {}; Object.keys(v).forEach((k) => { if (v[k] !== '') o[k] = v[k]; }); return o; };
  const nullify = (v) => { const o = {}; Object.keys(v).forEach((k) => { o[k] = v[k] === '' ? null : v[k]; }); return o; };
  const medById = (pk) => state.meds.find((m) => m.pk === pk);
  const rxById = (pk) => state.rx.find((r) => r.pk === pk);
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

  function printDoc(title, body) {
    const w = window.open('', '_blank', 'width=820,height=900');
    if (!w) return mcToast('Allow pop-ups for this site to print.', 'warn');
    w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>' +
      'body{font-family:Arial,sans-serif;padding:28px;color:#111}h1{font-size:18px;margin:0 0 4px}h2{font-size:14px;margin:18px 0 6px}' +
      'table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:6px 8px;font-size:12px;text-align:left}th{background:#f1f1f1}' +
      '.muted{color:#666;font-size:12px}p{font-size:13px;margin:4px 0}</style></head><body>' + body + '</body></html>');
    w.document.close();
    w.focus();
    setTimeout(function () { w.print(); }, 250);
  }

  /* ---------------------------------------------------------------- load everything */
  async function loadAll() {
    const r = await Promise.all([
      api.get('/pharmacy/stats'), api.get('/pharmacy/inventory'), api.get('/pharmacy/low-stock'), api.get('/pharmacy/prescriptions'),
      api.get('/pharmacy/dispensing'), api.get('/pharmacy/categories'), api.get('/lookups'),
    ]);
    state.stats = r[0]; state.meds = r[1]; state.low = r[2]; state.rx = r[3];
    state.disp = r[4]; state.categories = r[5]; state.lookups = r[6];
    renderAll();
  }

  function renderAll() {
    renderStats();
    renderBanner();
    renderFilters();
    renderInventory();
    renderRx();
    renderDisp();
    renderLow();
    renderCategories();
    renderMedFormOptions();
  }

  /* ---------------------------------------------------------------- stats + low-stock banner */
  function renderStats() {
    const s = state.stats, set = (id, v) => { $(id).textContent = v; };
    set('stTotal', s.medicines);
    set('stTotalSub', s.categories + (s.categories === 1 ? ' category' : ' categories') + ' · ' + mcMoney(s.stock_value) + ' in stock');
    set('stRx', s.rx_today);
    const d = s.rx_today - s.rx_yesterday, sub = $('stRxSub');
    sub.textContent = (d > 0 ? '↑ ' + d + ' vs yesterday' : d < 0 ? '↓ ' + (-d) + ' vs yesterday' : 'same as yesterday') +
      ' · ' + s.dispensed_units_today + ' units dispensed today';
    sub.style.color = d > 0 ? 'var(--green)' : d < 0 ? 'var(--red)' : '';
    set('stLow', s.low_stock);
    set('stLowSub', s.out_of_stock + ' out of stock');
    $('stLowSub').style.color = s.low_stock ? 'var(--red)' : '';
    set('stExpiring', s.expiring_soon);
    set('stExpiringSub', 'within 30 days' + (s.expired ? ' · ' + s.expired + ' already expired' : ''));
    set('lowCount', s.low_stock);
    set('rxPendingCount', s.rx_pending);
  }

  function renderBanner() {
    const box = $('lowBanner'), low = state.low;
    if (!low.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    const chips = low.slice(0, 4).map((m) => '<button type="button" class="low-chip" data-low="' + esc(m.pk) + '" title="View details">' +
      esc(m.name) + ' <b>' + m.stock + '/' + m.reorder + '</b></button>').join('');
    box.innerHTML = '<i class="ti ti-alert-triangle" style="font-size:18px"></i><div class="low-text">' +
      '<strong>' + (low.length === 1 ? '1 medicine is' : low.length + ' medicines are') + ' below the reorder level.</strong>' +
      '<div class="low-chips">' + chips + (low.length > 4 ? '<span class="low-more">+' + (low.length - 4) + ' more</span>' : '') + '</div></div>' +
      '<button type="button" class="btn warn" onclick="switchTab(\'lowstock\')">View all</button>';
  }
  $('lowBanner').addEventListener('click', function (e) {
    const c = e.target.closest('[data-low]');
    if (c) medDetails(c.dataset.low);
  });

  function renderFilters() {
    fillSelect('#catFilter', state.categories, { value: 'name', label: 'name', placeholder: 'All categories' });
  }

  /* ---------------------------------------------------------------- inventory */
  function expiryCell(m) {
    if (!m.expiry_date) return '—';
    const cls = m.expiry_state === 'expired' ? 'exp-expired' : m.expiry_state === 'soon' ? 'exp-soon' : '';
    const note = m.expiry_state === 'expired' ? ' (expired)' : m.expiry_state === 'soon' ? ' (' + m.days_to_expiry + 'd)' : '';
    return '<span class="' + cls + '">' + esc(m.expiry) + note + '</span>';
  }

  function renderInventory() {
    const q = $('invSearch').value.trim().toLowerCase(), cat = $('catFilter').value, st = $('stockFilter').value, ex = $('expiryFilter').value;
    const rows = state.meds.filter((m) => (!q || (m.label + ' ' + (m.generic_name || '') + ' ' + (m.category || '')).toLowerCase().indexOf(q) !== -1) &&
      (!cat || m.category === cat) && (!st || m.status === st) && (!ex || m.expiry_state === ex));
    $('invTable').innerHTML = rows.length ? rows.map(function (m) {
      const target = m.max_stock || (m.reorder * 2) || 1;
      const pct = Math.min(100, Math.round(m.stock / target * 100));
      const color = m.status === 'In Stock' ? 'var(--green)' : m.status === 'Low Stock' ? 'var(--amber)' : 'var(--red)';
      const btn = (act, icon, title, cls) => '<button class="btn ' + (cls || '') + '" data-act="' + act + '" data-id="' + esc(m.pk) + '" title="' + title + '" style="padding:4px 8px;font-size:11px"><i class="ti ti-' + icon + '"></i></button>';
      return '<tr><td><strong>' + esc(m.name) + '</strong><div class="sub-line">' + esc([m.generic_name, m.dosage_form].filter(Boolean).join(' · ')) + '</div></td>' +
        '<td style="font-size:11px;color:var(--muted)">' + esc(m.category || '—') + '</td><td style="font-size:11px;color:var(--muted)">' + esc(m.dosage || '—') + '</td>' +
        '<td style="font-weight:700;color:' + color + '">' + m.stock + '</td>' +
        '<td><div class="stock-bar-wrap"><div class="stock-bar" style="width:' + pct + '%;background:' + color + '"></div></div><span style="font-size:11px;color:var(--muted)">' + pct + '%</span></td>' +
        '<td style="font-size:12px;color:var(--muted)">' + m.reorder + '</td><td style="font-size:12px;color:var(--muted)">' + expiryCell(m) + '</td>' +
        '<td style="font-size:12px;' + mono + '">' + mcMoney(m.price) + '</td>' +
        '<td><span class="pill ' + (PILL[m.status] || 'pill-gray') + '">' + esc(m.status) + '</span></td>' +
        '<td><div style="display:flex;gap:5px">' + btn('view', 'eye', 'View details') +
        (can.edit() ? btn('restock', 'truck', 'Restock', m.status !== 'In Stock' ? 'warn' : '') : '') +
        (can.manage() ? btn('edit', 'edit', 'Edit medicine') + btn('delete', 'trash', 'Delete medicine', 'danger') : '') + '</div></td></tr>';
    }).join('') : emptyRow(10, state.meds.length ? 'No medicines match your filters.' : 'The inventory is empty. Use Add Medicine to create the first one.');
  }
  window.filterInventory = renderInventory;

  $('invTable').addEventListener('click', function (e) {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const m = medById(b.dataset.id);
    if (!m) return;
    if (b.dataset.act === 'view') medDetails(m.pk);
    else if (b.dataset.act === 'restock') restockModal(m);
    else if (b.dataset.act === 'edit') startEditMedicine(m.pk);
    else if (b.dataset.act === 'delete') deleteMedicine(m);
  });

  /* ---------------------------------------------------------------- medicine details (modal) */
  function medDetails(pk) {
    const m = medById(pk);
    if (!m) return mcToast('Medicine not found.', 'err');
    const rows = [
      ['Category', m.category], ['Generic name', m.generic_name], ['Dosage form', m.dosage_form], ['Strength', m.dosage], ['Manufacturer', m.manufacturer],
      ['In stock', m.stock + ' units (reorder at ' + m.reorder + (m.max_stock ? ', maximum ' + m.max_stock : '') + ')'], ['Status', m.status],
      ['Selling price', mcMoney(m.price)], ['Purchase price', m.purchase_price !== null && m.purchase_price !== undefined ? mcMoney(m.purchase_price) : null],
      ['Stock value', mcMoney(m.stock_value)], ['Batch number', m.batch_number], ['Manufactured', m.manufactured_on ? fmtDate(m.manufactured_on) : null],
      ['Expiry', m.expiry_date ? fmtDate(m.expiry_date) + (m.expiry_state === 'expired' ? ' — EXPIRED' : m.expiry_state === 'soon' ? ' — in ' + m.days_to_expiry + ' days' : '') : null],
      ['Storage', m.storage], ['Supplier', m.supplier], ['Supplier contact', m.supplier_contact], ['Last restocked', m.last_ordered], ['Notes', m.notes],
    ];
    const acts = (can.edit() ? '<button class="btn warn" data-md="restock"><i class="ti ti-truck"></i> Restock</button>' : '') +
      (can.manage() ? '<button class="btn" data-md="edit"><i class="ti ti-edit"></i> Edit</button><button class="btn danger" data-md="delete"><i class="ti ti-trash"></i> Delete</button>' : '');
    const intro = '<div class="info-list">' + rows.map((r) => '<span class="k">' + esc(r[0]) + '</span><span>' + esc(r[1] === null || r[1] === undefined || r[1] === '' ? '—' : r[1]) + '</span>').join('') + '</div>' +
      (acts ? '<div class="bed-actions" style="display:flex;gap:8px;margin-top:12px">' + acts + '</div>' : '');
    const modal = mcModal({ title: m.label, subtitle: m.status, intro: intro, cancel: 'Close', fields: [] });
    modal.el.addEventListener('click', function (e) {
      const t = e.target.closest('[data-md]');
      if (!t) return;
      modal.close();
      if (t.dataset.md === 'restock') restockModal(m); else if (t.dataset.md === 'edit') startEditMedicine(m.pk); else deleteMedicine(m);
    });
  }

  /* ---------------------------------------------------------------- restock (modal) */
  function restockModal(m, qty) {
    const suggested = qty || (state.low.find((x) => x.pk === m.pk) || {}).suggested || '';
    mcModal({
      title: 'Restock ' + m.label, subtitle: 'Current stock ' + m.stock + ' · reorder level ' + m.reorder, submit: 'Add stock',
      fields: [
        { name: 'quantity', label: 'Quantity received', type: 'number', min: 1, value: suggested, required: true, help: 'This is added to the current stock straight away.' },
        { name: 'supplier', label: 'Supplier', value: m.supplier || '' },
        { name: 'purchase_price', label: 'Purchase price per unit (KSh)', type: 'number', step: '0.01', min: 0, value: m.purchase_price !== null && m.purchase_price !== undefined ? m.purchase_price : '' },
      ],
      onSubmit: async function (v) {
        const body = { quantity: parseInt(v.quantity, 10) };
        if (v.supplier) body.supplier = v.supplier;
        if (v.purchase_price !== '') body.purchase_price = v.purchase_price;
        await api.post('/pharmacy/inventory/' + m.pk + '/restock', body);
        mcToast(m.label + ' restocked (+' + body.quantity + ').');
        await loadAll();
      },
    });
  }

  async function deleteMedicine(m) {
    if (!(await mcConfirm('Delete ' + m.label + ' from the inventory? This cannot be undone.', { title: 'Delete medicine', confirm: 'Delete medicine' }))) return;
    await mcRun(null, async function () {
      await api.del('/pharmacy/inventory/' + m.pk);
      mcToast(m.label + ' deleted.');
      await loadAll();
    });
  }

  /* ---------------------------------------------------------------- add / edit medicine (form tab) */
  function renderMedFormOptions() {
    fillSelect('#medCategory', state.categories, { value: 'name', label: 'name', placeholder: 'Select category' });
  }

  function medToForm(m) {
    return {
      name: m.name, generic_name: m.generic_name, category: m.category, dosage_form: m.dosage_form, strength: m.dosage,
      manufacturer: m.manufacturer, stock: m.stock, reorder_level: m.reorder, max_stock: m.max_stock, purchase_price: m.purchase_price,
      unit_price: m.price, batch_number: m.batch_number, manufactured_on: m.manufactured_on, expiry: m.expiry_date,
      storage: m.storage, supplier: m.supplier, supplier_contact: m.supplier_contact, notes: m.notes,
    };
  }

  function setMedForm(vals) {
    MED_FIELDS.forEach(function (f) {
      const el = document.querySelector('#medForm [name="' + f + '"]');
      if (!el) return;
      const v = vals ? vals[f] : null;
      el.value = v === null || v === undefined ? '' : v;
    });
  }

  function updateMedFormLabels() {
    const edit = !!state.editing;
    $('tab-add').textContent = edit ? 'Edit medicine' : 'Add medicine';
    $('medFormTitle').textContent = edit ? 'Edit medicine' : 'Medicine details';
    $('medSubmitLabel').textContent = edit ? 'Save changes' : 'Add to inventory';
  }

  function resetMedForm() {
    state.editing = null;
    mcForm.clearErrors($('medForm'));
    setMedForm(null);
    document.querySelector('#medForm [name="dosage_form"]').value = 'Tablet';
    document.querySelector('#medForm [name="storage"]').value = 'Room temperature';
    updateMedFormLabels();
  }

  window.startAddMedicine = function () { resetMedForm(); switchTab('add'); };

  function startEditMedicine(pk) {
    const m = medById(pk);
    if (!m) return;
    mcForm.clearErrors($('medForm'));
    setMedForm(medToForm(m));
    state.editing = pk;
    updateMedFormLabels();
    switchTab('add');
  }

  window.cancelMedForm = function () { resetMedForm(); switchTab('inventory'); };

  window.submitMedicine = async function (btn) {
    const root = $('medForm');
    mcForm.clearErrors(root);
    const d = mcForm.collect(root);
    const errs = {};
    MED_REQUIRED.forEach(function (k) { if (d[k] === undefined || d[k] === '') errs[k] = ['This field is required.']; });
    if (Object.keys(errs).length) { mcForm.showErrors(root, errs); return mcToast('Complete the highlighted fields.', 'err'); }
    const editing = state.editing;
    let body = d;
    if (editing) {   // send every field so cleared optional fields are really cleared
      body = {};
      MED_FIELDS.forEach(function (f) { body[f] = d[f] !== undefined ? d[f] : null; });
    }
    await mcRun(btn, async function () {
      try {
        if (editing) await api.put('/pharmacy/inventory/' + editing, body);
        else await api.post('/pharmacy/inventory', body);
      } catch (e) { if (e && e.errors) mcForm.showErrors(root, e.errors); throw e; }
      mcToast(d.name + (editing ? ' updated.' : ' added to the inventory.'));
      resetMedForm();
      await loadAll();
      switchTab('inventory');
    });
  };

  window.addCategoryFromForm = function () {
    categoryModal(null, async function (name) {
      await loadAll();
      $('medCategory').value = name;
    });
  };

  /* ---------------------------------------------------------------- prescriptions (cards) */
  function rxActions(r) {
    const b = (act, icon, label, cls) => '<button class="btn ' + (cls || '') + '" data-ract="' + act + '" data-id="' + esc(r.pk) + '" style="font-size:11px;padding:5px 10px"><i class="ti ti-' + icon + '"></i> ' + label + '</button>';
    const open = r.status === 'Pending' || r.status === 'Partially dispensed';
    const started = r.items.some((i) => i.dispensed > 0);
    return (open && can.edit() ? b('dispense', 'pill', 'Dispense', 'success') : '') + b('view', 'eye', 'View') +
      (r.status === 'Pending' && !started && can.create() ? b('edit', 'edit', 'Edit') : '') +
      b('print', 'printer', 'Print') +
      (open && can.edit() ? b('cancel', 'ban', 'Cancel', 'warn') : '') +
      (!started && can.del() ? b('delete', 'trash', 'Delete', 'danger') : '');
  }

  function rxCard(r) {
    const drugs = r.items.map((i) => '<span class="rx-drug"><i class="ti ti-pill" style="font-size:11px;margin-right:4px;color:var(--accent)"></i>' + esc(i.label) + ' x' + i.quantity +
      (i.dispensed ? ' <small>(' + i.dispensed + '/' + i.quantity + ' given)</small>' : '') + '</span>').join('');
    return '<div class="rx-card"><div class="rx-header"><div><div style="display:flex;align-items:center;gap:10px;margin-bottom:3px">' +
      '<span class="rx-id">' + esc(r.id) + '</span><span class="pill ' + (PILL[r.status] || 'pill-blue') + '">' + esc(r.status) + '</span></div>' +
      '<div class="rx-patient">' + esc(r.patient) + '</div><div class="rx-meta">' + esc(r.doctor) + ' · ' + esc(r.date) + (r.total > 0 ? ' · est. ' + mcMoney(r.total) : '') + '</div></div>' +
      '<div class="rx-actions">' + rxActions(r) + '</div></div><div class="rx-drugs">' + drugs + '</div></div>';
  }

  function renderRx() {
    const q = $('rxSearch').value.trim().toLowerCase(), st = $('rxStatus').value;
    const rows = state.rx.filter((r) => (!st || r.status === st) && (!q || [r.id, r.patient, r.doctor, r.patient_code, r.drugs.join(' ')].join(' ').toLowerCase().indexOf(q) !== -1));
    $('rxList').innerHTML = rows.length ? rows.map(rxCard).join('')
      : emptyBox('file-off', state.rx.length ? 'No prescriptions match your filters.' : 'No prescriptions yet. Use New prescription to write the first one.');
  }
  window.filterRx = renderRx;

  $('rxList').addEventListener('click', async function (e) {
    const b = e.target.closest('button[data-ract]');
    if (!b) return;
    const r = rxById(b.dataset.id);
    if (!r) return;
    switch (b.dataset.ract) {
      case 'view': return viewRx(r.pk);
      case 'dispense': return dispenseModal(r.pk);
      case 'edit': return rxModal(r);
      case 'print': return printRx(r);
      case 'cancel':
        if (!(await mcConfirm('Cancel prescription ' + r.id + ' for ' + r.patient + '? Anything not yet dispensed is cancelled.', { title: 'Cancel prescription', confirm: 'Cancel prescription' }))) return;
        return mcRun(null, async function () { await api.post('/pharmacy/prescriptions/' + r.pk + '/cancel'); mcToast(r.id + ' cancelled.'); await loadAll(); });
      case 'delete':
        if (!(await mcConfirm('Delete prescription ' + r.id + '? This cannot be undone.', { title: 'Delete prescription', confirm: 'Delete prescription' }))) return;
        return mcRun(null, async function () { await api.del('/pharmacy/prescriptions/' + r.pk); mcToast(r.id + ' deleted.'); await loadAll(); });
    }
  });

  function printRx(r) {
    printDoc('Prescription ' + r.id,
      '<h1>Mozone Healthcare — Prescription</h1><div class="muted">' + esc(r.id) + ' · ' + esc(r.date) + ' · ' + esc(r.status) + '</div>' +
      '<h2>Patient</h2><p><strong>' + esc(r.patient) + '</strong> (' + esc(r.patient_code || '') + ')</p><h2>Prescribed by</h2><p>' + esc(r.doctor) + '</p>' +
      '<table><thead><tr><th>Medicine</th><th>Qty</th><th>Dispensed</th><th>Instructions</th></tr></thead><tbody>' +
      r.items.map((i) => '<tr><td>' + esc(i.label) + '</td><td>' + i.quantity + '</td><td>' + i.dispensed + '</td><td>' + esc(i.instructions || '') + '</td></tr>').join('') + '</tbody></table>' +
      (r.notes ? '<h2>Notes</h2><p>' + esc(r.notes) + '</p>' : ''));
  }

  /* ---------------------------------------------------------------- view a prescription (modal) */
  function viewRx(pk) {
    const r = rxById(pk);
    if (!r) return mcToast('Prescription not found.', 'err');
    const head = [['Patient', r.patient + (r.patient_code ? ' · ' + r.patient_code : '')], ['Prescribed by', r.doctor], ['Date', r.date], ['Status', r.status]];
    const intro = '<div class="info-list">' + head.map((h) => '<span class="k">' + esc(h[0]) + '</span><span>' + esc(h[1]) + '</span>').join('') + '</div>' +
      '<table class="rx-table" style="margin-top:12px"><thead><tr><th>Medicine</th><th>Prescribed</th><th>Dispensed</th><th>Remaining</th><th>In stock</th><th>Instructions</th></tr></thead><tbody>' +
      r.items.map((i) => '<tr><td>' + esc(i.label) + '</td><td>' + i.quantity + '</td><td>' + i.dispensed + '</td><td>' + i.remaining + '</td><td>' +
        (i.stock === null ? 'removed' : i.stock) + '</td><td>' + esc(i.instructions || '—') + '</td></tr>').join('') + '</tbody></table>' +
      (r.total > 0 ? '<p style="margin-top:10px;font-size:12px;color:var(--muted)">Estimated cost: <strong>' + esc(mcMoney(r.total)) + '</strong></p>' : '') +
      (r.notes ? '<p style="margin-top:6px;font-size:12px"><strong>Notes:</strong> ' + esc(r.notes) + '</p>' : '');
    const open = r.status === 'Pending' || r.status === 'Partially dispensed';
    const modal = mcModal({
      title: r.id, subtitle: 'Prescription details', wide: true, cancel: 'Close', fields: [],
      intro: intro + '<div style="display:flex;gap:8px;margin-top:12px">' + (open && can.edit() ? '<button class="btn success" data-vr="dispense"><i class="ti ti-pill"></i> Dispense</button>' : '') +
        '<button class="btn" data-vr="print"><i class="ti ti-printer"></i> Print</button></div>',
    });
    modal.el.addEventListener('click', function (e) {
      const t = e.target.closest('[data-vr]');
      if (!t) return;
      modal.close();
      if (t.dataset.vr === 'dispense') dispenseModal(r.pk); else printRx(r);
    });
  }

  /* ---------------------------------------------------------------- dispense (modal) */
  function dispenseModal(pk) {
    const r = rxById(pk);
    if (!r) return;
    const lines = r.items.filter((i) => i.remaining > 0);
    if (!lines.length) return mcToast('Nothing is left to dispense on this prescription.', 'warn');
    const intro = '<table class="rx-table"><thead><tr><th>Medicine</th><th>Remaining</th><th>In stock</th><th>Dispense now</th></tr></thead><tbody>' +
      lines.map(function (i) {
        const max = Math.min(i.remaining, i.stock === null ? 0 : i.stock);
        const note = i.stock === null ? ' (removed from inventory)' : i.stock <= 0 ? ' (out of stock)' : '';
        return '<tr class="dl" data-item="' + esc(i.id) + '"><td>' + esc(i.label) + '<small class="rx-note">' + esc(note) + '</small></td><td>' + i.remaining + '</td><td>' +
          (i.stock === null ? '—' : i.stock) + '</td><td><input class="dl-qty" type="number" min="0" max="' + max + '" value="' + max + '"' + (max === 0 ? ' disabled' : '') + ' /></td></tr>';
      }).join('') + '</tbody></table>';
    let m;
    m = mcModal({
      title: 'Dispense ' + r.id, subtitle: r.patient + ' · prescribed by ' + r.doctor, wide: true, intro: intro, fields: [], submit: 'Dispense',
      onSubmit: async function () {
        const items = [];
        m.el.querySelectorAll('tr.dl').forEach(function (tr) {
          items.push({ item_id: tr.dataset.item, quantity: parseInt(tr.querySelector('.dl-qty').value || '0', 10) || 0 });
        });
        if (!items.some((x) => x.quantity > 0)) throw new Error('Enter a quantity for at least one medicine.');
        const res = await api.post('/pharmacy/prescriptions/' + pk + '/dispense', { items: items });
        mcToast(r.id + ' dispensed — now ' + res.status + '.');
        await loadAll();
      },
    });
  }

  /* ---------------------------------------------------------------- new / edit prescription (modal) */
  const optsHtml = (list, valueKey, labelKey, selected, placeholder) =>
    '<option value="">' + esc(placeholder) + '</option>' + list.map((x) => '<option value="' + esc(x[valueKey]) + '"' + (String(x[valueKey]) === String(selected) ? ' selected' : '') + '>' + esc(x[labelKey]) + '</option>').join('');

  function medOptions(selected) {
    return '<option value="">Select medicine</option>' + state.meds.map((m) => '<option value="' + esc(m.pk) + '"' + (m.pk === selected ? ' selected' : '') + '>' +
      esc(m.label + ' — ' + (m.category || '') + ' (' + (m.stock <= 0 ? 'OUT OF STOCK' : m.stock + ' in stock') + ')') + '</option>').join('');
  }
  function xrRow(r) {
    return '<tr class="xr"><td><select class="xr-med">' + medOptions(r.medicine_id) + '</select></td>' +
      '<td><input class="xr-qty" type="number" min="1" value="' + esc(r.quantity) + '" /></td>' +
      '<td><input class="xr-ins" value="' + esc(r.instructions || '') + '" placeholder="e.g. 1 tablet twice daily" /></td>' +
      '<td class="xr-note"></td><td><button type="button" class="btn" data-xr="del" title="Remove" style="padding:4px 8px"><i class="ti ti-x"></i></button></td></tr>';
  }
  function allergyMatch(allergies, med) {
    if (!allergies || !med) return false;
    const words = allergies.toLowerCase().split(/[,;/]+/).map((s) => s.trim()).filter((s) => s.length > 2);
    const name = (med.name + ' ' + (med.generic_name || '')).toLowerCase();
    return words.some((w) => name.indexOf(w) !== -1 || w.indexOf(med.name.toLowerCase()) !== -1);
  }

  function newPrescription() { rxModal(null); }
  window.newPrescription = newPrescription;

  function rxModal(rx) {
    if (!state.meds.length) return mcToast('Add medicines to the inventory first.', 'warn');
    const L = state.lookups, user = api.user();
    const mine = (L.doctors || []).find((d) => user && d.short === user.name);
    const doctorSel = rx ? rx.doctor_id : (mine ? mine.id : '');
    const rows = rx ? rx.items.map((i) => ({ medicine_id: i.medicine_id, quantity: i.quantity, instructions: i.instructions })) : [{ medicine_id: '', quantity: 1, instructions: '' }];
    const intro = '<div class="form-grid" style="margin-bottom:12px">' +
      '<div class="fg"><label>Patient *</label><select class="xp-patient">' + optsHtml(L.patients || [], 'id', 'label', rx ? rx.patient_id : '', 'Select patient') + '</select></div>' +
      '<div class="fg"><label>Prescribing doctor *</label><select class="xp-doctor">' + optsHtml(L.doctors || [], 'id', 'label', doctorSel, 'Select doctor') + '</select></div>' +
      '<div class="fg" style="grid-column:span 2"><label>Notes</label><textarea class="xp-notes" rows="2" placeholder="Diagnosis or notes for the pharmacist...">' + esc(rx ? rx.notes || '' : '') + '</textarea></div></div>' +
      '<div class="rx-allergy" hidden></div>' +
      '<table class="rx-table"><thead><tr><th>Medicine</th><th>Qty</th><th>Instructions</th><th></th><th></th></tr></thead><tbody>' + rows.map(xrRow).join('') + '</tbody></table>' +
      '<button type="button" class="btn" data-xr="add" style="margin-top:8px"><i class="ti ti-plus"></i> Add medicine</button>' +
      '<div class="rx-total" style="margin-top:10px;font-size:12px;color:var(--muted)"></div>';
    let allergies = '';
    let m;

    const refresh = function () {
      let total = 0;
      m.el.querySelectorAll('tr.xr').forEach(function (tr) {
        const med = medById(tr.querySelector('.xr-med').value), qty = parseInt(tr.querySelector('.xr-qty').value, 10) || 0, note = tr.querySelector('.xr-note');
        if (med) total += qty * med.price;
        let msg = '';
        if (med && allergyMatch(allergies, med)) msg = '<span class="rx-warn">Name matches an allergy on file</span>';
        else if (med && qty > med.stock) msg = '<span class="rx-stock">Only ' + med.stock + ' in stock</span>';
        note.innerHTML = msg;
      });
      m.el.querySelector('.rx-total').textContent = total > 0 ? 'Estimated cost: ' + mcMoney(total) : '';
    };

    m = mcModal({
      title: rx ? 'Edit prescription ' + rx.id : 'New prescription', subtitle: 'Prescribed by a doctor from the database', wide: true, intro: intro, fields: [],
      submit: rx ? 'Save changes' : 'Create prescription',
      onSubmit: async function () {
        const patient = m.el.querySelector('.xp-patient').value, doctor = m.el.querySelector('.xp-doctor').value;
        if (!patient) throw new Error('Select the patient.');
        if (!doctor) throw new Error('Select the prescribing doctor.');
        const items = [], seen = new Set();
        m.el.querySelectorAll('tr.xr').forEach(function (tr) {
          const id = tr.querySelector('.xr-med').value, qty = parseInt(tr.querySelector('.xr-qty').value, 10);
          if (!id && !tr.querySelector('.xr-ins').value) return;   // ignore a completely empty row
          if (!id) throw new Error('Choose a medicine on every row.');
          if (!qty || qty < 1) throw new Error('Every medicine needs a quantity of at least 1.');
          if (seen.has(id)) throw new Error('A medicine can only appear once. Increase its quantity instead.');
          seen.add(id);
          items.push({ medicine_id: id, quantity: qty, instructions: tr.querySelector('.xr-ins').value.trim() || null });
        });
        if (!items.length) throw new Error('Add at least one medicine.');
        const body = { patient_id: patient, doctor_id: doctor, notes: m.el.querySelector('.xp-notes').value.trim() || null, items: items };
        if (rx) { await api.put('/pharmacy/prescriptions/' + rx.pk, body); mcToast(rx.id + ' updated.'); }
        else { const r = await api.post('/pharmacy/prescriptions', body); mcToast('Prescription ' + r.id + ' created.'); }
        await loadAll();
        switchTab('prescriptions');
      },
    });

    m.el.addEventListener('click', function (e) {
      const t = e.target.closest('[data-xr]');
      if (!t) return;
      if (t.dataset.xr === 'add') m.el.querySelector('.rx-table tbody').insertAdjacentHTML('beforeend', xrRow({ medicine_id: '', quantity: 1, instructions: '' }));
      else if (m.el.querySelectorAll('tr.xr').length > 1) t.closest('tr').remove();
      refresh();
    });
    m.el.addEventListener('input', refresh);
    m.el.addEventListener('change', async function (e) {
      if (e.target.classList.contains('xp-patient')) {
        const box = m.el.querySelector('.rx-allergy');
        allergies = '';
        box.hidden = true;
        if (e.target.value) {
          try {
            const p = await api.get('/patients/' + e.target.value);
            allergies = (p && p.allergies) || '';
            if (allergies) { box.hidden = false; box.innerHTML = '<i class="ti ti-alert-triangle"></i> Allergies on file: <strong>' + esc(allergies) + '</strong>'; }
          } catch (err) { /* this role may not be allowed to read patient records */ }
        }
      }
      refresh();
    });
    refresh();
  }

  /* ---------------------------------------------------------------- dispensing log */
  function renderDisp() {
    const q = $('dispSearch').value.trim().toLowerCase(), day = $('dispDate').value;
    const rows = state.disp.filter((d) => (!day || d.day === day) && (!q || [d.ref, d.patient, d.medicine, d.by, d.doctor, d.prescription].join(' ').toLowerCase().indexOf(q) !== -1));
    const live = rows.filter((d) => d.status !== 'Reversed');
    $('dispSummary').textContent = rows.length
      ? plural(live.length, 'dispense') + ' · ' + live.reduce((s, d) => s + d.qty, 0) + ' units' + (rows.length !== live.length ? ' (' + (rows.length - live.length) + ' reversed)' : '') + (day ? ' on ' + fmtDate(day) : '')
      : '';
    $('dispTable').innerHTML = rows.length ? rows.map(function (d) {
      const btn = (act, icon, title, cls) => '<button class="btn ' + (cls || '') + '" data-dact="' + act + '" data-id="' + esc(d.pk) + '" title="' + title + '" style="padding:4px 8px;font-size:11px"><i class="ti ti-' + icon + '"></i></button>';
      const reversed = d.status === 'Reversed';
      return '<tr style="' + (reversed ? 'opacity:.55' : '') + '"><td style="font-size:11px;color:var(--muted);' + mono + '">' + esc(d.ref) + '</td>' +
        '<td>' + esc(d.patient) + '</td><td><strong>' + esc(d.medicine) + '</strong></td><td style="font-weight:700;color:var(--accent)">' + d.qty + '</td>' +
        '<td style="font-size:12px;color:var(--muted)">' + esc(d.by || '—') + '</td><td style="font-size:12px;color:var(--muted)">' + esc(d.doctor) + '</td>' +
        '<td style="font-size:12px;' + mono + '">' + esc(d.date) + ' ' + esc(d.time) + '</td>' +
        '<td><span class="pill ' + (PILL[d.status] || 'pill-blue') + '">' + esc(d.status) + '</span></td>' +
        '<td><div style="display:flex;gap:5px">' + (d.prescription_id ? btn('rx', 'file-text', 'View prescription ' + (d.prescription || '')) : '') +
        (!reversed && can.edit() ? btn('reverse', 'arrow-back-up', 'Reverse this dispense', 'warn') : '') + '</div></td></tr>';
    }).join('') : emptyRow(9, state.disp.length ? 'No dispensing records match your filters.' : 'Nothing has been dispensed yet.');
  }
  window.filterDisp = renderDisp;
  window.dispToday = function () { $('dispDate').value = new Date().toISOString().slice(0, 10); renderDisp(); };
  window.dispClear = function () { $('dispDate').value = ''; renderDisp(); };

  $('dispTable').addEventListener('click', async function (e) {
    const b = e.target.closest('button[data-dact]');
    if (!b) return;
    const d = state.disp.find((x) => x.pk === b.dataset.id);
    if (!d) return;
    if (b.dataset.dact === 'rx') {
      const r = rxById(d.prescription_id);
      return r ? viewRx(r.pk) : mcToast('That prescription is no longer available.', 'warn');
    }
    if (!(await mcConfirm('Reverse dispense ' + d.ref + ' (' + d.medicine + ' x' + d.qty + ')? The stock goes back into the inventory and the prescription line is reopened.', { title: 'Reverse dispense', confirm: 'Reverse' }))) return;
    await mcRun(null, async function () {
      await api.post('/pharmacy/dispensing/' + d.pk + '/reverse');
      mcToast(d.ref + ' reversed.');
      await loadAll();
    });
  });

  /* ---------------------------------------------------------------- low stock */
  function renderLow() {
    $('lowTable').innerHTML = state.low.length ? state.low.map(function (m) {
      const btn = (act, icon, label, cls) => '<button class="btn ' + (cls || '') + '" data-lact="' + act + '" data-id="' + esc(m.pk) + '" style="font-size:11px;padding:5px 10px"><i class="ti ti-' + icon + '"></i> ' + label + '</button>';
      return '<tr><td><strong style="color:var(--amber)">' + esc(m.name) + '</strong></td><td style="font-size:11px;color:var(--muted)">' + esc(m.category || '—') + '</td>' +
        '<td style="font-weight:700;color:var(--red)">' + m.stock + '</td><td style="color:var(--muted)">' + m.reorder + '</td>' +
        '<td style="font-weight:700;color:var(--amber)">-' + m.deficit + '</td><td style="' + mono + '">' + m.suggested + '</td>' +
        '<td style="font-size:12px;color:var(--muted)">' + esc(m.supplier) + '</td><td style="font-size:12px;color:var(--muted)">' + esc(m.lastOrdered) + '</td>' +
        '<td><div style="display:flex;gap:5px">' + btn('view', 'eye', 'View') + (can.edit() ? btn('restock', 'truck', 'Restock', 'warn') : '') + '</div></td></tr>';
    }).join('') : emptyRow(9, 'Every medicine is at or above its reorder level.');
  }
  $('lowTable').addEventListener('click', function (e) {
    const b = e.target.closest('button[data-lact]');
    if (!b) return;
    const m = medById(b.dataset.id), low = state.low.find((x) => x.pk === b.dataset.id);
    if (!m) return;
    if (b.dataset.lact === 'view') medDetails(m.pk); else restockModal(m, low ? low.suggested : '');
  });

  /* ---------------------------------------------------------------- categories */
  function renderCategories() {
    $('categoryTable').innerHTML = state.categories.length ? state.categories.map(function (c) {
      const btn = (act, icon, title, cls) => '<button class="btn ' + (cls || '') + '" data-cact="' + act + '" data-id="' + esc(c.pk) + '" title="' + title + '" style="padding:4px 8px;font-size:11px"><i class="ti ti-' + icon + '"></i></button>';
      return '<tr><td><strong>' + esc(c.name) + '</strong></td><td style="font-size:12px;color:var(--muted)">' + esc(c.description || '—') + '</td><td>' + c.medicines + '</td>' +
        '<td><div style="display:flex;gap:5px">' + (can.manage() ? btn('edit', 'edit', 'Edit category') + btn('delete', 'trash', 'Delete category', 'danger') : '') + '</div></td></tr>';
    }).join('') : emptyRow(4, 'No categories yet. Use Add category to create the first one.');
  }
  $('categoryTable').addEventListener('click', function (e) {
    const b = e.target.closest('button[data-cact]');
    if (!b) return;
    const c = state.categories.find((x) => x.pk === b.dataset.id);
    if (!c) return;
    if (b.dataset.cact === 'edit') categoryModal(c); else deleteCategory(c);
  });

  function categoryModal(c, done) {
    mcModal({
      title: c ? 'Edit category' : 'Add category', submit: c ? 'Save changes' : 'Add category',
      subtitle: c ? 'Renaming also renames it on its ' + plural(c.medicines, 'medicine') + '.' : 'For example: Analgesic, Antimalarial, Antiviral.',
      fields: [
        { name: 'name', label: 'Category name', required: true, value: c ? c.name : '', placeholder: 'e.g. Antimalarial' },
        { name: 'description', label: 'Description (optional)', type: 'textarea', value: c ? (c.description || '') : '', rows: 2 },
      ],
      onSubmit: async function (v) {
        if (c) { await api.put('/pharmacy/categories/' + c.pk, nullify(v)); mcToast('Category updated.'); }
        else { await api.post('/pharmacy/categories', clean(v)); mcToast(v.name + ' added.'); }
        await loadAll();
        if (done) await done(v.name);
      },
    });
  }
  window.addCategory = function () { categoryModal(null); };

  async function deleteCategory(c) {
    if (c.medicines > 0) return mcToast(c.name + ' still has ' + plural(c.medicines, 'medicine') + '. Move or delete them first.', 'err');
    if (!(await mcConfirm('Delete the category "' + c.name + '"?', { title: 'Delete category', confirm: 'Delete category' }))) return;
    await mcRun(null, async function () {
      await api.del('/pharmacy/categories/' + c.pk);
      mcToast(c.name + ' deleted.');
      await loadAll();
    });
  }

  /* ---------------------------------------------------------------- boot */
  async function init() {
    $('invTable').innerHTML = emptyRow(10, 'Loading inventory…');
    $('rxList').innerHTML = emptyBox('loader', 'Loading prescriptions…');
    $('dispTable').innerHTML = emptyRow(9, 'Loading…');
    $('lowTable').innerHTML = emptyRow(9, 'Loading…');
    resetMedForm();
    if (!can.manage()) { ['topAddBtn', 'addCategoryBtn'].forEach(function (id) { $(id).style.display = 'none'; }); $('tab-add').style.display = 'none'; }
    if (!can.create()) $('newRxBtn').style.display = 'none';
    try { await loadAll(); }
    catch (e) {
      $('invTable').innerHTML = emptyRow(10, mcFirstError(e));
      $('rxList').innerHTML = emptyBox('alert-circle', mcFirstError(e));
      throw e;
    }
  }
  mcRun(null, init);
})();