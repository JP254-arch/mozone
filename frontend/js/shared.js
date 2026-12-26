/* ==========================================================================
   MediCore HMS — shared runtime
   Load in <head> of every page, in this order:
     <script src="js/config.js"></script>
     <script src="js/api.js"></script>
     <script src="js/shared.js"></script>
   Provides: sign-in guard, theme + accent engine, permission-aware sidebar, topbar controls,
   toasts, modal builder, form helpers and small utilities.
   Plain (non-module) script on purpose: pages use inline onclick="…" handlers.
   ========================================================================== */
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

  /* ---------- Permissions ---------- */
  function currentUser() {
    return window.api ? api.user() : null;
  }
  /** mcCan('patients','create') — true if the signed-in role holds that capability (true while unknown). */
  function mcCan(module, capability) {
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
    const visible = MC_NAV.filter((n) => n.group || mcCan(n.id, "view"));
    const items = visible.filter(
      (n, i) => !n.group || (visible[i + 1] && !visible[i + 1].group)
    ); // drop empty groups
    const links = items
      .map(function (n) {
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
      })
      .join("");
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
      '<div class="sb-user-av">' +
      mcEsc(initialsOf(u && u.name)) +
      "</div>" +
      '<div class="sb-user-info"><strong>' +
      mcEsc((u && u.name) || "Signed in") +
      "</strong><small>" +
      mcEsc((u && u.role) || "") +
      "</small></div>" +
      '<button class="sb-logout" id="mc-logout" type="button" title="Sign out" aria-label="Sign out"><i class="ti ti-logout"></i></button>' +
      "</div>" +
      "</aside>";
    const lo = document.getElementById("mc-logout");
    if (lo) lo.addEventListener("click", mcLogout);
    // Phones: keep the current page's icon visible in the bottom bar
    const nav = host.querySelector(".sb-nav");
    const current = host.querySelector(".sb-link.on");
    if (nav && current) {
      nav.scrollLeft =
        current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2;
    }
  }

  async function mcLogout() {
    try {
      await api.post("/auth/logout");
    } catch (e) {
      /* token may already be invalid */
    }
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
      renderSidebar();
      enforceModuleAccess();
      document.dispatchEvent(new CustomEvent("mc:user", { detail: r.user }));
    } catch (e) {
      /* 401 handled in api.js; network errors are shown by the page loaders */
    }
  }

  /* ---------- Topbar controls (theme quick-toggle) ---------- */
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
      '<button class="btn icon-btn" id="mc-theme-toggle" type="button" aria-label="Toggle theme"></button>';
    document
      .getElementById("mc-theme-toggle")
      .addEventListener("click", function () {
        mcApplyTheme(
          document.documentElement.getAttribute("data-theme") === "light"
            ? "dark"
            : "light",
          null
        );
      });
    syncThemeButton();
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
      '" role="dialog" aria-modal="true">' +
      "<form novalidate>" +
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
      "</div>" +
      "</form>" +
      "</div>";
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
