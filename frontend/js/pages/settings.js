(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = mcEsc;
  const state = {
    me: null,
    access: null,
    prefs: null,
    panel: "profile",
    audit: { page: 1, per: 25 },
    cache: {},
  };

  const LANGS = [
    ["en", "English", "English"],
    ["sw", "Swahili", "Kiswahili"],
    ["fr", "French", "Français"],
    ["de", "German", "Deutsch"],
    ["es", "Spanish", "Español"],
    ["nl", "Dutch", "Nederlands"],
    ["ar", "Arabic", "العربية"],
  ];
  const TZ = [
    "Africa/Nairobi",
    "Africa/Kampala",
    "Africa/Dar_es_Salaam",
    "Africa/Lagos",
    "Africa/Johannesburg",
    "UTC",
    "Europe/London",
    "Europe/Amsterdam",
    "Asia/Dubai",
    "America/New_York",
  ];
  const NOTIFY = [
    [
      "capacity",
      "Ward capacity alerts",
      "When a ward is 90% full or more.",
      (a) => has(a, "wards"),
    ],
    [
      "critical_lab",
      "Critical lab results",
      "Immediately when a critical result is reported.",
      (a) => has(a, "laboratory"),
    ],
    [
      "low_stock",
      "Medicine low or out of stock",
      "When a medicine falls below its reorder level.",
      (a) => has(a, "pharmacy"),
    ],
    [
      "new_appointment",
      "New appointment bookings",
      "When an appointment is booked (doctors: their own).",
      (a) => has(a, "appointments"),
    ],
    [
      "cancellations",
      "Appointment cancellations",
      "When an appointment is cancelled.",
      (a) => has(a, "appointments"),
    ],
    [
      "daily_summary",
      "Daily schedule summary",
      "Your day at a glance, after 07:00.",
      (a) => has(a, "appointments"),
    ],
    [
      "overdue_invoices",
      "Overdue invoices",
      "Once a day while invoices are past their due date.",
      (a) => has(a, "billing"),
    ],
    [
      "leave_requests",
      "Leave requests waiting for you",
      "For administrators and heads of department.",
      (a) => a.admin || has(a, "doctors"),
    ],
    [
      "account_requests",
      "New account requests",
      "People who signed up and wait for approval.",
      (a) => a.admin || a.users.view,
    ],
    [
      "report_reviews",
      "My reports reviewed",
      "When someone reviews a report you wrote.",
      (a) => has(a, "reports"),
    ],
  ];
  const has = (a, m) => a.admin || (a.modules || []).indexOf(m) !== -1;

  /* ---------------------------------------------------------------- small builders */
  const banner = (t, icon) =>
    '<div class="ro-banner"><i class="ti ti-' +
    (icon || "eye") +
    '"></i> ' +
    esc(t) +
    "</div>";
  const card = (title, sub, body, actions) =>
    '<div class="card"><div class="card-hd"><div class="card-hd-left"><h3>' +
    esc(title) +
    "</h3>" +
    (sub ? "<p>" + esc(sub) + "</p>" : "") +
    "</div>" +
    (actions ? '<div class="card-actions">' + actions + "</div>" : "") +
    "</div>" +
    body +
    "</div>";
  const stats = (list) =>
    '<div class="stat-cards">' +
    list
      .map(
        (s) =>
          '<div class="sc2"><div class="v">' +
          esc(s[1]) +
          '</div><div class="l">' +
          esc(s[0]) +
          "</div></div>"
      )
      .join("") +
    "</div>";
  function input(label, name, value, o) {
    o = o || {};
    return (
      '<div class="fg' +
      (o.full ? " full" : "") +
      '"><label>' +
      esc(label) +
      '</label><input type="' +
      (o.type || "text") +
      '" name="' +
      name +
      '" value="' +
      esc(value === null || value === undefined ? "" : value) +
      '"' +
      (o.placeholder ? ' placeholder="' + esc(o.placeholder) + '"' : "") +
      (o.disabled ? " disabled" : "") +
      (o.min !== undefined ? ' min="' + o.min + '"' : "") +
      (o.max !== undefined ? ' max="' + o.max + '"' : "") +
      " />" +
      (o.help ? '<div class="hint">' + esc(o.help) + "</div>" : "") +
      "</div>"
    );
  }
  const area = (label, name, value, disabled) =>
    '<div class="fg full"><label>' +
    esc(label) +
    '</label><textarea name="' +
    name +
    '"' +
    (disabled ? " disabled" : "") +
    ">" +
    esc(value || "") +
    "</textarea></div>";
  const sel = (label, name, value, opts, disabled) =>
    '<div class="fg"><label>' +
    esc(label) +
    '</label><select name="' +
    name +
    '"' +
    (disabled ? " disabled" : "") +
    ">" +
    opts
      .map(
        (o) =>
          '<option value="' +
          esc(o[0]) +
          '"' +
          (String(o[0]) === String(value) ? " selected" : "") +
          ">" +
          esc(o[1]) +
          "</option>"
      )
      .join("") +
    "</select></div>";
  const toggleRow = (key, title, desc, on, disabled) =>
    '<div class="toggle-row"><div class="toggle-info"><h4>' +
    esc(title) +
    "</h4><p>" +
    esc(desc) +
    '</p></div><label class="toggle"><input type="checkbox" data-pref="' +
    key +
    '"' +
    (on ? " checked" : "") +
    (disabled ? " disabled" : "") +
    '><span class="toggle-slider"></span></label></div>';
  const initialsOf = (n) =>
    String(n || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?";
  const avatarHtml = (src, name) =>
    src ? '<img src="' + esc(src) + '" alt="" />' : esc(initialsOf(name));
  function nest(path, value) {
    const o = {};
    let c = o;
    const p = path.split(".");
    p.forEach((k, i) => {
      if (i === p.length - 1) c[k] = value;
      else {
        c[k] = {};
        c = c[k];
      }
    });
    return o;
  }
  function download(name, mime, text) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([text], { type: mime + ";charset=utf-8" })
    );
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 600);
  }
  const csv = (rows) =>
    "\ufeff" +
    rows
      .map((r) =>
        r
          .map((v) => {
            v = v === null || v === undefined ? "" : String(v);
            return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
          })
          .join(",")
      )
      .join("\r\n");
  const bytes = (n) =>
    n >= 1073741824
      ? (n / 1073741824).toFixed(2) + " GB"
      : n >= 1048576
        ? (n / 1048576).toFixed(1) + " MB"
        : Math.max(1, Math.round(n / 1024)) + " KB";

  /** Shrinks a picture in the browser (square crop for profile pictures) and returns a small data URL. */
  function resizeImage(file, size, square) {
    return new Promise(function (resolve, reject) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type))
        return reject(new Error("Choose a JPG, PNG or WebP picture."));
      const fr = new FileReader(),
        img = new Image();
      fr.onerror = () => reject(new Error("That file could not be read."));
      fr.onload = function () {
        img.src = fr.result;
      };
      img.onerror = () =>
        reject(new Error("That file is not a usable picture."));
      img.onload = function () {
        const s = Math.min(img.width, img.height),
          k = square ? 1 : Math.min(1, size / Math.max(img.width, img.height));
        const w = square ? size : Math.round(img.width * k),
          h = square ? size : Math.round(img.height * k);
        const cv = document.createElement("canvas");
        cv.width = w;
        cv.height = h;
        const x = cv.getContext("2d");
        if (square) {
          x.fillStyle = "#fff";
          x.fillRect(0, 0, w, h);
          x.drawImage(
            img,
            (img.width - s) / 2,
            (img.height - s) / 2,
            s,
            s,
            0,
            0,
            w,
            h
          );
        } else x.drawImage(img, 0, 0, w, h);
        let out = square
          ? cv.toDataURL("image/jpeg", 0.85)
          : cv.toDataURL("image/png");
        if (!square && out.length > 190000) {
          x.globalCompositeOperation = "destination-over";
          x.fillStyle = "#fff";
          x.fillRect(0, 0, w, h);
          out = cv.toDataURL("image/jpeg", 0.85);
        }
        resolve(out);
      };
      fr.readAsDataURL(file);
    });
  }

  async function savePref(partial, quiet) {
    try {
      const r = await api.put("/account/preferences", { prefs: partial });
      state.prefs = r.prefs;
      mcApplyPrefs(r.prefs);
      if (!quiet) mcToast("Saved.");
      return true;
    } catch (e) {
      mcToast(mcFirstError(e), "err");
      return false;
    }
  }

  /* ---------------------------------------------------------------- navigation */
  function navDef() {
    const a = state.access;
    return [
      {
        group: "Account",
        items: [
          ["profile", "My profile", "user-circle"],
          ["security", "Security", "shield-lock"],
          ["notifications", "Notifications", "bell"],
        ],
      },
      {
        group: "Appearance",
        items: [
          ["appearance", "Theme & display", "palette"],
          ["accessibility", "Accessibility", "accessible"],
          ["language", "Language & region", "language"],
        ],
      },
      {
        group: "Hospital",
        show: a.hospital.view,
        items: [
          ["hospital", "Hospital profile", "building-hospital"],
          ["departments", "Departments", "building"],
          ["roles", "Roles & permissions", "users-group"],
        ],
      },
      {
        group: "System",
        show: a.system,
        items: [
          ["integrations", "Integrations", "plug"],
          ["backup", "Backup & data", "database"],
          ["audit", "Audit log", "list-check"],
          ["advanced", "Advanced", "adjustments"],
        ],
      },
    ].filter((g) => g.show === undefined || g.show);
  }
  function renderNav() {
    $("setNav").innerHTML = navDef()
      .map(
        (g, i) =>
          "<h3" +
          (i ? ' style="margin-top:16px"' : "") +
          ">" +
          g.group +
          "</h3>" +
          g.items
            .map(
              (it) =>
                '<div class="sni' +
                (state.panel === it[0] ? " on" : "") +
                '" data-panel="' +
                it[0] +
                '"><i class="ti ti-' +
                it[2] +
                '"></i> ' +
                it[1] +
                "</div>"
            )
            .join("")
      )
      .join("");
  }
  $("setNav").addEventListener("click", function (e) {
    const n = e.target.closest(".sni");
    if (n) showPanel(n.dataset.panel);
  });

  async function showPanel(id) {
    const allowed = navDef().some((g) => g.items.some((i) => i[0] === id));
    state.panel = allowed ? id : "profile";
    if (location.hash !== "#" + state.panel)
      history.replaceState(null, "", "#" + state.panel);
    renderNav();
    $("setContent").innerHTML =
      '<div class="set-loading"><i class="ti ti-loader-2"></i> Loading…</div>';
    try {
      const html = await PANELS[state.panel]();
      if (state.panel === id || !allowed) $("setContent").innerHTML = html;
      if (AFTER[state.panel]) AFTER[state.panel]();
    } catch (e) {
      $("setContent").innerHTML =
        '<div class="ro-banner err"><i class="ti ti-alert-circle"></i> ' +
        esc(mcFirstError(e)) +
        "</div>";
    }
    $("setContent").scrollTop = 0;
  }
  const refresh = () => showPanel(state.panel);

  /* ================================================================ ACCOUNT */
  const PANELS = {},
    AFTER = {};

  PANELS.profile = async function () {
    const p = state.me.profile,
      m = state.me;
    return (
      stats([
        ["Role", p.role || "—"],
        ["Department", p.department || "—"],
        ["Last sign-in", p.last_login || "—"],
        ["Member since", p.member_since || "—"],
      ]) +
      card(
        "Personal information",
        "Your name, contact details and picture. Only you see and change these.",
        '<div class="avatar-section"><div class="avatar-big" id="avBig">' +
          avatarHtml(m.avatar, p.name) +
          '</div><div><div style="font-size:14px;font-weight:600">' +
          esc(p.name) +
          "</div>" +
          '<div style="font-size:12px;color:var(--muted);margin-top:3px">' +
          esc(p.role || "") +
          (m.staff
            ? " · staff record " +
              esc(m.staff.code) +
              " (" +
              esc(m.staff.profession || "") +
              ")"
            : "") +
          "</div>" +
          '<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn" style="font-size:11px;padding:5px 10px" data-act="av-pick"><i class="ti ti-upload"></i> Upload photo</button>' +
          (m.avatar
            ? '<button class="btn danger" style="font-size:11px;padding:5px 10px" data-act="av-remove"><i class="ti ti-trash"></i> Remove</button>'
            : "") +
          "</div>" +
          '<input type="file" id="avFile" accept="image/jpeg,image/png,image/webp" hidden /></div></div>' +
          '<form id="profileForm" novalidate><div class="form-row">' +
          input("Full name *", "name", p.name) +
          input("Email address *", "email", p.email, { type: "email" }) +
          input("Phone number", "phone", p.phone) +
          input("Job title", "job_title", p.job_title) +
          input("Department", "department_x", p.department || "—", {
            disabled: true,
            help: "Assigned by an administrator.",
          }) +
          input("Role", "role_x", p.role || "—", {
            disabled: true,
            help: "Assigned by an administrator.",
          }) +
          input(
            "Registration / licence number",
            "registration_number",
            p.registration_number
          ) +
          input(
            "Date of birth",
            "dob",
            p.dob ? String(p.dob).slice(0, 10) : "",
            { type: "date" }
          ) +
          "</div>" +
          '<div class="form-row one" id="pwNeeded" hidden>' +
          input("Current password *", "current_password", "", {
            type: "password",
            help: "Needed to change your sign-in email address.",
          }) +
          "</div>" +
          '<div class="form-row one">' +
          area("About me", "bio", p.bio) +
          '</div><div class="action-row"><button class="btn primary" type="submit"><i class="ti ti-check"></i> Save profile</button></div></form>'
      ) +
      card(
        "Change password",
        "Use a strong, unique password. Your other devices are signed out when you change it.",
        '<form id="pwForm" novalidate><div class="form-row">' +
          input("Current password", "current_password", "", {
            type: "password",
          }) +
          '<div class="fg"></div>' +
          input("New password", "password", "", { type: "password" }) +
          input("Confirm new password", "password_confirmation", "", {
            type: "password",
          }) +
          '</div><div style="margin-bottom:14px"><div style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted);margin-bottom:4px"><span>Password strength</span><span id="pwdLabel">—</span></div>' +
          '<div class="progress-wrap"><div class="progress-bar" id="pwdBar" style="width:0%"></div></div><div style="font-size:11px;color:var(--hint);margin-top:5px">At least 8 characters with a capital letter, a number and a symbol.</div></div>' +
          '<div class="action-row"><button class="btn primary" type="submit"><i class="ti ti-lock"></i> Update password</button></div></form>'
      )
    );
  };
  AFTER.profile = function () {
    const root = $("setContent"),
      emailEl = root.querySelector('#profileForm [name="email"]'),
      orig = state.me.profile.email;
    emailEl.addEventListener("input", function () {
      $("pwNeeded").hidden =
        emailEl.value.trim().toLowerCase() === String(orig).toLowerCase();
    });
    $("profileForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      const f = $("profileForm"),
        v = {};
      f.querySelectorAll("[name]:not([disabled])").forEach((el) => {
        v[el.name] = (el.value || "").trim();
      });
      mcForm.clearErrors(f);
      await mcRun(f.querySelector("button[type=submit]"), async function () {
        try {
          state.me = await api.put("/account/profile", v);
        } catch (err) {
          if (err && err.errors) mcForm.showErrors(f, err.errors);
          throw err;
        }
        mcToast("Profile saved.");
        mcRefreshUser();
        refresh();
      });
    });
    root
      .querySelector('#pwForm [name="password"]')
      .addEventListener("input", function (e) {
        const v = e.target.value;
        let s = 0;
        if (v.length >= 8) s++;
        if (v.length >= 12) s++;
        if (/[A-Z]/.test(v)) s++;
        if (/[0-9]/.test(v)) s++;
        if (/[^A-Za-z0-9]/.test(v)) s++;
        $("pwdBar").style.cssText =
          "width:" +
          [0, 20, 40, 60, 80, 100][s] +
          "%;background:" +
          [
            "",
            "var(--red)",
            "var(--amber)",
            "var(--amber)",
            "var(--green)",
            "var(--green)",
          ][s];
        $("pwdLabel").textContent = [
          "—",
          "Weak",
          "Fair",
          "Good",
          "Strong",
          "Very strong",
        ][s];
      });
    $("pwForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      const f = $("pwForm"),
        v = mcForm.collect(f);
      mcForm.clearErrors(f);
      await mcRun(f.querySelector("button[type=submit]"), async function () {
        try {
          await api.post("/auth/password", v);
        } catch (err) {
          if (err && err.errors) mcForm.showErrors(f, err.errors);
          throw err;
        }
        f.reset();
        $("pwdBar").style.width = "0%";
        $("pwdLabel").textContent = "—";
        mcToast("Password updated. Your other devices were signed out.");
      });
    });
    $("avFile").addEventListener("change", async function (e) {
      const file = e.target.files[0];
      if (!file) return;
      await mcRun(null, async function () {
        const image = await resizeImage(file, 256, true);
        state.me = await api.post("/account/avatar", { image: image });
        mcToast("Profile picture updated.");
        mcRefreshUser();
        refresh();
      });
    });
  };

  PANELS.security = async function () {
    const sessions = await api.get("/account/sessions"),
      others = sessions.filter((s) => !s.current).length;
    return (
      card(
        "Sign-in security",
        "Where you are signed in, and how long the system waits before signing you out.",
        '<div class="sec-item"><div class="sec-icon" style="background:var(--amber-lt)"><i class="ti ti-clock" style="color:var(--amber);font-size:17px"></i></div><div class="sec-info"><h4>Automatic sign-out</h4><p>Sign out after a period without activity on this device.</p></div>' +
          '<div class="sec-action"><select class="filter" data-pref="session_timeout" data-int="1">' +
          [
            [0, "Never"],
            [5, "5 minutes"],
            [15, "15 minutes"],
            [30, "30 minutes"],
            [60, "1 hour"],
            [120, "2 hours"],
          ]
            .map(
              (o) =>
                '<option value="' +
                o[0] +
                '"' +
                (state.prefs.session_timeout === o[0] ? " selected" : "") +
                ">" +
                o[1] +
                "</option>"
            )
            .join("") +
          "</select></div></div>" +
          '<div class="sec-item"><div class="sec-icon" style="background:var(--card2)"><i class="ti ti-shield-check" style="color:var(--muted);font-size:17px"></i></div><div class="sec-info"><h4>Two-step verification</h4><p>Not available yet. Until then, use a strong password and never share it.</p></div><div class="sec-action"><span class="pill pill-gray">Planned</span></div></div>' +
          '<div class="sec-item"><div class="sec-icon" style="background:var(--accent-lt)"><i class="ti ti-key" style="color:var(--accent);font-size:17px"></i></div><div class="sec-info"><h4>Password</h4><p>Last sign-in: ' +
          esc(state.me.profile.last_login || "—") +
          '. Change it under My profile.</p></div><div class="sec-action"><button class="btn" style="font-size:11px;padding:5px 10px" data-panel-go="profile">Change</button></div></div>'
      ) +
      card(
        "Active sessions",
        sessions.length +
          " device" +
          (sessions.length === 1 ? "" : "s") +
          " signed in to your account.",
        '<div class="sess-list">' +
          sessions
            .map(
              (s) =>
                '<div class="sess"><i class="ti ti-' +
                (/Android|iOS/.test(s.device)
                  ? "device-mobile"
                  : "device-desktop") +
                '"></i><div><strong>' +
                esc(s.device) +
                (s.current
                  ? ' <span class="pill pill-green">This device</span>'
                  : "") +
                "</strong>" +
                "<span>" +
                (s.ip ? esc(s.ip) + " · " : "") +
                "signed in " +
                esc(s.signed_in || "—") +
                (s.expires ? " · expires " + esc(s.expires) : "") +
                "</span></div>" +
                (s.current
                  ? ""
                  : '<button class="btn danger" style="font-size:11px;padding:4px 9px" data-act="sess-revoke" data-id="' +
                    esc(s.id) +
                    '">Sign out</button>') +
                "</div>"
            )
            .join("") +
          "</div>" +
          (others
            ? '<div class="action-row"><button class="btn danger" data-act="sess-all"><i class="ti ti-logout"></i> Sign out all other devices</button></div>'
            : "")
      )
    );
  };

  PANELS.notifications = async function () {
    const a = state.access,
      n = state.prefs.notify,
      ch = state.prefs.channels,
      recent = await api.get("/notifications", { sync: 0, limit: 15 });
    const rows = NOTIFY.filter((x) => x[3](a));
    return (
      card(
        "What should we tell you about?",
        "Only the alerts your role can see are listed. Changes save as you click.",
        rows
          .map((x) => toggleRow("notify." + x[0], x[1], x[2], n[x[0]]))
          .join("") ||
          '<p class="hint">There are no alerts for your role yet.</p>'
      ) +
      card(
        "How should we tell you?",
        "Choose where notifications reach you.",
        toggleRow(
          "channels.in_app",
          "In the system",
          "Pop-up cards and the bell in the top bar.",
          ch.in_app
        ) +
          toggleRow(
            "channels.email",
            "Email",
            "A summary to " +
              state.me.profile.email +
              "." +
              (state.me.email_ready
                ? ""
                : " (Email is not set up on the server yet, so nothing can be sent until an administrator sets it up.)"),
            ch.email
          ) +
          toggleRow(
            "channels.desktop",
            "Desktop alerts",
            "Browser notifications while this tab is in the background.",
            ch.desktop
          ) +
          '<div class="toggle-row"><div class="toggle-info"><h4>SMS alerts</h4><p>Text messages for urgent alerts. Not available yet.</p></div><span class="pill pill-gray">Planned</span></div>' +
          '<div class="action-row"><button class="btn" data-act="notif-test"><i class="ti ti-send"></i> Send me a test notification</button></div>'
      ) +
      card(
        "Recent notifications",
        recent.unread + " unread",
        '<div class="nf-recent">' +
          (recent.items.length
            ? recent.items
                .map(
                  (i) =>
                    '<div class="nf-r ' +
                    (i.read ? "" : "unread") +
                    '"><strong>' +
                    esc(i.title) +
                    "</strong><span>" +
                    esc(i.body || "") +
                    "</span><small>" +
                    esc(i.ago || "") +
                    "</small></div>"
                )
                .join("")
            : '<p class="hint">Nothing yet.</p>') +
          "</div>",
        recent.items.length
          ? '<button class="btn" style="font-size:11px" data-act="notif-readall">Mark all read</button> <button class="btn" style="font-size:11px" data-act="notif-clear">Clear read</button>'
          : ""
      )
    );
  };

  /* ================================================================ APPEARANCE */
  PANELS.appearance = async function () {
    const p = state.prefs,
      themes = [
        ["light", "Light", "Clean & bright"],
        ["dark", "Dark", "Easy on the eyes"],
        ["high-contrast", "High contrast", "Maximum readability"],
      ];
    const cls = {
      light: "theme-light",
      dark: "theme-dark",
      "high-contrast": "theme-hc",
    };
    return (
      card(
        "Theme",
        "Applies to your account on every device you sign in on.",
        '<div class="theme-grid">' +
          themes
            .map(
              (t) =>
                '<div class="theme-option ' +
                cls[t[0]] +
                (p.theme === t[0] ? " on" : "") +
                '" data-theme-pick="' +
                t[0] +
                '"><div class="theme-preview"><div class="tp-sidebar"></div><div class="tp-main"></div></div><div class="theme-label">' +
                t[1] +
                '</div><div class="theme-sub">' +
                t[2] +
                "</div></div>"
            )
            .join("") +
          "</div>" +
          toggleRow(
            "auto_theme",
            "Switch automatically by time of day",
            "Light 07:00–19:00, dark in the evening and at night.",
            p.auto_theme
          ) +
          '<div style="margin-top:14px"><div style="font-size:13px;font-weight:600;margin-bottom:3px">Accent colour</div><div class="accent-grid-full">' +
          Object.keys(MC_ACCENTS)
            .map(
              (k) =>
                '<button class="accent-swatch-lg' +
                (p.accent === k ? " on" : "") +
                '" data-accent-pick="' +
                k +
                '" style="background:' +
                MC_ACCENTS[k].accent +
                '" title="' +
                MC_ACCENTS[k].name +
                '"></button>'
            )
            .join("") +
          "</div></div>"
      ) +
      card(
        "Layout & density",
        "How much fits on the screen.",
        '<div class="dens-grid">' +
          [
            ["comfortable", "layout-list", "Comfortable", "Default"],
            ["compact", "layout-rows", "Compact", "More data"],
            ["spacious", "layout-grid", "Spacious", "Relaxed"],
          ]
            .map(
              (d) =>
                '<div class="dens' +
                (p.density === d[0] ? " on" : "") +
                '" data-density-pick="' +
                d[0] +
                '"><i class="ti ti-' +
                d[1] +
                '"></i><strong>' +
                d[2] +
                "</strong><span>" +
                d[3] +
                "</span></div>"
            )
            .join("") +
          "</div>" +
          toggleRow(
            "animations",
            "Animations & transitions",
            "Motion effects and page transitions.",
            p.animations
          ) +
          toggleRow(
            "sticky_headers",
            "Sticky table headers",
            "Keep column headings visible while scrolling long tables.",
            p.sticky_headers
          )
      )
    );
  };

  PANELS.accessibility = async function () {
    const p = state.prefs;
    return card(
      "Accessibility",
      "Make the system easier to see and use. Saved to your account.",
      '<div style="margin-bottom:18px;padding-bottom:18px;border-bottom:1px solid var(--border)"><div style="font-size:13px;font-weight:600;margin-bottom:3px">Text size</div><div style="font-size:12px;color:var(--muted);margin-bottom:10px">Changes the base text size everywhere.</div>' +
        '<div class="slider-wrap"><span style="font-size:11px;color:var(--muted)">A</span><input type="range" min="12" max="20" value="' +
        p.font_size +
        '" id="fontSlider" /><span style="font-size:17px;color:var(--muted);font-weight:600">A</span><span id="fontVal" style="font-size:13px;font-weight:600;color:var(--accent);min-width:34px;text-align:right">' +
        p.font_size +
        "px</span></div></div>" +
        toggleRow(
          "reduce_motion",
          "Reduce motion",
          "Switches off animations for people sensitive to movement.",
          p.reduce_motion
        ) +
        toggleRow(
          "focus_rings",
          "Keyboard focus highlights",
          "Show a visible ring on the item you reach with the Tab key.",
          p.focus_rings
        ) +
        toggleRow(
          "color_blind",
          "Colour-blind friendly mode",
          "Safer colours, and a symbol in every status label so colour is never the only signal.",
          p.color_blind
        )
    );
  };
  AFTER.accessibility = function () {
    const s = $("fontSlider");
    let t;
    s.addEventListener("input", function () {
      $("fontVal").textContent = s.value + "px";
      document.documentElement.style.setProperty("--fs", s.value + "px");
      clearTimeout(t);
      t = setTimeout(() => savePref({ font_size: parseInt(s.value, 10) }), 400);
    });
  };

  PANELS.language = async function () {
    const p = state.prefs;
    return card(
      "Language & region",
      "Your language, time zone and formats. Saved to your account.",
      '<div style="margin-bottom:18px;padding-bottom:18px;border-bottom:1px solid var(--border)"><div style="font-size:13px;font-weight:600;margin-bottom:6px">Interface language</div>' +
        '<div class="lang-grid">' +
        LANGS.map(
          (l) =>
            '<div class="lang-option' +
            (p.language === l[0] ? " on" : "") +
            '" data-lang-pick="' +
            l[0] +
            '"><div class="lang-name">' +
            l[1] +
            '</div><div class="lang-native">' +
            l[2] +
            "</div></div>"
        ).join("") +
        "</div>" +
        '<p class="hint" style="margin-top:8px">The menu, notifications and text direction follow your language. Page content is still in English while the rest of the translations are added.</p></div>' +
        '<div class="form-row">' +
        '<div class="fg"><label>Time zone</label><select data-pref="timezone">' +
        TZ.map(
          (z) =>
            "<option" +
            (p.timezone === z ? " selected" : "") +
            ">" +
            z +
            "</option>"
        ).join("") +
        "</select></div>" +
        '<div class="fg"><label>Date format</label><select data-pref="date_format">' +
        ["DD MMM YYYY", "DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"]
          .map(
            (z) =>
              "<option" +
              (p.date_format === z ? " selected" : "") +
              ">" +
              z +
              "</option>"
          )
          .join("") +
        "</select></div>" +
        '<div class="fg"><label>Time format</label><select data-pref="time_format"><option value="24h"' +
        (p.time_format === "24h" ? " selected" : "") +
        '>24-hour (14:30)</option><option value="12h"' +
        (p.time_format === "12h" ? " selected" : "") +
        ">12-hour (2:30 PM)</option></select></div>" +
        '<div class="fg"><label>First day of the week</label><select data-pref="week_start">' +
        [
          ["monday", "Monday"],
          ["sunday", "Sunday"],
          ["saturday", "Saturday"],
        ]
          .map(
            (z) =>
              '<option value="' +
              z[0] +
              '"' +
              (p.week_start === z[0] ? " selected" : "") +
              ">" +
              z[1] +
              "</option>"
          )
          .join("") +
        "</select></div>" +
        '<div class="fg"><label>Number format</label><select data-pref="number_format">' +
        [
          ["en-KE", "1,000.00 (Kenya)"],
          ["en-US", "1,000.00 (US)"],
          ["de-DE", "1.000,00 (European)"],
        ]
          .map(
            (z) =>
              '<option value="' +
              z[0] +
              '"' +
              (p.number_format === z[0] ? " selected" : "") +
              ">" +
              z[1] +
              "</option>"
          )
          .join("") +
        "</select></div>" +
        '<div class="fg"><label>Currency</label><input value="KES — Kenyan shilling (KSh)" disabled /><div class="hint">The whole system works in Kenyan shillings.</div></div></div>' +
        '<p class="hint" id="langPreview"></p>'
    );
  };
  AFTER.language = function () {
    updateLangPreview();
  };
  function updateLangPreview() {
    const el = $("langPreview"),
      p = state.prefs;
    if (!el) return;
    try {
      const now = new Date();
      el.textContent =
        "Preview: " +
        now.toLocaleString(p.number_format === "de-DE" ? "de-DE" : "en-GB", {
          timeZone: p.timezone,
          dateStyle: "medium",
          timeStyle: "short",
          hour12: p.time_format === "12h",
        }) +
        " · " +
        Number(1234567.5).toLocaleString(p.number_format, {
          minimumFractionDigits: 2,
        });
    } catch (e) {
      el.textContent = "";
    }
  }

  /* ================================================================ HOSPITAL */
  PANELS.hospital = async function () {
    const [r, st] = await Promise.all([
        api.get("/settings"),
        api.get("/settings/stats"),
      ]),
      A = state.access.hospital,
      S = r.settings,
      v = (k) =>
        S["hospital." + k] === undefined || S["hospital." + k] === null
          ? ""
          : S["hospital." + k],
      d = !A.edit;
    state.cache.hospital = r;
    return (
      (d
        ? banner(
            "You can view the hospital profile but only administrators can change it."
          )
        : "") +
      stats([
        ["Departments", st.departments],
        ["Wards", st.wards],
        ["Beds", st.beds + " (" + st.occupied + " occupied)"],
        ["Active staff", st.staff],
        ["Patients", st.patients],
      ]) +
      card(
        "Hospital information",
        "The official name and contact details used on invoices, reports and printouts.",
        '<div class="avatar-section"><div class="avatar-big logo" id="logoBig">' +
          (r.hospital.logo
            ? '<img src="' + esc(r.hospital.logo) + '" alt="" />'
            : '<i class="ti ti-building-hospital"></i>') +
          '</div><div><div style="font-size:14px;font-weight:600">' +
          esc(r.hospital.name) +
          '</div><div style="font-size:12px;color:var(--muted);margin-top:3px">Logo shown in the menu</div>' +
          (A.edit
            ? '<div style="margin-top:8px;display:flex;gap:8px"><button class="btn" style="font-size:11px;padding:5px 10px" data-act="logo-pick"><i class="ti ti-upload"></i> Upload logo</button>' +
              (r.hospital.logo
                ? '<button class="btn danger" style="font-size:11px;padding:5px 10px" data-act="logo-remove"><i class="ti ti-trash"></i> Remove</button>'
                : "") +
              '</div><input type="file" id="logoFile" accept="image/jpeg,image/png,image/webp" hidden />'
            : "") +
          "</div></div>" +
          '<form id="hospForm" novalidate><div class="form-row">' +
          input("Hospital name *", "name", v("name") || r.hospital.name, {
            disabled: d,
          }) +
          input("Registration number", "registration", v("registration"), {
            disabled: d,
          }) +
          input("Phone number", "phone", v("phone"), { disabled: d }) +
          input("Emergency line", "emergency", v("emergency"), {
            disabled: d,
          }) +
          input("Email", "email", v("email"), { type: "email", disabled: d }) +
          input("Website", "website", v("website"), {
            type: "url",
            disabled: d,
            placeholder: "https://",
          }) +
          "</div>" +
          '<div class="form-row one">' +
          input("Address", "address", v("address"), { disabled: d }) +
          "</div>" +
          '<div class="form-row">' +
          input("Total beds", "beds_x", st.beds, {
            disabled: true,
            help: "Counted from your wards.",
          }) +
          input("Departments", "dept_x", st.departments, {
            disabled: true,
            help: "Counted from Departments.",
          }) +
          input("Founded (year)", "founded", v("founded"), {
            type: "number",
            disabled: d,
            min: 1800,
            max: 2100,
          }) +
          input("Accreditation", "accreditation", v("accreditation"), {
            disabled: d,
          }) +
          "</div>" +
          '<div class="form-row one">' +
          area("Mission statement", "mission", v("mission"), d) +
          "</div>" +
          (A.edit
            ? '<div class="action-row"><button class="btn primary" type="submit"><i class="ti ti-check"></i> Save hospital profile</button></div>'
            : "") +
          "</form>"
      )
    );
  };
  AFTER.hospital = function () {
    const f = $("hospForm");
    if (f)
      f.addEventListener("submit", async function (e) {
        e.preventDefault();
        const body = {};
        f.querySelectorAll("[name]:not([disabled])").forEach((el) => {
          body[el.name] = (el.value || "").trim();
        });
        mcForm.clearErrors(f);
        await mcRun(f.querySelector("button[type=submit]"), async function () {
          try {
            await api.put("/settings", { hospital: body });
          } catch (err) {
            if (err && err.errors)
              mcForm.showErrors(
                f,
                Object.fromEntries(
                  Object.keys(err.errors).map((k) => [
                    k.replace("hospital.", ""),
                    err.errors[k],
                  ])
                )
              );
            throw err;
          }
          mcToast("Hospital profile saved.");
          mcRefreshUser();
          refresh();
        });
      });
    const lf = $("logoFile");
    if (lf)
      lf.addEventListener("change", async function (e) {
        const file = e.target.files[0];
        if (!file) return;
        await mcRun(null, async function () {
          await api.post("/settings/hospital/logo", {
            image: await resizeImage(file, 256, false),
          });
          mcToast("Logo updated.");
          mcRefreshUser();
          refresh();
        });
      });
  };

  PANELS.departments = async function () {
    const r = await api.get("/settings/departments"),
      A = state.access.departments,
      s = r.stats;
    state.cache.depts = r;
    return (
      (!A.create && !A.edit && !A.delete
        ? banner("You can view departments but not change them.")
        : "") +
      stats([
        ["Departments", s.departments],
        ["Beds (in wards)", s.beds],
        ["Occupied", s.occupied],
        ["Active staff", s.staff],
        ["Not active", s.inactive],
      ]) +
      card(
        "Departments",
        "Heads, bed numbers, staff and patients — all counted from the live records.",
        '<div class="tbl-wrap"><table><thead><tr><th>Department</th><th>Head</th><th>Wards</th><th>Beds</th><th>Occupied</th><th>Staff</th><th>Patients</th><th>Status</th>' +
          (A.edit || A.delete ? "<th>Actions</th>" : "") +
          "</tr></thead><tbody>" +
          (r.rows.length
            ? r.rows
                .map(
                  (d) =>
                    "<tr><td><strong>" +
                    esc(d.name) +
                    '</strong></td><td style="font-size:12px;color:var(--muted)">' +
                    esc(d.head || "—") +
                    "</td><td>" +
                    d.wards +
                    "</td><td>" +
                    d.beds +
                    (d.planned_beds
                      ? '<div class="sub-line">planned ' +
                        d.planned_beds +
                        "</div>"
                      : "") +
                    "</td>" +
                    '<td style="font-weight:600;color:' +
                    (d.beds && d.occupied / d.beds > 0.9
                      ? "var(--red)"
                      : d.beds && d.occupied / d.beds > 0.7
                        ? "var(--amber)"
                        : "var(--green)") +
                    '">' +
                    d.occupied +
                    "</td><td>" +
                    d.staff +
                    "</td><td>" +
                    d.patients +
                    "</td>" +
                    '<td><span class="pill ' +
                    (d.status === "Active" ? "pill-green" : "pill-amber") +
                    '">' +
                    esc(d.status) +
                    "</span></td>" +
                    (A.edit || A.delete
                      ? '<td><div class="act-row">' +
                        (A.edit
                          ? '<button class="btn" style="padding:4px 8px;font-size:11px" data-act="dept-edit" data-id="' +
                            esc(d.pk) +
                            '"><i class="ti ti-edit"></i></button>'
                          : "") +
                        (A.delete
                          ? '<button class="btn danger" style="padding:4px 8px;font-size:11px" data-act="dept-del" data-id="' +
                            esc(d.pk) +
                            '"><i class="ti ti-trash"></i></button>'
                          : "") +
                        "</div></td>"
                      : "") +
                    "</tr>"
                )
                .join("")
            : '<tr><td colspan="9" class="empty-cell">No departments yet.</td></tr>') +
          "</tbody></table></div>",
        A.create
          ? '<button class="btn primary" style="font-size:12px" data-act="dept-add"><i class="ti ti-plus"></i> Add department</button>'
          : ""
      )
    );
  };

  function deptModal(row) {
    const staff = state.cache.depts.staff;
    mcModal({
      title: row ? "Edit " + row.name : "Add department",
      submit: row ? "Save changes" : "Add department",
      fields: [
        {
          name: "name",
          label: "Department name",
          required: true,
          value: row ? row.name : "",
          full: true,
        },
        {
          name: "head_id",
          label: "Head of department",
          type: "select",
          value: row ? row.head_id || "" : "",
          options: [{ value: "", label: "No head assigned" }].concat(
            staff.map((s) => ({
              value: s.id,
              label: s.name + (s.profession ? " — " + s.profession : ""),
            }))
          ),
        },
        {
          name: "status",
          label: "Status",
          type: "select",
          value: row ? row.status : "Active",
          options: ["Active", "Maintenance", "Inactive"].map((x) => ({
            value: x,
            label: x,
          })),
        },
        {
          name: "bed_capacity",
          label: "Planned bed capacity",
          type: "number",
          min: 0,
          value: row ? row.planned_beds : 0,
          help: "Actual beds are counted from the wards.",
        },
      ],
      onSubmit: async function (v) {
        const body = {
          name: v.name,
          head_id: v.head_id || null,
          status: v.status,
          bed_capacity: parseInt(v.bed_capacity || "0", 10),
        };
        if (row) await api.put("/settings/departments/" + row.pk, body);
        else await api.post("/settings/departments", body);
        mcToast(row ? "Department updated." : "Department added.");
        refresh();
      },
    });
  }

  PANELS.roles = async function () {
    const A = state.access,
      r = await api.get("/settings/roles"),
      canUsers = A.users.view,
      u = canUsers ? await api.get("/settings/users") : null;
    state.cache.roles = r;
    state.cache.users = u;
    const lvlCls = (l) =>
      l === "None"
        ? "pill-gray"
        : l === "Full"
          ? "pill-green"
          : l === "View"
            ? "pill-blue"
            : "pill-amber";
    const R = A.roles;
    let html =
      (!R.edit
        ? banner("You can view roles and permissions but not change them.")
        : "") +
      stats([
        ["Roles", r.roles.length],
        ["Users", u ? u.stats.total : "—"],
        ["Active", u ? u.stats.active : "—"],
        ["Waiting for approval", u ? u.stats.pending : "—"],
      ]) +
      card(
        "Roles & permissions",
        "What each role may do in every module. A change applies the next time those people open a page.",
        '<div class="tbl-wrap"><table><thead><tr><th>Role</th><th>Users</th>' +
          r.modules
            .map(
              (m) =>
                '<th title="' + esc(m) + '">' + esc(m.slice(0, 4)) + "</th>"
            )
            .join("") +
          (R.edit ? "<th>Actions</th>" : "") +
          "</tr></thead><tbody>" +
          r.roles
            .map(
              (x) =>
                '<tr><td><span class="pill ' +
                esc(x.pill) +
                '">' +
                esc(x.name) +
                '</span></td><td style="font-weight:600">' +
                x.users +
                "</td>" +
                r.modules
                  .map(
                    (m) =>
                      '<td><span class="pill ' +
                      lvlCls(x.permissions[m]) +
                      '" style="font-size:10px" title="' +
                      esc(
                        (r.level_caps[x.permissions[m]] || []).join(", ") ||
                          "no access"
                      ) +
                      '">' +
                      esc(x.permissions[m]) +
                      "</span></td>"
                  )
                  .join("") +
                (R.edit
                  ? '<td><div class="act-row">' +
                    (x.protected
                      ? '<span class="hint">Protected</span>'
                      : '<button class="btn" style="padding:4px 8px;font-size:11px" data-act="role-edit" data-id="' +
                        esc(x.pk) +
                        '"><i class="ti ti-edit"></i></button>' +
                        (R.delete && !x.users
                          ? '<button class="btn danger" style="padding:4px 8px;font-size:11px" data-act="role-del" data-id="' +
                            esc(x.pk) +
                            '"><i class="ti ti-trash"></i></button>'
                          : "")) +
                    "</div></td>"
                  : "") +
                "</tr>"
            )
            .join("") +
          "</tbody></table></div>",
        R.create
          ? '<button class="btn primary" style="font-size:12px" data-act="role-add"><i class="ti ti-plus"></i> New role</button>'
          : ""
      );
    if (u) {
      const UA = A.users;
      html += card(
        "System users",
        "Everyone with an account. Approve people who signed up, change roles, reset passwords.",
        '<div class="tbl-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Department</th><th>Last sign-in</th><th>Status</th><th>Actions</th></tr></thead><tbody>' +
          u.rows
            .map(
              (x) =>
                "<tr><td><strong>" +
                esc(x.name) +
                '</strong></td><td style="font-size:12px;color:var(--muted)">' +
                esc(x.email) +
                '</td><td style="font-size:12px">' +
                esc(
                  x.role ||
                    (x.requested_role ? "wants: " + x.requested_role : "—")
                ) +
                '</td><td style="font-size:12px;color:var(--muted)">' +
                esc(x.department || "—") +
                "</td>" +
                '<td style="font-size:11px;color:var(--muted)">' +
                esc(x.last_login || "—") +
                '</td><td><span class="pill ' +
                (x.status === "Active"
                  ? "pill-green"
                  : x.status === "Pending"
                    ? "pill-amber"
                    : "pill-gray") +
                '">' +
                esc(x.status) +
                "</span></td>" +
                '<td><div class="act-row">' +
                (x.status === "Pending" && UA.edit
                  ? '<button class="btn success" style="padding:4px 8px;font-size:11px" data-act="user-approve" data-id="' +
                    esc(x.pk) +
                    '"><i class="ti ti-check"></i> Approve</button>'
                  : "") +
                (UA.edit
                  ? '<button class="btn" style="padding:4px 8px;font-size:11px" title="Edit" data-act="user-edit" data-id="' +
                    esc(x.pk) +
                    '"><i class="ti ti-edit"></i></button><button class="btn" style="padding:4px 8px;font-size:11px" title="Reset password" data-act="user-pw" data-id="' +
                    esc(x.pk) +
                    '"><i class="ti ti-key"></i></button>'
                  : "") +
                (UA.delete
                  ? '<button class="btn danger" style="padding:4px 8px;font-size:11px" title="Delete" data-act="user-del" data-id="' +
                    esc(x.pk) +
                    '"><i class="ti ti-trash"></i></button>'
                  : "") +
                "</div></td></tr>"
            )
            .join("") +
          "</tbody></table></div>",
        UA.create
          ? '<button class="btn primary" style="font-size:12px" data-act="user-add"><i class="ti ti-plus"></i> Add user</button>'
          : ""
      );
    }
    return html;
  };

  function roleModal(role) {
    const r = state.cache.roles,
      lv = r.levels.map((l) => ({ value: l, label: l }));
    const perm = role ? role.permissions : {};
    mcModal({
      title: role ? "Permissions — " + role.name : "New role",
      wide: true,
      submit: role ? "Save permissions" : "Create role",
      subtitle:
        'Pick what this role may do in each module. "None" hides the module completely.',
      fields: (role
        ? []
        : [
            {
              name: "__name",
              label: "Role name",
              required: true,
              value: "",
              full: true,
            },
          ]
      )
        .concat([
          {
            name: "__pill",
            label: "Colour tag",
            type: "select",
            value: role ? role.pill : "pill-gray",
            options: [
              ["pill-gray", "Grey"],
              ["pill-blue", "Blue"],
              ["pill-green", "Green"],
              ["pill-amber", "Amber"],
              ["pill-red", "Red"],
              ["pill-teal", "Teal"],
            ].map((x) => ({ value: x[0], label: x[1] })),
            full: true,
          },
        ])
        .concat(
          r.modules.map((m) => ({
            name: m,
            label: m.charAt(0).toUpperCase() + m.slice(1),
            type: "select",
            value: perm[m] || "None",
            options: lv,
          }))
        ),
      onSubmit: async function (v) {
        const permissions = {};
        r.modules.forEach((m) => {
          permissions[m] = v[m];
        });
        if (role)
          await api.put("/settings/roles/" + role.pk, {
            permissions: permissions,
            pill_class: v.__pill,
          });
        else
          await api.post("/settings/roles", {
            name: v.__name,
            pill_class: v.__pill,
            permissions: permissions,
          });
        mcToast(role ? "Permissions updated." : "Role created.");
        refresh();
      },
    });
  }

  function userModal(user, mode) {
    const roles = state.cache.roles.roles,
      depts = (state.cache.depts && state.cache.depts.rows) || [];
    const opt = (arr, label) => [{ value: "", label: label }].concat(arr);
    const go = (deptRows) =>
      mcModal({
        title:
          mode === "approve"
            ? "Approve " + user.name
            : user
              ? "Edit " + user.name
              : "Add user",
        submit:
          mode === "approve"
            ? "Approve & activate"
            : user
              ? "Save changes"
              : "Create user",
        subtitle:
          mode === "approve"
            ? user.requested_role
              ? "They asked for: " + user.requested_role
              : ""
            : "",
        fields: (mode === "approve"
          ? []
          : [
              {
                name: "name",
                label: "Full name",
                required: true,
                value: user ? user.name : "",
              },
              {
                name: "email",
                label: "Email",
                type: "email",
                required: true,
                value: user ? user.email : "",
              },
              {
                name: "phone",
                label: "Phone",
                value: user ? user.phone || "" : "",
              },
            ]
        )
          .concat([
            {
              name: "role_id",
              label: "Role",
              type: "select",
              value: user ? user.role_id || "" : "",
              options: opt(
                roles.map((x) => ({ value: x.pk, label: x.name })),
                "Choose a role"
              ),
            },
            {
              name: "department_id",
              label: "Department",
              type: "select",
              value: user ? user.department_id || "" : "",
              options: opt(
                deptRows.map((x) => ({ value: x.pk, label: x.name })),
                "No department"
              ),
            },
          ])
          .concat(
            mode === "approve"
              ? []
              : user
                ? [
                    {
                      name: "status",
                      label: "Status",
                      type: "select",
                      value: user.status,
                      options: ["Active", "Inactive", "Pending"].map((x) => ({
                        value: x,
                        label: x,
                      })),
                    },
                  ]
                : [
                    {
                      name: "password",
                      label: "Password (optional)",
                      type: "password",
                      help: "Leave empty to generate a temporary one.",
                    },
                  ]
          ),
        onSubmit: async function (v) {
          const body = Object.assign({}, v);
          Object.keys(body).forEach((k) => {
            if (body[k] === "") body[k] = null;
          });
          if (mode === "approve") {
            await api.post("/settings/users/" + user.pk + "/approve", {
              role_id: body.role_id,
              department_id: body.department_id,
            });
            mcToast("Account approved.");
          } else if (user) {
            await api.put("/settings/users/" + user.pk, body);
            mcToast("User updated.");
          } else {
            const r = await api.post("/settings/users", body);
            mcToast("User created.");
            if (r.temporary_password)
              mcModal({
                title: "Temporary password",
                cancel: "Close",
                fields: [],
                intro:
                  "<p>Give this to " +
                  esc(r.user.name) +
                  '. It is shown only once.</p><div class="pw-box">' +
                  esc(r.temporary_password) +
                  "</div>",
              });
          }
          refresh();
        },
      });
    if (depts.length) go(depts);
    else
      api
        .get("/settings/departments")
        .then((r) => {
          state.cache.depts = r;
          go(r.rows);
        })
        .catch(() => go([]));
  }

  /* ================================================================ SYSTEM (administrators) */
  PANELS.integrations = async function () {
    const r = await api.get("/settings/integrations");
    return (
      card(
        "Connected services",
        "What this system is really connected to right now.",
        r.live
          .map(
            (x) =>
              '<div class="int-card"><div class="int-icon" style="background:var(--accent-lt)"><i class="ti ti-' +
              x.icon +
              '" style="color:var(--accent)"></i></div><div class="int-info"><h4>' +
              esc(x.name) +
              "</h4><p>" +
              esc(x.detail) +
              "</p></div>" +
              '<div class="int-action"><span class="pill ' +
              (x.connected ? "pill-green" : "pill-amber") +
              '">' +
              (x.connected ? "Connected" : "Not set up") +
              "</span>" +
              (x.test && x.connected
                ? '<button class="btn" style="font-size:11px;padding:5px 10px" data-act="email-test">Send test email</button>'
                : "") +
              "</div></div>"
          )
          .join("")
      ) +
      card(
        "Planned integrations",
        "Not available yet. They will appear here, with their settings, when they are built.",
        r.planned
          .map(
            (x) =>
              '<div class="int-card"><div class="int-icon" style="background:var(--card)"><i class="ti ti-' +
              x.icon +
              '" style="color:var(--muted)"></i></div><div class="int-info"><h4>' +
              esc(x.name) +
              "</h4><p>" +
              esc(x.detail) +
              '</p></div><div class="int-action"><span class="pill pill-gray">Planned</span></div></div>'
          )
          .join("")
      ) +
      card(
        "System information",
        "",
        '<div class="info-grid">' +
          Object.keys(r.system)
            .map(
              (k) =>
                '<span class="k">' +
                esc(k) +
                "</span><span>" +
                esc(r.system[k]) +
                "</span>"
            )
            .join("") +
          "</div>"
      )
    );
  };

  PANELS.backup = async function () {
    const r = await api.get("/settings/backup");
    return (
      stats([
        ["Total records", r.total_records.toLocaleString()],
        ["Database size", r.size ? bytes(r.size.data) : "—"],
        ["Stored on disk", r.size ? bytes(r.size.storage) : "—"],
        ["Collections", r.size ? r.size.collections : "—"],
      ]) +
      card(
        "Download a backup",
        "A complete copy of the hospital's records as one JSON file (no passwords, personal preferences or pictures).",
        '<p class="hint" style="margin-bottom:12px">Database: <strong>' +
          esc(r.database || "—") +
          "</strong>. Your database host (for example MongoDB Atlas) also keeps its own automatic backups — check them in its dashboard. Keep downloaded backups somewhere safe: they contain patient records.</p>" +
          '<button class="btn primary" data-act="backup-download"><i class="ti ti-database-export"></i> Download full backup</button>'
      ) +
      card(
        "Records in the system",
        "Counted live.",
        '<div class="tbl-wrap"><table><thead><tr><th>Records</th><th style="text-align:right">Count</th></tr></thead><tbody>' +
          r.counts
            .map(
              (c) =>
                "<tr><td>" +
                esc(c.label) +
                '</td><td style="text-align:right;font-family:var(--mono)">' +
                c.count.toLocaleString() +
                "</td></tr>"
            )
            .join("") +
          "</tbody></table></div>"
      ) +
      card(
        "Recent backups downloaded",
        "",
        r.recent.length
          ? r.recent
              .map(
                (x) =>
                  '<div class="backup-item"><i class="ti ti-database" style="font-size:18px;color:var(--green)"></i><div class="backup-info"><h4>' +
                  esc(x.when) +
                  "</h4><p>Downloaded by " +
                  esc(x.who || "—") +
                  "</p></div></div>"
              )
              .join("")
          : '<p class="hint">No backup has been downloaded yet.</p>'
      )
    );
  };

  PANELS.audit = async function () {
    return '<div id="auditHost"></div>';
  };
  AFTER.audit = function () {
    loadAudit();
  };
  async function loadAudit() {
    const f = state.audit,
      q = {
        page: f.page,
        per_page: f.per,
        q: f.q || "",
        level: f.level || "",
        from: f.from || "",
        to: f.to || "",
      };
    const r = await api.get("/settings/audit", q);
    const col = {
      green: "var(--green)",
      red: "var(--red)",
      amber: "var(--amber)",
      accent: "var(--accent)",
      muted: "var(--muted)",
    };
    $("auditHost").innerHTML =
      stats([
        ["Events today", r.stats.today],
        ["Sign-ins today", r.stats.sign_ins],
        ["Warnings today", r.stats.warnings],
        ["All time", r.stats.total.toLocaleString()],
      ]) +
      card(
        "Audit log",
        "Every important action, who did it and when.",
        '<div class="audit-filters"><input type="text" id="auQ" placeholder="Search actions or people…" value="' +
          esc(f.q || "") +
          '" /><select id="auLevel"><option value="">All types</option>' +
          [
            ["green", "Success"],
            ["accent", "Info"],
            ["amber", "Warning"],
            ["red", "Critical"],
          ]
            .map(
              (x) =>
                '<option value="' +
                x[0] +
                '"' +
                (f.level === x[0] ? " selected" : "") +
                ">" +
                x[1] +
                "</option>"
            )
            .join("") +
          "</select>" +
          '<input type="date" id="auFrom" value="' +
          esc(f.from || "") +
          '" /><input type="date" id="auTo" value="' +
          esc(f.to || "") +
          '" /><button class="btn" id="auApply">Apply</button></div>' +
          (r.rows.length
            ? r.rows
                .map(
                  (e) =>
                    '<div class="log-item"><div class="log-dot" style="background:' +
                    (col[e.level] || "var(--muted)") +
                    '"></div><div class="log-time">' +
                    esc(e.time) +
                    '</div><div><div class="log-text">' +
                    esc(e.text) +
                    '</div><div class="log-user">' +
                    esc(e.user || "—") +
                    "</div></div></div>"
                )
                .join("")
            : '<p class="hint">No events match.</p>') +
          '<div class="pager" style="margin-top:12px"><span class="pager-info">' +
          r.total +
          " event" +
          (r.total === 1 ? "" : "s") +
          " · page " +
          r.page +
          " of " +
          r.pages +
          '</span><div class="pager-btns"><button class="btn pg" data-aupg="' +
          (r.page - 1) +
          '"' +
          (r.page <= 1 ? " disabled" : "") +
          '><i class="ti ti-chevron-left"></i></button><button class="btn pg" data-aupg="' +
          (r.page + 1) +
          '"' +
          (r.page >= r.pages ? " disabled" : "") +
          '><i class="ti ti-chevron-right"></i></button></div></div>',
        '<button class="btn" style="font-size:12px" data-act="audit-export"><i class="ti ti-download"></i> Export log (CSV)</button>'
      );
    $("auApply").onclick = function () {
      state.audit = {
        page: 1,
        per: f.per,
        q: $("auQ").value.trim(),
        level: $("auLevel").value,
        from: $("auFrom").value,
        to: $("auTo").value,
      };
      mcRun(null, loadAudit);
    };
    $("auQ").onkeydown = function (e) {
      if (e.key === "Enter") $("auApply").click();
    };
  }

  PANELS.advanced = async function () {
    const r = await api.get("/settings"),
      S = r.settings,
      on = (k, d) => (S["system." + k] === undefined ? d : !!S["system." + k]);
    const row = (key, title, desc, checked) =>
      '<div class="toggle-row"><div class="toggle-info"><h4>' +
      esc(title) +
      "</h4><p>" +
      esc(desc) +
      '</p></div><label class="toggle"><input type="checkbox" data-sys="' +
      key +
      '"' +
      (checked ? " checked" : "") +
      '><span class="toggle-slider"></span></label></div>';
    return (
      card(
        "System switches",
        "Apply to everyone. Changes save as you click.",
        row(
          "maintenance",
          "Maintenance mode",
          "Everyone except administrators is stopped with a message while you work on the system.",
          on("maintenance", false)
        ) +
          row(
            "allow_registration",
            "Allow people to sign up",
            "Shows the sign-up form. New accounts still wait for an administrator to approve them.",
            on("allow_registration", false)
          ) +
          '<div class="form-row" style="margin-top:14px"><div class="fg"><label>Maintenance message</label><input id="sysMsg" value="' +
          esc(S["system.maintenance_message"] || "") +
          '" placeholder="The system is under maintenance. Please try again shortly." /></div>' +
          '<div class="fg"><label>Stay signed in for (days)</label><input id="sysDays" type="number" min="1" max="90" value="' +
          esc(S["system.token_days"] || "") +
          '" placeholder="Default" /><div class="hint">How long a sign-in lasts before the person must sign in again.</div></div></div>' +
          '<div class="action-row"><button class="btn primary" data-act="sys-save"><i class="ti ti-check"></i> Save</button></div>'
      ) +
      '<div class="danger-zone"><h4><i class="ti ti-alert-triangle" style="margin-right:6px"></i>Danger zone</h4><p>These actions are permanent and cannot be undone. You must type your password and a confirmation word. User accounts, roles, departments and the audit log are never touched.</p>' +
      [
        [
          "clear_operational",
          "Clear all patient and transaction data",
          "Deletes patients, appointments, admissions, lab and pharmacy records, invoices, payments, claims, leave, reports and notifications. Beds become free. Staff, wards, stock and the catalogues stay.",
          "warn",
          "Clear data",
        ],
        [
          "wipe_all",
          "Wipe all hospital data",
          "Everything above, plus staff, wards and beds, medicines and the lab test catalogue. Use this to start completely fresh.",
          "danger",
          "Wipe everything",
        ],
        [
          "reset_settings",
          "Reset hospital & system settings",
          "Hospital profile and the switches above go back to their defaults.",
          "danger",
          "Reset settings",
        ],
      ]
        .map(
          (x) =>
            '<div class="dz-row"><div><div style="font-size:13px;font-weight:600' +
            (x[0] === "wipe_all" ? ";color:var(--red)" : "") +
            '">' +
            x[1] +
            '</div><div style="font-size:12px;color:var(--muted)">' +
            x[2] +
            '</div></div><button class="btn ' +
            x[3] +
            '" style="font-size:11px" data-act="danger" data-action="' +
            x[0] +
            '" data-label="' +
            x[1] +
            '">' +
            x[4] +
            "</button></div>"
        )
        .join("") +
      "</div>"
    );
  };

  /* ================================================================ one click handler for everything */
  $("setContent").addEventListener("click", async function (e) {
    const t = e.target.closest(
      "[data-act],[data-theme-pick],[data-accent-pick],[data-density-pick],[data-lang-pick],[data-panel-go],[data-aupg]"
    );
    if (!t) return;
    if (t.dataset.panelGo) return showPanel(t.dataset.panelGo);
    if (t.dataset.themePick) {
      if (await savePref({ theme: t.dataset.themePick, auto_theme: false }))
        refresh();
      return;
    }
    if (t.dataset.accentPick) {
      if (await savePref({ accent: t.dataset.accentPick })) refresh();
      return;
    }
    if (t.dataset.densityPick) {
      if (await savePref({ density: t.dataset.densityPick })) refresh();
      return;
    }
    if (t.dataset.langPick) {
      if (await savePref({ language: t.dataset.langPick })) {
        mcRefreshUser();
        refresh();
      }
      return;
    }
    if (t.dataset.aupg) {
      state.audit.page = parseInt(t.dataset.aupg, 10);
      return mcRun(null, loadAudit);
    }

    const act = t.dataset.act,
      id = t.dataset.id;
    const find = (list, key) =>
      (list || []).find((x) => String(x.pk) === String(id));
    switch (act) {
      case "av-pick":
        return $("avFile").click();
      case "av-remove":
        return mcRun(null, async function () {
          state.me = await api.del("/account/avatar");
          mcToast("Picture removed.");
          mcRefreshUser();
          refresh();
        });
      case "logo-pick":
        return $("logoFile").click();
      case "logo-remove":
        return mcRun(null, async function () {
          await api.del("/settings/hospital/logo");
          mcToast("Logo removed.");
          mcRefreshUser();
          refresh();
        });
      case "sess-revoke":
        return mcRun(null, async function () {
          await api.del("/account/sessions/" + id);
          mcToast("Signed out.");
          refresh();
        });
      case "sess-all":
        if (
          await mcConfirm("Sign out every other device?", {
            title: "Sign out other devices",
            confirm: "Sign out",
          })
        )
          return mcRun(null, async function () {
            await api.del("/auth/sessions");
            mcToast("Other devices signed out.");
            refresh();
          });
        return;
      case "notif-test":
        return mcRun(t, async function () {
          const r = await api.post("/account/test-notification");
          mcToast(
            r.emailed
              ? "Test sent — check the bell and your email."
              : "Test sent — check the bell."
          );
          if (r.email_note) mcToast(r.email_note, "warn");
          mcPollNotifications(true);
          setTimeout(refresh, 1500);
        });
      case "notif-readall":
        return mcRun(null, async function () {
          await api.post("/notifications/read", { all: true });
          mcPollNotifications(true);
          refresh();
        });
      case "notif-clear":
        return mcRun(null, async function () {
          await api.del("/notifications");
          mcPollNotifications(true);
          refresh();
        });
      case "dept-add":
        return deptModal(null);
      case "dept-edit":
        return deptModal(find(state.cache.depts.rows));
      case "dept-del": {
        const d = find(state.cache.depts.rows);
        if (
          d &&
          (await mcConfirm('Delete the department "' + d.name + '"?', {
            title: "Delete department",
            confirm: "Delete",
          }))
        )
          return mcRun(null, async function () {
            await api.del("/settings/departments/" + d.pk);
            mcToast("Department deleted.");
            refresh();
          });
        return;
      }
      case "role-add":
        return roleModal(null);
      case "role-edit":
        return roleModal(find(state.cache.roles.roles));
      case "role-del": {
        const r = find(state.cache.roles.roles);
        if (
          r &&
          (await mcConfirm('Delete the role "' + r.name + '"?', {
            title: "Delete role",
            confirm: "Delete",
          }))
        )
          return mcRun(null, async function () {
            await api.del("/settings/roles/" + r.pk);
            mcToast("Role deleted.");
            refresh();
          });
        return;
      }
      case "user-add":
        return userModal(null);
      case "user-edit":
        return userModal(find(state.cache.users.rows));
      case "user-approve":
        return userModal(find(state.cache.users.rows), "approve");
      case "user-pw": {
        const u = find(state.cache.users.rows);
        if (
          u &&
          (await mcConfirm(
            "Reset the password for " +
              u.name +
              "? They are signed out everywhere.",
            { title: "Reset password", confirm: "Reset", danger: false }
          ))
        )
          return mcRun(null, async function () {
            const r = await api.post(
              "/settings/users/" + u.pk + "/reset-password"
            );
            mcModal({
              title: "Temporary password",
              cancel: "Close",
              fields: [],
              intro:
                "<p>Give this to " +
                esc(u.name) +
                '. It is shown only once.</p><div class="pw-box">' +
                esc(r.temporary_password) +
                "</div>",
            });
          });
        return;
      }
      case "user-del": {
        const u = find(state.cache.users.rows);
        if (
          u &&
          (await mcConfirm(
            "Delete the account of " + u.name + "? This cannot be undone.",
            { title: "Delete user", confirm: "Delete user" }
          ))
        )
          return mcRun(null, async function () {
            await api.del("/settings/users/" + u.pk);
            mcToast("User deleted.");
            refresh();
          });
        return;
      }
      case "email-test":
        return mcRun(t, async function () {
          const r = await api.post("/settings/integrations/test-email");
          mcToast("Test email sent to " + r.sent_to + ".");
        });
      case "backup-download":
        return mcRun(t, async function () {
          const res = await fetch(MC_CONFIG.API_URL + "/settings/export", {
            headers: {
              Authorization: "Bearer " + api.token(),
              Accept: "application/json",
            },
          });
          if (!res.ok)
            throw new Error(
              "The backup could not be created (error " + res.status + ")."
            );
          const blob = await res.blob(),
            a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download =
            "medicore-backup-" +
            new Date().toISOString().slice(0, 10) +
            ".json";
          document.body.appendChild(a);
          a.click();
          setTimeout(function () {
            URL.revokeObjectURL(a.href);
            a.remove();
          }, 800);
          mcToast("Backup downloaded.");
        });
      case "audit-export":
        return mcRun(t, async function () {
          const f = state.audit,
            r = await api.get("/settings/audit", {
              per_page: 1000,
              q: f.q || "",
              level: f.level || "",
              from: f.from || "",
              to: f.to || "",
            });
          download(
            "audit-log-" + new Date().toISOString().slice(0, 10) + ".csv",
            "text/csv",
            csv(
              [["When", "Person", "Action", "Type"]].concat(
                r.rows.map((x) => [x.time, x.user, x.text, x.level])
              )
            )
          );
        });
      case "sys-save":
        return mcRun(t, async function () {
          const days = parseInt($("sysDays").value, 10);
          await api.put("/settings", {
            system: Object.assign(
              { maintenance_message: $("sysMsg").value.trim() || null },
              days ? { token_days: days } : {}
            ),
          });
          mcToast("Saved.");
        });
      case "danger":
        return dangerModal(t.dataset.action, t.dataset.label);
    }
  });

  function dangerModal(action, label) {
    const phrase = action === "reset_settings" ? "RESET" : "DELETE";
    mcModal({
      title: label,
      danger: true,
      submit: "I understand — do it",
      subtitle: "This cannot be undone.",
      intro:
        "<p>To continue, enter your password and type <strong>" +
        phrase +
        "</strong>.</p>",
      fields: [
        {
          name: "password",
          label: "Your password",
          type: "password",
          required: true,
          full: true,
        },
        {
          name: "confirm",
          label: "Type " + phrase,
          required: true,
          full: true,
        },
      ],
      onSubmit: async function (v) {
        const r = await api.post("/settings/danger", {
          action: action,
          password: v.password,
          confirm: v.confirm,
        });
        mcToast(r.message + (r.cleared ? " (" + r.cleared + " records)" : ""));
        refresh();
      },
    });
  }

  /* ================================================================ instant-save controls */
  $("setContent").addEventListener("change", async function (e) {
    const el = e.target;
    if (el.dataset.sys) {
      await mcRun(null, async function () {
        await api.put("/settings", {
          system:
            nest(el.dataset.sys, el.checked).constructor === Object
              ? { [el.dataset.sys]: el.checked }
              : {},
        });
        mcToast(
          el.dataset.sys === "maintenance"
            ? el.checked
              ? "Maintenance mode is ON."
              : "Maintenance mode is off."
            : "Saved."
        );
      });
      return;
    }
    const key = el.dataset.pref;
    if (!key) return;
    let val = el.type === "checkbox" ? el.checked : el.value;
    if (el.dataset.int) val = parseInt(val, 10);
    if (key === "channels.desktop" && val) {
      if (!("Notification" in window)) {
        el.checked = false;
        return mcToast("This browser cannot show desktop alerts.", "warn");
      }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        el.checked = false;
        return mcToast(
          "Desktop alerts were blocked. Allow them in your browser settings first.",
          "warn"
        );
      }
    }
    if (await savePref(nest(key, val))) {
      if (key === "auto_theme" || key === "theme") refresh();
      if (
        ["timezone", "date_format", "time_format", "number_format"].indexOf(
          key
        ) !== -1
      )
        updateLangPreview();
    }
  });

  window.resetMyPreferences = function (btn) {
    mcConfirm(
      "Put your theme, display, language and notification choices back to the defaults?",
      { title: "Reset my preferences", confirm: "Reset", danger: false }
    ).then(function (ok) {
      if (ok)
        mcRun(btn, async function () {
          const r = await api.del("/account/preferences");
          state.prefs = r.prefs;
          mcApplyPrefs(r.prefs);
          mcToast("Your preferences were reset.");
          mcRefreshUser();
          refresh();
        });
    });
  };

  /* ================================================================ boot */
  async function init() {
    state.me = await api.get("/account");
    state.access = state.me.access;
    state.prefs = state.me.prefs;
    const want = (location.hash || "").replace("#", "");
    await showPanel(want || "profile");
  }
  mcRun(null, init);
})();
