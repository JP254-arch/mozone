/* ==========================================================================
   MediCore HMS — Billing page. Live data only: there is no mock or sample data here. All amounts are Kenyan shillings (KSh).
     GET  /billing/summary · invoices · payments · claims · insurers · patients?q=   GET /billing/invoices/{id}
     POST /billing/invoices · invoices/{id}/payments · invoices/{id}/status · claims
     PUT  /billing/invoices/{id} · payments/{id} · claims/{id}      DELETE on invoices, payments and claims
   Who can do what comes from the role's Billing level (Settings → Roles): view / create / edit / delete.
   Helpers from js/shared.js and js/combo.js: switchTab, mcEsc, mcMoney, mcToast, mcRun, mcForm, fillSelect, mcModal, mcConfirm,
   mcCan, mcFirstError, mcCombo, mcComboRefresh
   ========================================================================== */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = mcEsc;
  const money = (n) => mcMoney(Number(n) || 0);
  const mono = "font-family:'DM Mono',monospace;";
  const can = {
    create: () => mcCan("billing", "create"),
    edit: () => mcCan("billing", "edit"),
    del: () => mcCan("billing", "delete"),
  };
  const PILL = {
    Paid: "pill-green",
    Pending: "pill-amber",
    Overdue: "pill-red",
    Partial: "pill-blue",
    Cancelled: "pill-gray",
    Draft: "pill-gray",
    Completed: "pill-green",
    Failed: "pill-red",
    Refunded: "pill-gray",
    Submitted: "pill-blue",
    Approved: "pill-green",
    Rejected: "pill-red",
  };
  const METHODS = [
    "Cash",
    "M-Pesa",
    "Card",
    "Bank transfer",
    "Insurance",
    "Cheque",
  ];
  const PAY_STATUS = ["Completed", "Pending", "Failed", "Refunded"];
  const CLAIM_STATUS = ["Pending", "Submitted", "Approved", "Rejected"];
  const SIZES = [10, 25, 50];

  const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
  const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const pad = (n) => String(n).padStart(2, "0");
  const isoDate = (d) =>
    d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const todayIso = () => isoDate(new Date());
  const addDays = (iso, n) => {
    const d = new Date(iso + "T00:00:00");
    d.setDate(d.getDate() + n);
    return isoDate(d);
  };
  const fmtDate = (v) => {
    if (!v) return "—";
    const d = new Date(String(v).length === 10 ? v + "T00:00:00" : v);
    return isNaN(d)
      ? "—"
      : d.toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        });
  };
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
  const emptyRow = (cols, m) =>
    '<tr><td colspan="' +
    cols +
    '" style="text-align:center;color:var(--muted);padding:28px 12px;">' +
    esc(m) +
    "</td></tr>";
  const emptyBox = (icon, m) =>
    '<div class="empty-state"><i class="ti ti-' +
    icon +
    '"></i><p>' +
    esc(m) +
    "</p></div>";

  const state = {
    stats: null,
    lookups: { doctors: [], tests: [], medicines: [] },
    lists: {
      inv: {
        rows: [],
        total: 0,
        page: 1,
        per: 10,
        pages: 1,
        seq: 0,
        loaded: true,
      },
      pay: {
        rows: [],
        total: 0,
        page: 1,
        per: 10,
        pages: 1,
        seq: 0,
        loaded: false,
      },
      clm: {
        rows: [],
        total: 0,
        page: 1,
        per: 10,
        pages: 1,
        seq: 0,
        loaded: false,
      },
    },
    editing: null,
    preview: null,
    insurersLoaded: false,
  };

  function printDoc(title, body) {
    const w = window.open("", "_blank", "width=900,height=900");
    if (!w) return mcToast("Allow pop-ups for this site to print.", "warn");
    w.document.write(
      '<!doctype html><html><head><meta charset="utf-8"><title>' +
        esc(title) +
        "</title><style>" +
        "body{font-family:Arial,sans-serif;padding:28px;color:#111}h1{font-size:20px;margin:0 0 2px}h2{font-size:13px;margin:18px 0 6px;text-transform:uppercase;letter-spacing:.05em;color:#555}" +
        "table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:6px 8px;font-size:12px;text-align:left}th{background:#f1f1f1}.r{text-align:right}.c{text-align:center}" +
        ".muted{color:#666;font-size:12px}p{font-size:13px;margin:3px 0}.tot{width:280px;margin-left:auto;margin-top:12px}.tot td{border:none;padding:3px 0}.tot .g td{border-top:2px solid #333;font-weight:bold;font-size:14px;padding-top:8px}" +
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

  /* ---------------------------------------------------------------- pagination (server side, for the three lists) */
  function pagerHtml(key) {
    const L = state.lists[key];
    if (!L.total) return "";
    const from = (L.page - 1) * L.per + 1,
      to = Math.min(L.total, L.page * L.per);
    const set = new Set([1, L.pages, L.page - 1, L.page, L.page + 1]),
      nums = [];
    Array.from(set)
      .filter((n) => n >= 1 && n <= L.pages)
      .sort((a, b) => a - b)
      .forEach(function (n, i, arr) {
        if (i && n - arr[i - 1] > 1) nums.push('<span class="pg-gap">…</span>');
        nums.push(
          '<button class="btn pg' +
            (n === L.page ? " on" : "") +
            '" data-pgkey="' +
            key +
            '" data-pg="' +
            n +
            '">' +
            n +
            "</button>"
        );
      });
    return (
      '<span class="pager-info">Showing ' +
      from +
      "–" +
      to +
      " of " +
      L.total +
      '</span><div class="pager-btns">' +
      '<button class="btn pg" data-pgkey="' +
      key +
      '" data-pg="' +
      (L.page - 1) +
      '"' +
      (L.page <= 1 ? " disabled" : "") +
      '><i class="ti ti-chevron-left"></i></button>' +
      nums.join("") +
      '<button class="btn pg" data-pgkey="' +
      key +
      '" data-pg="' +
      (L.page + 1) +
      '"' +
      (L.page >= L.pages ? " disabled" : "") +
      '><i class="ti ti-chevron-right"></i></button></div>' +
      '<select class="filter pg-size" data-sizekey="' +
      key +
      '">' +
      SIZES.map(
        (n) =>
          '<option value="' +
          n +
          '"' +
          (n === L.per ? " selected" : "") +
          ">" +
          n +
          " per page</option>"
      ).join("") +
      "</select>"
    );
  }
  const LOADERS = {
    inv: () => loadInv(),
    pay: () => loadPay(),
    clm: () => loadClm(),
  };
  document.addEventListener("click", function (e) {
    const b = e.target.closest("button[data-pgkey]");
    if (!b || b.disabled) return;
    state.lists[b.dataset.pgkey].page = parseInt(b.dataset.pg, 10);
    mcRun(null, LOADERS[b.dataset.pgkey]);
  });
  document.addEventListener("change", function (e) {
    const s = e.target.closest("select[data-sizekey]");
    if (!s) return;
    const L = state.lists[s.dataset.sizekey];
    L.per = parseInt(s.value, 10);
    L.page = 1;
    mcRun(null, LOADERS[s.dataset.sizekey]);
  });

  async function fetchList(key, path, params) {
    const L = state.lists[key],
      seq = ++L.seq;
    const r = await api.get(
      path,
      Object.assign({ page: L.page, per_page: L.per }, params)
    );
    if (seq !== L.seq) return null;
    Object.assign(L, {
      rows: r.rows,
      total: r.total,
      page: r.page,
      pages: r.pages,
      loaded: true,
    });
    return r;
  }
  const timers = {};
  function debounced(key, fn, immediate) {
    state.lists[key].page = 1;
    clearTimeout(timers[key]);
    if (immediate) mcRun(null, fn);
    else
      timers[key] = setTimeout(function () {
        mcRun(null, fn);
      }, 300);
  }

  /* ---------------------------------------------------------------- stats */
  async function loadStats() {
    state.stats = await api.get("/billing/summary");
    renderStats();
  }
  function renderStats() {
    const s = state.stats,
      set = (id, v) => {
        $(id).textContent = v;
      };
    set("stRevenue", money(s.revenue_today));
    const y = s.revenue_yesterday,
      sub = $("stRevenueSub");
    if (y > 0) {
      const pct = ((s.revenue_today - y) / y) * 100;
      sub.textContent =
        (pct >= 0 ? "↑ " : "↓ ") +
        Math.abs(pct).toFixed(0) +
        "% vs yesterday · " +
        money(s.revenue_month) +
        " this month";
      sub.style.color = pct >= 0 ? "var(--green)" : "var(--red)";
    } else {
      sub.textContent =
        "Yesterday " +
        money(y) +
        " · " +
        money(s.revenue_month) +
        " this month";
      sub.style.color = "";
    }
    set("stPaid", s.paid_week);
    set("stPaidSub", "this week · " + s.paid_total + " paid in all");
    set("stPending", money(s.pending_amount));
    set(
      "stPendingSub",
      plural(s.pending_count, "invoice") + " awaiting payment"
    );
    set("stOverdue", money(s.overdue_amount));
    set(
      "stOverdueSub",
      plural(s.overdue_count, "invoice") +
        (s.overdue_30 ? " · " + s.overdue_30 + " over 30 days" : "")
    );
    $("stOverdueSub").style.color = s.overdue_count ? "var(--red)" : "";
  }

  /* ---------------------------------------------------------------- invoices list */
  async function loadInv() {
    const r = await fetchList("inv", "/billing/invoices", {
      q: $("invSearch").value.trim(),
      status: $("invStatus").value,
      type: $("invType").value,
      from: $("invFrom").value,
      to: $("invTo").value,
    });
    if (!r) return;
    $("invSummary").textContent =
      plural(r.total, "invoice") +
      " · billed " +
      money(r.sum_billed) +
      " · still owed " +
      money(r.sum_balance);
    renderInv();
  }
  window.filterInv = (now) => debounced("inv", loadInv, now);

  function invActions(i) {
    const b = (act, icon, title, cls) =>
      '<button class="btn ' +
      (cls || "") +
      '" data-iact="' +
      act +
      '" data-id="' +
      esc(i.pk) +
      '" title="' +
      title +
      '" style="padding:4px 8px;font-size:11px"><i class="ti ti-' +
      icon +
      '"></i></button>';
    let h = b("view", "eye", "View invoice");
    if (can.create() && i.status !== "Paid" && i.status !== "Cancelled")
      h += b("pay", "cash", "Record a payment", "success");
    if (can.edit() && i.status !== "Cancelled")
      h += b("edit", "edit", "Edit invoice");
    if (can.edit()) h += b("status", "adjustments", "Change status");
    h +=
      b("print", "printer", "Print") +
      b("statement", "file-text", "Patient statement");
    if (can.del()) h += b("delete", "trash", "Delete", "danger");
    return '<div class="act-row">' + h + "</div>";
  }

  function renderInv() {
    const L = state.lists.inv;
    $("invTable").innerHTML = L.rows.length
      ? L.rows
          .map(function (i) {
            const od = i.status === "Overdue";
            return (
              '<tr><td style="font-weight:700;color:var(--accent);font-size:12px;' +
              mono +
              '">' +
              esc(i.id) +
              "</td>" +
              "<td><strong>" +
              esc(i.patient) +
              '</strong><div class="sub-line">' +
              esc(i.patient_code || "") +
              "</div></td>" +
              '<td style="font-size:11px;color:var(--muted)">' +
              esc(i.type) +
              '</td><td style="font-size:12px;color:var(--muted)">' +
              esc(i.doctor) +
              "</td>" +
              '<td style="font-size:12px">' +
              esc(i.issued) +
              "</td>" +
              '<td style="font-size:12px;color:' +
              (od ? "var(--red)" : "var(--muted)") +
              '">' +
              esc(i.due) +
              (od
                ? '<div class="sub-line" style="color:var(--red)">' +
                  plural(i.overdue_days, "day") +
                  " late</div>"
                : "") +
              "</td>" +
              '<td style="font-weight:700;' +
              mono +
              '">' +
              money(i.total) +
              (i.paid > 0 && i.status !== "Paid" && i.status !== "Cancelled"
                ? '<div class="sub-line">paid ' +
                  money(i.paid) +
                  " · owes " +
                  money(i.balance) +
                  "</div>"
                : "") +
              "</td>" +
              '<td style="font-size:11px;color:var(--muted)">' +
              esc(i.insurance) +
              "</td>" +
              '<td><span class="pill ' +
              (PILL[i.status] || "pill-blue") +
              '">' +
              esc(i.status) +
              "</span></td><td>" +
              invActions(i) +
              "</td></tr>"
            );
          })
          .join("")
      : emptyRow(10, "No invoices match your filters.");
    $("pagerInv").innerHTML = pagerHtml("inv");
  }

  const findInv = (pk) => state.lists.inv.rows.find((x) => x.pk === pk);
  async function getInvoice(pk) {
    try {
      return await api.get("/billing/invoices/" + pk);
    } catch (e) {
      mcToast(mcFirstError(e), "err");
      return null;
    }
  }

  $("invTable").addEventListener("click", async function (e) {
    const b = e.target.closest("button[data-iact]");
    if (!b) return;
    const pk = b.dataset.id,
      i = findInv(pk);
    switch (b.dataset.iact) {
      case "view":
        return openInvoice(pk);
      case "pay":
        return i && payModal(i);
      case "edit":
        return startEditInvoice(pk);
      case "status":
        return i && statusModal(i);
      case "print": {
        const d = await getInvoice(pk);
        return d && printInvoice(d);
      }
      case "statement":
        return i && statementModal(i.patient_id, i.patient);
      case "delete":
        if (!i) return;
        if (
          !(await mcConfirm(
            "Delete invoice " +
              i.id +
              " for " +
              i.patient +
              " (" +
              money(i.total) +
              ")? This cannot be undone.",
            { title: "Delete invoice", confirm: "Delete invoice" }
          ))
        )
          return;
        return mcRun(null, async function () {
          await api.del("/billing/invoices/" + pk);
          mcToast("Invoice " + i.id + " deleted.");
          await refreshAll();
        });
    }
  });

  /* ---------------------------------------------------------------- payments */
  async function loadPay() {
    const r = await fetchList("pay", "/billing/payments", {
      q: $("paySearch").value.trim(),
      method: $("payMethod").value,
      status: $("payStatus").value,
      from: $("payFrom").value,
      to: $("payTo").value,
    });
    if (!r) return;
    $("paySummary").textContent =
      plural(r.total, "payment") + " · received " + money(r.sum_received);
    renderPay();
  }
  window.filterPay = (now) => debounced("pay", loadPay, now);

  function renderPay() {
    const L = state.lists.pay;
    const b = (act, icon, title, id, cls) =>
      '<button class="btn ' +
      (cls || "") +
      '" data-pact="' +
      act +
      '" data-id="' +
      esc(id) +
      '" title="' +
      title +
      '" style="padding:4px 8px;font-size:11px"><i class="ti ti-' +
      icon +
      '"></i></button>';
    $("payTable").innerHTML = L.rows.length
      ? L.rows
          .map(
            (p) =>
              '<tr><td style="font-size:11px;color:var(--muted);' +
              mono +
              '">' +
              esc(p.id) +
              "</td>" +
              '<td style="font-size:12px;color:var(--accent);' +
              mono +
              '">' +
              esc(p.inv || "—") +
              "</td><td><strong>" +
              esc(p.patient) +
              "</strong></td>" +
              '<td style="font-weight:700;' +
              mono +
              '">' +
              money(p.amount) +
              '</td><td style="font-size:11px;color:var(--muted)">' +
              esc(p.method) +
              "</td>" +
              '<td style="font-size:11px;color:var(--muted)">' +
              esc(p.reference || "—") +
              '</td><td style="font-size:12px;color:var(--muted)">' +
              esc(p.datetime) +
              "</td>" +
              '<td style="font-size:12px;color:var(--muted)">' +
              esc(p.by) +
              '</td><td><span class="pill ' +
              (PILL[p.status] || "pill-blue") +
              '">' +
              esc(p.status) +
              "</span></td>" +
              '<td><div class="act-row">' +
              (can.edit()
                ? b("edit", "edit", "Edit payment or change its status", p.pk)
                : "") +
              (p.invoice_id
                ? b("invoice", "file-invoice", "Open the invoice", p.invoice_id)
                : "") +
              (can.del()
                ? b("delete", "trash", "Delete payment", p.pk, "danger")
                : "") +
              "</div></td></tr>"
          )
          .join("")
      : emptyRow(10, "No payments match your filters.");
    $("pagerPay").innerHTML = pagerHtml("pay");
  }

  $("payTable").addEventListener("click", async function (e) {
    const b = e.target.closest("button[data-pact]");
    if (!b) return;
    if (b.dataset.pact === "invoice") return openInvoice(b.dataset.id);
    const p = state.lists.pay.rows.find((x) => x.pk === b.dataset.id);
    if (!p) return;
    if (b.dataset.pact === "edit") return paymentModal(p);
    if (
      !(await mcConfirm(
        "Delete payment " +
          p.id +
          " (" +
          money(p.amount) +
          ")? The invoice balance is recalculated.",
        { title: "Delete payment", confirm: "Delete payment" }
      ))
    )
      return;
    await mcRun(null, async function () {
      await api.del("/billing/payments/" + p.pk);
      mcToast("Payment " + p.id + " deleted.");
      await refreshAll();
    });
  });

  /** Record a new payment on an invoice. */
  function payModal(i) {
    mcModal({
      title: "Record payment",
      submit: "Save payment",
      subtitle: i.id + " · " + i.patient + " · owes " + money(i.balance),
      fields: [
        {
          name: "amount",
          label: "Amount (KSh)",
          type: "number",
          step: "0.01",
          min: 0,
          value: i.balance,
          required: true,
        },
        {
          name: "method",
          label: "Method",
          type: "select",
          value: "Cash",
          options: METHODS.map((m) => ({ value: m, label: m })),
        },
        {
          name: "reference",
          label: "Reference / M-Pesa code",
          placeholder: "e.g. QFH7XXXXXX",
        },
        {
          name: "paid_at",
          label: "Date & time received",
          type: "datetime-local",
          value: nowLocal(),
        },
        {
          name: "status",
          label: "Payment status",
          type: "select",
          value: "Completed",
          options: [
            { value: "Completed", label: "Completed (received)" },
            { value: "Pending", label: "Pending (e.g. cheque not cleared)" },
          ],
        },
        {
          name: "notes",
          label: "Notes (optional)",
          type: "textarea",
          rows: 2,
          value: "",
        },
      ],
      onSubmit: async function (v) {
        const body = {
          amount: parseFloat(v.amount),
          method: v.method,
          status: v.status,
        };
        if (v.reference) body.reference = v.reference;
        if (v.paid_at) body.paid_at = toIso(v.paid_at);
        if (v.notes) body.notes = v.notes;
        await api.post("/billing/invoices/" + i.pk + "/payments", body);
        mcToast(
          "Payment of " + money(body.amount) + " recorded on " + i.id + "."
        );
        await refreshAll();
      },
    });
  }

  /** Edit a payment, including its status. */
  function paymentModal(p) {
    mcModal({
      title: "Edit payment " + p.id,
      submit: "Save changes",
      subtitle: (p.inv || "Invoice") + " · " + p.patient,
      intro:
        '<p class="hint">Set the status to <b>Refunded</b> if the money was given back or reversed, or <b>Failed</b> if it never arrived. The invoice is recalculated straight away.</p>',
      fields: [
        {
          name: "amount",
          label: "Amount (KSh)",
          type: "number",
          step: "0.01",
          min: 0,
          value: p.amount,
          required: true,
        },
        {
          name: "method",
          label: "Method",
          type: "select",
          value: p.method,
          options: METHODS.map((m) => ({ value: m, label: m })),
        },
        {
          name: "reference",
          label: "Reference / M-Pesa code",
          value: p.reference || "",
        },
        {
          name: "paid_at",
          label: "Date & time received",
          type: "datetime-local",
          value: toLocalInput(p.paid_at),
        },
        {
          name: "status",
          label: "Status",
          type: "select",
          value: p.status,
          options: PAY_STATUS.map((s) => ({ value: s, label: s })),
        },
        {
          name: "notes",
          label: "Notes",
          type: "textarea",
          rows: 2,
          value: p.notes || "",
        },
      ],
      onSubmit: async function (v) {
        await api.put("/billing/payments/" + p.pk, {
          amount: parseFloat(v.amount),
          method: v.method,
          reference: v.reference || null,
          paid_at: v.paid_at ? toIso(v.paid_at) : null,
          status: v.status,
          notes: v.notes || null,
        });
        mcToast("Payment " + p.id + " updated.");
        await refreshAll();
      },
    });
  }

  /** Manual status changes. Pending, Partial, Overdue and Paid follow the payments by themselves. */
  function statusModal(i) {
    const opts = [];
    if (i.status === "Cancelled")
      opts.push({ value: "reopen", label: "Reopen this invoice" });
    else {
      if (i.balance > 0)
        opts.push({
          value: "pay_full",
          label: "Mark as paid in full (" + money(i.balance) + ")",
        });
      if (i.paid <= 0)
        opts.push({ value: "cancel", label: "Cancel this invoice" });
    }
    if (!opts.length) {
      return mcToast(
        "This invoice is paid in full. To undo a payment, set it to Refunded on the Payments tab.",
        "warn"
      );
    }
    const m = mcModal({
      title: "Change invoice status",
      submit: "Apply",
      subtitle: i.id + " · " + i.patient + " · now " + i.status,
      intro:
        '<p class="hint">Status is worked out from the payments and the due date: <b>Pending</b> (nothing paid), <b>Partial</b>, <b>Overdue</b> (something is owed after the due date) and <b>Paid</b>. ' +
        "To move an invoice to Partial or back to Pending, edit or refund its payments on the Payments tab." +
        (i.paid > 0 && i.status !== "Cancelled"
          ? " An invoice with payments cannot be cancelled until they are refunded."
          : "") +
        "</p>",
      fields: [
        {
          name: "action",
          label: "Action",
          type: "select",
          value: opts[0].value,
          options: opts,
        },
        {
          name: "method",
          label: "Payment method",
          type: "select",
          value: "Cash",
          options: METHODS.map((x) => ({ value: x, label: x })),
        },
        { name: "reference", label: "Reference / M-Pesa code", value: "" },
        {
          name: "reason",
          label: "Reason for cancelling",
          type: "textarea",
          rows: 2,
          value: "",
        },
      ],
      onSubmit: async function (v) {
        const body = { action: v.action };
        if (v.action === "pay_full") {
          body.method = v.method;
          if (v.reference) body.reference = v.reference;
        }
        if (v.action === "cancel" && v.reason) body.reason = v.reason;
        await api.post("/billing/invoices/" + i.pk + "/status", body);
        mcToast("Invoice " + i.id + " updated.");
        await refreshAll();
      },
    });
    const show = function () {
      const a = m.el.querySelector('[name="action"]').value;
      const vis = (n, on) => {
        m.el.querySelector('[name="' + n + '"]').closest(".fg").style.display =
          on ? "" : "none";
      };
      vis("method", a === "pay_full");
      vis("reference", a === "pay_full");
      vis("reason", a === "cancel");
    };
    m.el.querySelector('[name="action"]').addEventListener("change", show);
    show();
  }

  /* ---------------------------------------------------------------- patient live search (used by the invoice form and the claim window) */
  function wirePicker(root, onChoose) {
    const inp = root.querySelector(".pp-input"),
      list = root.querySelector(".pp-list"),
      val = root.querySelector(".pp-value"),
      chosen = root.querySelector(".pp-chosen");
    let timer,
      seq = 0,
      current = null;
    const search = async function () {
      const my = ++seq;
      try {
        const rows = await api.get("/billing/patients", {
          q: inp.value.trim(),
        });
        if (my !== seq) return;
        list._rows = rows;
        list.innerHTML = rows.length
          ? rows
              .map(
                (p) =>
                  '<div class="pp-item" data-id="' +
                  esc(p.id) +
                  '"><b>' +
                  esc(p.name) +
                  "</b><span>" +
                  esc(p.code) +
                  (p.phone ? " · " + esc(p.phone) : "") +
                  (p.balance > 0 ? " · owes " + esc(money(p.balance)) : "") +
                  "</span></div>"
              )
              .join("")
          : '<div class="pp-empty">No patients found</div>';
        list.hidden = false;
      } catch (e) {
        mcToast(mcFirstError(e), "err");
      }
    };
    function choose(p, silent) {
      current = p;
      val.value = p.id;
      list.hidden = true;
      inp.style.display = "none";
      chosen.hidden = false;
      chosen.innerHTML =
        "<div><b>" +
        esc(p.name) +
        "</b><span>" +
        esc(p.code || "") +
        (p.phone ? " · " + esc(p.phone) : "") +
        (p.insurance_provider ? " · " + esc(p.insurance_provider) : "") +
        (p.balance > 0 ? " · owes " + esc(money(p.balance)) : "") +
        '</span></div><button type="button" class="btn" data-change>Change</button>';
      if (!silent && onChoose) onChoose(p);
    }
    function clear(focus) {
      current = null;
      val.value = "";
      chosen.hidden = true;
      chosen.innerHTML = "";
      inp.style.display = "";
      inp.value = "";
      if (focus) inp.focus();
      if (onChoose) onChoose(null);
    }
    inp.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(search, 250);
    });
    inp.addEventListener("focus", search);
    inp.addEventListener("blur", function () {
      setTimeout(function () {
        list.hidden = true;
      }, 150);
    });
    list.addEventListener("mousedown", function (e) {
      const it = e.target.closest(".pp-item");
      if (!it) return;
      e.preventDefault();
      const p = (list._rows || []).find((x) => x.id === it.dataset.id);
      if (p) choose(p, false);
    });
    chosen.addEventListener("click", function (e) {
      if (e.target.closest("[data-change]")) clear(true);
    });
    return { choose: choose, clear: clear, get: () => current };
  }

  /* ---------------------------------------------------------------- create / edit invoice */
  let invPicker;
  const form = () => $("invForm");
  const field = (n) => form().querySelector('[name="' + n + '"]');

  function lineRow(it) {
    return (
      '<tr class="li"><td><input class="li-desc" value="' +
      esc(it.description || "") +
      '" placeholder="Service description" /></td>' +
      '<td><input class="li-qty" type="number" min="0.01" step="0.01" value="' +
      esc(it.quantity === undefined ? 1 : it.quantity) +
      '" /></td>' +
      '<td><input class="li-price" type="number" min="0" step="0.01" value="' +
      esc(it.unit_price === undefined ? "" : it.unit_price) +
      '" /></td>' +
      '<td class="li-total">KSh 0.00</td><td><button type="button" class="btn danger" data-li="del" title="Remove line" style="padding:4px 8px;font-size:11px">✕</button></td></tr>'
    );
  }
  window.addLine = function (it) {
    $("lineItems").insertAdjacentHTML(
      "beforeend",
      lineRow(it && it.description !== undefined ? it : {})
    );
    calc();
  };
  function readItems() {
    return Array.prototype.map.call(
      $("lineItems").querySelectorAll("tr.li"),
      (tr) => ({
        description: tr.querySelector(".li-desc").value.trim(),
        quantity: parseFloat(tr.querySelector(".li-qty").value) || 0,
        unit_price: parseFloat(tr.querySelector(".li-price").value) || 0,
      })
    );
  }
  /** Same sums the server does: subtotal − discount + tax = total; the insurer's share comes out of the total. */
  function calc() {
    const items = readItems();
    $("lineItems")
      .querySelectorAll("tr.li")
      .forEach(function (tr, i) {
        tr.querySelector(".li-total").textContent = money(
          items[i].quantity * items[i].unit_price
        );
      });
    const sub = r2(items.reduce((s, i) => s + i.quantity * i.unit_price, 0));
    const dp = Math.min(
        100,
        Math.max(0, parseFloat(field("discount_pct").value) || 0)
      ),
      tr = Math.min(100, Math.max(0, parseFloat(field("tax_rate").value) || 0));
    const disc = r2((sub * dp) / 100),
      tax = r2(((sub - disc) * tr) / 100),
      total = r2(sub - disc + tax);
    const ins = Math.min(
      total,
      Math.max(0, parseFloat(field("insurance_covered").value) || 0)
    );
    $("totSub").textContent = money(sub);
    $("totDisc").textContent = "- " + money(disc);
    $("totTax").textContent = money(tax);
    $("totTotal").textContent = money(total);
    $("totIns").textContent = money(ins);
    $("totPatient").textContent = money(total - ins);
    return {
      items: items,
      sub: sub,
      dp: dp,
      disc: disc,
      tr: tr,
      tax: tax,
      total: total,
      ins: ins,
    };
  }
  form().addEventListener("input", function (e) {
    if (
      e.target.matches(
        '.li-desc, .li-qty, .li-price, [name="discount_pct"], [name="tax_rate"], [name="insurance_covered"]'
      )
    )
      calc();
  });
  $("lineItems").addEventListener("click", function (e) {
    const b = e.target.closest('[data-li="del"]');
    if (!b) return;
    if ($("lineItems").querySelectorAll("tr.li").length > 1)
      b.closest("tr").remove();
    else
      b.closest("tr")
        .querySelectorAll("input")
        .forEach((x) => {
          x.value = "";
        });
    calc();
  });

  function setupCatalogue() {
    const L = state.lookups;
    fillSelect("#addTest", L.tests || [], {
      value: "id",
      label: (t) => t.name + (t.price ? " — " + money(t.price) : ""),
      placeholder: "Choose a test…",
    });
    fillSelect("#addMed", L.medicines || [], {
      value: "id",
      label: (m) => m.label + (m.price ? " — " + money(m.price) : ""),
      placeholder: "Choose a medicine…",
    });
    fillSelect("#invDoctor", L.doctors || [], {
      value: "id",
      label: "label",
      placeholder: "No doctor",
    });
  }
  function onCatalogue(selId, list, nameOf) {
    const sel = $(selId);
    sel.addEventListener("change", function () {
      const it = list().find((x) => String(x.id) === sel.value);
      if (it) {
        const rows = $("lineItems").querySelectorAll("tr.li"),
          last = rows[rows.length - 1];
        if (
          last &&
          !last.querySelector(".li-desc").value.trim() &&
          !last.querySelector(".li-price").value
        )
          last.remove(); // reuse an empty line
        window.addLine({
          description: nameOf(it),
          quantity: 1,
          unit_price: it.price || 0,
        });
      }
      sel.value = "";
      mcComboRefresh(sel);
    });
  }

  function resetInvForm() {
    state.editing = null;
    mcForm.clearErrors(form());
    mcForm.reset("#invForm");
    invPicker.clear(false);
    field("issued_on").value = todayIso();
    field("due_on").value = addDays(todayIso(), 30);
    field("discount_pct").value = "0";
    field("tax_rate").value = "0";
    field("insurance_covered").value = "";
    $("lineItems").innerHTML = "";
    window.addLine({});
    ["payNowAmount", "payNowRef"].forEach((id) => {
      $(id).value = "";
    });
    $("payNowMethod").value = "Cash";
    $("payNowCard").hidden = !can.create();
    $("createTabLabel").textContent = "Create invoice";
    $("invSubmitLabel").textContent = "Create invoice";
    ["invDoctor"].forEach((id) => mcComboRefresh($(id)));
    calc();
  }

  window.startInvoice = function () {
    if (!can.create())
      return mcToast("Your role cannot create invoices.", "warn");
    resetInvForm();
    switchTab("create");
  };
  window.cancelInvoiceForm = function () {
    resetInvForm();
    switchTab("invoices");
  };

  async function startEditInvoice(pk) {
    if (!can.edit()) return;
    const inv = await getInvoice(pk);
    if (!inv) return;
    resetInvForm();
    state.editing = inv;
    invPicker.choose(
      {
        id: inv.patient_id,
        name: inv.patient,
        code: inv.patient_code,
        phone: inv.patient_phone,
      },
      true
    );
    field("type").value = inv.type;
    field("doctor_id").value = inv.doctor_id || "";
    mcComboRefresh($("invDoctor"));
    field("issued_on").value = inv.issued_on;
    field("due_on").value = inv.due_on;
    field("discount_pct").value = inv.discount_pct || 0;
    field("tax_rate").value = inv.tax_rate || 0;
    field("insurance_provider").value =
      inv.insurance === "None" ? "" : inv.insurance;
    field("insurance_number").value = inv.insurance_number || "";
    field("insurance_covered").value = inv.insurance_covered || "";
    field("notes").value = inv.notes || "";
    $("lineItems").innerHTML = "";
    (inv.items.length ? inv.items : [{}]).forEach((it) => window.addLine(it));
    $("payNowCard").hidden = true;
    $("createTabLabel").textContent = "Edit invoice";
    $("invSubmitLabel").textContent = "Save changes";
    calc();
    switchTab("create");
  }

  window.submitInvoice = async function (btn) {
    const root = form();
    mcForm.clearErrors(root);
    const d = mcForm.collect(root),
      t = calc();
    const items = t.items.filter((i) => i.description || i.unit_price);
    const errs = {};
    if (!d.patient_id)
      errs.patient_id = ["Search for and choose the patient to bill."];
    if (!d.issued_on) errs.issued_on = ["Required."];
    if (!d.due_on) errs.due_on = ["Required."];
    if (Object.keys(errs).length) {
      mcForm.showErrors(root, errs);
      return mcToast("Complete the highlighted fields.", "err");
    }
    if (!items.length) return mcToast("Add at least one line item.", "err");
    if (items.some((i) => !i.description || i.quantity <= 0))
      return mcToast(
        "Every line needs a description and a quantity above zero.",
        "err"
      );
    if (t.total <= 0)
      return mcToast("The invoice total must be more than zero.", "err");

    const body = {
      patient_id: d.patient_id,
      doctor_id: d.doctor_id || null,
      type: d.type,
      issued_on: d.issued_on,
      due_on: d.due_on,
      discount_pct: t.dp,
      tax_rate: t.tr,
      insurance_provider: d.insurance_provider || null,
      insurance_number: d.insurance_number || null,
      insurance_covered: t.ins,
      notes: d.notes || null,
      items: items,
    };
    const editing = state.editing;
    if (!editing) {
      const amt = parseFloat($("payNowAmount").value) || 0;
      if (amt > 0)
        body.payment = {
          amount: amt,
          method: $("payNowMethod").value,
          reference: $("payNowRef").value.trim() || null,
        };
    }
    await mcRun(btn, async function () {
      let r;
      try {
        r = editing
          ? await api.put("/billing/invoices/" + editing.pk, body)
          : await api.post("/billing/invoices", body);
      } catch (e) {
        if (e && e.errors) mcForm.showErrors(root, e.errors);
        throw e;
      }
      mcToast(
        "Invoice " +
          r.id +
          (editing ? " updated." : " created for " + r.patient + ".")
      );
      resetInvForm();
      await refreshAll();
      renderPreview(r, false);
      switchTab("preview");
    });
  };

  /* ---------------------------------------------------------------- preview and print */
  async function openInvoice(pk) {
    const inv = await getInvoice(pk);
    if (!inv) return;
    renderPreview(inv, false);
    switchTab("preview");
  }

  function totalsRows(inv) {
    const row = (k, v, cls, style) =>
      '<div class="inv-totals-row ' +
      (cls || "") +
      '"><span>' +
      k +
      "</span><span" +
      (style ? ' style="' + style + '"' : "") +
      ">" +
      v +
      "</span></div>";
    return (
      row("Subtotal", money(inv.subtotal)) +
      (inv.discount_amount > 0
        ? row(
            "Discount (" + inv.discount_pct + "%)",
            "- " + money(inv.discount_amount)
          )
        : "") +
      (inv.tax > 0 ? row("Tax (" + inv.tax_rate + "%)", money(inv.tax)) : "") +
      row("Total", money(inv.total), "total") +
      (inv.paid > 0
        ? row("Paid", "- " + money(inv.paid), "", "color:var(--green)")
        : "") +
      row(
        "Balance due",
        money(inv.balance),
        "",
        "font-weight:700;color:var(--accent)"
      ) +
      (inv.insurance_covered > 0
        ? row(
            "Expected from " +
              esc(inv.insurance === "None" ? "insurance" : inv.insurance),
            money(inv.insurance_covered),
            "",
            "color:var(--green)"
          ) + row("Patient's share", money(inv.total - inv.insurance_covered))
        : "")
    );
  }

  function renderPreview(inv, draft) {
    state.preview = { inv: inv, draft: draft };
    const hospital =
      inv.hospital || (state.stats && state.stats.hospital) || "MediCore HMS";
    const open = !draft && inv.status !== "Cancelled";
    const btn = (act, icon, label, cls) =>
      '<button class="btn ' +
      (cls || "") +
      '" data-pv="' +
      act +
      '"><i class="ti ti-' +
      icon +
      '"></i> ' +
      label +
      "</button>";
    $("previewBody").innerHTML =
      (draft
        ? '<div class="draft-note"><i class="ti ti-info-circle"></i> This is a draft preview. Nothing has been saved yet.</div>'
        : "") +
      '<div class="invoice-preview"><div class="inv-header"><div><div class="inv-logo">' +
      esc(hospital) +
      "<p>Billing department</p></div></div>" +
      '<div class="inv-meta"><div style="font-size:10px;color:var(--hint);text-transform:uppercase;letter-spacing:.1em;margin-bottom:4px">Invoice</div><strong>' +
      esc(inv.id) +
      "</strong>" +
      '<div style="margin-top:6px">Issue date: <strong>' +
      esc(fmtDate(inv.issued_on)) +
      "</strong></div><div>Due date: <strong>" +
      esc(fmtDate(inv.due_on)) +
      "</strong></div>" +
      '<div style="margin-top:8px"><span class="pill ' +
      (PILL[inv.status] || "pill-gray") +
      '">' +
      esc(inv.status) +
      "</span></div></div></div>" +
      '<div class="inv-parties"><div class="inv-party"><h4>Billed to</h4><p><strong>' +
      esc(inv.patient) +
      "</strong></p><span>" +
      esc(inv.patient_code || "") +
      (inv.patient_phone ? "<br />" + esc(inv.patient_phone) : "") +
      (inv.patient_address ? "<br />" + esc(inv.patient_address) : "") +
      "</span></div>" +
      '<div class="inv-party"><h4>Attending physician</h4><p><strong>' +
      esc(inv.doctor || "—") +
      "</strong></p><span>" +
      esc(inv.type) +
      (inv.insurance && inv.insurance !== "None"
        ? "<br />Insurance: " +
          esc(inv.insurance) +
          (inv.insurance_number ? " · " + esc(inv.insurance_number) : "")
        : "") +
      "</span></div></div>" +
      '<div class="tbl-scroll"><table class="inv-table"><thead><tr><th>Description</th><th style="text-align:center">Qty</th><th style="text-align:right">Unit price</th><th style="text-align:right">Total</th></tr></thead><tbody>' +
      (inv.items || [])
        .map(
          (i) =>
            "<tr><td>" +
            esc(i.description) +
            '</td><td style="text-align:center">' +
            esc(i.quantity) +
            '</td><td style="text-align:right">' +
            money(i.unit_price) +
            "</td>" +
            '<td style="text-align:right;font-weight:600;' +
            mono +
            '">' +
            money(i.line_total) +
            "</td></tr>"
        )
        .join("") +
      "</tbody></table></div>" +
      '<div class="inv-totals"><div class="inv-totals-box">' +
      totalsRows(inv) +
      "</div></div>" +
      ((inv.payments || []).length
        ? '<div class="pv-pays"><h4>Payments</h4>' +
          inv.payments
            .map(
              (p) =>
                '<div class="pv-pay"><span>' +
                esc(p.datetime) +
                " · " +
                esc(p.method) +
                (p.reference ? " · " + esc(p.reference) : "") +
                "</span><span>" +
                money(p.amount) +
                ' <span class="pill ' +
                (PILL[p.status] || "pill-gray") +
                '">' +
                esc(p.status) +
                "</span></span></div>"
            )
            .join("") +
          "</div>"
        : "") +
      (inv.notes
        ? '<div class="pv-notes"><strong>Notes:</strong> ' +
          esc(inv.notes) +
          "</div>"
        : "") +
      (inv.status === "Cancelled" && inv.cancel_reason
        ? '<div class="pv-notes"><strong>Cancelled because:</strong> ' +
          esc(inv.cancel_reason) +
          "</div>"
        : "") +
      '<div class="pv-actions">' +
      (draft
        ? btn("back", "arrow-left", "Back to editing")
        : btn("print", "printer", "Print / Save as PDF") +
          btn("statement", "file-text", "Patient statement") +
          (open && can.create() && inv.balance > 0
            ? btn("pay", "cash", "Record payment", "success")
            : "") +
          (open && can.edit() ? btn("edit", "edit", "Edit") : "") +
          (can.edit() ? btn("status", "adjustments", "Status") : "")) +
      "</div></div>";
  }
  $("previewBody").addEventListener("click", async function (e) {
    const b = e.target.closest("[data-pv]");
    if (!b || !state.preview) return;
    const inv = state.preview.inv;
    switch (b.dataset.pv) {
      case "back":
        return switchTab("create");
      case "print":
        return printInvoice(inv);
      case "statement":
        return statementModal(inv.patient_id, inv.patient);
      case "pay":
        return payModal(inv);
      case "edit":
        return startEditInvoice(inv.pk);
      case "status":
        return statusModal(inv);
    }
  });

  window.previewDraft = function () {
    const t = calc(),
      p = invPicker.get(),
      d = mcForm.collect(form());
    const doc = state.lookups.doctors.find(
      (x) => String(x.id) === String(d.doctor_id)
    );
    const items = t.items
      .filter((i) => i.description || i.unit_price)
      .map((i) => ({
        description: i.description,
        quantity: i.quantity,
        unit_price: i.unit_price,
        line_total: r2(i.quantity * i.unit_price),
      }));
    renderPreview(
      {
        id: "DRAFT",
        status: "Draft",
        patient: p ? p.name : "(no patient chosen)",
        patient_code: p ? p.code : "",
        patient_phone: p ? p.phone : "",
        patient_address: "",
        doctor: doc ? doc.short : "—",
        type: d.type,
        issued_on: d.issued_on,
        due_on: d.due_on,
        items: items,
        subtotal: t.sub,
        discount_pct: t.dp,
        discount_amount: t.disc,
        tax_rate: t.tr,
        tax: t.tax,
        total: t.total,
        paid: 0,
        balance: t.total,
        insurance: d.insurance_provider || "None",
        insurance_number: d.insurance_number,
        insurance_covered: t.ins,
        notes: d.notes,
        payments: [],
      },
      true
    );
    switchTab("preview");
  };

  function printInvoice(inv) {
    const hospital =
      inv.hospital || (state.stats && state.stats.hospital) || "MediCore HMS";
    const t = (k, v, cls) =>
      '<tr class="' +
      (cls || "") +
      '"><td>' +
      k +
      '</td><td class="r">' +
      v +
      "</td></tr>";
    printDoc(
      "Invoice " + inv.id,
      "<h1>" +
        esc(hospital) +
        '</h1><div class="muted">Invoice ' +
        esc(inv.id) +
        " · issued " +
        esc(fmtDate(inv.issued_on)) +
        " · due " +
        esc(fmtDate(inv.due_on)) +
        " · " +
        esc(inv.status) +
        "</div>" +
        "<h2>Billed to</h2><p><strong>" +
        esc(inv.patient) +
        "</strong> (" +
        esc(inv.patient_code || "") +
        ")</p>" +
        (inv.patient_phone ? "<p>" + esc(inv.patient_phone) + "</p>" : "") +
        "<p>Attending: " +
        esc(inv.doctor || "—") +
        " · " +
        esc(inv.type) +
        "</p>" +
        '<table style="margin-top:14px"><thead><tr><th>Description</th><th class="c">Qty</th><th class="r">Unit price</th><th class="r">Total</th></tr></thead><tbody>' +
        (inv.items || [])
          .map(
            (i) =>
              "<tr><td>" +
              esc(i.description) +
              '</td><td class="c">' +
              esc(i.quantity) +
              '</td><td class="r">' +
              money(i.unit_price) +
              '</td><td class="r">' +
              money(i.line_total) +
              "</td></tr>"
          )
          .join("") +
        "</tbody></table>" +
        '<table class="tot"><tbody>' +
        t("Subtotal", money(inv.subtotal)) +
        (inv.discount_amount > 0
          ? t(
              "Discount (" + inv.discount_pct + "%)",
              "- " + money(inv.discount_amount)
            )
          : "") +
        (inv.tax > 0 ? t("Tax (" + inv.tax_rate + "%)", money(inv.tax)) : "") +
        t("Total", money(inv.total)) +
        (inv.paid > 0 ? t("Paid", "- " + money(inv.paid)) : "") +
        t("Balance due", money(inv.balance), "g") +
        "</tbody></table>" +
        (inv.insurance_covered > 0
          ? '<p class="muted" style="margin-top:12px">Expected from ' +
            esc(inv.insurance) +
            ": " +
            money(inv.insurance_covered) +
            " · patient's share: " +
            money(inv.total - inv.insurance_covered) +
            "</p>"
          : "") +
        (inv.notes
          ? '<p style="margin-top:12px">Notes: ' + esc(inv.notes) + "</p>"
          : "") +
        '<p class="muted" style="margin-top:18px">Please quote the invoice number on every payment.</p>'
    );
  }

  /** All of one patient's invoices with what they have paid and what they still owe. */
  async function statementModal(patientId, name) {
    let r;
    try {
      r = await api.get("/billing/invoices", {
        patient_id: patientId,
        per_page: 100,
      });
    } catch (e) {
      return mcToast(mcFirstError(e), "err");
    }
    const rows = r.rows.filter((i) => i.status !== "Cancelled");
    const billed = r2(rows.reduce((s, i) => s + i.total, 0)),
      paid = r2(rows.reduce((s, i) => s + i.paid, 0)),
      owed = r2(rows.reduce((s, i) => s + i.balance, 0));
    const table = rows.length
      ? '<table class="rx-table"><thead><tr><th>Invoice</th><th>Date</th><th>Type</th><th style="text-align:right">Total</th><th style="text-align:right">Paid</th><th style="text-align:right">Balance</th><th>Status</th></tr></thead><tbody>' +
        rows
          .map(
            (i) =>
              "<tr><td>" +
              esc(i.id) +
              "</td><td>" +
              esc(i.issued) +
              "</td><td>" +
              esc(i.type) +
              '</td><td style="text-align:right">' +
              money(i.total) +
              '</td><td style="text-align:right">' +
              money(i.paid) +
              '</td><td style="text-align:right">' +
              money(i.balance) +
              '</td><td><span class="pill ' +
              (PILL[i.status] || "pill-gray") +
              '">' +
              esc(i.status) +
              "</span></td></tr>"
          )
          .join("") +
        "</tbody></table>" +
        '<p style="margin-top:10px;font-size:13px"><strong>Billed ' +
        money(billed) +
        " · paid " +
        money(paid) +
        " · owes " +
        money(owed) +
        "</strong></p>"
      : '<p class="hint">This patient has no invoices.</p>';
    const m = mcModal({
      title: "Statement — " + name,
      subtitle: plural(rows.length, "invoice"),
      wide: true,
      cancel: "Close",
      fields: [],
      intro:
        table +
        (rows.length
          ? '<div style="margin-top:12px"><button class="btn" data-st="print"><i class="ti ti-printer"></i> Print statement</button></div>'
          : ""),
    });
    m.el.addEventListener("click", function (e) {
      if (!e.target.closest('[data-st="print"]')) return;
      printDoc(
        "Statement " + name,
        "<h1>" +
          esc((state.stats && state.stats.hospital) || "MediCore HMS") +
          ' — Patient statement</h1><div class="muted">' +
          esc(name) +
          " · printed " +
          new Date().toLocaleDateString("en-GB") +
          "</div>" +
          '<table style="margin-top:14px"><thead><tr><th>Invoice</th><th>Date</th><th>Type</th><th class="r">Total</th><th class="r">Paid</th><th class="r">Balance</th><th>Status</th></tr></thead><tbody>' +
          rows
            .map(
              (i) =>
                "<tr><td>" +
                esc(i.id) +
                "</td><td>" +
                esc(i.issued) +
                "</td><td>" +
                esc(i.type) +
                '</td><td class="r">' +
                money(i.total) +
                '</td><td class="r">' +
                money(i.paid) +
                '</td><td class="r">' +
                money(i.balance) +
                "</td><td>" +
                esc(i.status) +
                "</td></tr>"
            )
            .join("") +
          '</tbody></table><p style="margin-top:12px"><strong>Billed ' +
          money(billed) +
          " · paid " +
          money(paid) +
          " · outstanding " +
          money(owed) +
          "</strong></p>"
      );
    });
  }

  /* ---------------------------------------------------------------- insurance claims */
  async function loadInsurers() {
    if (state.insurersLoaded) return;
    try {
      const names = await api.get("/billing/insurers");
      fillSelect(
        "#clmInsurer",
        names.map((n) => ({ id: n, name: n })),
        { value: "id", label: "name", placeholder: "All insurers" }
      );
      state.insurersLoaded = true;
    } catch (e) {
      /* the filter simply stays empty */
    }
  }

  async function loadClm() {
    const r = await fetchList("clm", "/billing/claims", {
      q: $("clmSearch").value.trim(),
      insurer: $("clmInsurer").value,
      status: $("clmStatus").value,
    });
    if (!r) return;
    $("clmSummary").textContent =
      plural(r.total, "claim") +
      " · claimed " +
      money(r.sum_claimed) +
      " · approved " +
      money(r.sum_approved);
    renderClm();
  }
  window.filterClm = (now) => debounced("clm", loadClm, now);

  function renderClm() {
    const L = state.lists.clm;
    const b = (act, icon, title, id, cls) =>
      '<button class="btn ' +
      (cls || "") +
      '" data-cact="' +
      act +
      '" data-id="' +
      esc(id) +
      '" title="' +
      title +
      '" style="padding:4px 8px;font-size:11px"><i class="ti ti-' +
      icon +
      '"></i></button>';
    $("clmTable").innerHTML = L.rows.length
      ? L.rows
          .map(
            (c) =>
              '<tr><td style="font-size:11px;color:var(--muted);' +
              mono +
              '">' +
              esc(c.id) +
              "</td><td><strong>" +
              esc(c.patient) +
              "</strong></td>" +
              "<td>" +
              esc(c.insurer) +
              '</td><td style="font-size:11px;color:var(--muted)">' +
              esc(c.policy) +
              "</td>" +
              '<td style="font-size:12px;color:var(--accent);' +
              mono +
              '">' +
              esc(c.invoice || "—") +
              (c.payment_applied
                ? '<div class="sub-line" style="color:var(--green)">paid into invoice</div>'
                : "") +
              "</td>" +
              '<td style="font-weight:700;' +
              mono +
              '">' +
              money(c.claimed) +
              "</td>" +
              '<td style="font-weight:700;color:' +
              (c.approved === null
                ? "var(--muted)"
                : c.approved <= 0
                  ? "var(--red)"
                  : "var(--green)") +
              ";" +
              mono +
              '">' +
              (c.approved === null ? "—" : money(c.approved)) +
              "</td>" +
              '<td style="font-size:12px;color:var(--muted)">' +
              esc(c.submitted) +
              '</td><td><span class="pill ' +
              (PILL[c.status] || "pill-blue") +
              '">' +
              esc(c.status) +
              "</span></td>" +
              '<td><div class="act-row">' +
              (c.invoice_id
                ? b("invoice", "file-invoice", "Open the invoice", c.invoice_id)
                : "") +
              (can.edit()
                ? b("edit", "edit", "Edit claim or change its status", c.pk)
                : "") +
              (can.edit() && c.status === "Rejected"
                ? b("resubmit", "refresh", "Resubmit", c.pk)
                : "") +
              (can.del()
                ? b("delete", "trash", "Delete", c.pk, "danger")
                : "") +
              "</div></td></tr>"
          )
          .join("")
      : emptyRow(10, "No insurance claims match your filters.");
    $("pagerClm").innerHTML = pagerHtml("clm");
  }

  $("clmTable").addEventListener("click", async function (e) {
    const b = e.target.closest("button[data-cact]");
    if (!b) return;
    if (b.dataset.cact === "invoice") return openInvoice(b.dataset.id);
    const c = state.lists.clm.rows.find((x) => x.pk === b.dataset.id);
    if (!c) return;
    if (b.dataset.cact === "edit") return claimModal(c);
    if (b.dataset.cact === "resubmit") {
      return mcRun(null, async function () {
        await api.put("/billing/claims/" + c.pk, { status: "Submitted" });
        mcToast("Claim " + c.id + " resubmitted.");
        await refreshAll();
      });
    }
    if (
      !(await mcConfirm(
        "Delete claim " + c.id + " (" + c.patient + ")? This cannot be undone.",
        { title: "Delete claim", confirm: "Delete claim" }
      ))
    )
      return;
    await mcRun(null, async function () {
      await api.del("/billing/claims/" + c.pk);
      mcToast("Claim " + c.id + " deleted.");
      await refreshAll();
    });
  });

  /** New claim (pick the patient and one of their invoices) or edit an existing one, including its status and approved amount. */
  function claimModal(c) {
    const picker =
      '<div class="fg" id="clPicker" style="margin-bottom:10px"><label>Patient *</label><div class="pp"><input type="text" class="pp-input" autocomplete="off" placeholder="Search by name, ID or phone..." />' +
      '<div class="pp-list" hidden></div><input type="hidden" class="pp-value" /></div><div class="pp-chosen" hidden></div></div>' +
      '<div class="fg" style="margin-bottom:10px"><label>Invoice (optional)</label><select class="cl-invoice"><option value="">No invoice linked</option></select></div>';
    const info = c
      ? '<p class="hint"><strong>' +
        esc(c.patient) +
        "</strong> · " +
        (c.invoice ? "invoice " + esc(c.invoice) : "no invoice linked") +
        "</p>"
      : picker;
    const m = mcModal({
      title: c ? "Edit claim " + c.id : "New insurance claim",
      wide: true,
      submit: c ? "Save changes" : "Create claim",
      intro: info,
      subtitle: c
        ? "The patient and invoice cannot be changed after the claim is created."
        : "Link it to an invoice so an approved claim can be paid into it.",
      fields: [
        {
          name: "insurer",
          label: "Insurer",
          required: true,
          value: c ? c.insurer : "",
          placeholder: "e.g. SHA, AAR, Jubilee",
        },
        {
          name: "policy_number",
          label: "Policy / member number",
          value: c && c.policy !== "—" ? c.policy : "",
        },
        {
          name: "claimed",
          label: "Amount claimed (KSh)",
          type: "number",
          step: "0.01",
          min: 0,
          required: true,
          value: c ? c.claimed : "",
        },
        {
          name: "submitted_on",
          label: "Submitted on",
          type: "date",
          value: c ? c.submitted_on : todayIso(),
        },
        {
          name: "status",
          label: "Status",
          type: "select",
          value: c ? c.status : "Submitted",
          options: CLAIM_STATUS.map((s) => ({ value: s, label: s })),
        },
        {
          name: "approved",
          label: "Amount approved (KSh)",
          type: "number",
          step: "0.01",
          min: 0,
          value: c && c.approved !== null ? c.approved : "",
        },
        {
          name: "notes",
          label: "Notes / reason if rejected",
          type: "textarea",
          rows: 2,
          value: c ? c.notes || "" : "",
        },
        {
          name: "apply_payment",
          label:
            "When Approved, apply the approved amount to the invoice as an Insurance payment",
          type: "checkbox",
          value: true,
          full: true,
        },
      ],
      onSubmit: async function (v) {
        const body = {
          insurer: v.insurer,
          policy_number: v.policy_number || null,
          claimed: parseFloat(v.claimed),
          submitted_on: v.submitted_on || null,
          status: v.status,
          approved: v.approved === "" ? null : parseFloat(v.approved),
          notes: v.notes || null,
          apply_payment: !!v.apply_payment,
        };
        if (c) {
          await api.put("/billing/claims/" + c.pk, body);
          mcToast("Claim " + c.id + " updated.");
        } else {
          if (!pick.get())
            throw new Error("Search for and choose the patient first.");
          body.patient_id = pick.get().id;
          const inv = m.el.querySelector(".cl-invoice").value;
          if (inv) body.invoice_id = inv;
          const r = await api.post("/billing/claims", body);
          mcToast("Claim " + r.id + " created.");
        }
        await refreshAll();
      },
    });
    let pick = { get: () => null };
    if (!c) {
      const sel = m.el.querySelector(".cl-invoice");
      pick = wirePicker(m.el.querySelector("#clPicker"), async function (p) {
        sel.innerHTML = '<option value="">No invoice linked</option>';
        if (!p) return;
        const f = (n) => m.el.querySelector('[name="' + n + '"]');
        if (p.insurance_provider && !f("insurer").value)
          f("insurer").value = p.insurance_provider;
        if (p.insurance_number && !f("policy_number").value)
          f("policy_number").value = p.insurance_number;
        try {
          const r = await api.get("/billing/invoices", {
            patient_id: p.id,
            per_page: 100,
          });
          const open = r.rows.filter(
            (i) => i.status !== "Cancelled" && i.balance > 0
          );
          sel.innerHTML =
            '<option value="">No invoice linked</option>' +
            open
              .map(
                (i) =>
                  '<option value="' +
                  esc(i.pk) +
                  '" data-cover="' +
                  (i.insurance_covered || i.balance) +
                  '">' +
                  esc(i.id) +
                  " · owes " +
                  esc(money(i.balance)) +
                  "</option>"
              )
              .join("");
        } catch (e) {
          /* the claim can still be created without an invoice */
        }
      });
      sel.addEventListener("change", function () {
        const o = sel.selectedOptions[0],
          claimed = m.el.querySelector('[name="claimed"]');
        if (o && o.dataset.cover && !claimed.value)
          claimed.value = o.dataset.cover;
      });
    }
  }
  window.claimModal = claimModal;

  /* ---------------------------------------------------------------- tabs, refresh, boot */
  window.openBillTab = async function (name) {
    switchTab(name);
    if (name === "payments" && !state.lists.pay.loaded)
      await mcRun(null, loadPay);
    if (name === "insurance") {
      if (!state.lists.clm.loaded) await mcRun(null, loadClm);
      loadInsurers();
    }
  };

  async function refreshAll() {
    const L = state.lists;
    await Promise.all([
      loadStats(),
      loadInv(),
      L.pay.loaded ? loadPay() : null,
      L.clm.loaded ? loadClm() : null,
    ]);
    if (state.preview && !state.preview.draft && state.preview.inv.pk) {
      try {
        renderPreview(
          await api.get("/billing/invoices/" + state.preview.inv.pk),
          false
        );
      } catch (e) {
        state.preview = null;
        $("previewBody").innerHTML = "";
      }
    }
  }

  async function init() {
    $("invTable").innerHTML = emptyRow(10, "Loading invoices…");
    $("previewBody").innerHTML = emptyBox(
      "file-invoice",
      "Open an invoice from the list, or use Preview on the create form."
    );
    invPicker = wirePicker($("invForm").querySelector(".fg"), function (p) {
      if (!p || state.editing) return;
      if (p.insurance_provider && !field("insurance_provider").value)
        field("insurance_provider").value = p.insurance_provider;
      if (p.insurance_number && !field("insurance_number").value)
        field("insurance_number").value = p.insurance_number;
    });
    ["invDoctor", "addTest", "addMed"].forEach((id) => mcCombo($(id)));
    onCatalogue(
      "addTest",
      () => state.lookups.tests || [],
      (t) => t.name
    );
    onCatalogue(
      "addMed",
      () => state.lookups.medicines || [],
      (m) => m.label
    );
    try {
      state.lookups = await api.get("/lookups");
      setupCatalogue();
      resetInvForm();
      await Promise.all([loadStats(), loadInv()]);
    } catch (e) {
      $("invTable").innerHTML = emptyRow(10, mcFirstError(e));
      throw e;
    }
    if (!can.create()) {
      $("topNewBtn").style.display = "none";
      $("newClaimBtn").style.display = "none";
    }
    if (!can.create() && !can.edit()) $("tab-create").style.display = "none";
  }
  mcRun(null, init);
})();
