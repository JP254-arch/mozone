/* ==========================================================================
   MediCore HMS — Patients page (live data)
   Real records come from the API. Sample placeholders (.is-sample) appear ONLY while the system
   has no patients at all, and vanish automatically once the first real patient exists.
   Helpers used from js/shared.js: switchTab, initials, mcEsc, mcToast, mcRun, mcForm, fillSelect,
   mcModal, mcConfirm, mcFirstError.   API client: js/api.js
   ========================================================================== */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = mcEsc;

  const PILL = {
    Admitted: "pill-blue",
    Critical: "pill-red",
    Discharged: "pill-green",
    Outpatient: "pill-amber",
    Monitoring: "pill-blue",
    Observation: "pill-amber",
    Stable: "pill-green",
  };
  // Fields the form marks with * (the server re-validates everything anyway)
  const REQUIRED = [
    "first_name",
    "last_name",
    "dob",
    "gender",
    "phone",
    "emergency_name",
    "emergency_phone",
    "department_id",
    "doctor_id",
    "chief_complaint",
  ];

  const state = {
    lookups: { departments: [], doctors: [], wards: [] },
    hasPatients: false, // true once at least one real patient exists
    admitted: [],
    currentPk: null,
    timer: null,
  };

  /* ---------------------------------------------------------------- sample (placeholder) data */
  const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();

  const SAMPLE_PATIENTS = [
    {
      id: "#P-00001",
      name: "Sample Patient One",
      age: 34,
      gender: "Female",
      dept: "Cardiology",
      doctor: "Dr. Sample",
      date: "—",
      status: "Admitted",
    },
    {
      id: "#P-00002",
      name: "Sample Patient Two",
      age: 52,
      gender: "Male",
      dept: "General Medicine",
      doctor: "Dr. Sample",
      date: "—",
      status: "Outpatient",
    },
    {
      id: "#P-00003",
      name: "Sample Patient Three",
      age: 29,
      gender: "Female",
      dept: "Maternity",
      doctor: "Dr. Sample",
      date: "—",
      status: "Discharged",
    },
    {
      id: "#P-00004",
      name: "Sample Patient Four",
      age: 61,
      gender: "Male",
      dept: "ICU",
      doctor: "Dr. Sample",
      date: "—",
      status: "Critical",
    },
  ];
  const SAMPLE_ADMITTED = [
    {
      patient: "Sample Patient One",
      code: "#P-00001",
      ward: "Ward B",
      bed: 14,
      doctor: "Dr. Sample",
      admitted_at: daysAgo(2),
      status: "Monitoring",
    },
    {
      patient: "Sample Patient Four",
      code: "#P-00004",
      ward: "ICU",
      bed: 2,
      doctor: "Dr. Sample",
      admitted_at: daysAgo(1),
      status: "Critical",
    },
  ];
  const SAMPLE_PROFILE = {
    name: "Sample Patient One",
    id: "#P-00001",
    gender: "Female",
    age: 34,
    blood_group: "O+",
    status: "Admitted",
    dept: "Cardiology",
    doctor: "Dr. Sample",
    phone: "+000 000 000 000",
    email: "sample@email.com",
    address: "Sample street, Sample city",
    emergency_name: "Sample Contact",
    emergency_relationship: "Sibling",
    insurance_provider: "Sample Insurer",
    insurance_number: "SI-000000",
    allergies: "None recorded",
    vitals: {
      blood_pressure: "120/80",
      heart_rate: 72,
      temperature: 36.6,
      spo2: 98,
    },
    admission: { id: null, ward: "Ward B", bed: 14, admitted_at: daysAgo(2) },
    registered_on: daysAgo(30),
    history: [
      {
        ward: "Ward B",
        admitted_at: daysAgo(2),
        discharged_at: null,
        notes: "Sample admission note.",
      },
    ],
    recent_appointments: [
      {
        id: "APT-0001",
        when: "01 Jan 2026 · 09:00",
        type: "Follow-up",
        status: "Completed",
      },
    ],
    recent_labs: [
      {
        id: "LAB-0001",
        test: "Sample test",
        status: "Completed",
        date: "01 Jan 2026",
      },
    ],
  };

  /* ---------------------------------------------------------------- small helpers */
  function fmtDate(v) {
    if (!v) return "—";
    const d = new Date(v);
    return isNaN(d)
      ? "—"
      : d.toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        });
  }
  function daysSince(v) {
    if (!v) return 0;
    const a = new Date(v),
      n = new Date();
    a.setHours(0, 0, 0, 0);
    n.setHours(0, 0, 0, 0);
    return Math.max(0, Math.round((n - a) / 86400000));
  }
  function nowLocal() {
    // value for <input type="datetime-local">
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }
  const toIso = (v) =>
    v ? new Date(v).toISOString().replace(/\.\d{3}Z$/, "Z") : v;
  const emptyRow = (cols, msg) =>
    '<tr><td colspan="' +
    cols +
    '" style="text-align:center;color:var(--muted);padding:28px 12px;">' +
    esc(msg) +
    "</td></tr>";
  const setSampleBanners = (on) =>
    document.querySelectorAll(".sample-banner").forEach((b) => {
      b.hidden = !on;
    });
  const setVal = (sel, v) => {
    const el = document.querySelector(sel);
    if (el) el.value = v;
  };

  /* ---------------------------------------------------------------- lookups */
  async function loadLookups() {
    const l = await api.get("/lookups");
    state.lookups = l;
    fillSelect("#deptFilter", l.departments, {
      value: "name",
      label: "name",
      placeholder: "All departments",
    });
    fillSelect("#regDept", l.departments, {
      value: "id",
      label: "name",
      placeholder: "Select department",
    });
    fillDoctors("");
    fillSelect("#admitWard", l.wards, {
      value: "id",
      label: "label",
      placeholder: "Select ward",
    });
    fillSelect("#admitDoctor", l.doctors, {
      value: "id",
      label: "label",
      placeholder: "Select doctor",
    });
  }
  function fillDoctors(deptId) {
    const all = state.lookups.doctors || [];
    const inDept = deptId
      ? all.filter((d) => String(d.department_id) === String(deptId))
      : all;
    fillSelect("#regDoctor", inDept.length ? inDept : all, {
      value: "id",
      label: "label",
      placeholder: "Select doctor",
    });
  }

  /* ---------------------------------------------------------------- stats */
  async function loadStats() {
    const s = await api.get("/patients/stats");
    state.hasPatients = s.total > 0;
    $("statTotal").textContent = s.total.toLocaleString("en-US");
    $("statTotalSub").textContent = "↑ " + s.new_week + " in the last 7 days";
    $("statAdmitted").textContent = s.admitted.toLocaleString("en-US");
    $("statAdmittedSub").textContent =
      s.occupancy === null
        ? "No beds configured"
        : s.occupancy +
          "% occupancy (" +
          s.beds_occupied +
          "/" +
          s.beds_total +
          " beds)";
    $("statOut").textContent = s.outpatients_today.toLocaleString("en-US");
    $("statOutSub").textContent =
      s.appointments_today +
      " appointment" +
      (s.appointments_today === 1 ? "" : "s") +
      " today";
    $("statNew").textContent = s.new_today.toLocaleString("en-US");
    $("statNewSub").textContent = "registered today";
  }

  /* ---------------------------------------------------------------- records table */
  function renderTable(rows, sample) {
    const tb = $("patientTable");
    if (!rows.length) {
      tb.innerHTML = emptyRow(9, "No patients match your search.");
      return;
    }
    tb.innerHTML = rows
      .map(
        (
          p
        ) => `<tr class="${sample ? "is-sample" : ""}" data-pk="${esc(p.pk || "")}">
      <td style="color:var(--muted);font-size:11px;">${esc(p.id)}</td>
      <td><div style="display:flex;align-items:center;gap:8px;"><div class="av" style="background:var(--accent-lt);color:var(--accent);">${esc(initials(p.name))}</div>${esc(p.name)}</div></td>
      <td>${esc(p.age)}</td><td>${esc(p.gender)}</td><td>${esc(p.dept)}</td><td>${esc(p.doctor)}</td><td>${esc(p.date)}</td>
      <td><span class="pill ${PILL[p.status] || "pill-blue"}">${esc(p.status)}</span></td>
      <td><div style="display:flex;gap:4px;">
        <button class="btn" data-act="view" title="View profile" style="padding:3px 8px;font-size:10px;"><i class="ti ti-eye"></i></button>
        <button class="btn" data-act="edit" title="Edit" style="padding:3px 8px;font-size:10px;"><i class="ti ti-edit"></i></button>
      </div></td></tr>`
      )
      .join("");
  }

  async function loadPatients() {
    if (!state.hasPatients) {
      setSampleBanners(true);
      renderTable(SAMPLE_PATIENTS, true);
      return;
    }
    setSampleBanners(false);
    try {
      const rows = await api.get("/patients", {
        q: $("searchInput").value.trim(),
        dept: $("deptFilter").value,
        status: $("statusFilter").value,
        limit: 500,
      });
      renderTable(rows, false);
    } catch (e) {
      $("patientTable").innerHTML = emptyRow(9, mcFirstError(e));
    }
  }

  window.filterPatients = function () {
    clearTimeout(state.timer);
    state.timer = setTimeout(loadPatients, 280); // wait for the user to stop typing
  };

  $("patientTable").addEventListener("click", function (e) {
    const tr = e.target.closest("tr[data-pk]");
    if (!tr || !tr.dataset.pk) return;
    const btn = e.target.closest("[data-act]");
    if (btn && btn.dataset.act === "edit") return editPatient(tr.dataset.pk);
    openProfile(tr.dataset.pk);
  });

  /* ---------------------------------------------------------------- register */
  async function registerPatient(btn) {
    const root = $("sec-register");
    mcForm.clearErrors(root);
    const data = mcForm.collect(root);
    const missing = REQUIRED.filter((k) => !data[k]);
    if (missing.length) {
      const errs = {};
      missing.forEach((k) => {
        errs[k] = ["This field is required."];
      });
      mcForm.showErrors(root, errs);
      mcToast("Please fill in the required fields.", "err");
      return;
    }
    await mcRun(btn, async function () {
      let p;
      try {
        p = await api.post("/patients", data);
      } catch (e) {
        if (e && e.errors) mcForm.showErrors(root, e.errors);
        throw e;
      }

      const needsBed = /^Inpatient|^Emergency/.test(data.visit_type || "");
      mcToast("Patient " + p.id + " registered.");
      mcForm.reset(root);
      fillDoctors("");
      await refreshAll();
      if (needsBed) {
        mcToast("Now assign a bed to complete the admission.", "warn");
        startAdmit(p.pk);
      } else {
        switchTab("records");
      }
    });
  }
  window.registerPatient = registerPatient;

  /* ---------------------------------------------------------------- profile */
  const infoRow = (k, v) =>
    `<div class="info-row"><span class="k">${esc(k)}</span><span class="v">${esc(v || "—")}</span></div>`;
  const vital = (k, v, u) =>
    `<div class="vital"><div class="vk">${esc(k)}</div><div class="vv">${v === null || v === undefined || v === "" ? "—" : esc(v)}</div><div class="vu">${esc(u)}</div></div>`;

  function renderProfile(p, sample) {
    const v = p.vitals || {},
      adm = p.admission;
    const timeline =
      (p.history || [])
        .map(function (h) {
          const current = !h.discharged_at;
          const sub = current
            ? h.notes || "No admission notes."
            : "Discharged " +
              fmtDate(h.discharged_at) +
              (h.discharge_summary ? ". " + h.discharge_summary : "");
          return `<div class="tl-item"><div class="tl-dot" style="background:var(--${current ? "accent" : "green"})"></div><div style="flex:1">
        <div style="display:flex;align-items:center;gap:8px;"><span class="tl-date">${fmtDate(h.admitted_at)}</span>
        <span class="tl-title">Admitted — ${esc(h.ward || "ward")}${h.bed ? ", Bed " + esc(h.bed) : ""}</span>
        <span class="pill ${current ? "pill-blue" : "pill-green"}" style="margin-left:auto">${current ? "Current" : "Discharged"}</span></div>
        <div class="tl-sub">${esc(sub)}</div></div></div>`;
        })
        .join("") +
      `<div class="tl-item"><div class="tl-dot" style="background:var(--muted)"></div><div style="flex:1">
        <div style="display:flex;align-items:center;gap:8px;"><span class="tl-date">${fmtDate(p.registered_on)}</span><span class="tl-title">Registration — new patient</span></div>
        <div class="tl-sub">${esc(p.chief_complaint || "Registered in the system.")}</div></div></div>`;

    const appts = (p.recent_appointments || []).length
      ? `<table><thead><tr><th>Ref</th><th>When</th><th>Type</th><th>Status</th></tr></thead><tbody>${p.recent_appointments
          .map(
            (a) =>
              `<tr><td>${esc(a.id)}</td><td>${esc(a.when)}</td><td>${esc(a.type)}</td><td>${esc(a.status)}</td></tr>`
          )
          .join("")}</tbody></table>`
      : '<div style="color:var(--muted);font-size:12px;">No appointments yet.</div>';
    const labs = (p.recent_labs || []).length
      ? `<table><thead><tr><th>Ref</th><th>Test</th><th>Ordered</th><th>Status</th></tr></thead><tbody>${p.recent_labs
          .map(
            (o) =>
              `<tr><td>${esc(o.id)}</td><td>${esc(o.test)}</td><td>${esc(o.date)}</td><td>${esc(o.status)}</td></tr>`
          )
          .join("")}</tbody></table>`
      : '<div style="color:var(--muted);font-size:12px;">No lab orders yet.</div>';

    const action = adm
      ? `<button class="btn grn" data-act="discharge" data-adm="${esc(adm.id || "")}"><i class="ti ti-logout"></i> Discharge</button>`
      : `<button class="btn primary" data-act="admit"><i class="ti ti-arrow-bar-to-down"></i> Admit</button>`;

    $("profileBody").innerHTML = `<div class="${sample ? "is-sample" : ""}">
      ${sample ? '<div class="sample-banner"><i class="ti ti-info-circle"></i><span><strong>Sample data.</strong> A placeholder profile. Real profiles open from the Patient records tab.</span></div>' : ""}
      <div class="card">
        <div class="profile-hd">
          <div class="profile-av" style="background:var(--accent-lt);color:var(--accent)">${esc(initials(p.name))}</div>
          <div style="flex:1">
            <div style="font-size:15px;font-weight:600">${esc(p.name)}</div>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;">${esc(p.id)} &nbsp;·&nbsp; ${esc(p.gender)}, ${esc(p.age)} yrs &nbsp;·&nbsp; Blood group: ${esc(p.blood_group || "Unknown")}</div>
            <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;">
              <span class="pill ${PILL[p.status] || "pill-blue"}">${esc(p.status)}</span>
              <span class="pill" style="background:#eeedfe;color:#3c3489">${esc(p.dept)}</span>
              <span class="pill" style="background:var(--card2);color:var(--muted)">${esc(p.doctor)}</span>
            </div>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn" data-act="edit"><i class="ti ti-edit"></i> Edit</button>${action}
          </div>
        </div>
        <div class="info-grid" style="margin-bottom:14px">
          ${infoRow("Phone", p.phone)}${infoRow("Email", p.email)}${infoRow("Address", p.address)}
          ${infoRow("Emergency contact", p.emergency_name ? p.emergency_name + (p.emergency_relationship ? " (" + p.emergency_relationship + ")" : "") : "")}
          ${infoRow("Insurance", p.insurance_provider ? p.insurance_provider + (p.insurance_number ? " — " + p.insurance_number : "") : "")}
          ${infoRow("Allergies", p.allergies)}
          ${infoRow("Current admission", adm ? fmtDate(adm.admitted_at) + " · " + adm.ward + ", Bed " + adm.bed : "Not currently admitted")}
          ${infoRow("National ID", p.national_id)}
        </div>
      </div>
      <div class="card">
        <div class="card-hd"><h3>Vitals</h3><span style="font-size:11px;color:var(--muted)">As recorded at registration</span></div>
        <div class="vitals-grid">
          ${vital("Blood pressure", v.blood_pressure, "mmHg")}${vital("Heart rate", v.heart_rate, "bpm")}
          ${vital("Temperature", v.temperature, "°C")}${vital("O₂ saturation", v.spo2, "%")}
          ${vital("Weight", v.weight, "kg")}${vital("Height", v.height, "cm")}
        </div>
      </div>
      <div class="card"><div class="card-hd"><h3>Medical history &amp; visit timeline</h3></div>
        <div class="timeline">${timeline}</div>
        ${p.medical_history ? `<div class="tl-sub" style="margin-top:10px"><strong>Past history:</strong> ${esc(p.medical_history)}</div>` : ""}
        ${p.current_medications ? `<div class="tl-sub" style="margin-top:6px"><strong>Current medications:</strong> ${esc(p.current_medications)}</div>` : ""}
      </div>
      <div class="card"><div class="card-hd"><h3>Recent appointments</h3></div>${appts}</div>
      <div class="card"><div class="card-hd"><h3>Recent lab orders</h3></div>${labs}</div>
    </div>`;
  }

  function showProfileIdle() {
    if (state.currentPk) return;
    if (!state.hasPatients) {
      renderProfile(SAMPLE_PROFILE, true);
      return;
    }
    $("profileBody").innerHTML =
      `<div class="empty-state"><i class="ti ti-user-search"></i>
      <h3>No patient selected</h3><p>Open a patient from the records list to see their profile.</p>
      <button class="btn primary" onclick="switchTab('records')">Go to patient records</button></div>`;
  }

  async function openProfile(pk, stay) {
    state.currentPk = pk;
    if (!stay) switchTab("profile");
    $("profileBody").innerHTML =
      '<div class="empty-state"><p>Loading profile…</p></div>';
    try {
      renderProfile(await api.get("/patients/" + pk), false);
    } catch (e) {
      $("profileBody").innerHTML =
        '<div class="empty-state"><p>' + esc(mcFirstError(e)) + "</p></div>";
    }
  }
  window.openProfile = openProfile;

  $("profileBody").addEventListener("click", function (e) {
    const b = e.target.closest("[data-act]");
    if (!b || !state.currentPk) return;
    if (b.dataset.act === "edit") editPatient(state.currentPk);
    else if (b.dataset.act === "admit") startAdmit(state.currentPk);
    else if (b.dataset.act === "discharge") prepDischarge(b.dataset.adm);
  });

  /* ---------------------------------------------------------------- edit patient (modal) */
  async function editPatient(pk) {
    let p;
    try {
      p = await api.get("/patients/" + pk);
    } catch (e) {
      return mcToast(mcFirstError(e), "err");
    }
    const L = state.lookups;
    const opts = (items, label) =>
      [{ value: "", label: "—" }].concat(
        items.map((i) => ({ value: i.id, label: label(i) }))
      );
    const list = (arr) => arr.map((x) => ({ value: x, label: x }));
    const T = (name, label, extra) =>
      Object.assign(
        { name: name, label: label, value: p[name] || "" },
        extra || {}
      );

    mcModal({
      title: "Edit patient",
      subtitle: p.name + " · " + p.id,
      wide: true,
      submit: "Save changes",
      fields: [
        T("first_name", "First name", { required: true }),
        T("last_name", "Last name", { required: true }),
        T("dob", "Date of birth", { type: "date", required: true }),
        T("gender", "Gender", {
          type: "select",
          required: true,
          options: list(["Male", "Female", "Other"]),
        }),
        T("phone", "Phone", { required: true }),
        T("email", "Email", { type: "email" }),
        T("national_id", "National ID / Passport"),
        T("blood_group", "Blood group", {
          type: "select",
          options: [{ value: "", label: "Unknown" }].concat(
            list(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])
          ),
        }),
        T("address", "Address", { full: true }),
        T("emergency_name", "Emergency contact"),
        T("emergency_relationship", "Relationship", {
          type: "select",
          options: [{ value: "", label: "—" }].concat(
            list(["Spouse", "Parent", "Sibling", "Child", "Other"])
          ),
        }),
        T("emergency_phone", "Emergency phone"),
        T("department_id", "Department", {
          type: "select",
          options: opts(L.departments, (d) => d.name),
        }),
        T("doctor_id", "Doctor", {
          type: "select",
          options: opts(L.doctors, (d) => d.label),
        }),
        T("insurance_provider", "Insurance provider"),
        T("insurance_number", "Insurance number"),
        T("allergies", "Allergies", { full: true }),
        T("medical_history", "Past medical history", { type: "textarea" }),
        T("current_medications", "Current medications", { type: "textarea" }),
      ],
      onSubmit: async function (v) {
        Object.keys(v).forEach(function (k) {
          if (v[k] === "") v[k] = null;
        });
        await api.put("/patients/" + pk, v);
        mcToast("Patient updated.");
        await refreshAll();
        if (state.currentPk === pk) openProfile(pk, true);
      },
    });
  }

  /* ---------------------------------------------------------------- admit / discharge */
  function updateSteps() {
    const done = [
      !!$("admitPatient").value,
      !!$("admitBed").value,
      !!$("admitDoctor").value,
    ];
    const labels = [
      "Patient selected",
      "Bed assigned",
      "Doctor assigned",
      "Confirm admission",
    ];
    const open = done.indexOf(false);
    const curIdx = open === -1 ? 3 : open;
    $("admitSteps").innerHTML = labels
      .map(function (t, i) {
        const d = i < 3 && done[i];
        const cls = d ? "step done" : i === curIdx ? "step cur" : "step";
        return (
          '<div class="' +
          cls +
          '"><div class="step-num">' +
          (d ? '<i class="ti ti-check" style="font-size:9px"></i>' : i + 1) +
          "</div>" +
          t +
          "</div>" +
          (i < 3 ? '<span class="step-arrow">›</span>' : "")
        );
      })
      .join("");
  }

  async function loadBeds() {
    const w = $("admitWard").value,
      sel = $("admitBed");
    if (!w) {
      sel.innerHTML = '<option value="">Select a ward first</option>';
      updateSteps();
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
    updateSteps();
  }

  function renderAdmitted() {
    const sample = !state.hasPatients;
    const rows = sample ? SAMPLE_ADMITTED : state.admitted;
    $("admittedCount").textContent = sample
      ? ""
      : rows.length + " currently admitted";
    $("admittedTable").innerHTML = rows.length
      ? rows
          .map(
            (a) => `<tr class="${sample ? "is-sample" : ""}">
      <td>${esc(a.patient)} <span style="color:var(--muted);font-size:11px;">${esc(a.code)}</span></td>
      <td>${esc(a.ward)} / Bed ${esc(a.bed)}</td><td>${esc(a.doctor)}</td>
      <td>${fmtDate(a.admitted_at)}</td><td>${daysSince(a.admitted_at)}</td>
      <td><span class="pill ${PILL[a.status] || "pill-blue"}">${esc(a.status)}</span></td>
      <td><button class="btn red" data-act="discharge" data-adm="${esc(a.id || "")}" style="padding:3px 8px;font-size:10px;">Discharge</button></td></tr>`
          )
          .join("")
      : emptyRow(7, "No patients are currently admitted.");
  }

  async function refreshAdmitData() {
    const [adm, all] = await Promise.all([
      api.get("/patients/admitted"),
      api.get("/patients", { limit: 1000 }),
    ]);
    state.admitted = adm;
    const busy = new Set(adm.map((a) => String(a.patient_id)));
    fillSelect(
      "#admitPatient",
      all.filter((p) => !busy.has(String(p.pk))),
      {
        value: "pk",
        label: (p) => p.name + " — " + p.id,
        placeholder: "Select patient",
      }
    );
    fillSelect("#dischargePatient", adm, {
      value: "id",
      label: (a) =>
        a.patient + " — " + a.code + " (" + a.ward + ", Bed " + a.bed + ")",
      placeholder: "Select admitted patient",
    });
    renderAdmitted();
    updateSteps();
  }

  function startAdmit(pk) {
    switchTab("admit");
    $("admitPatient").value = pk;
    updateSteps();
    $("admitCard").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function prepDischarge(admissionId) {
    switchTab("admit");
    if (admissionId) $("dischargePatient").value = admissionId;
    $("dischargeCard").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  window.resetAdmitForm = function () {
    mcForm.reset("#admitCard");
    setVal("#admitCard [name=admitted_at]", nowLocal());
    $("admitBed").innerHTML = '<option value="">Select a ward first</option>';
    updateSteps();
  };
  window.resetDischargeForm = function () {
    mcForm.reset("#dischargeCard");
    setVal("#dischargeCard [name=discharge_date]", nowLocal());
  };

  window.confirmAdmission = async function (btn) {
    const root = $("admitCard");
    mcForm.clearErrors(root);
    const d = mcForm.collect(root);
    const missing = ["patient_id", "ward_id", "bed_id", "admitted_at"].filter(
      (k) => !d[k]
    );
    if (missing.length) {
      const errs = {};
      missing.forEach((k) => {
        errs[k] = ["This field is required."];
      });
      mcForm.showErrors(root, errs);
      return mcToast("Select a patient, ward and bed first.", "err");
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
      window.resetAdmitForm();
      await refreshAll();
    });
  };

  window.confirmDischarge = async function (btn) {
    const root = $("dischargeCard");
    mcForm.clearErrors(root);
    const d = mcForm.collect(root);
    const id = d.admission_id;
    if (!id) {
      mcForm.showErrors(root, {
        admission_id: ["Select the patient to discharge."],
      });
      return mcToast("Select the patient to discharge.", "err");
    }
    delete d.admission_id;
    if (d.discharge_date) d.discharge_date = toIso(d.discharge_date);
    const label = $("dischargePatient").selectedOptions[0].textContent;
    if (
      !(await mcConfirm("Discharge " + label + "?", {
        confirm: "Discharge",
        danger: false,
      }))
    )
      return;
    await mcRun(btn, async function () {
      try {
        await api.post("/wards/admissions/" + id + "/discharge", d);
      } catch (e) {
        if (e && e.errors) mcForm.showErrors(root, e.errors);
        throw e;
      }
      mcToast("Patient discharged.");
      window.resetDischargeForm();
      await refreshAll();
      if (state.currentPk) openProfile(state.currentPk, true);
    });
  };

  $("admittedTable").addEventListener("click", function (e) {
    const b = e.target.closest('[data-act="discharge"]');
    if (b && b.dataset.adm) prepDischarge(b.dataset.adm);
  });

  /* ---------------------------------------------------------------- refresh + boot */
  async function refreshAll() {
    await loadStats();
    await Promise.all([loadPatients(), refreshAdmitData()]);
    showProfileIdle();
  }

  $("regDept").addEventListener("change", (e) => fillDoctors(e.target.value));
  $("admitWard").addEventListener("change", loadBeds);
  ["admitPatient", "admitBed", "admitDoctor"].forEach((id) =>
    $(id).addEventListener("change", updateSteps)
  );

  async function init() {
    $("patientTable").innerHTML = emptyRow(9, "Loading patients…");
    setVal("#admitCard [name=admitted_at]", nowLocal());
    setVal("#dischargeCard [name=discharge_date]", nowLocal());
    updateSteps();
    try {
      await loadLookups();
      await refreshAll();
    } catch (e) {
      $("patientTable").innerHTML = emptyRow(9, mcFirstError(e));
      throw e;
    }
  }
  mcRun(null, init);
})();
