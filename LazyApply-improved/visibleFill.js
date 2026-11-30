/*
 * Shows the work: each field the automation fills is brought into view and
 * outlined for a moment, and so is the Submit button. Only looks at events the
 * automation fires (never the user's own), only while a run is on, adds no
 * waiting, and never changes a value, a focus or a class of the page.
 */
(function () {
  "use strict";
  if (window.__lazyVisibleFill) return;
  window.__lazyVisibleFill = true;

  let on = false;
  const read = (st) => { on = !!(st && st.isAutomationActive && !st.isPaused); };
  try {
    chrome.storage.local.get(["applicationState"], (r) => { if (!chrome.runtime.lastError) read(r && r.applicationState); });
    chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && c.applicationState) read(c.applicationState.newValue); });
  } catch (e) { return; }

  let box = null, timer = 0, queued = null;
  function outline(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    if (!box || !box.isConnected) {
      box = document.createElement("div");
      box.id = "lazy-visible-fill";
      box.setAttribute("aria-hidden", "true");
      box.style.cssText = "position:fixed;pointer-events:none;z-index:2147482000;border:2px solid #16a34a;border-radius:6px;box-shadow:0 0 0 4px rgba(22,163,74,.2)";
      document.documentElement.appendChild(box);
    }
    box.style.left = r.left - 3 + "px";
    box.style.top = r.top - 3 + "px";
    box.style.width = r.width + 2 + "px";
    box.style.height = r.height + 2 + "px";
    box.style.display = "block";
    clearTimeout(timer);
    timer = setTimeout(() => { if (box) box.style.display = "none"; }, 900);
  }
  function show() {
    const el = queued;
    queued = null;
    try {
      if (!el || !el.isConnected) return;
      const r = el.getBoundingClientRect();
      // Scrolled only when out of view, and at once: no moving target for clicks.
      if (r.height && (r.top < 60 || r.bottom > innerHeight - 40)) el.scrollIntoView({ block: "center", behavior: "instant" });
      outline(el);
    } catch (e) {}
  }
  function seen(e) {
    if (!on || e.isTrusted) return;
    const t = e.target;
    if (!t || t.nodeType !== 1 || !t.matches) return;
    if (t.closest('[id^="lazy"],[class*="lazyapply"],[id*="automation-control"],[id*="control-"][id*="automation"]')) return;
    // A list being chosen from closes when the page scrolls: left alone.
    if (t.closest('[role="listbox"],[role="option"],[data-automation-id="promptOption"]')) return;
    if (e.type === "click") {
      const b = t.closest('button,input[type=submit],[role="button"],a');
      if (!b || !/\b(submit|apply|continue|next|save)\b/i.test((b.textContent || b.value || "").slice(0, 60))) return;
      queued = b;
      return show(); // now: the page may be gone in a moment
    }
    if (!t.matches("input:not([type=hidden]),textarea,select,[contenteditable=true]")) return;
    if (document.querySelector('[role="listbox"]') && t.getAttribute("role") === "combobox") return;
    const first = !queued;
    queued = t;
    if (first) requestAnimationFrame(show);
  }
  ["input", "change", "click"].forEach((n) => document.addEventListener(n, seen, true));
})();
