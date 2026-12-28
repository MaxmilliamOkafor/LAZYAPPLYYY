/*
 * The "Automation In Progress" dialog, always there while a run is going.
 *
 * The panel on job pages (autoFillTemplate.bundle.js) is injected again after
 * every page load, so it was missing while a page loaded, whenever an injection
 * was lost, and when a site removed it. The dashboard's own dialog was gone
 * after a reload. This script runs in every job and dashboard tab: while the
 * tab belongs to the run and no such panel can be seen, it shows the same
 * dialog itself (job n of m, Pause, Skip, Quit), asks for the panel again, and
 * steps back as soon as the panel is there.
 */
(function () {
  "use strict";
  if (window.top !== window || window.__lazyKeeper) return;
  window.__lazyKeeper = true;
  const DASH = /^(app|beta)\.lazyapply\.com$/.test(location.hostname);
  let box = null, ui = null, missing = 0, asked = 0, told = false, dead = false, note = "", noteAt = 0, timer = 0, idle = 0;

  const send = (msg) => new Promise((res) => {
    try {
      if (!chrome.runtime || !chrome.runtime.id) { dead = true; return res(null); }
      chrome.runtime.sendMessage(msg, (r) => res(chrome.runtime.lastError ? null : r));
    } catch (e) { dead = true; res(null); }
  });
  const seen = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 10 || r.right < 10 || r.bottom < 10 || r.left > innerWidth - 10 || r.top > innerHeight - 10) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.1;
  };
  function ownPanel() {
    if (!DASH) return seen(document.getElementById("main-automation-control-div"));
    try {
      const x = document.evaluate('//body//*[text()[contains(translate(.,"AIP","aip"),"automation in progress")]]', document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
      for (let i = 0; i < x.snapshotLength; i++) if (seen(x.snapshotItem(i))) return true;
    } catch (e) {}
    return false;
  }

  const CSS = ".c{width:min(500px,calc(100vw - 40px));box-sizing:border-box;padding:20px;background:#fff;color:#222;border-radius:8px;box-shadow:0 2px 12px rgba(0,0,0,.25);font:14px/1.4 system-ui,Arial,sans-serif}" +
    ".h{display:flex;justify-content:space-between;font-weight:600}.j{display:flex;justify-content:space-between;gap:12px;margin:10px 0;color:#444}" +
    ".b{height:8px;border-radius:4px;background:#e5e7eb;overflow:hidden}.f{height:100%;background:#2563eb}.m{margin:10px 0 0;min-height:1em;white-space:pre-line}.r{display:flex;gap:10px;margin-top:16px}" +
    "button{font:inherit;border:0;border-radius:6px;padding:8px 16px;cursor:pointer;color:#fff;background:#2563eb}.s{background:#6b7280}.q{background:#dc2626}[hidden]{display:none!important}";
  function build() {
    box = document.createElement("div");
    box.id = "lazyRunDialog";
    box.style.cssText = "all:initial;position:fixed;inset:auto;top:20px;right:20px;margin:0;padding:0;border:0;background:none;overflow:visible;z-index:2147483647";
    box.setAttribute("popover", "manual");
    const root = box.attachShadow({ mode: "closed" });
    const mk = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; parent.appendChild(e); return e; };
    mk("style", "", root, CSS);
    const c = mk("div", "c", root), h = mk("div", "h", c);
    mk("span", "", h, "Automation In Progress");
    ui = { n: mk("span", "n", h), paused: false };
    const j = mk("div", "j", c);
    ui.t = mk("span", "t", j); ui.o = mk("span", "o", j);
    ui.f = mk("div", "f", mk("div", "b", c));
    ui.m = mk("p", "m", c);
    const r = mk("div", "r", c);
    ui.k = mk("button", "k", r, "Add sign-in"); ui.p = mk("button", "p", r, "Pause"); ui.s = mk("button", "s", r, "Skip"); ui.q = mk("button", "q", r, "Quit"); ui.w = mk("button", "k", r, "Show job tabs"); ui.w.hidden = !DASH;
    const act = (el, msg, after) => {
      el.type = "button";
      el.addEventListener("click", async (e) => {
        if (!e.isTrusted) return;
        el.disabled = true;
        const a = await send(msg());
        el.disabled = false;
        note = after(a) || "";
        noteAt = Date.now();
        tick();
      });
    };
    act(ui.p, () => ({ type: "LAZY_RUN_ACT", what: ui.paused ? "RESUME" : "PAUSE" }), () => "");
    act(ui.s, () => ({ type: "LAZY_STUCK_SKIP", reason: "Skipped by you", kind: "restricted", url: location.href }), (a) => (a && a.skipped ? "Skipping..." : "This job cannot be skipped just now" + (a && a.why ? " (" + a.why + ")" : "")));
    act(ui.k, () => ({ type: "LAZY_RUN_ACT", what: "SIGNIN" }), () => "");
    act(ui.w, () => ({ type: "LAZY_RUN_ACT", what: "SHOW" }), () => "");
    act(ui.q, () => (DASH ? { type: "STOP_AUTOMATION" } : { type: "QUIT_AUTOMATION_BUTTON" }), () => "Stopping...");
    if (DASH) { ui.s.hidden = true; ui.q.textContent = "Stop Automation"; }
  }
  function show(v) {
    if (!box) build();
    let modal = null;
    try { const m = document.querySelectorAll("dialog:modal"); modal = m.length ? m[m.length - 1] : null; } catch (e) {}
    const home = modal || document.body || document.documentElement;
    if (!home) return;
    if (box.parentNode !== home) home.appendChild(box);
    try { if (box.showPopover && !box.matches(":popover-open")) box.showPopover(); } catch (e) {}
    // Waiting for the sign-in: below the panel, if that one is there too.
    const p = !DASH && document.getElementById("main-automation-control-div");
    const top = p && seen(p) ? Math.min(Math.max(20, Math.round(p.getBoundingClientRect().bottom + 12)), Math.max(20, innerHeight - 190)) : 20;
    if (box.style.top !== top + "px") box.style.top = top + "px";
    const set = (el, t) => { if (el.textContent !== t) el.textContent = t; };
    set(ui.n, v.total ? "Job " + v.n + " of " + v.total : "");
    set(ui.t, v.title || "");
    set(ui.o, v.company || "");
    ui.f.style.width = Math.max(0, Math.min(100, DASH ? (v.total ? ((v.n - 1) / v.total) * 100 : 0) : v.progress || 0)) + "%";
    ui.paused = !!v.paused;
    set(ui.p, v.paused ? "Resume" : "Pause");
    ui.k.hidden = !v.hold;
    set(ui.m, v.hold ? "Workday needs an account email and none is saved. Add your sign-in and this job carries on by itself (waiting 3 minutes)." : note && Date.now() - noteAt < 5000 ? note : v.message || (v.paused ? "Paused" : "Working..."));
  }
  const hide = () => { if (box && box.isConnected) box.remove(); };

  let marked = false;
  const mark = (on) => { try { const d = document.documentElement; if (!d) return; if (on) { d.setAttribute("data-lazyapply-run", String(Date.now())); marked = true; } else if (marked) { d.setAttribute("data-lazyapply-run", "0"); marked = false; } } catch (e) {} };
  async function tick() {
    clearTimeout(timer);
    if (dead) { mark(false); return hide(); }
    const v = await send({ type: "LAZY_RUN_VIEW", dash: DASH });
    clearTimeout(timer);
    if (dead) { mark(false); return hide(); }
    // The background did not answer (it is waking up): what is shown stays.
    if (!v) { timer = setTimeout(tick, 1000); return; }
    // Job Genie (tailoring) reads this: LazyApply fills here, it only tailors.
    if (!DASH) mark(!!v.active);
    // The search on this page leaves LazyApply's server to the applications (searchBoostPage.js).
    else try { document.documentElement.toggleAttribute("data-lazyapply-applying", !!v.active); } catch (e) {}
    if (!v.active || (DASH && !/^\/dashboard/.test(location.pathname))) {
      hide();
      missing = 0;
      told = false;
      idle++;
      // Not a tab of the run: stop asking (a page of the run asks again when it loads).
      if (!DASH && idle > 15) return;
      timer = setTimeout(tick, DASH ? 2000 : 1000);
      return;
    }
    idle = 0;
    if (ownPanel() && !v.hold) {
      hide();
      missing = 0;
      // The panel forgets the job's name and last message on every page: given again.
      if (!DASH && !told) { told = true; send({ type: "LAZY_PANEL_SAY" }); }
    } else {
      told = false;
      missing++;
      // A dashboard page that is still drawing its own dialog gets a moment.
      if (!DASH || missing > 1) show(v);
      if (!DASH && missing % 3 === 0 && asked < 5 && document.readyState === "complete") {
        const host = document.getElementById("autoFillTemplate");
        if (!host || !host.firstChild) { asked++; send({ type: "LAZY_PANEL_PLEASE" }); }
      }
    }
    timer = setTimeout(tick, 1000);
  }
  if (document.documentElement) tick();
  else document.addEventListener("readystatechange", tick, { once: true });
  try {
    chrome.storage.onChanged.addListener((c, a) => { if (a === "local" && !DASH && idle > 15 && c.automationTabId) { idle = 0; tick(); } });
  } catch (e) {}
})();
