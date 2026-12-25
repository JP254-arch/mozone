/* ==========================================================================
   MediCore HMS — Wards & Beds page. Live data only: there is no mock or sample data here.
   Everything comes from the API:
     GET /wards/stats       hospital-wide bed figures
     GET /wards/bedmap      every ward with its own counts, attending doctors and beds (+ patient/doctor per bed)
     GET /wards/admissions  open admissions
     GET /lookups           wards, doctors, patients for the forms
   Helpers from js/shared.js: switchTab, mcEsc, mcToast, mcRun, mcForm, fillSelect, mcModal, mcConfirm, mcCan, mcFirstError
   ========================================================================== */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = mcEsc;

  const PILL = {
    Monitoring: "pill-blue",
    Critical: "pill-red",
    Observation: "pill-amber",
    Stable: "pill-green",
  };
  const STATUSES = ["Monitoring", "Observation", "Stable", "Critical"];
  const BED_LABEL = {
    available: "Free",
    occupied: "Occupied",
    reserved: "Reserved",
    maintenance: "Out of service",
  };

  const state = {
    stats: null,
    wards: [],
    open: [],
    lookups: { wards: [], doctors: [], patients: [] },
  };
  const canEdit = () => mcCan("wards", "edit");
  const canManage = () => mcCan("wards", "manage"); // add / edit / delete wards and beds

  /* ---------------------------------------------------------------- helpers */
  const barColor = (p) =>
    p > 90 ? "var(--red)" : p > 70 ? "var(--amber)" : "var(--green)";
  const emptyBox = (m) =>
    '<div class="empty-state"><i class="ti ti-bed-off"></i><p>' +
    esc(m) +
    "</p></div>";
  const emptyRow = (cols, m) =>
    '<tr><td colspan="' +
    cols +
    '" style="text-align:center;color:var(--muted);padding:28px 12px;">' +
    esc(m) +
    "</td></tr>";
  const setVal = (sel, v) => {
    const el = document.querySelector(sel);
    if (el) el.value = v;
  };
  function nowLocal() {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }
  const toIso = (v) =>
    v ? new Date(v).toISOString().replace(/\.\d{3}Z$/, "Z") : v;
  const docList = (w) =>
    (w.doctors || [])
      .map((d) => esc(d.name) + " (" + d.patients + ")")
      .join(", ");

  /* ---------------------------------------------------------------- load everything */
  async function loadAll() {
    const r = await Promise.all([
      api.get("/wards/stats"),
      api.get("/wards/bedmap"),
      api.get("/wards/admissions"),
      api.get("/lookups"),
    ]);
    state.stats = r[0];
    state.wards = r[1];
    state.open = r[2];
    state.lookups = r[3];
    renderStats();
    renderBedMap();
    renderOverview();
    renderAdmissions();
    await fillForms();
  }

  /* ---------------------------------------------------------------- hospital-wide stats */
  function renderStats() {
    const s = state.stats,
      set = (id, v) => {
        $(id).textContent = v;
      };
    set("statTotal", s.total);
    set(
      "statTotalSub",
      "across " + s.wards + " ward" + (s.wards === 1 ? "" : "s")
    );
    set("statOccupied", s.occupied);
    set(
      "statOccupiedSub",
      (s.occupancy === null ? "—" : s.occupancy + "%") + " occupancy"
    );
    set("statAvailable", s.available);
    set("statReserved", s.reserved);
    set("statMaint", s.maintenance);
    set("statCritical", s.critical);
  }

  /* ---------------------------------------------------------------- bed map */
  function bedHtml(w, b) {
    const a = b.admission;
    let cls = b.status,
      name = "—",
      detail = BED_LABEL[b.status] || b.status,
      title = detail;
    if (b.status === "occupied") {
      if (a) {
        cls = a.status === "Critical" ? "critical" : "occupied";
        name = a.patient;
        detail = a.doctor || "No doctor assigned";
        title =
          a.patient +
          " (" +
          (a.code || "") +
          ") · " +
          (a.doctor || "no doctor") +
          " · " +
          a.status +
          " · day " +
          a.days;
      } else {
        cls = "occupied orphan";
        name = "No patient";
        detail = "No admission record";
        title = "Marked occupied but no open admission points at this bed";
      }
    } else if (b.status === "reserved") {
      name = "Reserved";
    } else if (b.status === "maintenance") {
      name = "Maintenance";
    }
    return (
      '<div class="bed ' +
      cls +
      '" data-ward="' +
      esc(w.pk) +
      '" data-bed="' +
      esc(b.id) +
      '" title="' +
      esc(title) +
      '">' +
      '<div class="bed-num">Bed ' +
      esc(b.number) +
      '</div><div class="bed-name">' +
      esc(name) +
      '</div><div class="bed-detail">' +
      esc(detail) +
      "</div></div>"
    );
  }

  function wardSection(w) {
    const pct = w.occupancy || 0;
    return (
      '<div class="ward-section" id="ward-sec-' +
      esc(w.pk) +
      '">' +
      '<div class="ward-header"><div><span class="ward-title">' +
      esc(w.name) +
      " — " +
      esc(w.dept) +
      "</span>" +
      '<div class="occ-bar"><div class="occ-fill" style="width:' +
      pct +
      "%;background:" +
      barColor(pct) +
      '"></div></div>' +
      '<span style="font-size:11px;color:var(--muted);margin-left:6px">' +
      pct +
      "% occupied</span></div>" +
      '<div class="ward-meta">' +
      w.occupied +
      "/" +
      w.total +
      " beds · " +
      w.available +
      " available · " +
      w.reserved +
      " reserved · " +
      w.maint +
      " maintenance · " +
      w.critical +
      " critical</div></div>" +
      '<div class="ward-meta" style="margin-bottom:8px">' +
      (w.doctors.length
        ? "Attending: " + docList(w)
        : "No admitted patients in this ward") +
      "</div>" +
      (w.beds.length
        ? '<div class="bed-grid">' +
          w.beds.map((b) => bedHtml(w, b)).join("") +
          "</div>"
        : '<div class="ward-meta">This ward has no beds yet.</div>') +
      "</div>"
    );
  }

  function renderBedMap() {
    $("bedMap").innerHTML = state.wards.length
      ? state.wards.map(wardSection).join("")
      : emptyBox(
          "No wards have been set up yet." +
            (canManage()
              ? " Use the Add Ward button to create the first one."
              : "")
        );
  }

  $("bedMap").addEventListener("click", function (e) {
    const el = e.target.closest(".bed[data-bed]");
    if (!el) return;
    const w = state.wards.find((x) => String(x.pk) === el.dataset.ward);
    const b = w && w.beds.find((x) => String(x.id) === el.dataset.bed);
    if (w && b) openBedModal(w, b);
  });

  function openBedModal(w, b) {
    const a = b.admission,
      title = w.name + " — Bed " + b.number;

    if (b.status === "occupied") {
      let intro;
      if (a) {
        const rows = [
          ["Patient", a.patient + " · " + (a.code || "")],
          ["Doctor", a.doctor || "—"],
          [
            "Admitted",
            a.date +
              " (" +
              a.days +
              "d" +
              (a.expected_days ? ", " + a.expected_days + "d expected" : "") +
              ")",
          ],
          ["Status", a.status],
        ];
        intro =
          '<div class="bed-info">' +
          rows
            .map(
              (r) =>
                '<span class="k">' +
                esc(r[0]) +
                "</span><span>" +
                esc(r[1]) +
                "</span>"
            )
            .join("") +
          "</div>" +
          (canEdit()
            ? '<div class="bed-actions"><button class="btn" data-bedact="transfer">Transfer</button><button class="btn danger" data-bedact="discharge">Discharge</button></div>'
            : "");
      } else {
        intro =
          "<p>This bed is marked occupied, but no open admission points at it. Run <code>php artisan hms:sync-beds</code> to correct it.</p>";
      }
      const m = mcModal({
        title: title,
        subtitle: a ? a.patient : "Occupied",
        intro: intro,
        cancel: "Close",
        fields: [],
      });
      m.el.addEventListener("click", function (e) {
        const t = e.target.closest("[data-bedact]");
        if (!t || !a) return;
        m.close();
        if (t.dataset.bedact === "transfer") prepTransfer(a.id);
        else dischargeModal(a.id);
      });
      return;
    }

    const editable = canEdit();
    const acts = [];
    if (editable && b.status === "available")
      acts.push(
        '<button class="btn primary" data-bedact="assign">Assign a patient to this bed</button>'
      );
    if (canManage())
      acts.push(
        '<button class="btn danger" data-bedact="delete">Delete bed</button>'
      );
    const intro =
      "<p>Current status: <strong>" +
      esc(BED_LABEL[b.status] || b.status) +
      "</strong></p>" +
      (acts.length
        ? '<div class="bed-actions">' + acts.join("") + "</div>"
        : "");
    const m = mcModal({
      title: title,
      subtitle: "No patient in this bed",
      intro: intro,
      cancel: "Close",
      submit: "Update status",
      fields: editable
        ? [
            {
              name: "status",
              label: "Set bed status",
              type: "select",
              value: b.status,
              options: [
                { value: "available", label: "Available" },
                { value: "reserved", label: "Reserved" },
                { value: "maintenance", label: "Maintenance (out of service)" },
              ],
            },
          ]
        : [],
      onSubmit: editable
        ? async function (v) {
            if (v.status === b.status) return;
            await api.put("/beds/" + b.id, { status: v.status });
            mcToast(
              "Bed " + b.number + " in " + w.name + " set to " + v.status + "."
            );
            await loadAll();
          }
        : undefined,
    });
    m.el.addEventListener("click", function (e) {
      const t = e.target.closest("[data-bedact]");
      if (!t) return;
      m.close();
      if (t.dataset.bedact === "assign") assignOnBed(w, b);
      else deleteBed(w, b);
    });
  }

  /* ---------------------------------------------------------------- ward overview */
  function renderOverview() {
    if (!state.wards.length) {
      $("wardSummary").innerHTML = emptyBox("No wards have been set up yet.");
      $("wardTable").innerHTML = emptyRow(12, "No wards.");
      return;
    }
    $("wardSummary").innerHTML = state.wards
      .map(function (w) {
        const pct = w.occupancy || 0;
        const cell = (n, l) =>
          "<div><b>" + n + "</b><span>" + l + "</span></div>";
        return (
          '<div class="ws-card"><div class="ws-name">' +
          esc(w.name) +
          '</div><div class="ws-dept">' +
          esc(w.dept) +
          "</div>" +
          '<div class="ws-bar"><div class="ws-fill" style="width:' +
          pct +
          "%;background:" +
          barColor(pct) +
          '"></div></div>' +
          '<div class="ws-nums"><span style="font-weight:600">' +
          pct +
          "% occupied</span><span>" +
          esc(w.nurse) +
          "</span></div>" +
          '<div class="ws-grid">' +
          cell(w.total, "Total") +
          cell(w.occupied, "Occupied") +
          cell(w.available, "Free") +
          cell(w.reserved, "Reserved") +
          cell(w.maint, "Maint.") +
          cell(w.critical, "Critical") +
          "</div>" +
          '<div class="ws-docs">' +
          (w.doctors.length
            ? "Attending: " + docList(w)
            : "No admitted patients") +
          "</div></div>"
        );
      })
      .join("");

    $("wardTable").innerHTML = state.wards
      .map(function (w) {
        const pct = w.occupancy || 0;
        return (
          "<tr><td><strong>" +
          esc(w.name) +
          "</strong></td><td>" +
          esc(w.dept) +
          "</td><td>" +
          w.total +
          "</td><td>" +
          w.occupied +
          "</td>" +
          '<td style="color:var(--green);font-weight:600">' +
          w.available +
          "</td><td>" +
          w.reserved +
          "</td><td>" +
          w.maint +
          "</td>" +
          '<td style="color:var(--red);font-weight:600">' +
          w.critical +
          "</td>" +
          '<td><div style="display:flex;align-items:center;gap:6px"><div style="width:60px;height:5px;background:var(--card2);border-radius:3px;overflow:hidden">' +
          '<div style="width:' +
          pct +
          "%;height:100%;background:" +
          barColor(pct) +
          ';border-radius:3px"></div></div><span style="font-size:11px">' +
          pct +
          "%</span></div></td>" +
          '<td style="font-size:12px">' +
          esc(w.nurse) +
          '</td><td style="font-size:12px">' +
          (w.doctors.length ? docList(w) : "—") +
          "</td>" +
          '<td><div style="display:flex;gap:4px">' +
          wardBtn("goto", w.pk, "eye", "Show beds") +
          (canManage()
            ? wardBtn("edit", w.pk, "edit", "Edit ward") +
              wardBtn("beds", w.pk, "plus", "Add beds") +
              wardBtn("delete", w.pk, "trash", "Delete ward")
            : "") +
          "</div></td></tr>"
        );
      })
      .join("");
  }

  const wardBtn = (act, pk, icon, title) =>
    '<button class="btn" data-wact="' +
    act +
    '" data-w="' +
    esc(pk) +
    '" title="' +
    title +
    '" style="padding:4px 8px;font-size:10px"><i class="ti ti-' +
    icon +
    '"></i></button>';

  $("wardTable").addEventListener("click", function (e) {
    const b = e.target.closest("[data-wact]");
    if (!b) return;
    const w = state.wards.find((x) => String(x.pk) === b.dataset.w);
    if (!w) return;
    if (b.dataset.wact === "goto") {
      switchTab("map");
      const sec = $("ward-sec-" + w.pk);
      if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (b.dataset.wact === "edit") editWard(w);
    else if (b.dataset.wact === "beds") addBeds(w);
    else if (b.dataset.wact === "delete") deleteWard(w);
  });

  /* ---------------------------------------------------------------- current admissions */
  function renderAdmissions() {
    fillSelect("#wardFilter", state.wards, {
      value: "name",
      label: "name",
      placeholder: "All wards",
    });
    const q = $("admSearch").value.trim().toLowerCase(),
      wf = $("wardFilter").value;
    const rows = state.open.filter(
      (a) =>
        (!wf || a.ward === wf) &&
        (!q ||
          [a.patient, a.id, a.ward, a.bed, a.doctor, a.dept]
            .join(" ")
            .toLowerCase()
            .indexOf(q) !== -1)
    );
    if (!rows.length) {
      $("admTable").innerHTML = emptyRow(
        8,
        state.open.length
          ? "No admissions match your search."
          : "No patients are currently admitted."
      );
      return;
    }
    const edit = canEdit();
    $("admTable").innerHTML = rows
      .map(function (a) {
        const status = edit
          ? '<select class="filter" data-act="status" data-id="' +
            esc(a.pk) +
            '" style="font-size:11px;padding:3px 6px">' +
            STATUSES.map(
              (s) =>
                "<option" +
                (s === a.status ? " selected" : "") +
                ">" +
                s +
                "</option>"
            ).join("") +
            "</select>"
          : '<span class="pill ' +
            (PILL[a.status] || "pill-blue") +
            '">' +
            esc(a.status) +
            "</span>";
        return (
          '<tr><td><div style="font-weight:600;font-size:12px">' +
          esc(a.patient) +
          '</div><div style="font-size:10px;color:var(--muted)">' +
          esc(a.id) +
          "</div></td>" +
          "<td><strong>" +
          esc(a.ward) +
          "</strong> / " +
          esc(a.bed) +
          "</td><td>" +
          esc(a.dept) +
          "</td><td>" +
          esc(a.doctor) +
          "</td><td>" +
          esc(a.date) +
          "</td>" +
          "<td>" +
          a.days +
          "d" +
          (a.expected_days
            ? ' <span style="color:var(--muted);font-size:10px">of ' +
              a.expected_days +
              "d</span>"
            : "") +
          "</td>" +
          "<td>" +
          status +
          "</td>" +
          "<td>" +
          (edit
            ? '<div style="display:flex;gap:4px;"><button class="btn" data-act="transfer" data-id="' +
              esc(a.pk) +
              '" style="padding:3px 8px;font-size:10px">Transfer</button>' +
              '<button class="btn danger" data-act="discharge" data-id="' +
              esc(a.pk) +
              '" style="padding:3px 8px;font-size:10px">Discharge</button></div>'
            : "") +
          "</td></tr>"
        );
      })
      .join("");
  }
  window.filterAdmissions = renderAdmissions;

  $("admTable").addEventListener("click", function (e) {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    if (b.dataset.act === "transfer") prepTransfer(b.dataset.id);
    else if (b.dataset.act === "discharge") dischargeModal(b.dataset.id);
  });
  $("admTable").addEventListener("change", async function (e) {
    const s = e.target.closest('select[data-act="status"]');
    if (!s) return;
    const ok = await mcRun(s, async function () {
      await api.put("/wards/admissions/" + s.dataset.id, { status: s.value });
      mcToast("Status set to " + s.value + ".");
      await loadAll();
      return true;
    });
    if (!ok) renderAdmissions(); // put the old value back if the change failed
  });

  /* ---------------------------------------------------------------- discharge (modal) */
  function dischargeModal(pk) {
    const a = state.open.find((x) => x.pk === pk);
    if (!a) return mcToast("That admission is no longer open.", "err");
    mcModal({
      title: "Discharge patient",
      subtitle: a.patient + " — " + a.ward + ", " + a.bed,
      submit: "Confirm discharge",
      fields: [
        {
          name: "discharge_type",
          label: "Discharge type",
          type: "select",
          required: true,
          options: [
            {
              value: "Regular discharge — recovered",
              label: "Regular discharge — recovered",
            },
            {
              value: "Discharge against medical advice",
              label: "Discharge against medical advice",
            },
            {
              value: "Transfer to another facility",
              label: "Transfer to another facility",
            },
          ],
        },
        {
          name: "discharge_date",
          label: "Discharge date & time",
          type: "datetime-local",
          value: nowLocal(),
        },
        {
          name: "follow_up_date",
          label: "Follow-up appointment",
          type: "date",
        },
        {
          name: "discharge_summary",
          label: "Discharge summary",
          type: "textarea",
          placeholder:
            "Treatment provided, outcome, medications, follow-up instructions...",
        },
      ],
      onSubmit: async function (v) {
        const body = {};
        Object.keys(v).forEach(function (k) {
          if (v[k] !== "") body[k] = v[k];
        });
        if (body.discharge_date)
          body.discharge_date = toIso(body.discharge_date);
        await api.post("/wards/admissions/" + pk + "/discharge", body);
        mcToast(a.patient + " discharged.");
        await loadAll();
      },
    });
  }

  /* ---------------------------------------------------------------- forms: shared pieces */
  async function loadBeds(wardSelId, bedSelId) {
    const w = $(wardSelId).value,
      sel = $(bedSelId);
    if (!w) {
      sel.innerHTML = '<option value="">Select a ward first</option>';
      return;
    }
    try {
      const beds = await api.get("/wards/" + w + "/beds", { available: 1 });
      fillSelect(sel, beds, {
        value: "id",
        label: (b) => "Bed " + b.number,
        placeholder: beds.length ? "Select bed" : "No free beds in this ward",
      });
    } catch (e) {
      mcToast(mcFirstError(e), "err");
    }
  }

  /** Doctors of the ward's department; if that department has none, every doctor (and the hint says so). */
  function fillDoctorsFor(wardSelId, docSelId, hintId) {
    const w = state.lookups.wards.find(
      (x) => String(x.id) === $(wardSelId).value
    );
    const all = state.lookups.doctors || [];
    const inDept =
      w && w.department_id
        ? all.filter((d) => String(d.department_id) === String(w.department_id))
        : [];
    fillSelect("#" + docSelId, inDept.length ? inDept : all, {
      value: "id",
      label: "label",
      placeholder: "Select doctor",
    });
    $(hintId).textContent = !w
      ? ""
      : inDept.length
        ? "Showing doctors from this ward's department."
        : "No doctors are registered under this ward's department, so all doctors are listed.";
  }

  async function fillForms() {
    const busy = new Set(state.open.map((a) => String(a.patient_id)));
    fillSelect(
      "#asPatient",
      (state.lookups.patients || []).filter((p) => !busy.has(String(p.id))),
      { value: "id", label: "label", placeholder: "Select patient" }
    );
    fillSelect("#asWard", state.lookups.wards, {
      value: "id",
      label: "label",
      placeholder: "Select ward",
    });
    fillSelect("#trWard", state.lookups.wards, {
      value: "id",
      label: "label",
      placeholder: "Select ward",
    });
    fillSelect("#trAdmission", state.open, {
      value: "pk",
      label: (a) => a.patient + " — " + a.ward + ", " + a.bed,
      placeholder: "Select admitted patient",
    });
    fillDoctorsFor("asWard", "asDoctor", "asDoctorHint");
    showTransferHint();
    await Promise.all([
      loadBeds("asWard", "asBed"),
      loadBeds("trWard", "trBed"),
    ]); // free beds change after every action
  }

  function showTransferHint() {
    const a = state.open.find((x) => x.pk === $("trAdmission").value);
    $("trHint").textContent = a
      ? "Currently in " + a.ward + ", " + a.bed + " — " + a.doctor
      : "";
  }

  /* ---------------------------------------------------------------- assign bed */
  async function onAssignWardChange() {
    fillDoctorsFor("asWard", "asDoctor", "asDoctorHint");
    await loadBeds("asWard", "asBed");
  }

  /** Picking a patient suggests the ward of their department and their own doctor (only when unambiguous). */
  async function suggestFromPatient() {
    const id = $("asPatient").value;
    if (!id) return;
    try {
      const p = await api.get("/patients/" + id);
      if (!$("asWard").value && p.department_id) {
        const wards = state.lookups.wards.filter(
          (w) => String(w.department_id) === String(p.department_id)
        );
        if (wards.length === 1) {
          $("asWard").value = wards[0].id;
          await onAssignWardChange();
        }
      }
      if (
        p.doctor_id &&
        Array.prototype.some.call(
          $("asDoctor").options,
          (o) => o.value === String(p.doctor_id)
        )
      )
        $("asDoctor").value = p.doctor_id;
    } catch (e) {
      /* this role may not be allowed to read patient records — nothing to suggest */
    }
  }

  async function assignOnBed(w, b) {
    showAssign();
    $("asWard").value = w.pk;
    await onAssignWardChange();
    $("asBed").value = b.id;
  }

  window.assignBed = async function (btn) {
    const root = $("assignCard");
    mcForm.clearErrors(root);
    const d = mcForm.collect(root);
    const need = {
      patient_id: "Select a patient.",
      ward_id: "Select a ward.",
      bed_id: "Select a bed.",
      doctor_id: "Select the doctor.",
      admitted_at: "Set the admission date.",
    };
    const errs = {};
    Object.keys(need).forEach(function (k) {
      if (!d[k]) errs[k] = [need[k]];
    });
    if (Object.keys(errs).length) {
      mcForm.showErrors(root, errs);
      return mcToast("Complete the highlighted fields.", "err");
    }
    d.admitted_at = toIso(d.admitted_at);
    await mcRun(btn, async function () {
      try {
        await api.post("/wards/admissions", d);
      } catch (e) {
        if (e && e.errors) mcForm.showErrors(root, e.errors);
        throw e;
      }
      mcToast("Patient admitted.");
      window.resetAssign();
      await loadAll();
      switchTab("map");
    });
  };

  window.resetAssign = function () {
    mcForm.reset("#assignCard");
    setVal("#assignCard [name=admitted_at]", nowLocal());
    $("asBed").innerHTML = '<option value="">Select a ward first</option>';
    fillDoctorsFor("asWard", "asDoctor", "asDoctorHint");
  };

  /* ---------------------------------------------------------------- transfer */
  function prepTransfer(pk) {
    showTransfer();
    $("trAdmission").value = pk;
    showTransferHint();
  }

  window.confirmTransfer = async function (btn) {
    const root = $("transferCard");
    mcForm.clearErrors(root);
    const d = mcForm.collect(root),
      id = d.admission_id;
    const need = {
      admission_id: "Select the patient to transfer.",
      ward_id: "Select the destination ward.",
      bed_id: "Select the destination bed.",
    };
    const errs = {};
    Object.keys(need).forEach(function (k) {
      if (!d[k]) errs[k] = [need[k]];
    });
    if (Object.keys(errs).length) {
      mcForm.showErrors(root, errs);
      return mcToast("Complete the highlighted fields.", "err");
    }
    delete d.admission_id;
    await mcRun(btn, async function () {
      try {
        await api.post("/wards/admissions/" + id + "/transfer", d);
      } catch (e) {
        if (e && e.errors) mcForm.showErrors(root, e.errors);
        throw e;
      }
      mcToast("Patient transferred.");
      window.resetTransfer();
      await loadAll();
      switchTab("map");
    });
  };

  window.resetTransfer = function () {
    mcForm.reset("#transferCard");
    $("trBed").innerHTML = '<option value="">Select a ward first</option>';
    $("trHint").textContent = "";
  };

  /* ---------------------------------------------------------------- manage wards and beds (needs the "manage" permission) */
  function wardFields(w) {
    const depts = [{ value: "", label: "— None —" }].concat(
      (state.lookups.departments || []).map((d) => ({
        value: d.id,
        label: d.name,
      }))
    );
    return [
      {
        name: "name",
        label: "Ward name",
        required: true,
        value: w ? w.name : "",
        placeholder: "e.g. Ward F",
      },
      {
        name: "department_id",
        label: "Department",
        type: "select",
        options: depts,
        value: w ? w.department_id || "" : "",
      },
      {
        name: "nurse_in_charge",
        label: "Head nurse",
        value: w && w.nurse !== "—" ? w.nurse : "",
        placeholder: "e.g. Sister Jane Doe",
      },
      {
        name: "color",
        label: "Ward colour",
        type: "color",
        value: (w && w.color) || "#185FA5",
      },
    ];
  }

  window.addWard = function () {
    mcModal({
      title: "Add ward",
      subtitle: "The beds are created together with the ward.",
      submit: "Create ward",
      fields: wardFields(null).concat([
        {
          name: "total_beds",
          label: "Number of beds",
          type: "number",
          min: 1,
          value: 10,
          required: true,
          help: "You can add more beds later.",
        },
      ]),
      onSubmit: async function (v) {
        const body = {};
        Object.keys(v).forEach(function (k) {
          if (v[k] !== "") body[k] = v[k];
        });
        await api.post("/wards", body);
        mcToast(v.name + " created with " + v.total_beds + " beds.");
        await loadAll();
      },
    });
  };

  function editWard(w) {
    mcModal({
      title: "Edit ward",
      subtitle: w.name,
      submit: "Save changes",
      fields: wardFields(w),
      onSubmit: async function (v) {
        await api.put("/wards/" + w.pk, {
          name: v.name,
          department_id: v.department_id || null,
          nurse_in_charge: v.nurse_in_charge || null,
          color: v.color,
        });
        mcToast("Ward updated.");
        await loadAll();
      },
    });
  }

  function addBeds(w) {
    mcModal({
      title: "Add beds",
      subtitle:
        w.name +
        " currently has " +
        w.total +
        " bed" +
        (w.total === 1 ? "" : "s"),
      submit: "Add beds",
      fields: [
        {
          name: "count",
          label: "How many beds to add",
          type: "number",
          min: 1,
          value: 1,
          required: true,
          help: "New beds continue the numbering and start as available.",
        },
      ],
      onSubmit: async function (v) {
        await api.post("/wards/" + w.pk + "/beds", {
          count: parseInt(v.count, 10),
        });
        mcToast(v.count + " bed(s) added to " + w.name + ".");
        await loadAll();
      },
    });
  }

  async function deleteWard(w) {
    if (
      !(await mcConfirm(
        "Delete " +
          w.name +
          " and its " +
          w.total +
          " bed" +
          (w.total === 1 ? "" : "s") +
          "? This cannot be undone.",
        { title: "Delete ward", confirm: "Delete ward" }
      ))
    )
      return;
    await mcRun(null, async function () {
      await api.del("/wards/" + w.pk);
      mcToast(w.name + " deleted.");
      await loadAll();
    });
  }

  async function deleteBed(w, b) {
    if (
      !(await mcConfirm(
        "Delete bed " +
          b.number +
          " from " +
          w.name +
          "? This cannot be undone.",
        { title: "Delete bed", confirm: "Delete bed" }
      ))
    )
      return;
    await mcRun(null, async function () {
      await api.del("/beds/" + b.id);
      mcToast("Bed " + b.number + " deleted from " + w.name + ".");
      await loadAll();
    });
  }

  /* ---------------------------------------------------------------- navigation helpers */
  window.showAssign = function () {
    switchTab("assign");
    $("assignCard").scrollIntoView({ behavior: "smooth", block: "start" });
  };
  window.showTransfer = function () {
    switchTab("assign");
    $("transferCard").scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /* ---------------------------------------------------------------- boot */
  $("asWard").addEventListener("change", onAssignWardChange);
  $("asPatient").addEventListener("change", suggestFromPatient);
  $("trWard").addEventListener("change", () => loadBeds("trWard", "trBed"));
  $("trAdmission").addEventListener("change", showTransferHint);

  async function init() {
    $("bedMap").innerHTML = emptyBox("Loading wards…");
    $("admTable").innerHTML = emptyRow(8, "Loading admissions…");
    setVal("#assignCard [name=admitted_at]", nowLocal());
    if (!canManage()) $("addWardBtn").style.display = "none";
    if (!canEdit()) {
      ["assignBtn", "transferBtn"].forEach(function (id) {
        $(id).disabled = true;
        $(id).title = "Your role cannot change admissions or beds.";
      });
    }
    try {
      await loadAll();
    } catch (e) {
      $("bedMap").innerHTML = emptyBox(mcFirstError(e));
      $("admTable").innerHTML = emptyRow(8, mcFirstError(e));
      throw e;
    }
  }
  mcRun(null, init);
})();
