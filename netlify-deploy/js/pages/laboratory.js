/* ==========================================================================
   MediCore HMS — Laboratory page. Live data only: there is no mock or sample data here.
     GET /lab/stats · /lab/orders · /lab/results · /lab/catalogue · /lab/categories      (read)
     POST/PUT/DELETE on orders, results, catalogue and categories                         (write)
     GET /lookups   patients and doctors for the dropdowns
   Helpers from js/shared.js: switchTab, mcEsc, mcMoney, mcToast, mcRun, mcForm, fillSelect, mcModal, mcConfirm, mcCan, mcFirstError
   ========================================================================== */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = mcEsc;

  const STATUSES = [
    "Ordered",
    "Sample collected",
    "Processing",
    "Ready",
    "Delivered",
  ];
  const PRIORITIES = ["Routine", "Urgent", "STAT"];
  const PRIORITY_RANK = { STAT: 0, Urgent: 1, Routine: 2 };
  const PILL = {
    Ready: "pill-teal",
    Delivered: "pill-green",
    Processing: "pill-amber",
    Ordered: "pill-gray",
    "Sample collected": "pill-blue",
    STAT: "pill-red",
    Urgent: "pill-amber",
    Routine: "pill-gray",
  };
  const can = {
    create: () => mcCan("laboratory", "create"),
    edit: () => mcCan("laboratory", "edit"),
    del: () => mcCan("laboratory", "delete"),
  };

  const state = {
    stats: null,
    orders: [],
    results: [],
    tests: [],
    categories: [],
    lookups: { patients: [], doctors: [] },
    picked: new Set(), // tests ticked on the New order form
  };

  /* ---------------------------------------------------------------- helpers */
  const emptyRow = (cols, m) =>
    '<tr><td colspan="' +
    cols +
    '" style="text-align:center;color:var(--muted);padding:28px 12px;">' +
    esc(m) +
    "</td></tr>";
  const mono = "font-family:'DM Mono',monospace;";
  function nowLocal() {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }
  function toLocalInput(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d)) return "";
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }
  const toIso = (v) =>
    v ? new Date(v).toISOString().replace(/\.\d{3}Z$/, "Z") : v;
  const clean = (v) => {
    const o = {};
    Object.keys(v).forEach((k) => {
      if (v[k] !== "") o[k] = v[k];
    });
    return o;
  };
  const nullify = (v) => {
    const o = {};
    Object.keys(v).forEach((k) => {
      o[k] = v[k] === "" ? null : v[k];
    });
    return o;
  };
  const orderById = (pk) => state.orders.find((x) => x.pk === pk);
  const resultById = (pk) => state.results.find((x) => x.pk === pk);

  function printDoc(title, body) {
    const w = window.open("", "_blank", "width=820,height=900");
    if (!w) return mcToast("Allow pop-ups for this site to print.", "warn");
    w.document.write(
      '<!doctype html><html><head><meta charset="utf-8"><title>' +
        esc(title) +
        "</title><style>" +
        "body{font-family:Arial,sans-serif;padding:28px;color:#111}h1{font-size:18px;margin:0 0 4px}h2{font-size:14px;margin:18px 0 6px}" +
        "table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:6px 8px;font-size:12px;text-align:left}th{background:#f1f1f1}" +
        ".muted{color:#666;font-size:12px}.hi{color:#b00020;font-weight:bold}.lo{color:#0b57a4;font-weight:bold}p{font-size:13px;margin:4px 0}" +
        "</style></head><body>" +
        body +
        "</body></html>"
    );
    w.document.close();
    w.focus();
    setTimeout(function () {
      w.print();
    }, 250);
  }

  /* ---------------------------------------------------------------- load everything */
  async function loadAll() {
    const r = await Promise.all([
      api.get("/lab/stats"),
      api.get("/lab/orders"),
      api.get("/lab/results"),
      api.get("/lab/catalogue"),
      api.get("/lab/categories"),
      api.get("/lookups"),
    ]);
    state.stats = r[0];
    state.orders = r[1];
    state.results = r[2];
    state.tests = r[3];
    state.categories = r[4];
    state.lookups = r[5];
    const ids = new Set(state.tests.map((t) => t.pk));
    state.picked.forEach(function (id) {
      if (!ids.has(id)) state.picked.delete(id);
    });
    renderAll();
  }

  function renderAll() {
    renderStats();
    renderFilters();
    renderOrders();
    renderPending();
    renderResults();
    renderCatalogue();
    renderCategories();
    renderOrderForm();
  }

  /* ---------------------------------------------------------------- stats */
  function renderStats() {
    const s = state.stats,
      set = (id, v) => {
        $(id).textContent = v;
      };
    set("stToday", s.today);
    const d = s.today - s.yesterday,
      sub = $("stTodaySub");
    sub.textContent =
      d > 0
        ? "↑ " + d + " vs yesterday"
        : d < 0
          ? "↓ " + -d + " vs yesterday"
          : "same as yesterday";
    sub.style.color = d > 0 ? "var(--green)" : d < 0 ? "var(--red)" : "";
    set("stPending", s.pending);
    set("stPendingSub", s.urgent_open + " urgent or STAT");
    set("stReady", s.ready);
    set("stCritical", s.critical);
    set(
      "stCriticalSub",
      s.critical ? "Notify immediately" : "None outstanding"
    );
    set("pendCount", s.pending);
    set("readyCount", s.ready);
  }

  function renderFilters() {
    fillSelect("#typeFilter", state.categories, {
      value: "name",
      label: "name",
      placeholder: "All test types",
    });
    fillSelect("#catFilter", state.categories, {
      value: "name",
      label: "name",
      placeholder: "All categories",
    });
  }

  /* ---------------------------------------------------------------- orders */
  function orderActions(o) {
    const btn = (act, icon, title, cls) =>
      '<button class="btn ' +
      (cls || "") +
      '" data-act="' +
      act +
      '" data-id="' +
      esc(o.pk) +
      '" title="' +
      title +
      '" style="padding:4px 8px;font-size:11px"><i class="ti ti-' +
      icon +
      '"></i></button>';
    let a = "";
    if (o.has_result) a += btn("viewres", "eye", "View results");
    else if (can.edit()) a += btn("enter", "clipboard-plus", "Enter results");
    if (can.edit()) a += btn("edit", "edit", "Edit order");
    a += btn("print", "printer", "Print request slip");
    if (can.del()) a += btn("delete", "trash", "Delete order", "danger");
    return a;
  }

  function orderRow(o) {
    return (
      '<tr><td style="' +
      mono +
      'font-size:11px;color:var(--muted)">' +
      esc(o.id) +
      "</td>" +
      "<td><strong>" +
      esc(o.patient) +
      "</strong></td><td>" +
      esc(o.test) +
      "</td>" +
      '<td style="font-size:11px;color:var(--muted)">' +
      esc(o.type) +
      "</td>" +
      '<td style="font-size:12px;color:var(--muted)">' +
      esc(o.doctor) +
      "</td>" +
      '<td style="font-size:12px;' +
      mono +
      '">' +
      esc(o.date) +
      "</td>" +
      '<td><span class="pill ' +
      (PILL[o.priority] || "pill-gray") +
      '">' +
      esc(o.priority) +
      "</span></td>" +
      '<td><span class="pill ' +
      (PILL[o.status] || "pill-blue") +
      '">' +
      esc(o.status) +
      "</span></td>" +
      '<td><div style="display:flex;gap:5px">' +
      orderActions(o) +
      "</div></td></tr>"
    );
  }

  function renderOrders() {
    const q = $("ordSearch").value.trim().toLowerCase(),
      tp = $("typeFilter").value,
      st = $("statusFilter").value,
      pr = $("priorityFilter").value;
    const rows = state.orders.filter(
      (o) =>
        (!q ||
          [o.patient, o.test, o.id, o.doctor, o.patient_code]
            .join(" ")
            .toLowerCase()
            .indexOf(q) !== -1) &&
        (!tp || o.type === tp) &&
        (!st || o.status === st) &&
        (!pr || o.priority === pr)
    );
    $("ordTable").innerHTML = rows.length
      ? rows.map(orderRow).join("")
      : emptyRow(
          9,
          state.orders.length
            ? "No orders match your filters."
            : "No lab orders yet. Use New Test Order to create the first one."
        );
  }
  window.filterOrders = renderOrders;

  /* ---------------------------------------------------------------- pending */
  function nextStep(o) {
    if (o.status === "Ordered")
      return { label: "Mark sample collected", status: "Sample collected" };
    if (o.status === "Sample collected")
      return { label: "Start processing", status: "Processing" };
    return { label: "Enter results", enter: true };
  }

  function renderPending() {
    const rows = state.orders
      .filter(
        (o) =>
          ["Ordered", "Sample collected", "Processing"].indexOf(o.status) !== -1
      )
      .sort(
        (a, b) =>
          PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
          String(a.ordered_at).localeCompare(String(b.ordered_at))
      );
    $("pendTable").innerHTML = rows.length
      ? rows
          .map(function (o) {
            const step = nextStep(o);
            const next = can.edit()
              ? '<button class="btn primary" data-act="advance" data-id="' +
                esc(o.pk) +
                '" style="font-size:11px;padding:5px 10px">' +
                step.label +
                "</button>"
              : "";
            return (
              '<tr><td style="' +
              mono +
              'font-size:11px;color:var(--muted)">' +
              esc(o.id) +
              "</td>" +
              "<td><strong>" +
              esc(o.patient) +
              "</strong></td><td>" +
              esc(o.test) +
              "</td>" +
              '<td><span class="pill ' +
              (PILL[o.priority] || "pill-gray") +
              '">' +
              esc(o.priority) +
              "</span></td>" +
              '<td style="' +
              mono +
              'font-size:12px">' +
              esc(o.datetime) +
              "</td>" +
              '<td style="' +
              mono +
              'font-size:12px;color:var(--muted)">' +
              esc(o.tat || "—") +
              "</td>" +
              '<td><span class="pill ' +
              (PILL[o.status] || "pill-blue") +
              '">' +
              esc(o.status) +
              "</span></td>" +
              '<td><div style="display:flex;gap:5px;align-items:center">' +
              next +
              (can.edit()
                ? '<button class="btn" data-act="edit" data-id="' +
                  esc(o.pk) +
                  '" title="Edit order" style="padding:4px 8px;font-size:11px"><i class="ti ti-edit"></i></button>'
                : "") +
              "</div></td></tr>"
            );
          })
          .join("")
      : emptyRow(
          8,
          "Nothing is waiting. Every order is either ready or delivered."
        );
  }

  async function advance(o) {
    const step = nextStep(o);
    if (step.enter) return resultModal(o.pk);
    await mcRun(null, async function () {
      await api.put("/lab/orders/" + o.pk, { status: step.status });
      mcToast(o.id + " → " + step.status + ".");
      await loadAll();
    });
  }

  function onOrderClick(e) {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    const o = orderById(b.dataset.id);
    if (!o) return;
    switch (b.dataset.act) {
      case "viewres":
        showResult(o.pk);
        break;
      case "enter":
        resultModal(o.pk);
        break;
      case "edit":
        editOrder(o.pk);
        break;
      case "print":
        printSlip(o);
        break;
      case "delete":
        deleteOrder(o);
        break;
      case "advance":
        advance(o);
        break;
    }
  }
  $("ordTable").addEventListener("click", onOrderClick);
  $("pendTable").addEventListener("click", onOrderClick);

  function showResult(pk) {
    switchTab("results");
    const el = $("res-" + pk);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function printSlip(o) {
    printDoc(
      "Lab request " + o.id,
      '<h1>Mozone Healthcare — Laboratory request</h1><div class="muted">' +
        esc(o.id) +
        " · " +
        esc(o.datetime) +
        "</div>" +
        "<h2>Patient</h2><p><strong>" +
        esc(o.patient) +
        "</strong> (" +
        esc(o.patient_code || "") +
        ")</p>" +
        "<h2>Request</h2><p>Test: <strong>" +
        esc(o.test) +
        "</strong> (" +
        esc(o.type) +
        ")</p><p>Sample: " +
        esc(o.sample || "—") +
        "</p>" +
        "<p>Priority: " +
        esc(o.priority) +
        " · Status: " +
        esc(o.status) +
        "</p><p>Requested by: " +
        esc(o.doctor) +
        "</p>" +
        (o.diagnosis ? "<p>Diagnosis: " + esc(o.diagnosis) + "</p>" : "") +
        (o.notes ? "<p>Notes: " + esc(o.notes) + "</p>" : "")
    );
  }

  async function deleteOrder(o) {
    const extra = o.has_result ? " Its results will be deleted too." : "";
    if (
      !(await mcConfirm(
        "Delete order " +
          o.id +
          " (" +
          o.test +
          " for " +
          o.patient +
          ")?" +
          extra +
          " This cannot be undone.",
        { title: "Delete order", confirm: "Delete order" }
      ))
    )
      return;
    await mcRun(null, async function () {
      await api.del("/lab/orders/" + o.pk);
      mcToast("Order " + o.id + " deleted.");
      await loadAll();
    });
  }

  /* ---------------------------------------------------------------- edit order (modal) */
  function editOrder(pk) {
    const o = orderById(pk);
    if (!o) return;
    const L = state.lookups;
    const fields = [];
    if (!o.has_result) {
      fields.push({
        name: "patient_id",
        label: "Patient",
        type: "select",
        value: o.patient_id,
        options: (L.patients || []).map((p) => ({
          value: p.id,
          label: p.label,
        })),
      });
      fields.push({
        name: "lab_test_id",
        label: "Test",
        type: "select",
        value: o.lab_test_id,
        options: state.tests.map((t) => ({
          value: t.pk,
          label: t.name + " — " + t.cat,
        })),
      });
    }
    fields.push(
      {
        name: "doctor_id",
        label: "Requesting doctor",
        type: "select",
        value: o.doctor_id || "",
        options: [{ value: "", label: "— None —" }].concat(
          (L.doctors || []).map((d) => ({ value: d.id, label: d.label }))
        ),
      },
      {
        name: "priority",
        label: "Priority",
        type: "select",
        value: o.priority,
        options: PRIORITIES.map((p) => ({ value: p, label: p })),
      },
      {
        name: "status",
        label: "Status",
        type: "select",
        value: o.status,
        options: STATUSES.map((s) => ({ value: s, label: s })),
      },
      {
        name: "collected_at",
        label: "Sample collection date/time",
        type: "datetime-local",
        value: toLocalInput(o.collected_at),
      },
      {
        name: "diagnosis",
        label: "Diagnosis / ICD code",
        value: o.diagnosis || "",
      },
      {
        name: "notes",
        label: "Clinical notes for lab",
        type: "textarea",
        value: o.notes || "",
      }
    );
    mcModal({
      title: "Edit order " + o.id,
      wide: true,
      submit: "Save changes",
      fields: fields,
      subtitle:
        o.patient +
        " · " +
        o.test +
        (o.has_result
          ? " (patient and test are locked because results exist)"
          : ""),
      onSubmit: async function (v) {
        const body = {
          doctor_id: v.doctor_id || null,
          priority: v.priority,
          status: v.status,
          collected_at: v.collected_at ? toIso(v.collected_at) : null,
          diagnosis: v.diagnosis || null,
          notes: v.notes || null,
        };
        if ("patient_id" in v) body.patient_id = v.patient_id;
        if ("lab_test_id" in v) body.lab_test_id = v.lab_test_id;
        await api.put("/lab/orders/" + pk, body);
        mcToast("Order " + o.id + " updated.");
        await loadAll();
      },
    });
  }

  /* ---------------------------------------------------------------- results (cards) */
  const flagClass = (f) =>
    f === "H" ? "flag-high" : f === "L" ? "flag-low" : "flag-normal";
  const flagText = (f) => (f === "H" ? " ↑" : f === "L" ? " ↓" : "");

  function resultCard(r) {
    const abnormal = r.rows.some((x) => x.flag === "H" || x.flag === "L");
    const flag = r.critical
      ? '<span class="pill pill-red"><i class="ti ti-alert-triangle" style="font-size:10px"></i> Critical flag</span>'
      : abnormal
        ? '<span class="pill pill-amber">Abnormal values</span>'
        : '<span class="pill pill-green">Normal range</span>';
    const b = (act, icon, label, cls) =>
      '<button class="btn ' +
      (cls || "") +
      '" data-ract="' +
      act +
      '" data-id="' +
      esc(r.pk) +
      '" style="font-size:11px;padding:5px 10px"><i class="ti ti-' +
      icon +
      '"></i> ' +
      label +
      "</button>";
    const actions =
      b("print", "printer", "Print") +
      (can.edit() ? b("edit", "edit", "Edit results") : "") +
      (can.edit() && r.status === "Ready"
        ? b("deliver", "send", "Mark delivered", "primary")
        : "") +
      (can.del() ? b("delete", "trash", "Delete results", "danger") : "");
    return (
      '<div class="result-card" id="res-' +
      esc(r.pk) +
      '"><div class="result-header"><div style="flex:1">' +
      '<div style="display:flex;align-items:center;gap:10px;margin-bottom:4px;flex-wrap:wrap"><span class="result-id">' +
      esc(r.id) +
      "</span>" +
      flag +
      '<span class="pill ' +
      (PILL[r.status] || "pill-blue") +
      '">' +
      esc(r.status) +
      "</span></div>" +
      '<div class="result-patient">' +
      esc(r.patient) +
      "</div>" +
      '<div class="result-meta">' +
      esc(r.test) +
      " · Ordered by " +
      esc(r.doctor) +
      " · " +
      esc(r.date) +
      (r.reported ? " · Reported " + esc(r.reported) : "") +
      "</div></div>" +
      '<div class="result-actions">' +
      actions +
      "</div></div>" +
      '<table class="result-table"><thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Reference range</th><th>Flag</th></tr></thead><tbody>' +
      r.rows
        .map(
          (row) =>
            "<tr><td>" +
            esc(row.param) +
            "</td>" +
            '<td class="' +
            flagClass(row.flag) +
            '" style="' +
            mono +
            'font-size:13px">' +
            esc(row.value) +
            flagText(row.flag) +
            "</td>" +
            '<td style="' +
            mono +
            'font-size:11px;color:var(--muted)">' +
            esc(row.unit) +
            '</td><td class="ref-range">' +
            esc(row.ref) +
            "</td>" +
            "<td>" +
            (row.flag === "H"
              ? '<span class="pill pill-red">HIGH</span>'
              : row.flag === "L"
                ? '<span class="pill pill-blue">LOW</span>'
                : '<span class="pill pill-green">Normal</span>') +
            "</td></tr>"
        )
        .join("") +
      "</tbody></table></div>"
    );
  }

  function renderResults() {
    $("resultsList").innerHTML = state.results.length
      ? state.results.map(resultCard).join("")
      : '<div class="empty-state"><i class="ti ti-clipboard-off"></i><p>No results have been recorded yet. Open an order and choose Enter results.</p></div>';
  }

  $("resultsList").addEventListener("click", async function (e) {
    const b = e.target.closest("button[data-ract]");
    if (!b) return;
    const r = resultById(b.dataset.id);
    if (!r) return;
    if (b.dataset.ract === "print") return printResult(r);
    if (b.dataset.ract === "edit") return resultModal(r.pk);
    if (b.dataset.ract === "deliver") {
      return mcRun(b, async function () {
        await api.put("/lab/orders/" + r.pk, { status: "Delivered" });
        mcToast(r.id + " marked as delivered.");
        await loadAll();
      });
    }
    if (b.dataset.ract === "delete") {
      if (
        !(await mcConfirm(
          "Delete the results of " +
            r.id +
            "? The order goes back to Processing.",
          { title: "Delete results", confirm: "Delete results" }
        ))
      )
        return;
      await mcRun(null, async function () {
        await api.del("/lab/orders/" + r.pk + "/result");
        mcToast("Results of " + r.id + " deleted.");
        await loadAll();
      });
    }
  });

  function printResult(r) {
    printDoc(
      "Lab result " + r.id,
      '<h1>Mozone Healthcare — Laboratory report</h1><div class="muted">' +
        esc(r.id) +
        " · ordered " +
        esc(r.date) +
        (r.reported ? " · reported " + esc(r.reported) : "") +
        "</div>" +
        "<h2>" +
        esc(r.patient) +
        " (" +
        esc(r.patient_code || "") +
        ")</h2><p>" +
        esc(r.test) +
        " · requested by " +
        esc(r.doctor) +
        "</p>" +
        (r.critical ? '<p class="hi">CRITICAL RESULT</p>' : "") +
        "<table><thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Reference range</th><th>Flag</th></tr></thead><tbody>" +
        r.rows
          .map(
            (x) =>
              "<tr><td>" +
              esc(x.param) +
              '</td><td class="' +
              (x.flag === "H" ? "hi" : x.flag === "L" ? "lo" : "") +
              '">' +
              esc(x.value) +
              "</td><td>" +
              esc(x.unit) +
              "</td><td>" +
              esc(x.ref) +
              "</td><td>" +
              (x.flag === "H" ? "HIGH" : x.flag === "L" ? "LOW" : "Normal") +
              "</td></tr>"
          )
          .join("") +
        "</tbody></table>"
    );
  }

  /* ---------------------------------------------------------------- enter / edit results (modal) */
  function rrRow(r) {
    const flag = (r && r.flag) || "N";
    return (
      '<tr class="rr">' +
      '<td><input class="rr-param" value="' +
      esc(r.param) +
      '" placeholder="e.g. WBC" /></td>' +
      '<td><input class="rr-value" value="' +
      esc(r.value) +
      '" placeholder="e.g. 11.2" /></td>' +
      '<td><input class="rr-unit" value="' +
      esc(r.unit) +
      '" placeholder="e.g. g/dL" /></td>' +
      '<td><input class="rr-ref" value="' +
      esc(r.ref) +
      '" placeholder="e.g. 4.0–10.0" /></td>' +
      '<td><select class="rr-flag"><option value="N"' +
      (flag === "N" ? " selected" : "") +
      '>Normal</option><option value="H"' +
      (flag === "H" ? " selected" : "") +
      '>High</option><option value="L"' +
      (flag === "L" ? " selected" : "") +
      ">Low</option></select></td>" +
      '<td><button type="button" class="btn" data-rr="del" title="Remove row" style="padding:4px 8px"><i class="ti ti-x"></i></button></td></tr>'
    );
  }
  const blankRow = () => ({
    param: "",
    value: "",
    unit: "",
    ref: "",
    flag: "N",
  });

  function resultModal(pk) {
    const o = orderById(pk);
    if (!o) return mcToast("Order not found.", "err");
    const ex = resultById(pk);
    const rows = ex && ex.rows.length ? ex.rows : [blankRow()];
    const intro =
      '<div class="rr-wrap"><table class="rr-table"><thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Reference range</th><th>Flag</th><th></th></tr></thead><tbody>' +
      rows.map(rrRow).join("") +
      "</tbody></table>" +
      '<button type="button" class="btn" data-rr="add" style="margin-top:8px"><i class="ti ti-plus"></i> Add parameter</button>' +
      '<label style="display:flex;gap:8px;align-items:center;margin-top:12px;font-size:12px"><input type="checkbox" class="rr-critical"' +
      (ex && ex.critical ? " checked" : "") +
      ' style="accent-color:var(--red)"> Critical result — notify the doctor immediately</label></div>';
    let m;
    m = mcModal({
      title: ex ? "Edit results" : "Enter results",
      subtitle: o.id + " — " + o.patient + " · " + o.test,
      wide: true,
      intro: intro,
      fields: [],
      submit: "Save results",
      onSubmit: async function () {
        const out = [];
        m.el.querySelectorAll("tr.rr").forEach(function (tr) {
          const g = (c) => tr.querySelector(c).value.trim();
          const row = {
            param: g(".rr-param"),
            value: g(".rr-value"),
            unit: g(".rr-unit"),
            ref: g(".rr-ref"),
            flag: g(".rr-flag"),
          };
          if (row.param || row.value) out.push(row);
        });
        if (!out.length) throw new Error("Add at least one result row.");
        if (out.some((r) => !r.param || !r.value))
          throw new Error("Every row needs a parameter and a result.");
        await api.post("/lab/orders/" + pk + "/result", {
          critical: m.el.querySelector(".rr-critical").checked,
          rows: out,
        });
        mcToast("Results saved for " + o.id + ".");
        await loadAll();
        switchTab("results");
      },
    });
    m.el.addEventListener("click", function (e) {
      const t = e.target.closest("[data-rr]");
      if (!t) return;
      if (t.dataset.rr === "add")
        m.el
          .querySelector(".rr-table tbody")
          .insertAdjacentHTML("beforeend", rrRow(blankRow()));
      else if (m.el.querySelectorAll("tr.rr").length > 1)
        t.closest("tr").remove();
    });
  }

  /* ---------------------------------------------------------------- new order form */
  function renderOrderForm() {
    const L = state.lookups;
    fillSelect("#ordPatient", L.patients || [], {
      value: "id",
      label: "label",
      placeholder: "Select patient",
    });
    fillSelect("#ordDoctor", L.doctors || [], {
      value: "id",
      label: "label",
      placeholder: "Select doctor",
    });
    renderPicker();
  }

  function renderPicker() {
    const box = $("testCheckboxes");
    if (!state.tests.length) {
      box.innerHTML =
        '<div class="muted-note">The catalogue is empty. Use "Add new test" to create the first test.</div>';
      updateSummary();
      return;
    }
    const q = $("testSearch").value.trim().toLowerCase();
    const list = state.tests.filter(
      (t) => !q || (t.name + " " + t.cat).toLowerCase().indexOf(q) !== -1
    );
    if (!list.length) {
      box.innerHTML =
        '<div class="muted-note">No tests match your search.</div>';
      updateSummary();
      return;
    }
    const groups = {};
    list.forEach(function (t) {
      (groups[t.cat] = groups[t.cat] || []).push(t);
    });
    box.innerHTML = Object.keys(groups)
      .sort()
      .map(function (cat) {
        return (
          '<div class="pick-group"><div class="pick-cat">' +
          esc(cat) +
          '</div><div class="pick-grid">' +
          groups[cat]
            .map(function (t) {
              const meta = [
                t.sample !== "—" ? t.sample : "",
                t.tat !== "—" ? t.tat : "",
                t.price > 0 ? mcMoney(t.price) : "",
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                '<label class="pick"><input type="checkbox" data-pk="' +
                esc(t.pk) +
                '"' +
                (state.picked.has(t.pk) ? " checked" : "") +
                ">" +
                "<span><b>" +
                esc(t.name) +
                "</b>" +
                (meta ? "<small>" + esc(meta) + "</small>" : "") +
                "</span></label>"
              );
            })
            .join("") +
          "</div></div>"
        );
      })
      .join("");
    updateSummary();
  }
  window.filterPicker = renderPicker;

  function updateSummary() {
    const picked = state.tests.filter((t) => state.picked.has(t.pk));
    const total = picked.reduce((s, t) => s + (t.price || 0), 0);
    $("testSummary").textContent = picked.length
      ? picked.length +
        " test" +
        (picked.length === 1 ? "" : "s") +
        " selected" +
        (total > 0 ? " · estimated " + mcMoney(total) : "")
      : "No tests selected";
  }

  $("testCheckboxes").addEventListener("change", function (e) {
    const c = e.target.closest("input[data-pk]");
    if (!c) return;
    if (c.checked) state.picked.add(c.dataset.pk);
    else state.picked.delete(c.dataset.pk);
    updateSummary();
  });

  window.submitOrder = async function (btn) {
    const root = $("orderForm");
    mcForm.clearErrors(root);
    const d = mcForm.collect(root),
      tests = Array.from(state.picked);
    const errs = {};
    if (!d.patient_id) errs.patient_id = ["Select a patient."];
    if (!d.doctor_id) errs.doctor_id = ["Select the requesting doctor."];
    if (Object.keys(errs).length) {
      mcForm.showErrors(root, errs);
      return mcToast("Complete the highlighted fields.", "err");
    }
    if (!tests.length) return mcToast("Select at least one test.", "err");
    const body = {
      patient_id: d.patient_id,
      doctor_id: d.doctor_id,
      priority: d.priority || "Routine",
      lab_test_ids: tests,
    };
    if (d.collected_at) body.collected_at = toIso(d.collected_at);
    if (d.diagnosis) body.diagnosis = d.diagnosis;
    if (d.notes) body.notes = d.notes;
    await mcRun(btn, async function () {
      let r;
      try {
        r = await api.post("/lab/orders", body);
      } catch (e) {
        if (e && e.errors) mcForm.showErrors(root, e.errors);
        throw e;
      }
      const arr = Array.isArray(r) ? r : [r];
      mcToast(
        arr.length +
          " order" +
          (arr.length === 1 ? "" : "s") +
          " created: " +
          arr.map((o) => o.id).join(", ") +
          "."
      );
      window.resetOrder();
      await loadAll();
      switchTab("orders");
    });
  };

  window.resetOrder = function () {
    mcForm.reset("#orderForm");
    state.picked.clear();
    $("testSearch").value = "";
    document.querySelector("#orderForm [name=collected_at]").value = nowLocal();
    renderPicker();
  };

  /* ---------------------------------------------------------------- test catalogue */
  function renderCatalogue() {
    const q = $("catSearch").value.trim().toLowerCase(),
      cat = $("catFilter").value;
    const rows = state.tests.filter(
      (t) =>
        (!q || (t.name + " " + t.cat).toLowerCase().indexOf(q) !== -1) &&
        (!cat || t.cat === cat)
    );
    $("catTable").innerHTML = rows.length
      ? rows
          .map(function (t) {
            const btn = (act, icon, title, cls) =>
              '<button class="btn ' +
              (cls || "") +
              '" data-tact="' +
              act +
              '" data-id="' +
              esc(t.pk) +
              '" title="' +
              title +
              '" style="padding:4px 8px;font-size:11px"><i class="ti ti-' +
              icon +
              '"></i></button>';
            return (
              "<tr><td><strong>" +
              esc(t.name) +
              '</strong></td><td style="font-size:11px;color:var(--muted)">' +
              esc(t.cat) +
              "</td>" +
              '<td style="font-size:12px;color:var(--muted)">' +
              esc(t.sample) +
              "</td>" +
              '<td style="' +
              mono +
              'font-size:12px;color:var(--accent)">' +
              esc(t.tat) +
              "</td>" +
              '<td style="font-size:11px;color:var(--muted)">' +
              esc(t.ref) +
              "</td>" +
              '<td style="' +
              mono +
              'font-weight:600">' +
              mcMoney(t.price) +
              "</td><td>" +
              t.orders +
              "</td>" +
              '<td><div style="display:flex;gap:5px">' +
              (can.edit() ? btn("edit", "edit", "Edit test") : "") +
              (can.del()
                ? btn("delete", "trash", "Delete test", "danger")
                : "") +
              "</div></td></tr>"
            );
          })
          .join("")
      : emptyRow(
          8,
          state.tests.length
            ? "No tests match your search."
            : "The catalogue is empty. Use Add test to create the first one."
        );
  }
  window.filterCatalogue = renderCatalogue;

  $("catTable").addEventListener("click", function (e) {
    const b = e.target.closest("button[data-tact]");
    if (!b) return;
    const t = state.tests.find((x) => x.pk === b.dataset.id);
    if (!t) return;
    if (b.dataset.tact === "edit") testModal(t);
    else deleteTest(t);
  });

  /** Add or edit a catalogue test. opts.pick = also tick it on the New order form. */
  function testModal(t, opts) {
    opts = opts || {};
    if (!state.categories.length) {
      mcToast("Add a test category first.", "warn");
      switchTab("categories");
      return;
    }
    const catOpts = [{ value: "", label: "Select category" }].concat(
      state.categories.map((c) => ({ value: c.name, label: c.name }))
    );
    const val = (x) => (x && x !== "—" ? x : "");
    mcModal({
      title: t ? "Edit test" : "Add test",
      wide: true,
      submit: t ? "Save changes" : "Add test",
      subtitle: t
        ? t.name
        : opts.pick
          ? "It is saved to the catalogue and selected for this order."
          : "Add a test to the catalogue.",
      fields: [
        {
          name: "name",
          label: "Test name",
          required: true,
          value: t ? t.name : "",
          placeholder: "e.g. Malaria RDT",
        },
        {
          name: "category",
          label: "Category",
          type: "select",
          required: true,
          options: catOpts,
          value: t ? t.cat : "",
        },
        {
          name: "sample",
          label: "Sample type",
          value: t ? val(t.sample) : "",
          placeholder: "e.g. Blood (EDTA)",
        },
        {
          name: "turnaround",
          label: "Turnaround time",
          value: t ? val(t.tat) : "",
          placeholder: "e.g. 2–4 hrs",
        },
        {
          name: "reference_range",
          label: "Reference range",
          full: true,
          value: t ? val(t.ref) : "",
          placeholder: "e.g. WBC 4.0–10.0 x10⁹/L",
        },
        {
          name: "price",
          label: "Price (KSh)",
          type: "number",
          step: "0.01",
          min: 0,
          value: t ? t.price : "",
        },
      ],
      onSubmit: async function (v) {
        if (t) {
          await api.put("/lab/catalogue/" + t.pk, nullify(v));
          mcToast(v.name + " updated.");
        } else {
          const r = await api.post("/lab/catalogue", clean(v));
          if (opts.pick && r && r.pk) state.picked.add(r.pk);
          mcToast(v.name + " added to the catalogue.");
        }
        await loadAll();
      },
    });
  }

  window.addTest = function () {
    testModal(null);
  };
  window.addTestFromOrder = function () {
    testModal(null, { pick: true });
  };

  async function deleteTest(t) {
    if (t.orders > 0)
      return mcToast(
        t.name +
          " has " +
          t.orders +
          " order" +
          (t.orders === 1 ? "" : "s") +
          " against it and cannot be deleted.",
        "err"
      );
    if (
      !(await mcConfirm(
        'Delete the test "' + t.name + '"? This cannot be undone.',
        { title: "Delete test", confirm: "Delete test" }
      ))
    )
      return;
    await mcRun(null, async function () {
      await api.del("/lab/catalogue/" + t.pk);
      mcToast(t.name + " deleted.");
      await loadAll();
    });
  }

  /* ---------------------------------------------------------------- categories */
  function renderCategories() {
    $("categoryTable").innerHTML = state.categories.length
      ? state.categories
          .map(function (c) {
            const btn = (act, icon, title, cls) =>
              '<button class="btn ' +
              (cls || "") +
              '" data-cact="' +
              act +
              '" data-id="' +
              esc(c.pk) +
              '" title="' +
              title +
              '" style="padding:4px 8px;font-size:11px"><i class="ti ti-' +
              icon +
              '"></i></button>';
            return (
              "<tr><td><strong>" +
              esc(c.name) +
              '</strong></td><td style="font-size:12px;color:var(--muted)">' +
              esc(c.description || "—") +
              "</td><td>" +
              c.tests +
              "</td>" +
              '<td><div style="display:flex;gap:5px">' +
              (can.edit() ? btn("edit", "edit", "Edit category") : "") +
              (can.del()
                ? btn("delete", "trash", "Delete category", "danger")
                : "") +
              "</div></td></tr>"
            );
          })
          .join("")
      : emptyRow(
          4,
          "No categories yet. Use Add category to create the first one."
        );
  }

  $("categoryTable").addEventListener("click", function (e) {
    const b = e.target.closest("button[data-cact]");
    if (!b) return;
    const c = state.categories.find((x) => x.pk === b.dataset.id);
    if (!c) return;
    if (b.dataset.cact === "edit") categoryModal(c);
    else deleteCategory(c);
  });

  function categoryModal(c) {
    mcModal({
      title: c ? "Edit category" : "Add category",
      submit: c ? "Save changes" : "Add category",
      subtitle: c
        ? "Renaming also renames it on its " +
          c.tests +
          " test" +
          (c.tests === 1 ? "" : "s") +
          "."
        : "For example: Haematology, Parasitology, Hormones.",
      fields: [
        {
          name: "name",
          label: "Category name",
          required: true,
          value: c ? c.name : "",
          placeholder: "e.g. Parasitology",
        },
        {
          name: "description",
          label: "Description (optional)",
          type: "textarea",
          value: c ? c.description || "" : "",
          rows: 2,
        },
      ],
      onSubmit: async function (v) {
        if (c) {
          await api.put("/lab/categories/" + c.pk, nullify(v));
          mcToast("Category updated.");
        } else {
          await api.post("/lab/categories", clean(v));
          mcToast(v.name + " added.");
        }
        await loadAll();
      },
    });
  }
  window.addCategory = function () {
    categoryModal(null);
  };

  async function deleteCategory(c) {
    if (c.tests > 0)
      return mcToast(
        c.name +
          " still has " +
          c.tests +
          " test" +
          (c.tests === 1 ? "" : "s") +
          ". Move or delete them first.",
        "err"
      );
    if (
      !(await mcConfirm('Delete the category "' + c.name + '"?', {
        title: "Delete category",
        confirm: "Delete category",
      }))
    )
      return;
    await mcRun(null, async function () {
      await api.del("/lab/categories/" + c.pk);
      mcToast(c.name + " deleted.");
      await loadAll();
    });
  }

  /* ---------------------------------------------------------------- boot */
  async function init() {
    $("ordTable").innerHTML = emptyRow(9, "Loading orders…");
    $("pendTable").innerHTML = emptyRow(8, "Loading…");
    $("resultsList").innerHTML =
      '<div class="empty-state"><p>Loading results…</p></div>';
    document.querySelector("#orderForm [name=collected_at]").value = nowLocal();
    if (!can.create()) {
      ["addTestBtn", "addCategoryBtn", "addOrderTestBtn"].forEach(
        function (id) {
          $(id).style.display = "none";
        }
      );
      $("submitOrderBtn").disabled = true;
      $("submitOrderBtn").title = "Your role cannot create lab orders.";
    }
    try {
      await loadAll();
    } catch (e) {
      $("ordTable").innerHTML = emptyRow(9, mcFirstError(e));
      $("pendTable").innerHTML = emptyRow(8, mcFirstError(e));
      $("resultsList").innerHTML =
        '<div class="empty-state"><p>' + esc(mcFirstError(e)) + "</p></div>";
      throw e;
    }
  }
  mcRun(null, init);
})();
