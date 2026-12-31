(function () {
  "use strict";

  const ON_LOGIN = /login\.html$/.test(location.pathname);

  /* ---------- Sign-in guard (runs before the page paints) ---------- */
  if (!ON_LOGIN && window.api && !api.token()) api.goToLogin();

  /* ---------- Navigation (single source of truth for the sidebar) ---------- */
  const MC_NAV = [
    { group: "Overview" },
    {
      id: "dashboard",
      label: "Dashboard",
      icon: "layout-dashboard",
      href: "dashboard.html",
    },
    { group: "Clinical" },
    { id: "patients", label: "Patients", icon: "users", href: "patients.html" },
    {
      id: "appointments",
      label: "Appointments",
      icon: "calendar",
      href: "appointments.html",
    },
    {
      id: "doctors",
      label: "Doctors & Staff",
      icon: "stethoscope",
      href: "doctors.html",
    },
    { id: "wards", label: "Wards & Beds", icon: "bed", href: "wards.html" },
    {
      id: "laboratory",
      label: "Laboratory",
      icon: "microscope",
      href: "laboratory.html",
    },
    { id: "pharmacy", label: "Pharmacy", icon: "pill", href: "pharmacy.html" },
    { group: "Administration" },
    { id: "billing", label: "Billing", icon: "receipt", href: "billing.html" },
    {
      id: "reports",
      label: "Reports",
      icon: "chart-bar",
      href: "reports.html",
    },
    {
      id: "settings",
      label: "Settings",
      icon: "settings",
      href: "settings.html",
    },
  ];

  /* ---------- Languages: the menu and the notification bell are translated; page content stays English for now ---------- */
  const I18N = {
    sw: {
      Overview: "Muhtasari",
      Clinical: "Kliniki",
      Administration: "Utawala",
      Dashboard: "Dashibodi",
      Patients: "Wagonjwa",
      Appointments: "Miadi",
      "Doctors & Staff": "Madaktari na Wafanyakazi",
      "Wards & Beds": "Wodi na Vitanda",
      Laboratory: "Maabara",
      Pharmacy: "Famasia",
      Billing: "Malipo",
      Reports: "Ripoti",
      Settings: "Mipangilio",
      "Hospital Management": "Usimamizi wa Hospitali",
      "Sign out": "Toka",
      Notifications: "Arifa",
      "Mark all read": "Weka zote zimesomwa",
      "No notifications": "Hakuna arifa",
      "Notification settings": "Mipangilio ya arifa",
    },
    fr: {
      Overview: "Aperçu",
      Clinical: "Clinique",
      Administration: "Administration",
      Dashboard: "Tableau de bord",
      Patients: "Patients",
      Appointments: "Rendez-vous",
      "Doctors & Staff": "Médecins et personnel",
      "Wards & Beds": "Services et lits",
      Laboratory: "Laboratoire",
      Pharmacy: "Pharmacie",
      Billing: "Facturation",
      Reports: "Rapports",
      Settings: "Paramètres",
      "Hospital Management": "Gestion hospitalière",
      "Sign out": "Se déconnecter",
      Notifications: "Notifications",
      "Mark all read": "Tout marquer comme lu",
      "No notifications": "Aucune notification",
      "Notification settings": "Réglages des notifications",
    },
    de: {
      Overview: "Übersicht",
      Clinical: "Klinik",
      Administration: "Verwaltung",
      Dashboard: "Dashboard",
      Patients: "Patienten",
      Appointments: "Termine",
      "Doctors & Staff": "Ärzte & Personal",
      "Wards & Beds": "Stationen & Betten",
      Laboratory: "Labor",
      Pharmacy: "Apotheke",
      Billing: "Abrechnung",
      Reports: "Berichte",
      Settings: "Einstellungen",
      "Hospital Management": "Krankenhausverwaltung",
      "Sign out": "Abmelden",
      Notifications: "Benachrichtigungen",
      "Mark all read": "Alle als gelesen markieren",
      "No notifications": "Keine Benachrichtigungen",
      "Notification settings": "Benachrichtigungseinstellungen",
    },
    es: {
      Overview: "Resumen",
      Clinical: "Clínica",
      Administration: "Administración",
      Dashboard: "Panel",
      Patients: "Pacientes",
      Appointments: "Citas",
      "Doctors & Staff": "Médicos y personal",
      "Wards & Beds": "Salas y camas",
      Laboratory: "Laboratorio",
      Pharmacy: "Farmacia",
      Billing: "Facturación",
      Reports: "Informes",
      Settings: "Configuración",
      "Hospital Management": "Gestión hospitalaria",
      "Sign out": "Cerrar sesión",
      Notifications: "Notificaciones",
      "Mark all read": "Marcar todo como leído",
      "No notifications": "Sin notificaciones",
      "Notification settings": "Ajustes de notificaciones",
    },
    nl: {
      Overview: "Overzicht",
      Clinical: "Klinisch",
      Administration: "Beheer",
      Dashboard: "Dashboard",
      Patients: "Patiënten",
      Appointments: "Afspraken",
      "Doctors & Staff": "Artsen & Personeel",
      "Wards & Beds": "Afdelingen & Bedden",
      Laboratory: "Laboratorium",
      Pharmacy: "Apotheek",
      Billing: "Facturatie",
      Reports: "Rapporten",
      Settings: "Instellingen",
      "Hospital Management": "Ziekenhuisbeheer",
      "Sign out": "Uitloggen",
      Notifications: "Meldingen",
      "Mark all read": "Alles als gelezen markeren",
      "No notifications": "Geen meldingen",
      "Notification settings": "Meldingsinstellingen",
    },
    ar: {
      Overview: "نظرة عامة",
      Clinical: "سريري",
      Administration: "الإدارة",
      Dashboard: "لوحة التحكم",
      Patients: "المرضى",
      Appointments: "المواعيد",
      "Doctors & Staff": "الأطباء والموظفون",
      "Wards & Beds": "الأجنحة والأسرّة",
      Laboratory: "المختبر",
      Pharmacy: "الصيدلية",
      Billing: "الفواتير",
      Reports: "التقارير",
      Settings: "الإعدادات",
      "Hospital Management": "إدارة المستشفى",
      "Sign out": "تسجيل الخروج",
      Notifications: "الإشعارات",
      "Mark all read": "تعليم الكل كمقروء",
      "No notifications": "لا توجد إشعارات",
      "Notification settings": "إعدادات الإشعارات",
    },
  };
  function mcTr(key) {
    const l = (window.MC_PREFS && window.MC_PREFS.language) || "en";
    return (I18N[l] && I18N[l][key]) || key;
  }

  /* ---------- Accent palettes ---------- */
  const MC_ACCENTS = {
    blue: {
      name: "Ocean blue",
      accent: "#185FA5",
      dk: "#0C447C",
      lt: "#E6F1FB",
    },
    teal: { name: "Teal", accent: "#0F6E56", dk: "#085041", lt: "#E1F5EE" },
    purple: { name: "Violet", accent: "#534AB7", dk: "#3C3489", lt: "#EEEDFE" },
    rose: { name: "Rose", accent: "#993556", dk: "#72243E", lt: "#FBEAF0" },
    amber: { name: "Amber", accent: "#B7650B", dk: "#854F0B", lt: "#FAEEDA" },
    green: { name: "Forest", accent: "#3B6D11", dk: "#27500A", lt: "#EAF3DE" },
  };

  /* ---------- tiny helpers ---------- */
  const store = {
    get(k, d) {
      try {
        return localStorage.getItem(k) || d;
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, v);
      } catch (e) {
        /* private mode */
      }
    },
  };
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  function hexToRgb(hex) {
    const h = hex.replace("#", "");
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }
  function mix(hex, target, pct) {
    return (
      "#" +
      hexToRgb(hex)
        .map((c) =>
          clamp(c + (target - c) * pct)
            .toString(16)
            .padStart(2, "0")
        )
        .join("")
    );
  }

  /** Escape text before it goes into innerHTML. */
  function mcEsc(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
  /** Deep copy of API data with every string HTML-escaped (pages render rows through template strings). */
  function mcSafe(v) {
    if (typeof v === "string") return mcEsc(v);
    if (Array.isArray(v)) return v.map(mcSafe);
    if (v && typeof v === "object") {
      const o = {};
      Object.keys(v).forEach(function (k) {
        o[k] = mcSafe(v[k]);
      });
      return o;
    }
    return v;
  }
  const mcMoney = (n) =>
    "KSh " +
    Number(n || 0).toLocaleString("en-KE", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  /* ---------- Theme + accent engine ---------- */
  function paintAccent() {
    const root = document.documentElement;
    const theme = root.getAttribute("data-theme") || "light";
    const pal = MC_ACCENTS[root.getAttribute("data-accent")] || MC_ACCENTS.blue;
    let accent = pal.accent,
      dk = pal.dk,
      lt = pal.lt;
    if (theme === "dark") {
      accent = mix(pal.accent, 255, 0.35);
      dk = mix(pal.accent, 255, 0.15);
      lt = "rgba(" + hexToRgb(accent).join(",") + ",.16)";
    }
    if (theme === "high-contrast") {
      accent = mix(pal.accent, 255, 0.55);
      dk = mix(pal.accent, 255, 0.35);
      lt = "rgba(" + hexToRgb(accent).join(",") + ",.22)";
    }
    root.style.setProperty("--accent", accent);
    root.style.setProperty("--accent-dk", dk);
    root.style.setProperty("--accent-lt", lt);
    root.style.setProperty("--accent-rgb", hexToRgb(accent).join(","));
  }

  /* mcApplyTheme('dark', null)  |  mcApplyTheme(null, 'teal')  |  mcApplyTheme('light', 'rose') */
  function mcApplyTheme(theme, accent) {
    const root = document.documentElement;
    if (theme) {
      root.setAttribute("data-theme", theme);
      store.set("mc-theme", theme);
    }
    if (accent) {
      root.setAttribute("data-accent", accent);
      store.set("mc-accent", accent);
    }
    paintAccent();
    syncThemeButton();
    document.dispatchEvent(
      new CustomEvent("mc:themechange", {
        detail: { theme: theme, accent: accent },
      })
    );
  }
  document.documentElement.setAttribute(
    "data-theme",
    store.get("mc-theme", "light")
  );
  document.documentElement.setAttribute(
    "data-accent",
    store.get("mc-accent", "blue")
  );
  paintAccent();

  /* ---------- Per-account preferences ----------
     The server keeps each person's preferences; this applies them on every page.
     The last copy is cached in this browser so the page does not flash before /auth/me answers. */
  let idleTimer = null,
    lastActive = Date.now(),
    idleBound = false;
  function startIdle(minutes) {
    clearInterval(idleTimer);
    if (ON_LOGIN || !minutes) return;
    if (!idleBound) {
      idleBound = true;
      ["mousemove", "keydown", "click", "scroll", "touchstart"].forEach(
        function (ev) {
          window.addEventListener(
            ev,
            function () {
              lastActive = Date.now();
            },
            { passive: true }
          );
        }
      );
    }
    idleTimer = setInterval(function () {
      if (Date.now() - lastActive > minutes * 60000) {
        clearInterval(idleTimer);
        mcToast(
          "You were signed out after " + minutes + " minutes of inactivity.",
          "warn"
        );
        setTimeout(mcLogout, 1200);
      }
    }, 15000);
  }

  function applyPrefs(p) {
    if (!p) return;
    window.MC_PREFS = p;
    store.set("mc-prefs", JSON.stringify(p));
    const root = document.documentElement;
    let theme = p.theme || "light";
    if (p.auto_theme) {
      const h = new Date().getHours();
      theme = h >= 7 && h < 19 ? "light" : "dark";
    }
    mcApplyTheme(theme, p.accent || "blue");
    root.style.setProperty("--fs", (p.font_size || 14) + "px");
    root.dataset.density = p.density || "comfortable";
    root.dataset.motion =
      p.animations !== false && !p.reduce_motion ? "on" : "off";
    root.dataset.sticky = p.sticky_headers !== false ? "on" : "off";
    root.dataset.focus = p.focus_rings !== false ? "on" : "off";
    root.dataset.cb = p.color_blind ? "on" : "off";
    root.lang = p.language || "en";
    root.dir = p.language === "ar" ? "rtl" : "ltr";
    startIdle(p.session_timeout === undefined ? 30 : p.session_timeout);
  }
  try {
    const cached = JSON.parse(store.get("mc-prefs", "null"));
    if (cached) applyPrefs(cached);
  } catch (e) {
    /* nothing cached yet */
  }

  /* ---------- Permissions ---------- */
  function currentUser() {
    return window.api ? api.user() : null;
  }
  /** mcCan('patients','create') — true if the signed-in role holds that capability (true while unknown).
      Settings is open to everybody (their own account lives there); what each person may change inside it is decided by the server. */
  function mcCan(module, capability) {
    if (module === "settings" && (!capability || capability === "view"))
      return true;
    const u = currentUser();
    if (!u || !u.capabilities) return true;
    return (u.capabilities[module] || []).indexOf(capability || "view") !== -1;
  }

  /* ---------- Sidebar ---------- */
  function currentPage() {
    return (
      (location.pathname.split("/").pop() || "dashboard.html").replace(
        ".html",
        ""
      ) || "dashboard"
    );
  }
  function initialsOf(name) {
    return (
      String(name || "")
        .replace(/^(Dr\.|Nurse)\s*/i, "")
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase() || "?"
    );
  }

  function renderSidebar() {
    const host = document.getElementById("mc-sidebar");
    if (!host) return;
    const active = host.dataset.active || currentPage();
    const u = currentUser();
    const hosp = (u && u.hospital) || {};
    const visible = MC_NAV.filter((n) => n.group || mcCan(n.id, "view"));
    const items = visible.filter(
      (n, i) => !n.group || (visible[i + 1] && !visible[i + 1].group)
    ); // drop empty groups
    const links = items
      .map(function (n) {
        return n.group
          ? '<div class="sb-group">' + mcEsc(mcTr(n.group)) + "</div>"
          : '<a class="sb-link' +
              (n.id === active ? " on" : "") +
              '" href="' +
              n.href +
              '" title="' +
              mcEsc(mcTr(n.label)) +
              '">' +
              '<i class="ti ti-' +
              n.icon +
              '"></i><span>' +
              mcEsc(mcTr(n.label)) +
              "</span></a>";
      })
      .join("");
    const logo = hosp.logo
      ? '<img class="sb-logo img" alt="" src="' + mcEsc(hosp.logo) + '" />'
      : '<span class="sb-logo"><i class="ti ti-heartbeat"></i></span>';
    const avatar =
      u && u.avatar
        ? '<img class="sb-user-av img" alt="" src="' + mcEsc(u.avatar) + '" />'
        : '<div class="sb-user-av">' +
          mcEsc(initialsOf(u && u.name)) +
          "</div>";
    host.innerHTML =
      '<aside class="sidebar">' +
      '<a class="sb-brand" href="dashboard.html">' +
      logo +
      '<span class="sb-brand-text"><strong>' +
      mcEsc(hosp.name || "MediCore") +
      "</strong><small>" +
      mcEsc(mcTr("Hospital Management")) +
      "</small></span></a>" +
      '<nav class="sb-nav">' +
      links +
      "</nav>" +
      '<div class="sb-user">' +
      avatar +
      '<div class="sb-user-info"><strong>' +
      mcEsc((u && u.name) || "Signed in") +
      "</strong><small>" +
      mcEsc((u && u.role) || "") +
      "</small></div>" +
      '<button class="sb-logout" id="mc-logout" type="button" title="' +
      mcEsc(mcTr("Sign out")) +
      '" aria-label="' +
      mcEsc(mcTr("Sign out")) +
      '"><i class="ti ti-logout"></i></button>' +
      "</div></aside>";
    const lo = document.getElementById("mc-logout");
    if (lo) lo.addEventListener("click", mcLogout);
    // Phones: keep the current page's icon visible in the bottom bar
    const nav = host.querySelector(".sb-nav");
    const current = host.querySelector(".sb-link.on");
    if (nav && current)
      nav.scrollLeft =
        current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2;
  }

  async function mcLogout() {
    try {
      await api.post("/auth/logout");
    } catch (e) {
      /* token may already be invalid */
    }
    store.set("mc-prefs", "");
    api.clear();
    location.replace("login.html");
  }

  /** Replace the page body if the role has no access to this module. */
  function enforceModuleAccess() {
    const host = document.getElementById("mc-sidebar");
    if (!host || !currentUser()) return;
    const module = host.dataset.active || currentPage();
    if (mcCan(module, "view")) return;
    const content = document.querySelector(".content");
    if (content) {
      content.innerHTML =
        '<div class="no-access"><i class="ti ti-lock"></i><h3>Access restricted</h3>' +
        "<p>Your role (" +
        mcEsc(currentUser().role || "none") +
        ") does not have access to this module. Ask an administrator if you need it.</p>" +
        '<a class="btn primary" href="dashboard.html">Back to dashboard</a></div>';
    }
    document
      .querySelectorAll(".tabs, .alert-bar, .alert-banner, .stats, .stat-grid")
      .forEach((el) => el.remove());
    window.MC_BLOCKED = true;
  }

  async function refreshUser() {
    if (ON_LOGIN || !api.token()) return;
    try {
      const r = await api.get("/auth/me");
      api.setUser(r.user);
      applyPrefs(r.user.prefs);
      renderSidebar();
      enforceModuleAccess();
      document.dispatchEvent(new CustomEvent("mc:user", { detail: r.user }));
    } catch (e) {
      /* 401 handled in api.js; network errors are shown by the page loaders */
    }
  }

  /* ---------- Topbar controls: notification bell + theme quick-toggle ---------- */
  function syncThemeButton() {
    document.querySelectorAll("#mc-theme-toggle").forEach(function (b) {
      const light =
        document.documentElement.getAttribute("data-theme") === "light";
      b.innerHTML = '<i class="ti ti-' + (light ? "moon" : "sun") + '"></i>';
      b.title = light ? "Switch to dark mode" : "Switch to light mode";
    });
  }
  function renderTopbarControls() {
    const host = document.getElementById("mc-topbar-controls");
    if (!host) return;
    host.innerHTML =
      (ON_LOGIN
        ? ""
        : '<button class="btn icon-btn bell" id="mc-bell" type="button" aria-label="' +
          mcEsc(mcTr("Notifications")) +
          '" title="' +
          mcEsc(mcTr("Notifications")) +
          '"><i class="ti ti-bell"></i><span class="bell-badge" hidden>0</span></button>') +
      '<button class="btn icon-btn" id="mc-theme-toggle" type="button" aria-label="Toggle theme"></button>';
    document
      .getElementById("mc-theme-toggle")
      .addEventListener("click", function () {
        const next =
          document.documentElement.getAttribute("data-theme") === "light"
            ? "dark"
            : "light";
        mcApplyTheme(next, null);
        if (window.MC_PREFS && api.token())
          api
            .put("/account/preferences", {
              prefs: { theme: next, auto_theme: false },
            })
            .then(function (r) {
              if (r && r.prefs) window.MC_PREFS = r.prefs;
            })
            .catch(function () {});
      });
    const bell = document.getElementById("mc-bell");
    if (bell)
      bell.addEventListener("click", function (e) {
        e.stopPropagation();
        toggleBellPanel();
      });
    syncThemeButton();
    renderBell();
  }

  /* ---------- Notifications: bell, panel, pop-ups, desktop alerts ---------- */
  const nState = { items: [], unread: 0 };
  function panelEl() {
    let p = document.getElementById("mc-notif");
    if (p) return p;
    p = document.createElement("div");
    p.id = "mc-notif";
    p.hidden = true;
    p.innerHTML =
      '<div class="nf-hd"><strong id="nf-title"></strong><button type="button" class="nf-link" id="nf-readall"></button></div>' +
      '<div class="nf-list" id="nf-list"></div><a class="nf-foot" id="nf-foot" href="settings.html#notifications"></a>';
    document.body.appendChild(p);
    p.addEventListener("click", function (e) {
      e.stopPropagation();
      const it = e.target.closest(".nf-item");
      if (it) openNotification(it.dataset.id, it.dataset.link);
    });
    document
      .getElementById("nf-readall")
      .addEventListener("click", async function () {
        try {
          const r = await api.post("/notifications/read", { all: true });
          nState.items.forEach((n) => (n.read = true));
          nState.unread = r.unread;
          renderBell();
        } catch (e) {
          /* ignore */
        }
      });
    document.addEventListener("click", function () {
      p.hidden = true;
    });
    return p;
  }
  function renderBell() {
    const b = document.querySelector("#mc-bell .bell-badge");
    if (b) {
      b.hidden = !nState.unread;
      b.textContent = nState.unread > 99 ? "99+" : nState.unread;
    }
    const p = document.getElementById("mc-notif");
    if (!p) return;
    document.getElementById("nf-title").textContent = mcTr("Notifications");
    document.getElementById("nf-readall").textContent = mcTr("Mark all read");
    document.getElementById("nf-foot").textContent = mcTr(
      "Notification settings"
    );
    const icon = { err: "alert-circle", warn: "alert-triangle", info: "bell" };
    document.getElementById("nf-list").innerHTML = nState.items.length
      ? nState.items
          .map(
            (n) =>
              '<div class="nf-item ' +
              (n.read ? "" : "unread ") +
              mcEsc(n.level || "info") +
              '" data-id="' +
              mcEsc(n.pk) +
              '" data-link="' +
              mcEsc(n.link || "") +
              '"><i class="ti ti-' +
              (icon[n.level] || "bell") +
              '"></i>' +
              "<div><strong>" +
              mcEsc(n.title) +
              "</strong>" +
              (n.body ? "<span>" + mcEsc(n.body) + "</span>" : "") +
              "<small>" +
              mcEsc(n.ago || "") +
              "</small></div></div>"
          )
          .join("")
      : '<div class="nf-empty">' + mcEsc(mcTr("No notifications")) + "</div>";
  }
  function toggleBellPanel() {
    const p = panelEl();
    const open = p.hidden;
    p.hidden = !open;
    if (open) {
      renderBell();
      pollNotifications(true);
    }
  }
  async function openNotification(id, link) {
    const n = nState.items.find((x) => x.pk === id);
    if (n && !n.read) {
      n.read = true;
      nState.unread = Math.max(0, nState.unread - 1);
      renderBell();
      try {
        await api.post("/notifications/read", { ids: [id] });
      } catch (e) {
        /* ignore */
      }
    }
    if (link) location.href = link;
  }
  /** A clean pop-up card. Click it to open the related page. */
  function mcPopup(n) {
    let box = document.getElementById("mc-toasts");
    if (!box) {
      box = document.createElement("div");
      box.id = "mc-toasts";
      document.body.appendChild(box);
    }
    const icon =
      { err: "alert-circle", warn: "alert-triangle" }[n.level] || "bell";
    const el = document.createElement("div");
    el.className = "mc-toast rich " + (n.level || "info");
    el.innerHTML =
      '<i class="ti ti-' +
      icon +
      '"></i><div class="mt-body"><strong>' +
      mcEsc(n.title) +
      "</strong>" +
      (n.body ? "<span>" + mcEsc(n.body) + "</span>" : "") +
      '</div><button type="button" class="mt-x" aria-label="Dismiss">×</button>';
    const hide = function () {
      el.classList.add("out");
      setTimeout(function () {
        el.remove();
      }, 250);
    };
    el.addEventListener("click", function (e) {
      if (e.target.closest(".mt-x")) return hide();
      hide();
      if (n.pk) openNotification(n.pk, n.link);
    });
    box.appendChild(el);
    setTimeout(hide, 9000);
  }
  async function pollNotifications(force) {
    if (ON_LOGIN || !window.api || !api.token()) return;
    if (document.hidden && !force) return;
    try {
      const r = await api.get("/notifications");
      nState.items = r.items;
      nState.unread = r.unread;
      renderBell();
      const u = currentUser() || {},
        ch = (window.MC_PREFS && window.MC_PREFS.channels) || {},
        key = "mc-nseen:" + (u.id || u.email || "me");
      const seen = store.get(key, "");
      if (!seen) {
        // first visit in this browser: show the backlog in the bell only
        store.set(
          key,
          r.items.length ? r.items[0].created : new Date().toISOString()
        );
        return;
      }
      const fresh = r.items
        .filter((n) => !n.read && n.created > seen)
        .reverse();
      if (!fresh.length) return;
      store.set(
        key,
        fresh[fresh.length - 1].created > seen
          ? fresh[fresh.length - 1].created
          : seen
      );
      if (ch.in_app !== false) fresh.slice(-3).forEach(mcPopup);
      if (
        ch.desktop &&
        "Notification" in window &&
        Notification.permission === "granted" &&
        document.hidden
      ) {
        fresh.slice(-3).forEach(function (n) {
          try {
            new Notification(n.title, { body: n.body || "" });
          } catch (e) {
            /* ignore */
          }
        });
      }
    } catch (e) {
      /* offline or signed out: the bell just keeps its last state */
    }
  }

  /* ---------- Toasts ---------- */
  function mcToast(message, type) {
    let box = document.getElementById("mc-toasts");
    if (!box) {
      box = document.createElement("div");
      box.id = "mc-toasts";
      document.body.appendChild(box);
    }
    const icon =
      { ok: "circle-check", err: "alert-circle", warn: "alert-triangle" }[
        type || "ok"
      ] || "info-circle";
    const el = document.createElement("div");
    el.className = "mc-toast " + (type || "ok");
    el.innerHTML =
      '<i class="ti ti-' + icon + '"></i><span>' + mcEsc(message) + "</span>";
    box.appendChild(el);
    setTimeout(
      function () {
        el.classList.add("out");
        setTimeout(function () {
          el.remove();
        }, 250);
      },
      type === "err" ? 6000 : 3200
    );
  }

  /* ---------- Errors / busy buttons ---------- */
  function firstError(e) {
    if (e && e.errors) {
      const k = Object.keys(e.errors)[0];
      if (k && e.errors[k] && e.errors[k][0]) return e.errors[k][0];
    }
    return e && e.message ? e.message : "Something went wrong.";
  }
  /** mcRun(button, async () => {...}) — disables the button while running and reports errors as toasts. */
  async function mcRun(btn, fn) {
    if (btn && btn.dataset) {
      if (btn.dataset.busy) return undefined;
      btn.dataset.busy = "1";
      btn.disabled = true;
      btn.classList.add("is-busy");
    }
    try {
      return await fn();
    } catch (e) {
      if (e && e.name === "ApiError") {
        if (e.status !== 401) mcToast(firstError(e), "err");
      } else {
        console.error(e);
        mcToast("Something went wrong: " + (e && e.message), "err");
      }
      return undefined;
    } finally {
      if (btn && btn.dataset) {
        delete btn.dataset.busy;
        btn.disabled = false;
        btn.classList.remove("is-busy");
      }
    }
  }

  /* ---------- Form helpers (controls carry a name= attribute) ---------- */
  const $root = (r) => (typeof r === "string" ? document.querySelector(r) : r);
  const mcForm = {
    collect(root) {
      const out = {};
      $root(root)
        .querySelectorAll("[name]")
        .forEach(function (el) {
          if (el.type === "checkbox") {
            out[el.name] = el.checked;
            return;
          }
          if (el.type === "radio" && !el.checked) return;
          const v = (el.value || "").trim();
          if (v !== "") out[el.name] = v;
        });
      return out;
    },
    clearErrors(root) {
      root = $root(root);
      root.querySelectorAll(".fg-error").forEach((n) => n.remove());
      root
        .querySelectorAll(".has-error")
        .forEach((n) => n.classList.remove("has-error"));
    },
    showErrors(root, errors) {
      root = $root(root);
      mcForm.clearErrors(root);
      Object.keys(errors || {}).forEach(function (field) {
        const el = root.querySelector('[name="' + field + '"]');
        if (!el) return;
        const fg = el.closest(".fg") || el.parentElement;
        fg.classList.add("has-error");
        const m = document.createElement("div");
        m.className = "fg-error";
        m.textContent = errors[field][0];
        fg.appendChild(m);
      });
    },
    reset(root) {
      root = $root(root);
      mcForm.clearErrors(root);
      root.querySelectorAll("[name]").forEach(function (el) {
        if (el.type === "checkbox" || el.type === "radio") el.checked = false;
        else if (el.tagName === "SELECT") el.selectedIndex = 0;
        else el.value = "";
      });
    },
  };

  /** fillSelect(select, items, { value:'id', label: item => text, placeholder:'Select…' }) */
  function fillSelect(sel, items, o) {
    sel = $root(sel);
    if (!sel) return;
    o = o || {};
    const keep = sel.value;
    const val =
      typeof o.value === "function" ? o.value : (it) => it[o.value || "id"];
    const lab =
      typeof o.label === "function" ? o.label : (it) => it[o.label || "name"];
    sel.innerHTML =
      (o.placeholder !== undefined
        ? '<option value="">' + mcEsc(o.placeholder) + "</option>"
        : "") +
      items
        .map(
          (it) =>
            '<option value="' +
            mcEsc(val(it)) +
            '">' +
            mcEsc(lab(it)) +
            "</option>"
        )
        .join("");
    if (
      keep &&
      Array.prototype.some.call(sel.options, (op) => op.value === keep)
    )
      sel.value = keep;
  }

  /* ---------- Modal builder ---------- */
  /**
   * mcModal({ title, subtitle, submit:'Save', danger:false, wide:false, intro:'html',
   *           fields:[{name,label,type,value,options:[{value,label}],placeholder,rows,required,full,help}],
   *           onSubmit: async (values) => {…} })     — throw an ApiError from onSubmit to show errors inline.
   */
  function mcModal(o) {
    const bg = document.createElement("div");
    bg.className = "mc-modal-bg";
    const fields = (o.fields || [])
      .map(function (f) {
        const id = "mf-" + f.name,
          type = f.type || "text";
        let ctl;
        if (type === "select") {
          ctl =
            '<select id="' +
            id +
            '" name="' +
            f.name +
            '">' +
            (f.options || [])
              .map(
                (op) =>
                  '<option value="' +
                  mcEsc(op.value) +
                  '"' +
                  (String(op.value) === String(f.value) ? " selected" : "") +
                  ">" +
                  mcEsc(op.label) +
                  "</option>"
              )
              .join("") +
            "</select>";
        } else if (type === "textarea") {
          ctl =
            '<textarea id="' +
            id +
            '" name="' +
            f.name +
            '" rows="' +
            (f.rows || 3) +
            '" placeholder="' +
            mcEsc(f.placeholder || "") +
            '">' +
            mcEsc(f.value || "") +
            "</textarea>";
        } else if (type === "checkbox") {
          return (
            '<div class="fg' +
            (f.full ? " full" : "") +
            '"><label class="mc-check"><input type="checkbox" id="' +
            id +
            '" name="' +
            f.name +
            '"' +
            (f.value ? " checked" : "") +
            "> " +
            mcEsc(f.label) +
            "</label></div>"
          );
        } else {
          ctl =
            '<input id="' +
            id +
            '" name="' +
            f.name +
            '" type="' +
            type +
            '" value="' +
            mcEsc(f.value === undefined || f.value === null ? "" : f.value) +
            '" placeholder="' +
            mcEsc(f.placeholder || "") +
            '"' +
            (f.step ? ' step="' + f.step + '"' : "") +
            (f.min !== undefined ? ' min="' + f.min + '"' : "") +
            (type === "password" ? ' autocomplete="new-password"' : "") +
            ">";
        }
        return (
          '<div class="fg' +
          (f.full || type === "textarea" ? " full" : "") +
          '"><label for="' +
          id +
          '">' +
          mcEsc(f.label) +
          (f.required ? " *" : "") +
          "</label>" +
          ctl +
          (f.help ? '<div class="fg-help">' + mcEsc(f.help) + "</div>" : "") +
          "</div>"
        );
      })
      .join("");

    bg.innerHTML =
      '<div class="mc-modal' +
      (o.wide ? " wide" : "") +
      '" role="dialog" aria-modal="true"><form novalidate>' +
      '<div class="mc-modal-hd"><div><h3>' +
      mcEsc(o.title || "") +
      "</h3>" +
      (o.subtitle ? "<p>" + mcEsc(o.subtitle) + "</p>" : "") +
      "</div>" +
      '<button type="button" class="mc-x" aria-label="Close"><i class="ti ti-x"></i></button></div>' +
      (o.intro ? '<div class="mc-modal-intro">' + o.intro + "</div>" : "") +
      '<div class="mc-modal-body"><div class="mc-form-grid">' +
      fields +
      '</div><div class="mc-modal-err" hidden></div></div>' +
      '<div class="mc-modal-ft"><button type="button" class="btn mc-cancel">' +
      mcEsc(o.cancel || "Cancel") +
      "</button>" +
      (o.onSubmit
        ? '<button type="submit" class="btn ' +
          (o.danger ? "danger" : "primary") +
          '">' +
          mcEsc(o.submit || "Save") +
          "</button>"
        : "") +
      "</div></form></div>";
    document.body.appendChild(bg);
    const form = bg.querySelector("form"),
      errBox = bg.querySelector(".mc-modal-err");
    const onKey = function (e) {
      if (e.key === "Escape") close();
    };
    const close = function () {
      bg.remove();
      document.removeEventListener("keydown", onKey);
    };
    document.addEventListener("keydown", onKey);
    bg.addEventListener("mousedown", function (e) {
      if (e.target === bg) close();
    });
    bg.querySelector(".mc-x").addEventListener("click", close);
    bg.querySelector(".mc-cancel").addEventListener("click", close);
    const first = form.querySelector("input,select,textarea");
    if (first)
      setTimeout(function () {
        first.focus();
      }, 30);

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      if (!o.onSubmit) return close();
      const btn = form.querySelector("button[type=submit]");
      mcForm.clearErrors(form);
      errBox.hidden = true;
      const values = {};
      form.querySelectorAll("[name]").forEach(function (el) {
        values[el.name] =
          el.type === "checkbox" ? el.checked : (el.value || "").trim();
      });
      btn.disabled = true;
      try {
        await o.onSubmit(values, close);
        close();
      } catch (err) {
        if (err && err.name === "ApiError") {
          mcForm.showErrors(form, err.errors);
          errBox.textContent = firstError(err);
          errBox.hidden = false;
          if (err.status === 401) close();
        } else {
          console.error(err);
          errBox.textContent = (err && err.message) || "Something went wrong.";
          errBox.hidden = false;
        }
      } finally {
        btn.disabled = false;
      }
    });
    return { close: close, el: bg };
  }

  /** mcConfirm('Delete this?', { confirm:'Delete', danger:true }) → Promise<boolean> */
  function mcConfirm(message, o) {
    o = o || {};
    return new Promise(function (resolve) {
      let done = false;
      const m = mcModal({
        title: o.title || "Please confirm",
        intro: "<p>" + mcEsc(message) + "</p>",
        fields: [],
        submit: o.confirm || "Confirm",
        danger: o.danger !== false,
        onSubmit: async function () {
          done = true;
          resolve(true);
        },
      });
      const watch = setInterval(function () {
        if (!document.body.contains(m.el)) {
          clearInterval(watch);
          if (!done) resolve(false);
        }
      }, 120);
    });
  }

  /* ---------- Helpers shared by every page ---------- */
  function initials(name) {
    return String(name || "")
      .replace("Dr.", "")
      .replace("Nurse", "")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map(function (w) {
        return w[0];
      })
      .join("")
      .slice(0, 2)
      .toUpperCase();
  }

  // Tabs: <div class="tab" id="tab-x" onclick="switchTab('x')"> + <div class="section" id="sec-x">
  function switchTab(t) {
    document.querySelectorAll(".tab").forEach(function (e) {
      e.classList.remove("on");
    });
    document.querySelectorAll(".section").forEach(function (e) {
      e.classList.remove("on");
    });
    const tab = document.getElementById("tab-" + t),
      sec = document.getElementById("sec-" + t);
    if (tab) tab.classList.add("on");
    if (sec) sec.classList.add("on");
  }

  function initPage() {
    renderSidebar();
    renderTopbarControls();
  } // kept for the old appointments page

  /* ---------- Boot ---------- */
  function boot() {
    renderSidebar();
    renderTopbarControls();
    syncThemeButton();
    if (!ON_LOGIN) {
      enforceModuleAccess();
      refreshUser();
      if (window.api && api.token()) {
        setTimeout(function () {
          pollNotifications(true);
        }, 1500);
        setInterval(function () {
          pollNotifications(false);
        }, 60000);
      }
    }
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", boot);
  else boot();

  /* ---------- Public API (globals, so inline onclick handlers keep working) ---------- */
  Object.assign(window, {
    MC_NAV: MC_NAV,
    MC_ACCENTS: MC_ACCENTS,
    mcApplyTheme: mcApplyTheme,
    mcApplyPrefs: applyPrefs,
    mcRefreshUser: refreshUser,
    mcPollNotifications: pollNotifications,
    mcPopup: mcPopup,
    mcTr: mcTr,
    initials: initials,
    switchTab: switchTab,
    initPage: initPage,
    mcEsc: mcEsc,
    mcSafe: mcSafe,
    mcMoney: mcMoney,
    mcCan: mcCan,
    mcToast: mcToast,
    mcRun: mcRun,
    mcForm: mcForm,
    fillSelect: fillSelect,
    mcModal: mcModal,
    mcConfirm: mcConfirm,
    mcLogout: mcLogout,
    mcFirstError: firstError,
  });
})();
