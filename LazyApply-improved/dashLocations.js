/*
 * Several locations in the dashboard's Location menu. The site keeps one
 * place (a radio list that closes on every click). Here every place in that
 * menu gets a tick box: tick as many as you like, the menu stays open, and
 * the places ticked are listed under the search box with a cross on each.
 *
 * The site still holds one of them (the first one ticked), so everything it
 * shows and saves keeps working. The full list is kept in localStorage
 * ("lazyApplyLocations"); searchBoostPage.js reads it and searches every place
 * while the site's own place is one of them. Choosing a place the site's way
 * (clicking its name, pressing Enter, Clear all) goes back to that one place.
 *
 * Elements are found by what they show, and the site's own elements are
 * never moved or removed.
 */
(function () {
  "use strict";
  if (window.__lazyDashLocations || window.top !== window) return;
  window.__lazyDashLocations = true;

  const KEY = "lazyApplyLocations";
  const MAX = 10;
  const low = (s) => String(s || "").trim().toLowerCase();
  const CSS = `
  [data-lazy-loc=box]{flex:0 0 auto;width:20px;height:20px;margin-left:8px;border:2px solid #9CA3AF;border-radius:5px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;box-sizing:border-box;color:#fff;font:700 13px/1 system-ui,sans-serif;background:transparent;user-select:none}
  [data-lazy-loc=box]:hover{border-color:#4F46E5}
  [data-lazy-loc=box][data-on]{background:#4F46E5;border-color:#4F46E5}
  [data-lazy-loc=bar]{margin:-6px 0 12px;font:13px/1.4 system-ui,sans-serif;color:inherit;max-width:320px}
  [data-lazy-loc=bar] .lz-h{opacity:.7;margin-bottom:6px}
  [data-lazy-loc=bar] .lz-chips{display:flex;flex-wrap:wrap;gap:6px}
  [data-lazy-loc=bar] .lz-chip{display:inline-flex;align-items:center;gap:4px;padding:3px 4px 3px 10px;border-radius:14px;background:#E0E7FF;color:#312E81;font-weight:500}
  [data-lazy-loc=bar] .lz-chip b{cursor:pointer;font-weight:700;padding:0 5px;border-radius:8px}
  [data-lazy-loc=bar] .lz-chip b:hover{background:#C7D2FE}
  [data-lazy-loc=bar] .lz-clear{cursor:pointer;text-decoration:underline;opacity:.8;margin-left:4px;align-self:center}
  [data-lazy-loc=badge]{margin-left:6px;padding:1px 7px;border-radius:9px;background:#4F46E5;color:#fff;font-size:11px;font-weight:700}
  `;

  const load = () => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || "[]");
      return Array.isArray(v) ? v.map((x) => String(x || "").trim()).filter(Boolean) : [];
    } catch (e) {
      return [];
    }
  };
  const save = (list) => {
    const seen = new Set();
    const out = list.map((l) => String(l || "").trim()).filter((l) => l && !seen.has(low(l)) && seen.add(low(l))).slice(0, MAX);
    try { localStorage.setItem(KEY, JSON.stringify(out)); } catch (e) {}
    return out;
  };

  // --------------------------------------------------- the site's place --
  let locBtn = null; // the dashboard's Location button
  let lastClicked = null;
  const ownText = (el) => {
    let t = "";
    el.childNodes.forEach(function walk(n) {
      if (n.nodeType === 3) t += n.nodeValue;
      else if (n.nodeType === 1 && !n.hasAttribute("data-lazy-loc") && !(n.classList && n.classList.contains("mandatory-indicator")) && n.tagName.toLowerCase() !== "svg") n.childNodes.forEach(walk);
    });
    return t.replace(/\s+/g, " ").trim();
  };
  function findBtn() {
    if (locBtn && locBtn.isConnected) return locBtn;
    const list = load().map(low);
    for (const b of document.querySelectorAll("button")) {
      const t = ownText(b);
      if (t === "Location" || (t && list.includes(low(t)) && b.querySelector("svg"))) return (locBtn = b);
    }
    return null;
  }
  // The place the site holds now ("" for none).
  function sitePlace() {
    const b = findBtn();
    if (!b) return "";
    const t = ownText(b);
    return t === "Location" ? "" : t;
  }
  // The places searched: the list while the site's place is in it, else the site's place alone.
  function effective() {
    const site = sitePlace();
    const list = load();
    if (site && list.length > 1 && list.some((l) => low(l) === low(site))) return list;
    return site ? [site] : [];
  }

  // ------------------------------------------------------------ the menu --
  const isMenu = (paper) => {
    const i = paper.querySelector("input");
    return !!(i && /city, state|location/i.test(i.placeholder || "") && /^\s*Location/.test(paper.textContent || ""));
  };
  const rowsOf = (paper) =>
    [...paper.querySelectorAll(".MuiRadio-root")]
      .map((radio) => {
        const row = radio.parentElement;
        const label = [...row.children].find((c) => c !== radio && !c.hasAttribute("data-lazy-loc") && c.tagName !== "BUTTON" && /\S/.test(c.textContent));
        let place = label ? label.textContent.trim() : "";
        const custom = place.match(/^Use "(.*)"$/);
        if (custom) place = custom[1].trim();
        return { radio, row, label, place };
      })
      .filter((r) => r.place);
  const openMenu = () => [...document.querySelectorAll(".MuiPopover-paper")].find((p) => p.isConnected && isMenu(p)) || null;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let syncing = false;
  // Make the site hold `place` ("" = none) the site's own way, then reopen the menu.
  async function siteSelect(paper, place) {
    syncing = true;
    const before = paper.querySelector("input");
    const typed = before ? before.value : "";
    try {
      const btn = findBtn();
      const row = place && rowsOf(paper).find((r) => low(r.place) === low(place));
      if (row) (row.label || row.row).click();
      else {
        const input = paper.querySelector("input");
        if (!input) return;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, place);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await sleep(60);
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      }
      await sleep(250);
      if (btn && btn.isConnected && !openMenu()) btn.click();
      // The site fills its search box with the place it now holds, which hides
      // the other places: put back what was typed there (usually nothing).
      for (let i = 0; i < 10; i++) {
        const m = openMenu();
        const input = m && m.querySelector("input");
        if (input) {
          if (input.value !== typed) {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, typed);
            input.dispatchEvent(new Event("input", { bubbles: true }));
          }
          break;
        }
        await sleep(50);
      }
    } finally {
      await sleep(150);
      syncing = false;
      refresh();
    }
  }

  async function toggle(paper, place) {
    const site = sitePlace();
    let list = effective();
    list = list.some((l) => low(l) === low(place)) ? list.filter((l) => low(l) !== low(place)) : list.concat(place);
    list = save(list);
    if (!list.length) {
      if (site) await siteSelect(paper, "");
    } else if (!list.some((l) => low(l) === low(site))) await siteSelect(paper, list[0]);
    refresh();
  }

  function decorate(paper) {
    const picked = effective();
    const on = new Set(picked.map(low));
    for (const r of rowsOf(paper)) {
      let box = r.row.querySelector(':scope > [data-lazy-loc="box"]');
      if (!box) {
        box = document.createElement("span");
        box.setAttribute("data-lazy-loc", "box");
        box.setAttribute("role", "checkbox");
        box.title = "Tick to search this place too";
        const stop = (e) => { e.stopPropagation(); e.preventDefault(); };
        box.addEventListener("mousedown", stop);
        box.addEventListener("click", (e) => {
          stop(e);
          if (!syncing) toggle(paper, box.dataset.place);
        });
        r.row.appendChild(box);
      }
      box.dataset.place = r.place;
      const yes = on.has(low(r.place));
      if (yes !== box.hasAttribute("data-on")) {
        if (yes) box.setAttribute("data-on", "");
        else box.removeAttribute("data-on");
        box.textContent = yes ? "✓" : "";
        box.setAttribute("aria-checked", String(yes));
      }
      // Choosing a place the site's way: that place alone.
      if (!r.row.__lazyLoc) {
        r.row.__lazyLoc = true;
        r.row.addEventListener("click", (e) => {
          if (syncing || !e.isTrusted || (e.target.closest && e.target.closest("[data-lazy-loc], button"))) return;
          save([box.dataset.place]);
        }, true);
      }
    }
    const input = paper.querySelector("input");
    if (input && !input.__lazyLoc) {
      input.__lazyLoc = true;
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !syncing && e.isTrusted) save(input.value.trim() ? [input.value.trim()] : []);
      }, true);
    }
    // The places ticked, under the search box.
    let bar = paper.querySelector('[data-lazy-loc="bar"]');
    const field = input && input.closest(".MuiFormControl-root, .MuiTextField-root");
    if (!bar && field && field.parentElement) {
      bar = document.createElement("div");
      bar.setAttribute("data-lazy-loc", "bar");
      field.parentElement.insertBefore(bar, field.nextSibling);
    }
    if (bar) {
      const sig = JSON.stringify(picked);
      if (bar.dataset.sig !== sig) {
        bar.dataset.sig = sig;
        bar.textContent = "";
        const h = document.createElement("div");
        h.className = "lz-h";
        h.textContent = picked.length > 1 ? `Searching ${picked.length} places. Tick more below:` : "Tick the boxes to search several places at once.";
        bar.appendChild(h);
        if (picked.length > 1) {
          const chips = document.createElement("div");
          chips.className = "lz-chips";
          for (const p of picked) {
            const c = document.createElement("span");
            c.className = "lz-chip";
            c.textContent = p;
            const x = document.createElement("b");
            x.textContent = "×";
            x.title = "Remove " + p;
            x.addEventListener("click", (e) => { e.stopPropagation(); if (!syncing) toggle(paper, p); });
            c.appendChild(x);
            chips.appendChild(c);
          }
          const clear = document.createElement("span");
          clear.className = "lz-clear";
          clear.textContent = "Clear";
          clear.addEventListener("click", (e) => { e.stopPropagation(); if (syncing) return; save([]); siteSelect(paper, ""); });
          chips.appendChild(clear);
          bar.appendChild(chips);
        }
      }
    }
  }

  // "+2" on the Location button when more than one place is searched.
  function badge() {
    const b = findBtn();
    if (!b) return;
    const picked = effective();
    let el = b.querySelector('[data-lazy-loc="badge"]');
    if (picked.length > 1) {
      if (!el) {
        el = document.createElement("span");
        el.setAttribute("data-lazy-loc", "badge");
        // Next to the place's name, before the arrow.
        const holders = [...b.querySelectorAll("div, span")].filter((d) => !d.hasAttribute("data-lazy-loc") && ownText(d) === ownText(b));
        const host = holders.length ? holders[holders.length - 1] : b;
        host.appendChild(el);
      }
      const t = "+" + (picked.length - 1);
      if (el.textContent !== t) el.textContent = t;
      const title = "Searching: " + picked.join(", ");
      if (b.title !== title) b.title = title;
    } else if (el) {
      el.remove();
      b.removeAttribute("title");
    }
  }

  let queued = false;
  function refresh() {
    queued = false;
    if (!/^\/dashboard\/?$/.test(location.pathname)) return;
    const paper = openMenu();
    if (paper) {
      if (lastClicked && lastClicked.isConnected) locBtn = lastClicked;
      decorate(paper);
    }
    badge();
  }
  const later = () => {
    if (queued) return;
    queued = true;
    (window.requestAnimationFrame || setTimeout)(refresh);
  };

  function start() {
    if (!document.querySelector('style[data-lazy-loc]')) {
      const st = document.createElement("style");
      st.setAttribute("data-lazy-loc", "css");
      st.textContent = CSS;
      (document.head || document.documentElement).appendChild(st);
    }
    // The button that opened the Location menu is the Location button.
    document.addEventListener("click", (e) => {
      const b = e.target && e.target.closest && e.target.closest("button");
      if (b && !b.closest(".MuiPopover-root")) lastClicked = b;
    }, true);
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true, characterData: true });
    refresh();
  }
  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start);

  window.__lazyDashLocationsTest = { load, save, effective, rowsOf, isMenu, refresh, sitePlace, findBtn };
})();
