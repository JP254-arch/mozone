/* ==========================================================================
   MediCore HMS — shared runtime
   Load in <head> of every page:  <script src="js/shared.js"></script>
   Provides: theme + accent engine, sidebar, topbar controls, common helpers.
   Plain (non-module) script on purpose: pages use inline onclick="…" handlers.
   ========================================================================== */
(function () {
  "use strict";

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
    // move pct (0..1) toward target (255 = white, 0 = black)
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

  // Apply saved preferences immediately (script is in <head>, so there is no flash of the wrong theme)
  document.documentElement.setAttribute(
    "data-theme",
    store.get("mc-theme", "light")
  );
  document.documentElement.setAttribute(
    "data-accent",
    store.get("mc-accent", "blue")
  );
  paintAccent();

  /* ---------- Sidebar ---------- */
  function currentPage() {
    const f = (location.pathname.split("/").pop() || "dashboard.html").replace(
      ".html",
      ""
    );
    return f || "dashboard";
  }

  function renderSidebar() {
    const host = document.getElementById("mc-sidebar");
    if (!host) return;
    const active = host.dataset.active || currentPage();
    const links = MC_NAV.map(function (n) {
      return n.group
        ? '<div class="sb-group">' + n.group + "</div>"
        : '<a class="sb-link' +
            (n.id === active ? " on" : "") +
            '" href="' +
            n.href +
            '" title="' +
            n.label +
            '">' +
            '<i class="ti ti-' +
            n.icon +
            '"></i><span>' +
            n.label +
            "</span></a>";
    }).join("");
    host.innerHTML =
      '<aside class="sidebar">' +
      '<a class="sb-brand" href="dashboard.html">' +
      '<span class="sb-logo"><i class="ti ti-heartbeat"></i></span>' +
      '<span class="sb-brand-text"><strong>MediCore</strong><small>Hospital Management</small></span>' +
      "</a>" +
      '<nav class="sb-nav">' +
      links +
      "</nav>" +
      '<div class="sb-user">' +
      '<div class="sb-user-av">AU</div>' +
      '<div class="sb-user-info"><strong>Admin User</strong><small>Super Admin</small></div>' +
      "</div>" +
      "</aside>";
  }

  /* ---------- Topbar controls (theme quick-toggle) ---------- */
  function syncThemeButton() {
    const b = document.getElementById("mc-theme-toggle");
    if (!b) return;
    const light =
      document.documentElement.getAttribute("data-theme") === "light";
    b.innerHTML = '<i class="ti ti-' + (light ? "moon" : "sun") + '"></i>';
    b.title = light ? "Switch to dark mode" : "Switch to light mode";
  }
  function renderTopbarControls() {
    const host = document.getElementById("mc-topbar-controls");
    if (!host) return;
    host.innerHTML =
      '<button class="btn icon-btn" id="mc-theme-toggle" type="button" aria-label="Toggle theme"></button>';
    document
      .getElementById("mc-theme-toggle")
      .addEventListener("click", function () {
        const light =
          document.documentElement.getAttribute("data-theme") === "light";
        mcApplyTheme(light ? "dark" : "light", null);
      });
    syncThemeButton();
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

  // Kept for compatibility with the old appointments page
  function initPage() {
    renderSidebar();
    renderTopbarControls();
  }

  /* ---------- Boot ---------- */
  function boot() {
    renderSidebar();
    renderTopbarControls();
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", boot);
  else boot();

  /* ---------- Public API (globals, so inline onclick handlers keep working) ---------- */
  Object.assign(window, {
    MC_NAV: MC_NAV,
    MC_ACCENTS: MC_ACCENTS,
    mcApplyTheme: mcApplyTheme,
    initials: initials,
    switchTab: switchTab,
    initPage: initPage,
  });
})();
