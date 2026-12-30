
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = mcEsc;
  const money = (n) => mcMoney(Number(n) || 0);
  const PALETTE = ['#185FA5', '#1D9E75', '#EF9F27', '#E24B4A', '#7F77DD', '#D4537E', '#854F0B', '#0F6E56', '#5DA9E9', '#9B59B6'];
  const PRINT_THEME = { text: '#333333', grid: '#dddddd', animate: false };
  const PILL = {
    Completed: 'pill-green', Confirmed: 'pill-blue', Pending: 'pill-amber', 'In Progress': 'pill-blue', Cancelled: 'pill-red', Paid: 'pill-green', Partial: 'pill-blue',
    Overdue: 'pill-red', Draft: 'pill-gray', Submitted: 'pill-blue', Reviewed: 'pill-green', Admitted: 'pill-blue', Outpatient: 'pill-gray', Critical: 'pill-red', Discharged: 'pill-green',
    Monitoring: 'pill-amber', Stable: 'pill-green', Observation: 'pill-amber', 'On Duty': 'pill-green', 'Off Duty': 'pill-gray', 'On Leave': 'pill-amber', 'On Call': 'pill-blue',
    'Out of stock': 'pill-red', Expired: 'pill-red', 'Expiring soon': 'pill-amber', 'Low stock': 'pill-amber',
  };
  const ICONS = {
    patients: ['users', 'accent'], appointments: ['calendar', 'red'], admissions: ['bed', 'teal'], invoices: ['receipt', 'green'], payments: ['cash', 'green'], claims: ['shield', 'accent'],
    lab_orders: ['microscope', 'teal'], prescriptions: ['pill', 'amber'], dispensing: ['pill', 'amber'], inventory: ['packages', 'amber'], staff: ['stethoscope', 'accent'], leave: ['beach', 'red'],
  };

  const state = {
    meta: null, tab: null, period: 'month', from: '', to: '', dept: '', data: null, seq: 0, charts: [], viewerCharts: [],
    saved: { rows: [], total: 0, page: 1, per: 10, pages: 1, seq: 0 }, viewer: null, sectionTabs: [],
  };

  /* ---------------------------------------------------------------- formatting helpers */
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  function fmtDate(v) {
    if (!v) return '—';
    const d = new Date(String(v).length === 10 ? v + 'T00:00:00' : v);
    return isNaN(d) ? '—' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  function fmt(v, type) {
    if (v === null || v === undefined || v === '') return '—';
    switch (type) {
      case 'money': return money(v);
      case 'number': return Number(v).toLocaleString('en-KE');
      case 'decimal': return Number(v).toLocaleString('en-KE', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
      case 'percent': return Number(v).toFixed(1) + '%';
      case 'date': return fmtDate(v);
      default: return String(v);
    }
  }
  const emptyBox = (icon, m) => '<div class="empty-state"><i class="ti ti-' + icon + '"></i><p>' + esc(m) + '</p></div>';
  const slug = (s) => String(s || 'report').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const stripPrivate = (k, v) => (k === '_sort' ? undefined : v);

  function csvCell(v) {
    if (v === null || v === undefined) return '';
    v = String(v);
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  const csvText = (rows) => '\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  function download(name, mime, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 600);
  }

  /* ---------------------------------------------------------------- charts */
  const screenTheme = () => {
    const s = getComputedStyle(document.documentElement);
    return { text: s.getPropertyValue('--muted').trim() || '#6b6a64', grid: s.getPropertyValue('--border').trim() || '#e6e4dc', animate: true };
  };
  const axisFmt = (format) => (v) => {
    if (format === 'money') return 'KSh ' + (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : Math.abs(v) >= 1e3 ? (v / 1e3).toFixed(0) + 'K' : v);
    return format === 'percent' ? v + '%' : v;
  };
  function chartConfig(cfg, th) {
    const dough = cfg.type === 'doughnut', multi = cfg.datasets.length > 1;
    const datasets = cfg.datasets.map(function (d, i) {
      const col = d.color || PALETTE[i % PALETTE.length];
      if (dough) return { label: d.label, data: d.data, backgroundColor: cfg.labels.map((_, j) => PALETTE[j % PALETTE.length]), borderWidth: 0 };
      if (cfg.type === 'line') return { label: d.label, data: d.data, borderColor: col, backgroundColor: col + '22', fill: !multi || i === 0, tension: 0.35, pointRadius: 2, spanGaps: true };
      return { label: d.label, data: d.data, backgroundColor: col + 'cc', borderRadius: 4 };
    });
    const valueAxis = { beginAtZero: true, grid: { color: th.grid }, ticks: { color: th.text, callback: axisFmt(cfg.format) } };
    const labelAxis = { grid: { display: false }, ticks: { color: th.text, autoSkip: true, maxRotation: 45 } };
    const horizontal = cfg.type === 'hbar';
    return {
      type: dough ? 'doughnut' : cfg.type === 'line' ? 'line' : 'bar',
      data: { labels: cfg.labels, datasets: datasets },
      options: {
        responsive: true, maintainAspectRatio: false, animation: th.animate ? undefined : false, indexAxis: horizontal ? 'y' : 'x', cutout: dough ? '62%' : undefined,
        plugins: {
          legend: { display: dough || multi, position: dough ? 'bottom' : 'top', labels: { color: th.text, boxWidth: 10, font: { size: 11 } } },
          tooltip: {
            callbacks: {
              label: function (c) {
                const v = c.raw, t = cfg.format === 'decimal' ? 'decimal' : cfg.format;
                if (dough) {
                  const sum = c.dataset.data.reduce((a, b) => a + (Number(b) || 0), 0);
                  return c.label + ': ' + fmt(v, t) + (sum ? ' (' + Math.round(v / sum * 100) + '%)' : '');
                }
                return (c.dataset.label ? c.dataset.label + ': ' : '') + fmt(v, t);
              },
            },
          },
        },
        scales: dough ? {} : horizontal ? { x: valueAxis, y: labelAxis } : { y: valueAxis, x: labelAxis },
      },
    };
  }
  const whiteBg = { id: 'whiteBg', beforeDraw(c) { const x = c.ctx; x.save(); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height); x.restore(); } };
  /** The chart drawn off-screen on a white background with dark text, as a PNG (for printing and downloads). */
  function chartImage(cfg) {
    const cv = document.createElement('canvas');
    cv.width = 720; cv.height = cfg.type === 'doughnut' ? 340 : 300;
    const conf = chartConfig(cfg, PRINT_THEME);
    conf.options.responsive = false; conf.options.animation = false; conf.plugins = [whiteBg];
    const ch = new Chart(cv, conf);
    const url = cv.toDataURL('image/png');
    ch.destroy();
    return url;
  }
  const killCharts = (list) => { list.forEach((c) => { try { c.destroy(); } catch (e) { /* already gone */ } }); list.length = 0; };

  /* ---------------------------------------------------------------- rendering one analytics payload */
  function kpiHtml(k) {
    let delta = '';
    if (k.delta !== null && k.delta !== undefined) {
      const up = k.delta > 0, flat = k.delta === 0, good = k.inverse ? !up : up;
      delta = '<div class="delta ' + (flat ? 'delta-nt' : good ? 'delta-up' : 'delta-dn') + '">' + (flat ? '→' : up ? '↑' : '↓') + ' ' + Math.abs(k.delta) + (k.delta_unit === 'pts' ? ' pts' : '%') + ' vs previous</div>';
    }
    return '<div class="kpi"><div class="label">' + esc(k.label) + '</div><div class="value">' + esc(fmt(k.value, k.format)) + '</div>' + delta + (k.sub ? '<div class="delta delta-nt">' + esc(k.sub) + '</div>' : '') + '</div>';
  }
  function chartCard(ch) {
    return '<div class="chart-card"><div class="cc-head"><div><h4>' + esc(ch.title) + '</h4>' + (ch.sub ? '<p>' + esc(ch.sub) + '</p>' : '<p>&nbsp;</p>') + '</div>' +
      '<button class="btn icon-btn mini" data-chpng="' + esc(ch.id) + '" title="Download this chart as a picture"><i class="ti ti-photo-down"></i></button></div>' +
      '<div class="chart-wrap" style="height:' + (ch.type === 'doughnut' ? 250 : 230) + 'px"><canvas data-cid="' + esc(ch.id) + '"></canvas></div></div>';
  }
  function cellHtml(v, c) {
    if (c.key === 'status' || c.key === 'alert' || c.key === 'today') return v ? '<span class="pill ' + (PILL[v] || 'pill-gray') + '">' + esc(v) + '</span>' : '—';
    return esc(fmt(v, c.type));
  }
  const alignOf = (t) => (['number', 'money', 'decimal', 'percent'].indexOf(t) !== -1 ? 'r' : '');
  function rowsHtml(t) {
    if (!t.rows.length) return '<tr><td colspan="' + t.columns.length + '" class="empty-cell">No data for this period.</td></tr>';
    let h = t.rows.map((r) => '<tr>' + t.columns.map((c) => '<td class="' + alignOf(c.type) + '">' + cellHtml(r[c.key], c) + '</td>').join('') + '</tr>').join('');
    const money$ = t.columns.filter((c) => c.type === 'money');
    if (t.rows.length > 1 && money$.length) {
      h += '<tr class="tot">' + t.columns.map(function (c, i) {
        if (c.type === 'money') return '<td class="r">' + esc(money(t.rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0))) + '</td>';
        return '<td>' + (i === 0 ? 'Total' : '') + '</td>';
      }).join('') + '</tr>';
    }
    return h;
  }
  function tableCard(t) {
    return '<div class="rp-table"><div class="rt-head"><div><h4>' + esc(t.title) + '</h4>' + (t.note ? '<p>' + esc(t.note) + '</p>' : '') + '</div>' +
      '<button class="btn mini" data-tcsv="' + esc(t.id) + '"><i class="ti ti-file-text"></i> CSV</button></div>' +
      '<div class="tbl-scroll-y"><table><thead><tr>' + t.columns.map((c) => '<th class="' + alignOf(c.type) + ' sortable" data-tsort="' + esc(t.id) + '" data-key="' + esc(c.key) + '">' + esc(c.label) + '<i class="ti ti-arrows-sort"></i></th>').join('') +
      '</tr></thead><tbody data-tbody="' + esc(t.id) + '">' + rowsHtml(t) + '</tbody></table></div></div>';
  }
  function cmp(a, b, type) {
    if (a === null || a === undefined) return b === null || b === undefined ? 0 : 1;
    if (b === null || b === undefined) return -1;
    if (['number', 'money', 'decimal', 'percent'].indexOf(type) !== -1) return Number(a) - Number(b);
    return String(a).localeCompare(String(b), undefined, { numeric: true });
  }

  /** Draws KPIs, charts and tables of one payload into `root`. Chart objects go into `store` so they can be destroyed later. */
  function renderPayload(d, root, store) {
    killCharts(store);
    root.innerHTML =
      '<div class="rp-head"><h3>' + esc(d.title) + '</h3><p>' + esc(d.period.label) + (d.department ? ' · ' + esc(d.department) : ' · all departments') +
      ' <span class="muted">· compared with ' + esc(d.period.prev_label) + '</span></p></div>' +
      (d.notes && d.notes.length ? '<details class="rp-notes"><summary><i class="ti ti-info-circle"></i> How these numbers are worked out</summary><ul>' + d.notes.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul></details>' : '') +
      (d.kpis.length ? '<div class="kpi-strip">' + d.kpis.map(kpiHtml).join('') + '</div>' : '') +
      (d.charts.length ? '<div class="chart-grid">' + d.charts.map(chartCard).join('') + '</div>' : '') + d.tables.map(tableCard).join('') +
      (!d.kpis.length && !d.charts.length && !d.tables.length ? emptyBox('report-off', (d.notes && d.notes[0]) || 'Nothing to show for this report.') : '');
    d.charts.forEach(function (ch) {
      const cv = root.querySelector('canvas[data-cid="' + ch.id + '"]');
      if (cv) store.push(new Chart(cv, chartConfig(ch, screenTheme())));
    });
    root.onclick = function (e) {
      const png = e.target.closest('[data-chpng]');
      if (png) {
        const ch = d.charts.find((x) => x.id === png.dataset.chpng);
        if (ch) { const a = document.createElement('a'); a.href = chartImage(ch); a.download = slug(d.title + '-' + ch.title) + '.png'; a.click(); }
        return;
      }
      const csv = e.target.closest('[data-tcsv]');
      if (csv) {
        const t = d.tables.find((x) => x.id === csv.dataset.tcsv);
        if (t) download(slug(d.title + '-' + t.title) + '.csv', 'text/csv', csvText([[d.hospital], [d.title + ' — ' + t.title], ['Period', d.period.label], [], t.columns.map((c) => c.label)].concat(t.rows.map((r) => t.columns.map((c) => r[c.key])))));
        return;
      }
      const th = e.target.closest('[data-tsort]');
      if (th) {
        const t = d.tables.find((x) => x.id === th.dataset.tsort), col = t.columns.find((c) => c.key === th.dataset.key);
        const dir = t._sort && t._sort.key === col.key && t._sort.dir === 'asc' ? 'desc' : 'asc';
        t._sort = { key: col.key, dir: dir };
        t.rows.sort((a, b) => cmp(a[col.key], b[col.key], col.type) * (dir === 'asc' ? 1 : -1));
        root.querySelector('[data-tbody="' + t.id + '"]').innerHTML = rowsHtml(t);
      }
    };
  }

  /* ---------------------------------------------------------------- export builders (CSV, JSON, print) */
  function sectionCsv(d) {
    const out = [[d.hospital], [d.title + ' report'], ['Period', d.period.label], ['Compared with', d.period.prev_label], ['Department', d.department || 'All departments'],
      ['Generated', new Date(d.generated_at).toLocaleString('en-GB')], ['Currency', 'KES (Kenyan shillings)'], [], ['KEY FIGURES'], ['Measure', 'Value', 'Change vs previous', 'Note']];
    d.kpis.forEach((k) => out.push([k.label, k.value, k.delta === null || k.delta === undefined ? '' : k.delta + (k.delta_unit === 'pts' ? ' pts' : '%'), k.sub || '']));
    out.push([]);
    d.charts.forEach(function (ch) {
      out.push(['CHART: ' + ch.title], [''].concat(ch.datasets.map((x) => x.label)));
      ch.labels.forEach((l, i) => out.push([l].concat(ch.datasets.map((x) => x.data[i]))));
      out.push([]);
    });
    d.tables.forEach(function (t) {
      out.push(['TABLE: ' + t.title], t.columns.map((c) => c.label));
      t.rows.forEach((r) => out.push(t.columns.map((c) => r[c.key])));
      out.push([]);
    });
    (d.notes || []).forEach((n) => out.push(['Note', n]));
    return csvText(out);
  }

  const PRINT_CSS = 'body{font-family:Arial,sans-serif;padding:26px;color:#111}h1{font-size:20px;margin:0 0 2px}h2{font-size:14px;margin:20px 0 6px;color:#185FA5}h3{font-size:13px;margin:0}h4{font-size:12px;margin:0 0 4px}' +
    '.muted{color:#666;font-size:12px}.kgrid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}.k{border:1px solid #ccc;border-radius:6px;padding:8px}.k b{display:block;font-size:15px;margin-top:3px}.k small{color:#666;font-size:10px}' +
    '.cgrid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:8px 0}.cbox{border:1px solid #ddd;border-radius:6px;padding:8px;break-inside:avoid}.cbox img{width:100%}' +
    'table{border-collapse:collapse;width:100%;margin-bottom:8px}th,td{border:1px solid #bbb;padding:4px 6px;font-size:11px;text-align:left}th{background:#f0f0f0}.r{text-align:right}tr{break-inside:avoid}.tot td{font-weight:bold;background:#f7f7f7}' +
    '.pb{break-before:page}p{font-size:12px;margin:3px 0}.note{font-size:11px;color:#555}@media print{body{padding:10px}}';

  function printTableHtml(t, cap) {
    const rows = t.rows.slice(0, cap || 500);
    return '<h2>' + esc(t.title) + '</h2>' + (t.note ? '<p class="note">' + esc(t.note) + '</p>' : '') + '<table><thead><tr>' + t.columns.map((c) => '<th class="' + alignOf(c.type) + '">' + esc(c.label) + '</th>').join('') + '</tr></thead><tbody>' +
      (rows.length ? rows.map((r) => '<tr>' + t.columns.map((c) => '<td class="' + alignOf(c.type) + '">' + esc(fmt(r[c.key], c.type)) + '</td>').join('') + '</tr>').join('') : '<tr><td colspan="' + t.columns.length + '">No data for this period.</td></tr>') +
      '</tbody></table>' + (t.rows.length > rows.length ? '<p class="note">Showing the first ' + rows.length + ' of ' + t.rows.length + ' rows.</p>' : '');
  }
  function sectionPrintHtml(d) {
    return '<h1>' + esc(d.hospital || 'MediCore HMS') + ' — ' + esc(d.title) + ' report</h1><div class="muted">' + esc(d.period.label) + ' · ' + esc(d.department || 'All departments') + ' · compared with ' + esc(d.period.prev_label) +
      ' · generated ' + esc(new Date(d.generated_at).toLocaleString('en-GB')) + ' · amounts in KSh</div>' +
      (d.kpis.length ? '<div class="kgrid">' + d.kpis.map((k) => '<div class="k"><small>' + esc(k.label) + '</small><b>' + esc(fmt(k.value, k.format)) + '</b><small>' +
        (k.delta === null || k.delta === undefined ? '' : (k.delta > 0 ? '↑ ' : k.delta < 0 ? '↓ ' : '→ ') + Math.abs(k.delta) + (k.delta_unit === 'pts' ? ' pts' : '%') + ' vs previous') + (k.sub ? ' ' + esc(k.sub) : '') + '</small></div>').join('') + '</div>' : '') +
      (d.charts.length ? '<div class="cgrid">' + d.charts.map((ch) => '<div class="cbox"><h4>' + esc(ch.title) + '</h4><img src="' + chartImage(ch) + '" alt="' + esc(ch.title) + '"/></div>').join('') + '</div>' : '') +
      d.tables.map((t) => printTableHtml(t)).join('') + ((d.notes || []).length ? '<h2>Notes</h2>' + d.notes.map((n) => '<p class="note">' + esc(n) + '</p>').join('') : '');
  }
  function openPrintWindow() {
    const w = window.open('', '_blank', 'width=1000,height=900');
    if (!w) { mcToast('Allow pop-ups for this site to print or save as PDF.', 'warn'); return null; }
    w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Preparing…</title></head><body style="font-family:Arial;padding:30px">Preparing your report…</body></html>');
    return w;
  }
  function finishPrint(w, title, body) {
    if (!w) return;
    w.document.open();
    w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>' + PRINT_CSS + '</style></head><body>' + body + '</body></html>');
    w.document.close();
    w.focus();
    setTimeout(function () { w.print(); }, 350);
  }

  /* ---------------------------------------------------------------- filters */
  function filterParams() {
    const p = { period: state.period, department_id: state.dept };
    if (state.period === 'custom') { p.from = state.from; p.to = state.to; }
    return p;
  }
  const filterLabel = () => ($('periodBadgeText').textContent || '');

  function bindFilters() {
    document.querySelectorAll('.period-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('.period-btn').forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        state.period = b.dataset.p;
        $('customRange').hidden = state.period !== 'custom';
        if (state.period === 'custom' && (!state.from || !state.to)) {
          const t = new Date(), f = new Date(t.getFullYear(), t.getMonth(), 1), iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
          state.from = $('fFrom').value = iso(f); state.to = $('fTo').value = iso(t);
        }
        filtersChanged();
      });
    });
    $('fFrom').addEventListener('change', function () { state.from = $('fFrom').value; if (state.from && state.to) filtersChanged(); });
    $('fTo').addEventListener('change', function () { state.to = $('fTo').value; if (state.from && state.to) filtersChanged(); });
    $('fDept').addEventListener('change', function () { state.dept = $('fDept').value; filtersChanged(); });
  }
  function filtersChanged() {
    updateBadge();
    if (state.tab && !['saved', 'viewer'].includes(state.tab) && state.tab !== 'export') mcRun(null, loadAnalytics);
    if (state.tab === 'export') renderExportPeriod();
  }
  function updateBadge() {
    const names = { today: 'Today', week: 'This week', month: 'This month', quarter: 'Last 3 months', year: 'This year', custom: state.from && state.to ? state.from + ' → ' + state.to : 'Custom range' };
    const dep = state.dept ? ((state.meta.departments.find((x) => x.id === state.dept) || {}).name || '') : '';
    $('periodBadgeText').textContent = names[state.period] + (dep ? ' · ' + dep : '');
  }

  /* ---------------------------------------------------------------- tabs */
  function buildTabs() {
    const m = state.meta;
    const tabs = m.sections.map((s) => ({ key: s.key, label: s.label })).concat([{ key: 'saved', label: 'Saved reports' }, { key: 'export', label: 'Export' }]);
    state.sectionTabs = m.sections.map((s) => s.key);
    $('repTabs').innerHTML = tabs.map((t) => '<div class="tab" data-tab="' + t.key + '">' + esc(t.label) + '</div>').join('');
    $('repTabs').onclick = function (e) { const t = e.target.closest('.tab'); if (t) openTab(t.dataset.tab); };
    fillSelect('#svSection', m.sections.concat([{ key: 'general', label: 'Written (general)' }]), { value: 'key', label: 'label', placeholder: 'All sections' });
  }

  window.openTab = function (key) {
    state.tab = key;
    document.querySelectorAll('#repTabs .tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === key));
    ['analytics', 'saved', 'viewer', 'export'].forEach((s) => $('sec-' + s).classList.remove('on'));
    const analytics = state.sectionTabs.indexOf(key) !== -1;
    $('filterBar').style.display = key === 'saved' || key === 'viewer' ? 'none' : '';
    if (analytics) { $('sec-analytics').classList.add('on'); mcRun(null, loadAnalytics); }
    else if (key === 'saved') { $('sec-saved').classList.add('on'); mcRun(null, loadSaved); }
    else if (key === 'export') { $('sec-export').classList.add('on'); renderExportPeriod(); }
  };

  /* ---------------------------------------------------------------- analytics */
  async function loadAnalytics() {
    const seq = ++state.seq, section = state.tab;
    $('anBody').innerHTML = '<div class="loading"><i class="ti ti-loader-2"></i> Calculating…</div>';
    const d = await api.get('/reports/analytics', Object.assign({ section: section }, filterParams()));
    if (seq !== state.seq) return;
    state.data = d;
    $('anTitle').innerHTML = '<strong>' + esc(d.title) + '</strong>';
    $('saveSnapBtn').style.display = state.meta.can_create ? '' : 'none';
    renderPayload(d, $('anBody'), state.charts);
  }
  window.refreshReports = function () {
    if (state.tab === 'saved') return mcRun(null, loadSaved);
    if (state.tab === 'viewer' && state.viewer) return openViewer(state.viewer.pk);
    if (state.sectionTabs.indexOf(state.tab) !== -1) return mcRun(null, loadAnalytics);
    mcToast('Nothing to refresh here.', 'warn');
  };

  window.printCurrent = function () { if (!state.data) return; const w = openPrintWindow(); finishPrint(w, state.data.title + ' report', sectionPrintHtml(state.data)); };
  window.downloadCurrent = function (kind) {
    const d = state.data;
    if (!d) return;
    const base = slug(d.title + '-report-' + d.period.from + '-to-' + d.period.to);
    if (kind === 'csv') download(base + '.csv', 'text/csv', sectionCsv(d));
    else download(base + '.json', 'application/json', JSON.stringify(d, stripPrivate, 2));
  };

  window.saveSnapshot = function () {
    const d = state.data;
    if (!d) return;
    mcModal({
      title: 'Save as a report', subtitle: d.title + ' · ' + d.period.label, submit: 'Save report',
      intro: '<p class="hint">The numbers are calculated again by the server and stored exactly as they are today, so you can open, print or download this report later.</p>',
      fields: [
        { name: 'title', label: 'Title', required: true, value: d.title + ' report — ' + d.period.label, full: true },
        { name: 'summary', label: 'Summary / comments (optional)', type: 'textarea', rows: 3, value: '' },
        { name: 'status', label: 'Status', type: 'select', value: 'Submitted', options: [{ value: 'Draft', label: 'Draft' }, { value: 'Submitted', label: 'Submitted' }] },
      ],
      onSubmit: async function (v) {
        if (!v.title) throw new Error('Give the report a title.');
        const r = await api.post('/reports/saved', Object.assign({ kind: 'snapshot', section: d.section, title: v.title, summary: v.summary || null, status: v.status }, filterParams()));
        mcToast('Report ' + r.id + ' saved.');
      },
    });
  };

  /* ---------------------------------------------------------------- saved and written reports */
  async function loadSaved() {
    const S = state.saved, seq = ++S.seq;
    const r = await api.get('/reports/saved', {
      page: S.page, per_page: S.per, q: $('svSearch').value.trim(), kind: $('svKind').value, section: $('svSection').value, status: $('svStatus').value, mine: $('svMine').checked ? 1 : '',
    });
    if (seq !== S.seq) return;
    Object.assign(S, { rows: r.rows, total: r.total, page: r.page, pages: r.pages });
    renderSaved();
  }
  let svTimer;
  window.filterSaved = function (now) {
    state.saved.page = 1;
    clearTimeout(svTimer);
    if (now) mcRun(null, loadSaved); else svTimer = setTimeout(function () { mcRun(null, loadSaved); }, 300);
  };

  function renderSaved() {
    const S = state.saved;
    const b = (act, icon, title, id, cls) => '<button class="btn ' + (cls || '') + '" data-sact="' + act + '" data-id="' + esc(id) + '" title="' + title + '" style="padding:4px 8px;font-size:11px"><i class="ti ti-' + icon + '"></i></button>';
    $('svTable').innerHTML = S.rows.length ? S.rows.map((r) => '<tr><td style="font-family:\'DM Mono\',monospace;font-size:11px;color:var(--muted)">' + esc(r.id) + '</td>' +
      '<td><strong>' + esc(r.title) + '</strong>' + (r.summary ? '<div class="sub-line">' + esc(r.summary.slice(0, 90)) + (r.summary.length > 90 ? '…' : '') + '</div>' : '') + '</td>' +
      '<td>' + (r.kind === 'snapshot' ? '<span class="pill pill-blue">Analytics</span><div class="sub-line">' + esc(r.section) + '</div>' : '<span class="pill pill-teal">Written</span><div class="sub-line">' + esc(r.category || '') + '</div>') + '</td>' +
      '<td style="font-size:12px;color:var(--muted)">' + esc(r.period_label || '—') + '</td><td>' + esc(r.author) + '<div class="sub-line">' + esc(r.author_role || '') + '</div></td>' +
      '<td style="font-size:12px;color:var(--muted)">' + esc(r.created_label) + '</td><td><span class="pill ' + (PILL[r.status] || 'pill-gray') + '">' + esc(r.status) + '</span></td>' +
      '<td><div class="act-row">' + b('view', 'eye', 'View', r.pk) + (r.can_edit || r.can_review ? b('edit', 'edit', 'Edit or review', r.pk) : '') + b('print', 'printer', 'Print / PDF', r.pk) +
      (r.can_delete ? b('delete', 'trash', 'Delete', r.pk, 'danger') : '') + '</div></td></tr>').join('') : '<tr><td colspan="8" class="empty-cell">No saved reports yet. Save any report from its tab, or write one.</td></tr>';
    $('newReportBtn').style.display = state.meta.can_create ? '' : 'none';
    $('svMineWrap').style.display = state.meta.full ? '' : 'none';
    const from = S.total ? (S.page - 1) * S.per + 1 : 0, to = Math.min(S.total, S.page * S.per);
    const nums = [];
    new Set([1, S.pages, S.page - 1, S.page, S.page + 1]).forEach((n) => { if (n >= 1 && n <= S.pages) nums.push(n); });
    nums.sort((x, y) => x - y);
    $('svPager').innerHTML = S.total ? '<span class="pager-info">Showing ' + from + '–' + to + ' of ' + S.total + '</span><div class="pager-btns">' +
      '<button class="btn pg" data-pg="' + (S.page - 1) + '"' + (S.page <= 1 ? ' disabled' : '') + '><i class="ti ti-chevron-left"></i></button>' +
      nums.map((n, i) => (i && n - nums[i - 1] > 1 ? '<span class="pg-gap">…</span>' : '') + '<button class="btn pg' + (n === S.page ? ' on' : '') + '" data-pg="' + n + '">' + n + '</button>').join('') +
      '<button class="btn pg" data-pg="' + (S.page + 1) + '"' + (S.page >= S.pages ? ' disabled' : '') + '><i class="ti ti-chevron-right"></i></button></div>' : '';
  }
  $('svPager').addEventListener('click', function (e) {
    const b = e.target.closest('button[data-pg]');
    if (!b || b.disabled) return;
    state.saved.page = parseInt(b.dataset.pg, 10);
    mcRun(null, loadSaved);
  });
  $('svTable').addEventListener('click', async function (e) {
    const b = e.target.closest('button[data-sact]');
    if (!b) return;
    const row = state.saved.rows.find((x) => x.pk === b.dataset.id);
    if (!row) return;
    if (b.dataset.sact === 'view') return openViewer(row.pk);
    if (b.dataset.sact === 'edit') return reportModal(row);
    if (b.dataset.sact === 'print') return printSaved(row.pk);
    if (!(await mcConfirm('Delete report ' + row.id + ' (' + row.title + ')? This cannot be undone.', { title: 'Delete report', confirm: 'Delete report' }))) return;
    await mcRun(null, async function () { await api.del('/reports/saved/' + row.pk); mcToast('Report ' + row.id + ' deleted.'); await loadSaved(); });
  });

  /** Write a new report, or edit / review an existing one. */
  window.reportModal = function (r) {
    const m = state.meta, editing = !!r, snapshot = editing && r.kind === 'snapshot';
    const statuses = ['Draft', 'Submitted'].concat(editing && r.can_review ? ['Reviewed'] : []);
    const fields = [{ name: 'title', label: 'Title', required: true, value: editing ? r.title : '', full: true }];
    if (!snapshot) fields.push({ name: 'category', label: 'Category', type: 'select', value: editing ? r.category || 'Other' : 'Daily summary', options: m.categories.map((c) => ({ value: c, label: c })) });
    fields.push({ name: 'status', label: 'Status', type: 'select', value: editing ? r.status : 'Draft', options: statuses.map((s) => ({ value: s, label: s })) });
    fields.push({ name: 'summary', label: 'Summary', type: 'textarea', rows: 2, value: editing ? r.summary || '' : '', full: true });
    fields.push({ name: 'body', label: snapshot ? 'Notes / commentary' : 'Report', type: 'textarea', rows: 9, value: editing ? r.body || '' : '', full: true, placeholder: snapshot ? '' : 'Write the report here: what happened, numbers, problems, follow-up needed...' });
    if (editing && r.can_review) fields.push({ name: 'review_note', label: 'Review note', type: 'textarea', rows: 2, value: r.review_note || '', full: true });
    mcModal({
      title: editing ? 'Edit report ' + r.id : 'Write a report', wide: true, submit: editing ? 'Save changes' : 'Save report',
      subtitle: editing ? (r.can_edit ? '' : 'You can review this report but not change its text.') + (r.status === 'Reviewed' && !r.can_review ? ' It has been reviewed and is locked.' : '') : 'It is kept in Reports. Submit it when it is ready for review.',
      fields: fields,
      onSubmit: async function (v) {
        if (!v.title) throw new Error('Give the report a title.');
        if (editing) {
          const body = { status: v.status };
          if (r.can_edit) Object.assign(body, { title: v.title, summary: v.summary || null, body: v.body || null }, snapshot ? {} : { category: v.category });
          if (r.can_review && 'review_note' in v) body.review_note = v.review_note || null;
          await api.put('/reports/saved/' + r.pk, body);
          mcToast('Report ' + r.id + ' updated.');
        } else {
          const x = await api.post('/reports/saved', { kind: 'written', title: v.title, category: v.category, summary: v.summary || null, body: v.body || null, status: v.status });
          mcToast('Report ' + x.id + ' saved.');
        }
        if (state.tab === 'viewer' && editing) await openViewer(r.pk); else await loadSaved();
      },
    });
  };

  async function fetchSaved(pk) {
    try { return await api.get('/reports/saved/' + pk); } catch (e) { mcToast(mcFirstError(e), 'err'); return null; }
  }

  async function openViewer(pk) {
    const r = await fetchSaved(pk);
    if (!r) return;
    state.viewer = r;
    state.tab = 'viewer';
    document.querySelectorAll('#repTabs .tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === 'saved'));
    ['analytics', 'saved', 'viewer', 'export'].forEach((s) => $('sec-' + s).classList.remove('on'));
    $('sec-viewer').classList.add('on');
    $('filterBar').style.display = 'none';
    const btn = (act, icon, label, cls) => '<button class="btn ' + (cls || '') + '" data-vact="' + act + '"><i class="ti ti-' + icon + '"></i> ' + label + '</button>';
    $('viewerBody').innerHTML =
      '<div class="viewer-bar">' + btn('back', 'arrow-left', 'Back to saved reports') + '<div class="spacer"></div>' + btn('print', 'printer', 'Print / PDF') +
      (r.kind === 'snapshot' ? btn('csv', 'file-text', 'CSV') : btn('txt', 'file-text', 'Text')) + btn('json', 'braces', 'JSON') +
      (r.can_edit || r.can_review ? btn('edit', 'edit', r.can_edit ? 'Edit' : 'Review', 'primary') : '') + (r.can_delete ? btn('delete', 'trash', 'Delete', 'danger') : '') + '</div>' +
      '<div class="viewer-card"><div class="vc-top"><div><div class="vc-id">' + esc(r.id) + ' · ' + (r.kind === 'snapshot' ? 'Saved analytics' : 'Written report' + (r.category ? ' · ' + esc(r.category) : '')) + '</div><h3>' + esc(r.title) + '</h3></div>' +
      '<span class="pill ' + (PILL[r.status] || 'pill-gray') + '">' + esc(r.status) + '</span></div>' +
      '<div class="vc-meta"><span><i class="ti ti-user"></i> ' + esc(r.author) + (r.author_role ? ' (' + esc(r.author_role) + ')' : '') + '</span><span><i class="ti ti-clock"></i> ' + esc(r.created_label) + '</span>' +
      (r.period_label ? '<span><i class="ti ti-calendar"></i> ' + esc(r.period_label) + '</span>' : '') + (r.department ? '<span><i class="ti ti-building-hospital"></i> ' + esc(r.department) + '</span>' : '') + '</div>' +
      (r.summary ? '<div class="vc-block"><h4>Summary</h4><p>' + esc(r.summary) + '</p></div>' : '') +
      (r.body ? '<div class="vc-block"><h4>' + (r.kind === 'snapshot' ? 'Notes' : 'Report') + '</h4><p class="pre">' + esc(r.body) + '</p></div>' : '') +
      (r.review_note || r.reviewed_by ? '<div class="vc-block review"><h4>Review</h4><p>' + (r.reviewed_by ? 'Reviewed by ' + esc(r.reviewed_by) + (r.reviewed ? ' on ' + esc(r.reviewed) : '') + '.' : '') + ' ' + esc(r.review_note || '') + '</p></div>' : '') + '</div>' +
      (r.kind === 'snapshot' && r.data ? '<div id="viewerPayload"></div>' : '');
    killCharts(state.viewerCharts);
    if (r.kind === 'snapshot' && r.data) renderPayload(r.data, $('viewerPayload'), state.viewerCharts);
  }
  window.openViewerPk = openViewer;

  $('viewerBody').addEventListener('click', async function (e) {
    const b = e.target.closest('[data-vact]');
    const r = state.viewer;
    if (!b || !r) return;
    const base = slug(r.id + '-' + r.title);
    switch (b.dataset.vact) {
      case 'back': killCharts(state.viewerCharts); return openTab('saved');
      case 'print': return printSaved(r.pk);
      case 'csv': return r.data && download(base + '.csv', 'text/csv', sectionCsv(r.data));
      case 'txt': return download(base + '.txt', 'text/plain', [r.id + ' — ' + r.title, r.author + ' · ' + r.created_label + ' · ' + r.status, '', r.summary || '', '', r.body || ''].join('\r\n'));
      case 'json': return download(base + '.json', 'application/json', JSON.stringify(r, stripPrivate, 2));
      case 'edit': return reportModal(r);
      case 'delete':
        if (!(await mcConfirm('Delete report ' + r.id + '? This cannot be undone.', { title: 'Delete report', confirm: 'Delete report' }))) return;
        return mcRun(null, async function () { await api.del('/reports/saved/' + r.pk); mcToast('Report ' + r.id + ' deleted.'); killCharts(state.viewerCharts); openTab('saved'); });
    }
  });

  async function printSaved(pk) {
    const w = openPrintWindow();
    const r = await fetchSaved(pk);
    if (!r) { if (w) w.close(); return; }
    const head = '<h1>' + esc(r.id) + ' — ' + esc(r.title) + '</h1><div class="muted">' + esc(r.author) + (r.author_role ? ' (' + esc(r.author_role) + ')' : '') + ' · ' + esc(r.created_label) + ' · ' + esc(r.status) +
      (r.department ? ' · ' + esc(r.department) : '') + '</div>' + (r.summary ? '<h2>Summary</h2><p>' + esc(r.summary) + '</p>' : '') +
      (r.body ? '<h2>' + (r.kind === 'snapshot' ? 'Notes' : 'Report') + '</h2><p style="white-space:pre-wrap">' + esc(r.body) + '</p>' : '') +
      (r.review_note || r.reviewed_by ? '<h2>Review</h2><p>' + esc((r.reviewed_by ? 'Reviewed by ' + r.reviewed_by + '. ' : '') + (r.review_note || '')) + '</p>' : '');
    finishPrint(w, r.id + ' ' + r.title, head + (r.kind === 'snapshot' && r.data ? '<div class="pb"></div>' + sectionPrintHtml(r.data) : ''));
  }

  /* ---------------------------------------------------------------- export centre */
  function renderExportPeriod() {
    const names = { today: 'Today', week: 'This week', month: 'This month', quarter: 'Last 3 months', year: 'This year', custom: state.from + ' to ' + state.to };
    const dep = state.dept ? ((state.meta.departments.find((x) => x.id === state.dept) || {}).name || '') : 'all departments';
    $('exportPeriod').innerHTML = '<i class="ti ti-filter"></i> Period: <strong>' + esc(names[state.period]) + '</strong> · Area: <strong>' + esc(dep) + '</strong> (change them in the filter bar above). Inventory and staff lists are always current.';
  }
  function renderExport() {
    const ds = state.meta.datasets, secs = state.meta.sections.filter((s) => s.key !== 'me' || true);
    $('exportGrid').innerHTML = ds.map(function (d) {
      const ic = ICONS[d.key] || ['file', 'accent'];
      return '<div class="export-card"><div class="export-icon" style="background:var(--' + ic[1] + '-lt)"><i class="ti ti-' + ic[0] + '" style="color:var(--' + ic[1] + ')"></i></div><h4>' + esc(d.label) + '</h4>' +
        '<p>Every record in the period, one row each.</p><div class="ex-btns" data-ds="' + esc(d.key) + '">' +
        '<button class="btn mini" data-ex="view"><i class="ti ti-eye"></i> View</button><button class="btn mini" data-ex="csv"><i class="ti ti-file-text"></i> CSV</button>' +
        '<button class="btn mini" data-ex="json"><i class="ti ti-braces"></i> JSON</button><button class="btn mini" data-ex="print"><i class="ti ti-printer"></i> PDF</button></div></div>';
    }).join('') + (secs.length ? '<div class="export-card wide"><div class="export-icon" style="background:var(--accent-lt)"><i class="ti ti-chart-bar" style="color:var(--accent)"></i></div><h4>Full analytics bundle</h4>' +
      '<p>All the reports you can see (' + secs.map((s) => esc(s.label)).join(', ') + ') for this period, with their charts, in one file.</p><div class="ex-btns" data-ds="__bundle">' +
      '<button class="btn mini" data-ex="csv"><i class="ti ti-file-text"></i> CSV</button><button class="btn mini" data-ex="json"><i class="ti ti-braces"></i> JSON</button><button class="btn mini primary" data-ex="print"><i class="ti ti-printer"></i> PDF / Print</button></div></div>' : '');
  }

  async function datasetOf(name) { return api.get('/reports/dataset/' + name, filterParams()); }
  function datasetCsv(d) {
    return csvText([[d.hospital], [d.title], ['Period', d.period], ['Department', d.department || 'All departments'], ['Generated', new Date(d.generated_at).toLocaleString('en-GB')], ['Currency', 'KES (Kenyan shillings)'], ['Records', d.total + (d.truncated ? ' (first 20,000 only)' : '')], [], d.columns.map((c) => c.label)]
      .concat(d.rows.map((r) => d.columns.map((c) => r[c.key]))));
  }
  function datasetTableHtml(d, cap) {
    const t = { title: d.title, note: d.total + ' records · ' + d.period + (d.department ? ' · ' + d.department : ''), columns: d.columns, rows: d.rows };
    return printTableHtml(t, cap);
  }

  $('exportGrid').addEventListener('click', async function (e) {
    const b = e.target.closest('[data-ex]');
    if (!b) return;
    const name = b.parentElement.dataset.ds, kind = b.dataset.ex;
    if (name === '__bundle') return bundle(kind);
    const w = kind === 'print' ? openPrintWindow() : null;
    await mcRun(b, async function () {
      const d = await datasetOf(name);
      const base = slug(d.title + '-' + state.period);
      if (kind === 'csv') download(base + '.csv', 'text/csv', datasetCsv(d));
      else if (kind === 'json') download(base + '.json', 'application/json', JSON.stringify(d, stripPrivate, 2));
      else if (kind === 'print') finishPrint(w, d.title, '<h1>' + esc(d.hospital) + ' — ' + esc(d.title) + '</h1><div class="muted">' + esc(d.period) + ' · ' + esc(d.department || 'All departments') + ' · amounts in KSh</div>' + datasetTableHtml(d, 2000));
      else {
        const preview = { title: d.title, columns: d.columns, rows: d.rows.slice(0, 50), id: 'view' };
        mcModal({
          title: d.title, wide: true, cancel: 'Close', fields: [], subtitle: plural(d.total, 'record') + ' · ' + d.period + (d.truncated ? ' (first 20,000)' : ''),
          intro: '<div class="tbl-scroll-y modal-table"><table><thead><tr>' + preview.columns.map((c) => '<th class="' + alignOf(c.type) + '">' + esc(c.label) + '</th>').join('') + '</tr></thead><tbody>' +
            (preview.rows.length ? preview.rows.map((r) => '<tr>' + preview.columns.map((c) => '<td class="' + alignOf(c.type) + '">' + cellHtml(r[c.key], c) + '</td>').join('') + '</tr>').join('') : '<tr><td colspan="' + preview.columns.length + '" class="empty-cell">No records for this period.</td></tr>') +
            '</tbody></table></div>' + (d.total > 50 ? '<p class="hint" style="margin-top:8px">Showing the first 50 of ' + d.total + '. Download the CSV for all of them.</p>' : ''),
        });
      }
    });
  });

  async function bundle(kind) {
    const w = kind === 'print' ? openPrintWindow() : null;
    const keys = state.sectionTabs;
    toast('Preparing ' + keys.length + ' reports…');
    try {
      const all = [];
      for (const k of keys) all.push(await api.get('/reports/analytics', Object.assign({ section: k }, filterParams())));
      const base = slug('full-analytics-' + all[0].period.from + '-to-' + all[0].period.to);
      if (kind === 'json') download(base + '.json', 'application/json', JSON.stringify(all, stripPrivate, 2));
      else if (kind === 'csv') download(base + '.csv', 'text/csv', all.map(sectionCsv).join('\r\n\r\n'));
      else finishPrint(w, 'Full analytics bundle', all.map((d, i) => (i ? '<div class="pb"></div>' : '') + sectionPrintHtml(d)).join(''));
    } catch (e) {
      if (w) w.close();
      mcToast(mcFirstError(e), 'err');
    }
  }
  const toast = (m) => mcToast(m, 'warn');

  /* ---------------------------------------------------------------- boot */
  async function init() {
    const m = state.meta = await api.get('/reports/meta');
    fillSelect('#fDept', m.departments, { value: 'id', label: 'name', placeholder: 'All departments' });
    $('scopeNote').innerHTML = m.full
      ? '<i class="ti ti-shield-check"></i> Full access: you can see every report, export and saved report.'
      : '<i class="ti ti-lock"></i> You can see the reports for your own area: ' + (m.sections.map((s) => esc(s.label)).join(', ') || 'none yet') + '.';
    if (!m.sections.length && !m.datasets.length) {
      $('repTabs').innerHTML = '';
      $('anBody').innerHTML = emptyBox('report-off', 'No reports are available to your role yet. Ask an administrator.');
      $('anActions').style.display = 'none';
      return;
    }
    buildTabs();
    renderExport();
    bindFilters();
    updateBadge();
    openTab(m.sections.length ? m.sections[0].key : 'saved');
  }
  document.addEventListener('mc:themechange', function () { if (state.sectionTabs.indexOf(state.tab) !== -1 && state.data) renderPayload(state.data, $('anBody'), state.charts); });
  mcRun(null, init);
})();