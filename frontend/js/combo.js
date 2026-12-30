/* ==========================================================================
   MediCore HMS — type-to-filter dropdown.
   Upgrades a normal <select> into a box you can type in to filter the options:

     <script src="js/combo.js"></script>          (after shared.js)
     mcCombo(document.getElementById('myDoctorSelect'));
     // or mark selects in the HTML with class="combo" / data-combo and they are upgraded automatically

   The <select> stays in the page (hidden), so its value, its change event and fillSelect() keep working.
   After setting select.value from code, call mcComboRefresh(select) so the visible text follows.
   ========================================================================== */
(function () {
  "use strict";

  function enhance(sel) {
    if (!sel) return null;
    if (sel._combo) {
      sel._combo.refresh();
      return sel._combo;
    }

    const wrap = document.createElement("div");
    wrap.className = "combo";
    const input = document.createElement("input");
    input.type = "text";
    input.className = "combo-input";
    input.autocomplete = "off";
    const list = document.createElement("div");
    list.className = "combo-list";
    list.hidden = true;

    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);
    wrap.appendChild(input);
    wrap.appendChild(list);
    sel.style.display = "none";

    let active = -1;

    const placeholder = function () {
      const first = sel.options[0];
      return first && first.value === ""
        ? first.textContent
        : "Type to search…";
    };
    const chosenText = function () {
      const o = sel.options[sel.selectedIndex];
      return o && o.value !== "" ? o.textContent : "";
    };
    const refresh = function () {
      input.value = chosenText();
      input.placeholder = placeholder();
    };

    function render(filter) {
      const f = (filter || "").trim().toLowerCase();
      const items = [];
      Array.prototype.forEach.call(sel.options, function (o) {
        if (o.value === "" || o.disabled) return;
        if (!f || o.textContent.toLowerCase().indexOf(f) !== -1) items.push(o);
      });
      active = items.length ? 0 : -1;
      list.innerHTML =
        (sel.options[0] && sel.options[0].value === ""
          ? '<div class="combo-item combo-clear" data-v="">— none —</div>'
          : "") +
        (items.length
          ? items
              .slice(0, 60)
              .map(function (o, i) {
                return (
                  '<div class="combo-item' +
                  (i === 0 ? " on" : "") +
                  '" data-v="' +
                  String(o.value).replace(/"/g, "&quot;") +
                  '">' +
                  o.textContent.replace(/&/g, "&amp;").replace(/</g, "&lt;") +
                  "</div>"
                );
              })
              .join("")
          : '<div class="combo-empty">No matches</div>');
    }

    function choose(value) {
      sel.value = value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      list.hidden = true;
      refresh();
    }

    function move(delta) {
      const rows = list.querySelectorAll(
        ".combo-item[data-v]:not(.combo-clear)"
      );
      if (!rows.length) return;
      active = (active + delta + rows.length) % rows.length;
      rows.forEach(function (r, i) {
        r.classList.toggle("on", i === active);
      });
      rows[active].scrollIntoView({ block: "nearest" });
    }

    input.addEventListener("focus", function () {
      input.select();
      render("");
      list.hidden = false;
    });
    input.addEventListener("input", function () {
      render(input.value);
      list.hidden = false;
    });
    input.addEventListener("blur", function () {
      list.hidden = true;
      refresh();
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        list.hidden = false;
        move(1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        move(-1);
      } else if (e.key === "Enter") {
        const rows = list.querySelectorAll(
          ".combo-item[data-v]:not(.combo-clear)"
        );
        if (!list.hidden && rows[active]) {
          e.preventDefault();
          choose(rows[active].dataset.v);
        }
      } else if (e.key === "Escape") {
        list.hidden = true;
        refresh();
      }
    });
    list.addEventListener("mousedown", function (e) {
      const it = e.target.closest("[data-v]");
      if (!it) return;
      e.preventDefault(); // keep the input from losing focus before the choice is made
      choose(it.dataset.v);
      input.blur();
    });

    // options replaced by fillSelect() or other code → keep the visible text in step
    new MutationObserver(refresh).observe(sel, { childList: true });

    sel._combo = { refresh: refresh };
    refresh();
    return sel._combo;
  }

  window.mcCombo = enhance;
  window.mcComboRefresh = function (sel) {
    if (sel && sel._combo) sel._combo.refresh();
  };

  document.addEventListener("DOMContentLoaded", function () {
    document
      .querySelectorAll("select.combo, select[data-combo]")
      .forEach(enhance);
  });
})();
