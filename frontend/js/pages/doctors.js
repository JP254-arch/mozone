/* ==========================================================================
   MediCore HMS — Doctors & Staff page. Live data only: there is no mock or sample data here.
     GET  /doctors · /doctors/stats · /doctors/me · /doctors/professions · /doctors/departments
     GET  /doctors/rota?week=…   GET /doctors/{id}   GET /doctors/accounts
     POST/PUT/DELETE on staff, professions, departments, schedules
     GET  /doctors/leaves  POST /doctors/leaves  PUT /doctors/leaves/{id}  POST …/decision  POST …/cancel
   Helpers from js/shared.js and js/combo.js: switchTab, mcEsc, mcToast, mcRun, mcForm, fillSelect, mcModal, mcConfirm,
   mcCan, mcFirstError, initials, mcCombo, mcComboRefresh
   ========================================================================== */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = mcEsc;
  const mono = "font-family:'DM Mono',monospace;";

  const can = {
    create: () => mcCan("doctors", "create"),
    edit: () => mcCan("doctors", "edit"),
    del: () => mcCan("doctors", "delete"),
    manage: () => mcCan("doctors", "manage"),
  };
  const DUTY_PILL = {
    "On Duty": "pill-green",
    "On Call": "pill-amber",
    "Off Duty": "pill-gray",
    "On Leave": "pill-red",
    Inactive: "pill-gray",
  };
  const LEAVE_PILL = {
    Pending: "pill-amber",
    Approved: "pill-green",
    Denied: "pill-red",
    "Revision requested": "pill-blue",
    Cancelled: "pill-gray",
  };
  const CLS = {
    avail: "sg-avail",
    off: "sg-off",
    oncall: "sg-oncall",
    leave: "sg-leave",
  };
  const TYPE_LABEL = {
    avail: "On duty",
    oncall: "On call",
    off: "Off",
    leave: "Leave",
  };
  const DAYS = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
  ];
  const SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const LEAVE_TYPES = [
    "Annual",
    "Sick",
    "Maternity",
    "Paternity",
    "Study",
    "Compassionate",
    "Unpaid",
  ];
  const SIZES = {
    cards: [9, 18, 36],
    list: [10, 25, 50],
    sched: [10, 25, 50],
    leave: [10, 25, 50],
  };
  const SHIFT_HOURS = {
    Morning: "07–15",
    Afternoon: "15–23",
    Night: "23–07",
    Rotating: "Rota",
  };

  const STAFF_FIELDS = [
    "first_name",
    "last_name",
    "gender",
    "dob",
    "phone",
    "email",
    "address",
    "profession",
    "role",
    "department_id",
    "license_number",
    "qualification",
    "experience_years",
    "employment_type",
    "start_date",
    "annual_leave_days",
    "bio",
    "shift",
    "working_days",
    "max_patients",
  ];
  const STAFF_REQUIRED = [
    "first_name",
    "last_name",
    "gender",
    "dob",
    "phone",
    "email",
    "profession",
    "department_id",
  ];

  const state = {
    stats: null,
    staff: [],
    professions: [],
    departments: [],
    accounts: [],
    me: null,
    leaves: [],
    leavesLoaded: false,
    rota: null,
    weekStart: null,
    editing: null,
    page: { cards: 1, list: 1, sched: 1, leave: 1 },
    size: { cards: 9, list: 10, sched: 10, leave: 10 },
  };
  const balCache = {};

  /* ---------------------------------------------------------------- helpers */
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
  const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
  const staffBy = (pk) => state.staff.find((s) => s.pk === pk);
  const clean = (v) => {
    const o = {};
    Object.keys(v).forEach((k) => {
      if (v[k] !== "") o[k] = v[k];
    });
    return o;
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
  const fmtDateTime = (v) => {
    const d = v ? new Date(v) : null;
    return d && !isNaN(d)
      ? d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) +
          " " +
          d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
      : "—";
  };
  const isoDate = (d) =>
    d.getFullYear() +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0");
  function mondayOf(d) {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x;
  }
  const setCombo = (sel, v) => {
    sel.value = v;
    mcComboRefresh(sel);
  };

  function printDoc(title, body) {
    const w = window.open("", "_blank", "width=1000,height=800");
    if (!w) return mcToast("Allow pop-ups for this site to print.", "warn");
    w.document.write(
      '<!doctype html><html><head><meta charset="utf-8"><title>' +
        esc(title) +
        "</title><style>" +
        "body{font-family:Arial,sans-serif;padding:24px;color:#111}h1{font-size:18px;margin:0 0 4px}h2{font-size:14px;margin:16px 0 6px}" +
        "table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:5px 7px;font-size:11px;text-align:left}th{background:#f1f1f1}" +
        ".muted{color:#666;font-size:12px}p{font-size:13px;margin:4px 0}.on{background:#e3f4d9}.call{background:#fdf0d5}.off{color:#999}.lv{background:#fbe0e0}" +
        "@page{size:landscape}</style></head><body>" +
        body +
        "</body></html>"
    );
    w.document.close();
    w.focus();
    setTimeout(function () {
      w.print();
    }, 250);
  }

  /* ---------------------------------------------------------------- pagination */
  function paginate(list, key) {
    const size = state.size[key],
      pages = Math.max(1, Math.ceil(list.length / size));
    if (state.page[key] > pages) state.page[key] = pages;
    const page = state.page[key],
      start = (page - 1) * size;
    return {
      items: list.slice(start, start + size),
      page: page,
      pages: pages,
      total: list.length,
      from: list.length ? start + 1 : 0,
      to: Math.min(list.length, start + size),
    };
  }
  function pageNumbers(page, pages) {
    const set = new Set([1, pages, page - 1, page, page + 1]),
      out = [];
    Array.from(set)
      .filter((n) => n >= 1 && n <= pages)
      .sort((a, b) => a - b)
      .forEach(function (n, i, arr) {
        if (i && n - arr[i - 1] > 1) out.push("…");
        out.push(n);
      });
    return out;
  }
  function renderPager(id, key, info) {
    const el = $(id);
    if (!info.total) {
      el.innerHTML = "";
      return;
    }
    const nums = pageNumbers(info.page, info.pages)
      .map((n) =>
        n === "…"
          ? '<span class="pg-gap">…</span>'
          : '<button class="btn pg' +
            (n === info.page ? " on" : "") +
            '" data-pgkey="' +
            key +
            '" data-pg="' +
            n +
            '">' +
            n +
            "</button>"
      )
      .join("");
    const sizes = SIZES[key]
      .map(
        (n) =>
          '<option value="' +
          n +
          '"' +
          (n === state.size[key] ? " selected" : "") +
          ">" +
          n +
          " per page</option>"
      )
      .join("");
    el.innerHTML =
      '<span class="pager-info">Showing ' +
      info.from +
      "–" +
      info.to +
      " of " +
      info.total +
      "</span>" +
      '<div class="pager-btns"><button class="btn pg" data-pgkey="' +
      key +
      '" data-pg="' +
      (info.page - 1) +
      '"' +
      (info.page <= 1 ? " disabled" : "") +
      '><i class="ti ti-chevron-left"></i></button>' +
      nums +
      '<button class="btn pg" data-pgkey="' +
      key +
      '" data-pg="' +
      (info.page + 1) +
      '"' +
      (info.page >= info.pages ? " disabled" : "") +
      '><i class="ti ti-chevron-right"></i></button></div>' +
      '<select class="filter pg-size" data-sizekey="' +
      key +
      '">' +
      sizes +
      "</select>";
  }
  const RERENDER = {
    cards: () => renderCards(),
    list: () => renderList(),
    sched: () => renderRotaGrid(),
    leave: () => renderLeaves(),
  };
  function scrollTop(key) {
    const sec = {
      cards: "sec-cards",
      list: "sec-staff",
      sched: "sec-schedule",
      leave: "sec-leave",
    }[key];
    const sa = $(sec).querySelector(".scroll-area");
    if (sa) sa.scrollTop = 0;
  }
  document.addEventListener("click", function (e) {
    const b = e.target.closest("button[data-pgkey]");
    if (!b || b.disabled) return;
    state.page[b.dataset.pgkey] = parseInt(b.dataset.pg, 10);
    RERENDER[b.dataset.pgkey]();
    scrollTop(b.dataset.pgkey);
  });
  document.addEventListener("change", function (e) {
    const s = e.target.closest("select[data-sizekey]");
    if (!s) return;
    state.size[s.dataset.sizekey] = parseInt(s.value, 10);
    state.page[s.dataset.sizekey] = 1;
    RERENDER[s.dataset.sizekey]();
  });

  /* ---------------------------------------------------------------- load everything */
  async function loadAll() {
    state.professions = await api.get("/doctors/professions"); // first, so the default professions are created exactly once
    const r = await Promise.all([
      api.get("/doctors/stats"),
      api.get("/doctors"),
      api.get("/doctors/departments"),
      api.get("/doctors/me"),
    ]);
    state.stats = r[0];
    state.staff = r[1];
    state.departments = r[2];
    state.me = r[3];
    renderAll();
  }

  function renderAll() {
    renderStats();
    renderFilters();
    renderCards();
    renderList();
    renderSetup();
    renderStaffOptions();
    renderLeaveSummary();
    $("newLeaveBtn").style.display =
      state.me && (state.me.staff || state.me.admin) ? "" : "none";
    const n = state.me ? state.me.inbox : 0;
    $("leaveBadge").hidden = !n;
    $("leaveBadge").textContent = n;
  }

  /* ---------------------------------------------------------------- stats (pinned) */
  function renderStats() {
    const s = state.stats,
      set = (id, v) => {
        $(id).textContent = v;
      };
    set("stDoctors", s.doctors);
    set(
      "stDoctorsSub",
      plural(s.doctor_departments, "department") +
        (s.inactive ? " · " + s.inactive + " inactive staff" : "")
    );
    set("stOthers", s.others);
    set(
      "stOthersSub",
      s.shifts.Morning +
        " morning · " +
        s.shifts.Afternoon +
        " afternoon · " +
        s.shifts.Night +
        " night"
    );
    set("stDuty", s.on_duty);
    set(
      "stDutySub",
      "of " +
        s.staff +
        " active staff" +
        (s.on_call ? " · " + s.on_call + " on call" : "")
    );
    set("stLeave", s.on_leave);
    set(
      "stLeaveSub",
      plural(s.pending_leave, "request") + " awaiting a decision"
    );
  }

  function renderFilters() {
    ["cardDept", "listDept", "schedDept"].forEach((id) =>
      fillSelect("#" + id, state.departments, {
        value: "pk",
        label: "name",
        placeholder: "All departments",
      })
    );
    ["cardProf", "listProf", "schedProf"].forEach((id) =>
      fillSelect("#" + id, state.professions, {
        value: "name",
        label: "name",
        placeholder: "All professions",
      })
    );
  }

  /* ---------------------------------------------------------------- staff: shared filter + actions */
  function filterStaff(p) {
    const q = $(p + "Search")
        .value.trim()
        .toLowerCase(),
      d = $(p + "Dept").value,
      pr = $(p + "Prof").value,
      st = $(p + "Status").value;
    return state.staff.filter(
      (s) =>
        (!q ||
          [s.name, s.dept, s.role, s.profession, s.id, s.phone]
            .join(" ")
            .toLowerCase()
            .indexOf(q) !== -1) &&
        (!d || s.department_id === d) &&
        (!pr || s.profession === pr) &&
        (st ? s.duty === st : s.active)
    );
  }

  function onStaffClick(e) {
    const b = e.target.closest("button[data-sact]");
    if (!b) return;
    const s = staffBy(b.dataset.id);
    if (!s) return;
    switch (b.dataset.sact) {
      case "profile":
        return openProfile(s.pk);
      case "edit":
        return startEditStaff(s.pk);
      case "sched":
        return scheduleModal(s);
      case "toggle":
        return toggleActive(s);
      case "delete":
        return deleteStaff(s);
      case "leave":
        return leaveModal(null, s);
      case "print":
        return printProfile(state.profile);
    }
  }
  $("staffGrid").addEventListener("click", onStaffClick);
  $("staffTable").addEventListener("click", onStaffClick);
  $("profileBody").addEventListener("click", onStaffClick);

  async function toggleActive(s) {
    const to = !s.active;
    if (
      !(await mcConfirm(
        (to ? "Reactivate " : "Deactivate ") +
          s.name +
          "? " +
          (to
            ? "They will appear in the doctor lists again."
            : "They stay in the records but disappear from the doctor lists and the rota."),
        {
          title: to ? "Reactivate staff member" : "Deactivate staff member",
          confirm: to ? "Reactivate" : "Deactivate",
          danger: !to,
        }
      ))
    )
      return;
    await mcRun(null, async function () {
      await api.put("/doctors/" + s.pk, { active: to });
      mcToast(s.name + (to ? " reactivated." : " deactivated."));
      await refreshAfterChange(s.pk);
    });
  }

  async function deleteStaff(s) {
    if (
      !(await mcConfirm(
        "Delete " +
          s.name +
          "? A staff member with treatment records cannot be deleted. Deactivate them instead.",
        { title: "Delete staff member", confirm: "Delete" }
      ))
    )
      return;
    await mcRun(null, async function () {
      await api.del("/doctors/" + s.pk);
      mcToast(s.name + " deleted.");
      if (state.profile && state.profile.pk === s.pk) {
        state.profile = null;
        showProfileIdle();
        switchTab("cards");
      }
      await loadAll();
      await loadRota();
    });
  }

  async function refreshAfterChange(pk) {
    await loadAll();
    await loadRota();
    if (state.profile && state.profile.pk === pk) openProfile(pk, true);
  }

  /* ---------------------------------------------------------------- directory (cards, grouped, paginated) */
  function cardHtml(s) {
    const btn = (act, icon, label) =>
      '<button class="btn" data-sact="' +
      act +
      '" data-id="' +
      esc(s.pk) +
      '" style="flex:1;justify-content:center;font-size:11px;padding:5px 0"><i class="ti ti-' +
      icon +
      '"></i> ' +
      label +
      "</button>";
    const row = (k, v) =>
      '<div class="sc-row"><span class="k">' +
      k +
      '</span><span class="v">' +
      v +
      "</span></div>";
    return (
      '<div class="staff-card' +
      (s.active ? "" : " inactive") +
      '"><div class="sc-top">' +
      '<div class="av-lg" style="background:var(--accent-lt);color:var(--accent)">' +
      esc(initials(s.name)) +
      "</div>" +
      '<div class="sc-name">' +
      esc(s.name) +
      '</div><div class="sc-role">' +
      esc(s.job_title || s.profession) +
      "</div>" +
      '<div style="display:flex;align-items:center;justify-content:center;gap:6px;flex-wrap:wrap"><span class="pill pill-blue">' +
      esc(s.dept) +
      "</span>" +
      '<span class="pill ' +
      (DUTY_PILL[s.duty] || "pill-gray") +
      '">' +
      esc(s.duty) +
      "</span></div></div>" +
      '<div class="sc-body">' +
      row("Staff ID", esc(s.id)) +
      row("Profession", esc(s.profession)) +
      row("Shift", esc(s.shift || "—")) +
      row("Experience", esc(s.exp)) +
      row("Patients today", s.patients) +
      row(
        "Rating",
        '<span style="color:var(--amber)">' + s.rating + " ★</span>"
      ) +
      "</div>" +
      '<div class="sc-footer">' +
      btn("profile", "eye", "Profile") +
      btn("sched", "calendar", "Schedule") +
      (can.edit() ? btn("edit", "edit", "Edit") : "") +
      "</div></div>"
    );
  }

  function renderCards() {
    let list = filterStaff("card");
    const gb = $("cardGroup").value;
    const keyOf = (s) => (gb === "department" ? s.dept : s.profession);
    if (gb)
      list = list
        .slice()
        .sort(
          (a, b) =>
            String(keyOf(a)).localeCompare(String(keyOf(b))) ||
            a.name.localeCompare(b.name)
        );
    const counts = {};
    if (gb)
      list.forEach((s) => {
        counts[keyOf(s)] = (counts[keyOf(s)] || 0) + 1;
      });
    const info = paginate(list, "cards");
    let html = "",
      last = null;
    info.items.forEach(function (s) {
      if (gb && keyOf(s) !== last) {
        last = keyOf(s);
        html +=
          '<div class="group-head">' +
          esc(last) +
          " <span>" +
          counts[last] +
          "</span></div>";
      }
      html += cardHtml(s);
    });
    $("staffGrid").innerHTML =
      html ||
      emptyBox(
        "users-off",
        state.staff.length
          ? "No staff match your filters."
          : "No staff yet. Use Add Staff Member to create the first one."
      );
    renderPager("pagerCards", "cards", info);
  }
  window.filterCards = function () {
    state.page.cards = 1;
    renderCards();
  };

  /* ---------------------------------------------------------------- staff list (table, paginated, printable) */
  function renderList() {
    const info = paginate(filterStaff("list"), "list");
    const btn = (act, icon, title, id, cls) =>
      '<button class="btn ' +
      (cls || "") +
      '" data-sact="' +
      act +
      '" data-id="' +
      esc(id) +
      '" title="' +
      title +
      '" style="padding:4px 8px;font-size:10px"><i class="ti ti-' +
      icon +
      '"></i></button>';
    $("staffTable").innerHTML = info.items.length
      ? info.items
          .map(
            (s) =>
              '<tr class="' +
              (s.active ? "" : "row-inactive") +
              '">' +
              '<td style="font-size:11px;color:var(--muted)">' +
              esc(s.id) +
              "</td>" +
              '<td><div style="display:flex;align-items:center;gap:8px"><div class="av" style="background:var(--accent-lt);color:var(--accent)">' +
              esc(initials(s.name)) +
              "</div>" +
              esc(s.name) +
              "</div></td>" +
              "<td>" +
              esc(s.profession) +
              "</td><td>" +
              esc(s.dept) +
              "</td><td>" +
              esc(s.shift || "—") +
              "</td><td>" +
              s.patients +
              "</td><td>" +
              esc(s.phone) +
              "</td>" +
              '<td><span class="pill ' +
              (DUTY_PILL[s.duty] || "pill-gray") +
              '">' +
              esc(s.duty) +
              "</span></td>" +
              '<td><div style="display:flex;gap:4px">' +
              btn("profile", "eye", "View profile", s.pk) +
              (can.edit() ? btn("edit", "edit", "Edit", s.pk) : "") +
              btn("sched", "calendar", "Schedule", s.pk) +
              (can.edit()
                ? btn(
                    "toggle",
                    s.active ? "user-off" : "user-check",
                    s.active ? "Deactivate" : "Reactivate",
                    s.pk
                  )
                : "") +
              (can.del()
                ? btn("delete", "trash", "Delete", s.pk, "danger")
                : "") +
              "</div></td></tr>"
          )
          .join("")
      : emptyRow(
          9,
          state.staff.length ? "No staff match your filters." : "No staff yet."
        );
    renderPager("pagerList", "list", info);
  }
  window.filterList = function () {
    state.page.list = 1;
    renderList();
  };

  window.printStaffList = function () {
    const rows = filterStaff("list");
    printDoc(
      "Staff list",
      '<h1>Mozone Healthcare — Staff list</h1><div class="muted">' +
        plural(rows.length, "staff member") +
        " · printed " +
        new Date().toLocaleString("en-GB") +
        "</div>" +
        "<table><thead><tr><th>ID</th><th>Name</th><th>Profession</th><th>Job title</th><th>Department</th><th>Shift</th><th>Phone</th><th>Status</th></tr></thead><tbody>" +
        rows
          .map(
            (s) =>
              "<tr><td>" +
              esc(s.id) +
              "</td><td>" +
              esc(s.name) +
              "</td><td>" +
              esc(s.profession) +
              "</td><td>" +
              esc(s.job_title || "") +
              "</td><td>" +
              esc(s.dept) +
              "</td><td>" +
              esc(s.shift || "") +
              "</td><td>" +
              esc(s.phone) +
              "</td><td>" +
              esc(s.duty) +
              "</td></tr>"
          )
          .join("") +
        "</tbody></table>"
    );
  };

  /* ---------------------------------------------------------------- weekly schedule (rota) */
  async function loadRota() {
    if (!state.weekStart) state.weekStart = mondayOf(new Date());
    state.rota = await api.get("/doctors/rota", {
      week: isoDate(state.weekStart),
    });
    renderRotaGrid();
  }

  window.shiftWeek = async function (delta) {
    if (delta === 0) state.weekStart = mondayOf(new Date());
    else
      state.weekStart = new Date(
        state.weekStart.getFullYear(),
        state.weekStart.getMonth(),
        state.weekStart.getDate() + delta * 7
      );
    state.page.sched = 1;
    await mcRun(null, loadRota);
  };

  function filteredRota() {
    if (!state.rota) return [];
    const q = $("schedSearch").value.trim().toLowerCase(),
      d = $("schedDept").value,
      p = $("schedProf").value;
    return state.rota.rows.filter(
      (r) =>
        (!q ||
          (r.name + " " + r.dept + " " + r.profession)
            .toLowerCase()
            .indexOf(q) !== -1) &&
        (!d || r.department_id === d) &&
        (!p || r.profession === p)
    );
  }
  window.filterRota = function () {
    state.page.sched = 1;
    renderRotaGrid();
  };

  function renderRotaGrid() {
    const grid = $("scheduleGrid");
    if (!state.rota) {
      grid.innerHTML = "";
      return;
    }
    $("weekLabel").textContent =
      fmtDate(state.rota.week_start) + " – " + fmtDate(state.rota.week_end);
    const info = paginate(filteredRota(), "sched");
    if (!info.total) {
      grid.innerHTML =
        '<div class="sg-empty">' +
        esc(
          state.rota.rows.length
            ? "No staff match your filters."
            : "No active staff yet."
        ) +
        "</div>";
      renderPager("pagerSched", "sched", info);
      return;
    }
    let html =
      '<div class="sg-cell sg-header" style="font-weight:700">Staff</div>' +
      state.rota.days
        .map(
          (d) =>
            '<div class="sg-cell sg-header' +
            (d.today ? " today" : "") +
            '" style="text-align:center">' +
            esc(d.label) +
            "</div>"
        )
        .join("");
    info.items.forEach(function (r) {
      html +=
        '<div class="sg-cell sg-name' +
        (can.edit() ? " editable" : "") +
        '" data-pk="' +
        esc(r.pk) +
        '"><strong style="font-size:11px">' +
        esc(r.short) +
        '</strong><div style="font-size:10px;color:var(--muted)">' +
        esc(r.dept) +
        "</div></div>";
      r.cells.forEach(function (c) {
        html +=
          '<div class="sg-cell ' +
          (CLS[c.type] || "sg-off") +
          (c.pending ? " pending" : "") +
          '" style="text-align:center;font-size:11px"' +
          (c.pending
            ? ' title="A leave request for this day is waiting for a decision"'
            : "") +
          ">" +
          esc(c.label) +
          (c.pending ? " ⏳" : "") +
          "</div>";
      });
    });
    grid.innerHTML = html;
    renderPager("pagerSched", "sched", info);
  }
  $("scheduleGrid").addEventListener("click", function (e) {
    const n = e.target.closest(".sg-name");
    const s = n && staffBy(n.dataset.pk);
    if (s) scheduleModal(s);
  });

  window.printRota = function () {
    if (!state.rota) return;
    const rows = filteredRota();
    const cls = (c) =>
      c.leave || c.type === "leave"
        ? "lv"
        : c.type === "avail"
          ? "on"
          : c.type === "oncall"
            ? "call"
            : "off";
    printDoc(
      "Weekly schedule",
      '<h1>Mozone Healthcare — Weekly schedule</h1><div class="muted">' +
        fmtDate(state.rota.week_start) +
        " – " +
        fmtDate(state.rota.week_end) +
        " · " +
        plural(rows.length, "staff member") +
        "</div>" +
        "<table><thead><tr><th>Staff</th><th>Department</th>" +
        state.rota.days.map((d) => "<th>" + esc(d.label) + "</th>").join("") +
        "</tr></thead><tbody>" +
        rows
          .map(
            (r) =>
              "<tr><td>" +
              esc(r.name) +
              "</td><td>" +
              esc(r.dept) +
              "</td>" +
              r.cells
                .map(
                  (c) =>
                    '<td class="' +
                    cls(c) +
                    '">' +
                    esc(c.label) +
                    (c.pending ? " (leave pending)" : "") +
                    "</td>"
                )
                .join("") +
              "</tr>"
          )
          .join("") +
        "</tbody></table>" +
        '<p class="muted" style="margin-top:10px">Recurring weekly schedule; approved leave shown on its dates.</p>'
    );
  };

  /** The recurring weekly schedule of one person: editable with the edit permission, otherwise read-only. */
  function scheduleModal(s) {
    const editable = can.edit();
    const row = (i) => {
      const c = s.week[i] || { type: "off", label: "Off" };
      return (
        '<tr class="sd" data-day="' +
        i +
        '"><td>' +
        DAYS[i] +
        '</td><td><select class="sd-type"' +
        (editable ? "" : " disabled") +
        ">" +
        Object.keys(TYPE_LABEL)
          .map(
            (t) =>
              '<option value="' +
              t +
              '"' +
              (t === c.type ? " selected" : "") +
              ">" +
              TYPE_LABEL[t] +
              "</option>"
          )
          .join("") +
        "</select></td>" +
        '<td><input class="sd-label" value="' +
        esc(c.label) +
        '" maxlength="20"' +
        (editable ? "" : " disabled") +
        " /></td></tr>"
      );
    };
    const intro =
      '<table class="rx-table"><thead><tr><th>Day</th><th>Type</th><th>Hours / label</th></tr></thead><tbody>' +
      [0, 1, 2, 3, 4, 5, 6].map(row).join("") +
      "</tbody></table>" +
      '<p class="hint" style="margin-top:8px">This is the recurring weekly schedule. Approved leave is shown on top of it, on its dates.</p>';
    let m;
    m = mcModal({
      title: "Weekly schedule — " + s.name,
      subtitle: s.dept + " · " + s.profession,
      wide: true,
      intro: intro,
      fields: [],
      cancel: editable ? "Cancel" : "Close",
      submit: "Save schedule",
      onSubmit: editable
        ? async function () {
            const days = [];
            m.el.querySelectorAll("tr.sd").forEach(function (tr) {
              days.push({
                weekday: parseInt(tr.dataset.day, 10),
                type: tr.querySelector(".sd-type").value,
                label:
                  tr.querySelector(".sd-label").value.trim() ||
                  TYPE_LABEL[tr.querySelector(".sd-type").value],
              });
            });
            await api.put("/doctors/" + s.pk + "/schedule", { days: days });
            mcToast("Schedule saved for " + s.name + ".");
            await refreshAfterChange(s.pk);
          }
        : undefined,
    });
    m.el.addEventListener("change", function (e) {
      if (!e.target.classList.contains("sd-type")) return;
      const lab = e.target.closest("tr").querySelector(".sd-label"),
        t = e.target.value;
      if (t === "off") lab.value = "Off";
      else if (t === "leave") lab.value = "Leave";
      else if (t === "oncall") lab.value = "On Call";
      else if (["Off", "Leave", "On Call", ""].indexOf(lab.value) !== -1)
        lab.value = SHIFT_HOURS[s.shift] || "08–17";
    });
  }

  /* ---------------------------------------------------------------- profile */
  function showProfileIdle() {
    $("profileBody").innerHTML = emptyBox(
      "user-search",
      "No staff member selected. Open one from the directory or the staff list."
    );
  }

  async function openProfile(pk, stay) {
    if (!stay) switchTab("profile");
    $("profileBody").innerHTML = emptyBox("loader", "Loading profile…");
    try {
      state.profile = await api.get("/doctors/" + pk);
      renderProfile(state.profile);
    } catch (e) {
      $("profileBody").innerHTML = emptyBox("alert-circle", mcFirstError(e));
    }
  }
  window.openProfile = openProfile;

  function renderProfile(p) {
    const row = (k, v) =>
      '<div class="pf-row"><span class="k">' +
      esc(k) +
      '</span><span class="v">' +
      esc(v === null || v === undefined || v === "" ? "—" : v) +
      "</span></div>";
    const b = p.balance,
      pct = (n) =>
        Math.max(
          0,
          Math.min(
            100,
            b.entitlement ? Math.round((n / b.entitlement) * 100) : 0
          )
        );
    const mine = state.me && state.me.staff && state.me.staff.pk === p.pk;
    const btn = (act, icon, label, cls) =>
      '<button class="btn ' +
      (cls || "") +
      '" data-sact="' +
      act +
      '" data-id="' +
      esc(p.pk) +
      '"><i class="ti ti-' +
      icon +
      '"></i> ' +
      label +
      "</button>";
    const week = p.week
      .map(
        (c, i) =>
          '<div class="wk ' +
          (CLS[c.type] || "sg-off") +
          '"><b>' +
          SHORT[i] +
          "</b><span>" +
          esc(c.label) +
          "</span></div>"
      )
      .join("");
    const leaves = p.leaves.length
      ? p.leaves
          .map(
            (l) =>
              '<div class="pf-line"><span>' +
              esc(l.type) +
              " · " +
              fmtDate(l.start) +
              " – " +
              fmtDate(l.end) +
              " (" +
              plural(l.days, "day") +
              ')</span><span class="pill ' +
              (LEAVE_PILL[l.status] || "pill-gray") +
              '">' +
              esc(l.status) +
              "</span></div>"
          )
          .join("")
      : '<div class="hint">No leave requests yet.</div>';
    const appts = p.upcoming.length
      ? p.upcoming
          .map(
            (a) =>
              '<div class="pf-line"><span>' +
              (a.today ? "<b>Today</b> · " : "") +
              esc(a.when) +
              " — " +
              esc(a.patient || "—") +
              (a.type ? " (" + esc(a.type) + ")" : "") +
              '</span><span class="pill pill-gray">' +
              esc(a.status) +
              "</span></div>"
          )
          .join("")
      : '<div class="hint">No appointments in the next 14 days.</div>';

    $("profileBody").innerHTML =
      '<div class="form-card"><div class="pf-head"><div class="av-lg" style="background:var(--accent-lt);color:var(--accent);margin:0">' +
      esc(initials(p.name)) +
      "</div>" +
      '<div style="flex:1"><div style="font-size:16px;font-weight:600">' +
      esc(p.name) +
      "</div>" +
      '<div style="font-size:12px;color:var(--muted);margin-top:2px">' +
      esc(p.id) +
      " · " +
      esc(p.job_title || p.profession) +
      "</div>" +
      '<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><span class="pill pill-blue">' +
      esc(p.profession) +
      '</span><span class="pill pill-blue">' +
      esc(p.dept) +
      "</span>" +
      '<span class="pill ' +
      (DUTY_PILL[p.duty] || "pill-gray") +
      '">' +
      esc(p.duty) +
      "</span></div></div>" +
      '<div class="pf-actions">' +
      (can.edit() ? btn("edit", "edit", "Edit") : "") +
      btn("sched", "calendar", "Schedule") +
      (mine || (state.me && state.me.admin)
        ? btn("leave", "calendar-off", "Request leave")
        : "") +
      btn("print", "printer", "Print") +
      (can.edit()
        ? btn(
            "toggle",
            p.active ? "user-off" : "user-check",
            p.active ? "Deactivate" : "Reactivate",
            "warn"
          )
        : "") +
      (can.del() ? btn("delete", "trash", "Delete", "danger") : "") +
      "</div></div></div>" +
      '<div class="pf-cols"><div class="form-card"><h3>Details</h3><div class="pf-grid">' +
      row("Phone", p.phone) +
      row("Email", p.email) +
      row("Address", p.address) +
      row("Gender", p.gender) +
      row("Date of birth", p.dob ? fmtDate(p.dob) : null) +
      row("License number", p.license_number) +
      row("Qualification", p.qualification) +
      row("Experience", p.exp) +
      row("Employment", p.employment_type) +
      row("Start date", p.start_date ? fmtDate(p.start_date) : null) +
      row("Shift", p.shift) +
      row("Working days", p.working_days) +
      row("Max patients/day", p.max_patients) +
      row("Login account", p.user_id ? "Linked" : "Not linked") +
      "</div>" +
      (p.bio
        ? '<p class="hint" style="margin-top:10px">' + esc(p.bio) + "</p>"
        : "") +
      "</div>" +
      '<div class="form-card"><h3>Workload today</h3><div class="pf-grid">' +
      row("Patients today", p.patients) +
      row("Currently admitted", p.admitted) +
      row("Rating", p.rating + " ★") +
      "</div>" +
      '<h3 style="margin-top:16px">Leave balance ' +
      b.year +
      "</h3>" +
      '<div class="bal-bar"><i style="width:' +
      pct(b.used) +
      '%;background:var(--green)"></i><i style="width:' +
      pct(b.pending) +
      '%;background:var(--amber)"></i></div>' +
      '<div class="pf-grid">' +
      row("Annual entitlement", b.entitlement + " days") +
      row("Used (approved)", b.used + " days") +
      row("Waiting for a decision", b.pending + " days") +
      row("Remaining", b.remaining + " days") +
      "</div></div></div>" +
      '<div class="form-card"><h3>Weekly schedule</h3><div class="wk-row">' +
      week +
      "</div></div>" +
      '<div class="pf-cols"><div class="form-card"><h3>Recent leave</h3>' +
      leaves +
      '</div><div class="form-card"><h3>Upcoming appointments</h3>' +
      appts +
      "</div></div>";
  }

  function printProfile(p) {
    if (!p) return;
    printDoc(
      "Profile " + p.name,
      "<h1>" +
        esc(p.name) +
        '</h1><div class="muted">' +
        esc(p.id) +
        " · " +
        esc(p.profession) +
        " · " +
        esc(p.dept) +
        " · " +
        esc(p.duty) +
        "</div>" +
        "<h2>Details</h2><table><tbody>" +
        [
          ["Phone", p.phone],
          ["Email", p.email],
          ["Address", p.address],
          ["License number", p.license_number],
          ["Qualification", p.qualification],
          ["Experience", p.exp],
          ["Employment", p.employment_type],
          ["Start date", p.start_date ? fmtDate(p.start_date) : ""],
          ["Shift", p.shift],
          ["Working days", p.working_days],
        ]
          .map(
            (r) =>
              '<tr><th style="width:180px">' +
              r[0] +
              "</th><td>" +
              esc(r[1] || "—") +
              "</td></tr>"
          )
          .join("") +
        "</tbody></table>" +
        "<h2>Weekly schedule</h2><table><thead><tr>" +
        SHORT.map((d) => "<th>" + d + "</th>").join("") +
        "</tr></thead><tbody><tr>" +
        p.week.map((c) => "<td>" + esc(c.label) + "</td>").join("") +
        "</tr></tbody></table>" +
        "<h2>Leave balance " +
        p.balance.year +
        "</h2><p>Entitlement " +
        p.balance.entitlement +
        " · used " +
        p.balance.used +
        " · pending " +
        p.balance.pending +
        " · remaining " +
        p.balance.remaining +
        " days</p>"
    );
  }

  /* ---------------------------------------------------------------- add / edit staff (form tab) */
  function renderStaffOptions() {
    fillSelect("#staffProfession", state.professions, {
      value: "name",
      label: "name",
      placeholder: "Select profession",
    });
    fillSelect("#staffDept", state.departments, {
      value: "pk",
      label: "name",
      placeholder: "Select department",
    });
  }

  function accountOptions(selected) {
    fillSelect(
      "#staffAccount",
      state.accounts.filter((a) => !a.linked || a.id === selected),
      {
        value: "id",
        label: (a) =>
          a.name + " — " + a.email + (a.role ? " (" + a.role + ")" : ""),
        placeholder: "Not linked",
      }
    );
    setCombo($("staffAccount"), selected || "");
  }

  async function loadAccounts() {
    if (!(state.me && state.me.admin)) return;
    try {
      state.accounts = await api.get("/doctors/accounts");
    } catch (e) {
      state.accounts = [];
    }
  }

  function setStaffForm(vals) {
    STAFF_FIELDS.forEach(function (f) {
      const el = document.querySelector('#staffForm [name="' + f + '"]');
      if (!el) return;
      const v = vals ? vals[f] : null;
      el.value = v === null || v === undefined ? "" : v;
    });
    document.querySelector('#staffForm [name="active"]').value =
      vals && vals.active === false ? "false" : "true";
    document.querySelector('#staffForm [name="reset_schedule"]').checked =
      false;
  }

  function updateStaffLabels() {
    const edit = !!state.editing;
    $("tabAddLabel").textContent = edit
      ? "Edit staff member"
      : "Add staff member";
    $("staffSubmitLabel").textContent = edit
      ? "Save changes"
      : "Add staff member";
    $("editOnly").hidden = !edit;
  }

  function resetStaffForm() {
    state.editing = null;
    mcForm.clearErrors($("staffForm"));
    setStaffForm(null);
    document.querySelector('#staffForm [name="shift"]').value = "Morning";
    document.querySelector('#staffForm [name="working_days"]').value =
      "Mon-Fri";
    updateStaffLabels();
    $("accountCard").hidden = !(state.me && state.me.admin);
    accountOptions("");
  }

  window.startAddStaff = async function () {
    if (!can.create()) return mcToast("Your role cannot add staff.", "warn");
    resetStaffForm();
    await loadAccounts();
    accountOptions("");
    switchTab("add");
  };

  async function startEditStaff(pk) {
    const s = staffBy(pk);
    if (!s) return;
    mcForm.clearErrors($("staffForm"));
    setStaffForm(s);
    state.editing = pk;
    updateStaffLabels();
    $("accountCard").hidden = !(state.me && state.me.admin);
    await loadAccounts();
    accountOptions(s.user_id || "");
    switchTab("add");
  }

  window.cancelStaffForm = function () {
    resetStaffForm();
    switchTab("cards");
  };

  window.submitStaff = async function (btn) {
    const root = $("staffForm");
    mcForm.clearErrors(root);
    const d = mcForm.collect(root);
    const errs = {};
    STAFF_REQUIRED.forEach(function (k) {
      if (d[k] === undefined || d[k] === "")
        errs[k] = ["This field is required."];
    });
    if (Object.keys(errs).length) {
      mcForm.showErrors(root, errs);
      return mcToast("Complete the highlighted fields.", "err");
    }

    const editing = state.editing,
      active = d.active,
      reset = d.reset_schedule;
    delete d.active;
    delete d.reset_schedule;
    let body = d;
    if (editing) {
      // send every field so cleared optional fields are really cleared
      body = {};
      STAFF_FIELDS.forEach(function (f) {
        body[f] = d[f] !== undefined ? d[f] : null;
      });
      body.user_id = d.user_id || null;
      body.active = active === "true";
      body.reset_schedule = !!reset;
    }
    await mcRun(btn, async function () {
      let res;
      try {
        res = editing
          ? await api.put("/doctors/" + editing, body)
          : await api.post("/doctors", body);
      } catch (e) {
        if (e && e.errors) mcForm.showErrors(root, e.errors);
        throw e;
      }
      mcToast(res.name + (editing ? " updated." : " added (" + res.id + ")."));
      resetStaffForm();
      await loadAll();
      await loadRota();
      if (state.profile && state.profile.pk === res.pk)
        openProfile(res.pk, true);
      switchTab("cards");
    });
  };

  /* ---------------------------------------------------------------- setup: professions + departments */
  function renderSetup() {
    const mg = can.manage();
    const btn = (kind, act, icon, title, pk, cls) =>
      '<button class="btn ' +
      (cls || "") +
      '" data-' +
      kind +
      '="' +
      act +
      '" data-id="' +
      esc(pk) +
      '" title="' +
      title +
      '" style="padding:4px 8px;font-size:11px"><i class="ti ti-' +
      icon +
      '"></i></button>';
    $("profTable").innerHTML = state.professions.length
      ? state.professions
          .map(
            (p) =>
              "<tr><td><strong>" +
              esc(p.name) +
              "</strong>" +
              (p.description
                ? '<div class="sub-line">' + esc(p.description) + "</div>"
                : "") +
              "</td>" +
              "<td>" +
              esc(p.title || "—") +
              "</td><td>" +
              esc(p.prefix) +
              "</td><td>" +
              (p.treats_patients
                ? '<span class="pill pill-green">Yes</span>'
                : '<span class="pill pill-gray">No</span>') +
              "</td><td>" +
              p.staff +
              "</td>" +
              '<td><div style="display:flex;gap:5px">' +
              (mg
                ? btn("prof", "edit", "edit", "Edit profession", p.pk) +
                  btn(
                    "prof",
                    "delete",
                    "trash",
                    "Delete profession",
                    p.pk,
                    "danger"
                  )
                : "") +
              "</div></td></tr>"
          )
          .join("")
      : emptyRow(6, "No professions yet.");
    $("deptTable").innerHTML = state.departments.length
      ? state.departments
          .map(
            (d) =>
              "<tr><td><strong>" +
              esc(d.name) +
              "</strong></td><td>" +
              esc(d.head || "—") +
              "</td><td>" +
              d.staff +
              "</td><td>" +
              d.wards +
              "</td><td>" +
              d.beds +
              "</td>" +
              '<td><span class="pill ' +
              (d.status === "Active" ? "pill-green" : "pill-gray") +
              '">' +
              esc(d.status) +
              "</span></td>" +
              '<td><div style="display:flex;gap:5px">' +
              (mg
                ? btn("dept", "edit", "edit", "Edit department", d.pk) +
                  btn(
                    "dept",
                    "delete",
                    "trash",
                    "Delete department",
                    d.pk,
                    "danger"
                  )
                : "") +
              "</div></td></tr>"
          )
          .join("")
      : emptyRow(7, "No departments yet.");
  }

  $("profTable").addEventListener("click", function (e) {
    const b = e.target.closest("button[data-prof]");
    const p = b && state.professions.find((x) => x.pk === b.dataset.id);
    if (!p) return;
    if (b.dataset.prof === "edit") professionModal(p);
    else deleteProfession(p);
  });
  $("deptTable").addEventListener("click", function (e) {
    const b = e.target.closest("button[data-dept]");
    const d = b && state.departments.find((x) => x.pk === b.dataset.id);
    if (!d) return;
    if (b.dataset.dept === "edit") departmentModal(d);
    else deleteDepartment(d);
  });

  window.professionModal = function (p) {
    if (!can.manage())
      return mcToast("Your role cannot manage professions.", "warn");
    mcModal({
      title: p ? "Edit profession" : "Add profession",
      submit: p ? "Save changes" : "Add profession",
      subtitle: p
        ? "Renaming updates all " +
          plural(p.staff, "staff member") +
          " with it; changing the title rewrites their names."
        : "For example: Radiographer, Physiotherapist.",
      fields: [
        {
          name: "name",
          label: "Profession",
          required: true,
          value: p ? p.name : "",
          placeholder: "e.g. Radiographer",
        },
        {
          name: "title",
          label: "Title in front of the name",
          value: p ? p.title || "" : "",
          placeholder: "e.g. Dr. (leave empty for none)",
        },
        {
          name: "prefix",
          label: "Staff ID letter",
          required: true,
          value: p ? p.prefix : "",
          placeholder: "e.g. R",
        },
        {
          name: "treats_patients",
          label: "Can be chosen as a doctor",
          type: "select",
          value: p && !p.treats_patients ? "false" : "true",
          options: [
            {
              value: "true",
              label: "Yes — appears in the doctor lists of other modules",
            },
            { value: "false", label: "No" },
          ],
        },
        {
          name: "description",
          label: "Description (optional)",
          type: "textarea",
          rows: 2,
          value: p ? p.description || "" : "",
        },
      ],
      onSubmit: async function (v) {
        const body = {
          name: v.name,
          title: v.title || null,
          prefix: v.prefix,
          treats_patients: v.treats_patients === "true",
          description: v.description || null,
        };
        if (p) {
          await api.put("/doctors/professions/" + p.pk, body);
          mcToast("Profession updated.");
        } else {
          await api.post("/doctors/professions", body);
          mcToast(v.name + " added.");
        }
        await loadAll();
        await loadRota();
      },
    });
  };

  async function deleteProfession(p) {
    if (p.staff > 0)
      return mcToast(
        plural(p.staff, "staff member") +
          " still " +
          (p.staff === 1 ? "has" : "have") +
          " this profession. Change theirs first.",
        "err"
      );
    if (
      !(await mcConfirm('Delete the profession "' + p.name + '"?', {
        title: "Delete profession",
        confirm: "Delete profession",
      }))
    )
      return;
    await mcRun(null, async function () {
      await api.del("/doctors/professions/" + p.pk);
      mcToast(p.name + " deleted.");
      await loadAll();
    });
  }

  window.departmentModal = function (d) {
    if (!can.manage())
      return mcToast("Your role cannot manage departments.", "warn");
    const heads = [{ value: "", label: "— No head —" }].concat(
      state.staff
        .filter((s) => s.active)
        .map((s) => ({ value: s.pk, label: s.name + " — " + s.profession }))
    );
    const m = mcModal({
      title: d ? "Edit department" : "Add department",
      submit: d ? "Save changes" : "Add department",
      subtitle:
        "The head receives this department's leave requests, together with the administrators.",
      fields: [
        {
          name: "name",
          label: "Department name",
          required: true,
          value: d ? d.name : "",
          placeholder: "e.g. Radiology",
        },
        {
          name: "head_id",
          label: "Department head",
          type: "select",
          options: heads,
          value: d ? d.head_id || "" : "",
        },
        {
          name: "bed_capacity",
          label: "Bed capacity",
          type: "number",
          min: 0,
          value: d ? d.beds : "",
        },
        {
          name: "status",
          label: "Status",
          type: "select",
          value: d ? d.status : "Active",
          options: [
            { value: "Active", label: "Active" },
            { value: "Inactive", label: "Inactive" },
          ],
        },
      ],
      onSubmit: async function (v) {
        const body = {
          name: v.name,
          head_id: v.head_id || null,
          bed_capacity:
            v.bed_capacity === "" ? 0 : parseInt(v.bed_capacity, 10),
          status: v.status,
        };
        if (d) {
          await api.put("/doctors/departments/" + d.pk, body);
          mcToast("Department updated.");
        } else {
          await api.post("/doctors/departments", body);
          mcToast(v.name + " added.");
        }
        await loadAll();
        await loadRota();
      },
    });
    mcCombo(m.el.querySelector('[name="head_id"]'));
  };

  async function deleteDepartment(d) {
    if (d.staff + d.wards + d.patients > 0)
      return mcToast(
        d.name +
          " still has " +
          d.staff +
          " staff, " +
          d.wards +
          " wards and " +
          d.patients +
          " patients. Move them first.",
        "err"
      );
    if (
      !(await mcConfirm('Delete the department "' + d.name + '"?', {
        title: "Delete department",
        confirm: "Delete department",
      }))
    )
      return;
    await mcRun(null, async function () {
      await api.del("/doctors/departments/" + d.pk);
      mcToast(d.name + " deleted.");
      await loadAll();
    });
  }

  /* ---------------------------------------------------------------- leave */
  function renderLeaveSummary() {
    const me = state.me,
      box = $("leaveSummary");
    if (!me) {
      box.innerHTML = "";
      return;
    }
    if (!me.staff) {
      box.innerHTML =
        '<div class="leave-note"><i class="ti ti-info-circle"></i> ' +
        (me.admin
          ? "Your login is not linked to a staff record, so you are not tracked for leave yourself. You can request leave on behalf of staff and approve requests."
          : "Your login is not linked to a staff record, so you cannot request leave for yourself. Ask an administrator to link it.") +
        "</div>";
      return;
    }
    const b = me.balance,
      cell = (n, l, c) =>
        '<div class="ls-card"><b' +
        (c ? ' style="color:' + c + '"' : "") +
        ">" +
        n +
        "</b><span>" +
        l +
        "</span></div>";
    box.innerHTML =
      '<div class="ls-title">My annual leave ' +
      b.year +
      " · " +
      esc(me.staff.name) +
      '</div><div class="ls-row">' +
      cell(b.entitlement, "Entitlement") +
      cell(b.used, "Used", "var(--green)") +
      cell(b.pending, "Waiting for a decision", "var(--amber)") +
      cell(b.remaining, "Remaining", b.remaining <= 0 ? "var(--red)" : "") +
      "</div>";
  }

  function setupLeaveScopes() {
    const me = state.me,
      sel = $("leaveScope"),
      approver = me && (me.admin || (me.head_of && me.head_of.length));
    const opts = [{ value: "mine", label: "My requests" }];
    if (approver) {
      opts.unshift({ value: "inbox", label: "Awaiting my decision" });
      opts.push({ value: "all", label: "All requests I can see" });
    }
    const keep = sel.value;
    sel.innerHTML = opts
      .map((o) => '<option value="' + o.value + '">' + o.label + "</option>")
      .join("");
    sel.value = opts.some((o) => o.value === keep) ? keep : opts[0].value;
  }

  async function loadLeaves() {
    state.leaves = await api.get("/doctors/leaves", {
      scope: $("leaveScope").value,
    });
    state.leavesLoaded = true;
    state.page.leave = 1;
    renderLeaves();
  }
  window.loadLeaves = function () {
    return mcRun(null, loadLeaves);
  };
  window.filterLeaves = function () {
    state.page.leave = 1;
    renderLeaves();
  };

  window.openLeaveTab = async function () {
    switchTab("leave");
    if (!state.leavesLoaded)
      await mcRun(null, async function () {
        setupLeaveScopes();
        await loadLeaves();
      });
  };

  function renderLeaves() {
    const st = $("leaveStatus").value,
      q = $("leaveSearch").value.trim().toLowerCase();
    const rows = state.leaves.filter(
      (l) =>
        (!st || l.status === st) &&
        (!q ||
          [l.id, l.staff, l.type, l.dept, l.status]
            .join(" ")
            .toLowerCase()
            .indexOf(q) !== -1)
    );
    const info = paginate(rows, "leave");
    const btn = (act, icon, title, id, cls) =>
      '<button class="btn ' +
      (cls || "") +
      '" data-lact="' +
      act +
      '" data-id="' +
      esc(id) +
      '" title="' +
      title +
      '" style="padding:4px 8px;font-size:11px"><i class="ti ti-' +
      icon +
      '"></i></button>';
    $("leaveTable").innerHTML = info.items.length
      ? info.items
          .map(function (l) {
            const who =
              l.status === "Pending"
                ? "Waiting for " + esc(l.awaiting || "an approver")
                : l.decided_by
                  ? esc(l.decided_by) +
                    " · " +
                    fmtDateTime(l.decided_at) +
                    (l.decision_note
                      ? '<div class="sub-line">' +
                        esc(l.decision_note) +
                        "</div>"
                      : "")
                  : "—";
            return (
              '<tr><td><strong style="' +
              mono +
              'font-size:11px">' +
              esc(l.id) +
              '</strong><div class="sub-line">' +
              fmtDateTime(l.created) +
              "</div></td>" +
              "<td>" +
              esc(l.staff) +
              '<div class="sub-line">' +
              esc(l.dept) +
              "</div></td><td>" +
              esc(l.type) +
              "</td>" +
              '<td style="font-size:12px">' +
              fmtDate(l.start) +
              " – " +
              fmtDate(l.end) +
              '<div class="sub-line">' +
              plural(l.span, "calendar day") +
              "</div></td><td>" +
              l.days +
              "</td>" +
              '<td><span class="pill ' +
              (LEAVE_PILL[l.status] || "pill-gray") +
              '">' +
              esc(l.status) +
              '</span></td><td style="font-size:12px;color:var(--muted)">' +
              who +
              "</td>" +
              '<td><div style="display:flex;gap:4px;flex-wrap:wrap">' +
              btn("view", "eye", "View details", l.pk) +
              (l.can_decide
                ? btn("approve", "check", "Approve", l.pk, "success") +
                  btn("deny", "x", "Deny", l.pk, "danger") +
                  btn(
                    "revise",
                    "arrow-back-up",
                    "Ask for a revision",
                    l.pk,
                    "warn"
                  )
                : "") +
              (l.can_edit
                ? btn(
                    "edit",
                    "edit",
                    l.status === "Revision requested"
                      ? "Revise and resubmit"
                      : "Edit",
                    l.pk
                  )
                : "") +
              (l.can_cancel
                ? btn("cancel", "ban", "Cancel request", l.pk)
                : "") +
              (l.can_delete
                ? btn("delete", "trash", "Delete", l.pk, "danger")
                : "") +
              "</div></td></tr>"
            );
          })
          .join("")
      : emptyRow(
          8,
          state.leaves.length
            ? "No requests match your filters."
            : "No leave requests here yet."
        );
    renderPager("pagerLeave", "leave", info);
  }

  $("leaveTable").addEventListener("click", async function (e) {
    const b = e.target.closest("button[data-lact]");
    const l = b && state.leaves.find((x) => x.pk === b.dataset.id);
    if (!l) return;
    switch (b.dataset.lact) {
      case "view":
        return leaveView(l);
      case "approve":
        return decisionModal(l, "approve");
      case "deny":
        return decisionModal(l, "deny");
      case "revise":
        return decisionModal(l, "revise");
      case "edit":
        return leaveModal(l);
      case "cancel":
        return cancelLeave(l);
      case "delete":
        return deleteLeave(l);
    }
  });

  window.newLeave = function () {
    leaveModal(null, null);
  };

  async function getBalance(pk) {
    if (state.me && state.me.staff && state.me.staff.pk === pk)
      return state.me.balance;
    if (!balCache[pk]) {
      try {
        balCache[pk] = await api.get("/doctors/leaves/balance", {
          doctor_id: pk,
        });
      } catch (e) {
        balCache[pk] = null;
      }
    }
    return balCache[pk];
  }

  function workingDaysClient(staff, start, end) {
    if (!staff || !start || !end) return null;
    const s = new Date(start + "T00:00:00"),
      e = new Date(end + "T00:00:00");
    if (isNaN(s) || isNaN(e) || e < s) return null;
    let n = 0;
    for (const d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
      const t = (staff.week[(d.getDay() + 6) % 7] || {}).type;
      if (t === "avail" || t === "oncall") n++;
    }
    return n;
  }

  /** Request leave (new) or revise a request (existing). Admins can request on behalf of any staff member. */
  function leaveModal(l, forStaff) {
    const me = state.me,
      admin = me && me.admin;
    const active = state.staff.filter((s) => s.active);
    const fields = [];
    if (!l && admin) {
      fields.push({
        name: "doctor_id",
        label: "Staff member",
        type: "select",
        required: true,
        value: forStaff ? forStaff.pk : me.staff ? me.staff.pk : "",
        options: [{ value: "", label: "Select staff member" }].concat(
          active.map((s) => ({ value: s.pk, label: s.name + " — " + s.dept }))
        ),
      });
    }
    fields.push(
      {
        name: "type",
        label: "Leave type",
        type: "select",
        required: true,
        value: l ? l.type : "Annual",
        options: LEAVE_TYPES.map((t) => ({ value: t, label: t })),
      },
      {
        name: "start_date",
        label: "First day",
        type: "date",
        required: true,
        value: l ? l.start : "",
      },
      {
        name: "end_date",
        label: "Last day",
        type: "date",
        required: true,
        value: l ? l.end : "",
      },
      {
        name: "handover_to",
        label: "Colleague covering (optional)",
        type: "select",
        value: l ? l.handover_to || "" : "",
        options: [{ value: "", label: "— Nobody —" }].concat(
          active.map((s) => ({ value: s.pk, label: s.name + " — " + s.dept }))
        ),
      },
      {
        name: "contact",
        label: "Phone during leave (optional)",
        value: l ? l.contact || "" : "",
      },
      {
        name: "reason",
        label: "Reason / notes",
        type: "textarea",
        rows: 3,
        value: l ? l.reason || "" : "",
      }
    );
    let m;
    m = mcModal({
      title: l
        ? l.status === "Revision requested"
          ? "Revise leave request " + l.id
          : "Edit leave request " + l.id
        : "Request leave",
      wide: true,
      subtitle: l
        ? l.staff
        : "It is sent to the head of the department and to the administrators, and either can decide.",
      intro:
        l && l.status === "Revision requested" && l.decision_note
          ? '<div class="leave-note"><i class="ti ti-message-circle"></i> <strong>' +
            esc(l.decided_by || "The approver") +
            " asked:</strong> " +
            esc(l.decision_note) +
            '</div><div class="leave-hint"></div>'
          : '<div class="leave-hint"></div>',
      fields: fields,
      submit: l ? "Resubmit request" : "Send request",
      onSubmit: async function (v) {
        const body = {
          type: v.type,
          start_date: v.start_date,
          end_date: v.end_date,
          handover_to: v.handover_to || null,
          contact: v.contact || null,
          reason: v.reason || null,
        };
        if (!l && v.doctor_id) body.doctor_id = v.doctor_id;
        if (l) {
          await api.put("/doctors/leaves/" + l.pk, body);
          mcToast("Request " + l.id + " resubmitted.");
        } else {
          const r = await api.post("/doctors/leaves", body);
          mcToast("Leave request " + r.id + " sent for approval.");
        }
        await loadAll();
        await loadLeaves();
        await loadRota();
        switchTab("leave");
      },
    });
    ["doctor_id", "handover_to"].forEach((n) => {
      const s = m.el.querySelector('[name="' + n + '"]');
      if (s) mcCombo(s);
    });

    const hint = m.el.querySelector(".leave-hint");
    const refreshHint = async function () {
      const val = (n) => {
        const el = m.el.querySelector('[name="' + n + '"]');
        return el ? el.value : "";
      };
      const staff = l
        ? staffBy(l.doctor_id)
        : staffBy(val("doctor_id") || (me.staff ? me.staff.pk : ""));
      const days = workingDaysClient(staff, val("start_date"), val("end_date"));
      if (!staff || days === null) {
        hint.textContent = "";
        return;
      }
      let text =
          days +
          " working day" +
          (days === 1 ? "" : "s") +
          " (from " +
          staff.name +
          "'s weekly schedule)",
        bad = days === 0;
      if (val("type") === "Annual") {
        const bal = await getBalance(staff.pk);
        if (bal) {
          const left =
            bal.remaining +
            (l &&
            l.type === "Annual" &&
            l.start &&
            l.start.slice(0, 4) === String(bal.year)
              ? l.days
              : 0);
          text +=
            " · " +
            left +
            " annual day" +
            (left === 1 ? "" : "s") +
            " remaining in " +
            bal.year;
          if (days > left) bad = true;
        }
      }
      hint.textContent = text;
      hint.className = "leave-hint" + (bad ? " bad" : "");
    };
    m.el.addEventListener("change", refreshHint);
    m.el.addEventListener("input", refreshHint);
    refreshHint();
  }

  function decisionModal(l, decision) {
    const cfg = {
      approve: {
        title: "Approve leave",
        submit: "Approve",
        note: "Note (optional)",
        required: false,
      },
      deny: {
        title: "Deny leave",
        submit: "Deny request",
        note: "Reason for denying *",
        required: true,
      },
      revise: {
        title: "Ask for a revision",
        submit: "Send back for revision",
        note: "What should be changed? *",
        required: true,
      },
    }[decision];
    const conflicts =
      l.conflicts && l.conflicts.length
        ? '<div class="leave-note warn"><i class="ti ti-alert-triangle"></i> ' +
          plural(l.conflicts.length, "colleague") +
          " in " +
          esc(l.dept) +
          " " +
          (l.conflicts.length === 1 ? "is" : "are") +
          " already on approved leave in this period: " +
          l.conflicts
            .map(
              (c) =>
                esc(c.name) +
                " (" +
                fmtDate(c.start) +
                " – " +
                fmtDate(c.end) +
                ")"
            )
            .join(", ") +
          ".</div>"
        : "";
    mcModal({
      title: cfg.title,
      danger: decision === "deny",
      submit: cfg.submit,
      subtitle:
        l.staff +
        " · " +
        l.type +
        " · " +
        fmtDate(l.start) +
        " – " +
        fmtDate(l.end) +
        " (" +
        plural(l.days, "working day") +
        ")",
      intro:
        conflicts +
        (l.reason
          ? '<p class="hint"><strong>Reason given:</strong> ' +
            esc(l.reason) +
            "</p>"
          : ""),
      fields: [
        { name: "note", label: cfg.note, type: "textarea", rows: 3, value: "" },
      ],
      onSubmit: async function (v) {
        if (cfg.required && !v.note)
          throw new Error("Add a short note so the requester knows why.");
        await api.post("/doctors/leaves/" + l.pk + "/decision", {
          decision: decision,
          note: v.note || null,
        });
        mcToast(
          l.id +
            " " +
            (decision === "approve"
              ? "approved"
              : decision === "deny"
                ? "denied"
                : "sent back for revision") +
            "."
        );
        await loadAll();
        await loadLeaves();
        await loadRota();
      },
    });
  }

  function leaveView(l) {
    const rows = [
      ["Staff", l.staff + " · " + l.dept],
      ["Type", l.type],
      [
        "Dates",
        fmtDate(l.start) +
          " – " +
          fmtDate(l.end) +
          " (" +
          plural(l.span, "calendar day") +
          ", " +
          plural(l.days, "working day") +
          ")",
      ],
      ["Status", l.status],
      ["Requested by", l.requested_by],
      ["Covering colleague", l.handover],
      ["Phone during leave", l.contact],
      ["Reason", l.reason],
    ];
    const timeline = (l.history || [])
      .slice()
      .reverse()
      .map(
        (h) =>
          '<div class="tl-line"><b>' +
          esc(h.action) +
          "</b> · " +
          esc(h.by || "") +
          ' · <span class="muted">' +
          fmtDateTime(h.at) +
          "</span>" +
          (h.note ? '<div class="sub-line">' + esc(h.note) + "</div>" : "") +
          "</div>"
      )
      .join("");
    const conflicts =
      l.conflicts && l.conflicts.length
        ? '<div class="leave-note warn"><i class="ti ti-alert-triangle"></i> Already on approved leave in ' +
          esc(l.dept) +
          " in this period: " +
          l.conflicts.map((c) => esc(c.name)).join(", ") +
          ".</div>"
        : "";
    const bt = (act, icon, label, cls) =>
      '<button class="btn ' +
      (cls || "") +
      '" data-lv="' +
      act +
      '"><i class="ti ti-' +
      icon +
      '"></i> ' +
      label +
      "</button>";
    const acts =
      (l.can_decide
        ? bt("approve", "check", "Approve", "success") +
          bt("deny", "x", "Deny", "danger") +
          bt("revise", "arrow-back-up", "Ask for revision", "warn")
        : "") +
      (l.can_edit ? bt("edit", "edit", "Edit") : "") +
      (l.can_cancel ? bt("cancel", "ban", "Cancel request") : "");
    const m = mcModal({
      title: l.id,
      subtitle:
        l.status +
        (l.status === "Pending" && l.awaiting
          ? " — waiting for " + l.awaiting
          : ""),
      wide: true,
      cancel: "Close",
      fields: [],
      intro:
        conflicts +
        '<div class="info-list">' +
        rows
          .map(
            (r) =>
              '<span class="k">' +
              esc(r[0]) +
              "</span><span>" +
              esc(r[1] || "—") +
              "</span>"
          )
          .join("") +
        "</div>" +
        (l.decision_note
          ? '<p class="hint" style="margin-top:8px"><strong>' +
            esc(l.decided_by || "Decision") +
            ":</strong> " +
            esc(l.decision_note) +
            "</p>"
          : "") +
        '<h4 style="margin:14px 0 6px;font-size:12px">History</h4>' +
        timeline +
        (acts
          ? '<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">' +
            acts +
            "</div>"
          : ""),
    });
    m.el.addEventListener("click", function (e) {
      const t = e.target.closest("[data-lv]");
      if (!t) return;
      m.close();
      if (t.dataset.lv === "edit") leaveModal(l);
      else if (t.dataset.lv === "cancel") cancelLeave(l);
      else decisionModal(l, t.dataset.lv);
    });
  }

  async function cancelLeave(l) {
    if (
      !(await mcConfirm(
        "Cancel leave request " +
          l.id +
          " (" +
          l.staff +
          ", " +
          fmtDate(l.start) +
          " – " +
          fmtDate(l.end) +
          ")?",
        { title: "Cancel request", confirm: "Cancel request" }
      ))
    )
      return;
    await mcRun(null, async function () {
      await api.post("/doctors/leaves/" + l.pk + "/cancel");
      mcToast(l.id + " cancelled.");
      await loadAll();
      await loadLeaves();
      await loadRota();
    });
  }

  async function deleteLeave(l) {
    if (
      !(await mcConfirm(
        "Delete leave request " + l.id + " permanently? This cannot be undone.",
        { title: "Delete request", confirm: "Delete" }
      ))
    )
      return;
    await mcRun(null, async function () {
      await api.del("/doctors/leaves/" + l.pk);
      mcToast(l.id + " deleted.");
      await loadAll();
      await loadLeaves();
      await loadRota();
    });
  }

  /* ---------------------------------------------------------------- boot */
  async function init() {
    $("staffGrid").innerHTML = emptyBox("loader", "Loading staff…");
    $("staffTable").innerHTML = emptyRow(9, "Loading…");
    $("leaveTable").innerHTML = emptyRow(8, "Loading…");
    showProfileIdle();
    mcCombo($("staffAccount"));
    try {
      await loadAll();
      await loadRota();
    } catch (e) {
      $("staffGrid").innerHTML = emptyBox("alert-circle", mcFirstError(e));
      throw e;
    }
    if (!can.create()) $("topAddBtn").style.display = "none";
    if (!can.create() && !can.edit()) $("tab-add").style.display = "none";
    if (!can.manage()) {
      $("addProfBtn").style.display = "none";
      $("addDeptBtn").style.display = "none";
    }
    setupLeaveScopes();
    // keep the duty status and the pinned numbers current without a reload
    setInterval(function () {
      if (document.hidden || document.querySelector(".mc-modal-bg")) return;
      loadAll().catch(function () {
        /* try again next time */
      });
    }, 120000);
  }
  mcRun(null, init);
})();
