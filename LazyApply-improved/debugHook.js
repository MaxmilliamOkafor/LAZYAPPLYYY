/*
 * Debugger, page half. Runs in the extension's own script space of every page
 * the extension works in (job sites, application forms, the dashboard), so it
 * sees what the extension's scripts do there, and nothing the website does:
 *  - every click the automation makes and every event it fires;
 *  - every field it fills (label and value; passwords and codes never), every
 *    box it ticks, every file it attaches;
 *  - every request it makes (address, status, time; for LazyApply's server,
 *    including the AI questions and answers);
 *  - errors, failed promises and console output of the extension's scripts;
 *  - error messages that appear on the page ("This field is required");
 *  - page loads and address changes;
 *  - everything done by you, the page or another extension as well (who did
 *    it is always written down);
 *  - each press on Next / Save / Submit and what it did: moved on, refused
 *    (with the reasons), nothing, or stopped before it reached the button;
 *  - the answer sheet: every question with its answer, before each such press;
 *  - a value the page changed or emptied after it was filled;
 *  - snapshots of the form (each field, its value, which are required or in
 *    error, visible buttons) on load, on errors and when a job is left.
 * Events go to the background (debugRecorder.js) in small batches.
 */
(function () {
  "use strict";
  if (self.__lazyDbg) return;
  const C = self.__lazyDbgCore;
  if (!C) return;
  const TOP = window.top === window;
  let mode = "pending"; // pending | full | errors | off
  let buf = [], timer = null, dropped = 0;
  const BURST = 4000, PER_SEC = 800;
  let bucket = BURST, bucketAt = Date.now();

  function send() {
    timer = null;
    if (mode === "pending" || mode === "off" || !buf.length) return;
    const events = buf.splice(0, 300);
    try { chrome.runtime.sendMessage({ type: "LAZY_DBG", events }, () => void chrome.runtime.lastError); } catch (e) { mode = "off"; }
    if (buf.length) timer = setTimeout(send, 200);
  }
  function emit(cat, lvl, msg, data) {
    if (mode === "off") return;
    const important = lvl === "error" || lvl === "warn";
    if (mode === "errors" && !important && cat !== "snapshot" && cat !== "sheet") return;
    const now = Date.now();
    bucket = Math.min(BURST, bucket + ((now - bucketAt) / 1000) * PER_SEC);
    bucketAt = now;
    if (bucket < 1 && !important) { dropped++; return; }
    bucket--;
    if (dropped) { buf.push({ ts: now, cat: "debugger", lvl: "debug", msg: dropped + " events not recorded (too many at once)" }); dropped = 0; }
    const e = { ts: now, cat, lvl: lvl || "info", msg: String(msg == null ? "" : msg).slice(0, 1500) };
    if (!TOP) e.url = location.href.slice(0, 300);
    if (data !== undefined) e.data = C.safe(data, /^(ai|snapshot|sheet|field|press)$/.test(cat) ? 8000 : 1500, 6, undefined, /^(snapshot|sheet)$/.test(cat) ? 500 : 60);
    if (mode === "pending") { if (buf.length < 4000) buf.push(e); return; }
    buf.push(e);
    if (!timer) timer = setTimeout(send, buf.length > 100 ? 50 : 500);
  }

  // Asks the background how much to record here. A page that is not part of
  // a run yet (opened before the run started) records only errors and asks
  // again every few seconds, so it records everything once a run uses it.
  let wantFull = false;
  function hello() {
    try {
      chrome.runtime.sendMessage({ type: "LAZY_DBG_HELLO" }, (r) => {
        if (chrome.runtime.lastError || !r) { if (mode === "pending") { mode = "off"; buf = []; } return; }
        if (!r.on) { mode = "off"; buf = []; wantFull = false; return; }
        wantFull = !!r.full && r.level !== "errors";
        const was = mode;
        mode = wantFull ? "full" : "errors";
        if (mode === "errors") buf = buf.filter((e) => e.lvl === "error" || e.lvl === "warn" || e.cat === "snapshot" || e.cat === "sheet");
        if (was === "errors" && mode === "full") emit("debugger", "debug", "This page is now part of a run: recording everything");
        send();
      });
    } catch (e) { mode = "off"; }
  }
  hello();
  let asks = 0;
  setInterval(() => { asks++; if (!wantFull && (asks < 40 || asks % 5 === 0)) hello(); }, 3000); // every 3 s for 2 min, then every 15 s

  // ---- errors -----------------------------------------------------------------
  window.addEventListener("error", (e) => {
    const t = e && e.target;
    if (t && t !== window && t.nodeType === 1) {
      emit("page", "debug", "Resource failed to load: " + C.describe(t) + " " + String(t.src || t.href || "").slice(0, 200));
      return;
    }
    emit("error", "error", "Script error: " + (e.message || "?") + (e.filename ? " (" + String(e.filename).replace(/^chrome-extension:\/\/[^/]+\//, "") + ":" + e.lineno + ":" + e.colno + ")" : ""), { stack: e.error && e.error.stack });
    shotSoon("After a script error");
  }, true);
  window.addEventListener("unhandledrejection", (e) => {
    const r = e && e.reason;
    emit("error", "error", "Promise failed: " + ((r && r.message) || String(r)).slice(0, 400), { stack: r && r.stack });
    shotSoon("After a failed promise");
  });

  // ---- console of the extension's scripts ---------------------------------------
  const LV = { error: "error", warn: "warn", log: "debug", info: "debug", debug: "debug" };
  for (const k of Object.keys(LV)) {
    const o = console[k];
    if (typeof o !== "function" || o.__lazyDbg) continue;
    const w = function () {
      try {
        const a = Array.prototype.slice.call(arguments);
        const text = a.map((x) => (typeof x === "string" ? x : x instanceof Error ? x.name + ": " + x.message : (() => { try { return JSON.stringify(C.safe(x, 300, 3)); } catch (e) { return String(x); } })())).join(" ");
        const err = a.find((x) => x instanceof Error);
        emit("console", LV[k], text.slice(0, 800), err ? { stack: err.stack } : undefined);
      } catch (e) {}
      return o.apply(this, arguments);
    };
    w.__lazyDbg = true;
    console[k] = w;
  }

  // ---- what the automation does to the page ---------------------------------------
  const lastVal = new WeakMap();
  // Which script of the extension is acting: its file and line, from the call stack.
  let ours = 0;
  function byWhom() {
    try {
      const L = String(new Error().stack || "").split("\n");
      for (const l of L) { const m = /chrome-extension:\/\/[^/]+\/([^\s():]+):(\d+)/.exec(l); if (m && !/^debug/.test(m[1])) return m[1] + ":" + m[2]; }
    } catch (e) {}
    return "";
  }
  const clean = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  // What a field holds now, as a person reads it.
  function shown(el) {
    try {
      const tag = el.tagName, type = String(el.type || el.getAttribute("type") || "").toLowerCase();
      if (type === "file") return el.files && el.files.length ? Array.prototype.map.call(el.files, (f) => f.name + " (" + Math.round(f.size / 1024) + " KB)").join(", ") : "";
      if (type === "checkbox" || type === "radio") return el.checked ? "ticked" : "not ticked";
      if (tag === "SELECT") return Array.prototype.map.call(el.selectedOptions || [], (o) => clean(o.text)).join(", ");
      if (tag === "BUTTON" || (tag !== "INPUT" && tag !== "TEXTAREA" && !el.isContentEditable)) return clean(el.innerText || el.textContent);
      let v = "value" in el ? String(el.value || "") : String(el.innerText || "");
      if (!v.trim()) {
        // Search lists: the box stays empty once an item is chosen; the choice stands next to it.
        const box = el.closest("[data-automation-id^='formField'], [data-automation-id*='multiSelect'], [data-uxi-widget-type='multiselect'], .select__control, [class*='select__control'], [class*='-control']");
        if (box) {
          const sel = box.querySelectorAll("[data-automation-id='selectedItem'], [class*='singleValue'], [class*='single-value'], [class*='multiValue'] > div:first-child, [class*='multi-value__label']");
          v = [...new Set(Array.prototype.map.call(sel, (x) => clean(x.textContent)).filter(Boolean))].join(", ");
        }
      }
      return v;
    } catch (e) { return ""; }
  }
  // Looked at again a moment later: a value the page threw away, or changed,
  // is the fault that used to leave no trace.
  const checking = new WeakMap();
  function checkKept(el, want, label) {
    const n = (checking.get(el) || 0) + 1;
    checking.set(el, n);
    setTimeout(() => {
      try {
        if (checking.get(el) !== n || mode === "off") return; // filled again since
        if (!el.isConnected) return;
        const now = shown(el), w = clean(want), h = clean(now);
        if (!w || h === w) return;
        if (el.getAttribute("role") === "combobox" || el.closest("[data-automation-id*='multi'], [class*='select__']")) return; // typed to search a list
        const digits = (s) => s.replace(/\D/g, "");
        if (h && (h.toLowerCase() === w.toLowerCase() || (digits(w).length > 4 && digits(h) === digits(w)))) return;
        emit("field", "warn", h ? 'The page changed "' + label.slice(0, 160) + '" from ' + JSON.stringify(C.clip(C.fieldValue(el, w), 200)) + " to " + JSON.stringify(C.clip(C.fieldValue(el, h), 200)) : 'The page emptied "' + label.slice(0, 160) + '" after it was filled with ' + JSON.stringify(C.clip(C.fieldValue(el, w), 200)), { el: C.describe(el), label, wanted: C.fieldValue(el, w), holds: C.fieldValue(el, h) });
      } catch (e) {}
    }, 1500);
  }
  function noteValue(el, prop, v) {
    if (!el || el.nodeType !== 1) return;
    // Elements not on the page are scripts' own test elements (jQuery's
    // feature check sets value "t" on a detached input at every load): not fills.
    if (!el.isConnected) return;
    const key = prop + ":" + String(v).slice(0, 200);
    if (lastVal.get(el) === key) return;
    lastVal.set(el, key);
    const label = questionOf(el) || C.describe(el);
    const by = byWhom();
    const was = prop === "files" ? "" : shown(el);
    if (prop === "value" && String(v || "").trim()) checkKept(el, v, label);
    if (prop === "checked") emit("field", "info", (v ? "Ticked " : "Unticked ") + '"' + label.slice(0, 160) + '"' + (el.value && el.value !== "on" ? " (" + C.fieldValue(el, el.value) + ")" : ""), { el: C.describe(el), label, answer: v ? optionOf(el) || "ticked" : "not ticked", was, by });
    else if (prop === "files") {
      const list = v && v.length ? Array.prototype.map.call(v, (f) => f.name + " (" + Math.round(f.size / 1024) + " KB)").join(", ") : "none";
      emit("field", "info", 'Attached file to "' + label.slice(0, 120) + '": ' + list, { el: C.describe(el), label, answer: list, by });
    } else if (prop === "selectedIndex") {
      const o = el.options && el.options[v];
      emit("field", "info", 'Chose "' + (o ? o.text : v) + '" in "' + label.slice(0, 160) + '"', { el: C.describe(el), label, answer: o ? o.text : String(v), was, by });
    } else emit("field", "info", 'Filled "' + label.slice(0, 160) + '" = ' + JSON.stringify(C.fieldValue(el, v)), { el: C.describe(el), type: el.type || el.tagName.toLowerCase(), label, answer: C.fieldValue(el, v), was: C.fieldValue(el, was), by });
  }
  function hookProp(proto, prop) {
    try {
      const d = proto && Object.getOwnPropertyDescriptor(proto, prop);
      if (!d || !d.set || d.set.__lazyDbg) return;
      const set = function (v) {
        try { if (mode !== "off") noteValue(this, prop, v); } catch (e) {}
        return d.set.call(this, v);
      };
      set.__lazyDbg = true;
      Object.defineProperty(proto, prop, { configurable: true, enumerable: d.enumerable, get: d.get, set });
    } catch (e) {}
  }
  hookProp(HTMLInputElement.prototype, "value");
  hookProp(HTMLInputElement.prototype, "checked");
  hookProp(HTMLInputElement.prototype, "files");
  hookProp(HTMLTextAreaElement.prototype, "value");
  hookProp(HTMLSelectElement.prototype, "value");
  hookProp(HTMLSelectElement.prototype, "selectedIndex");

  try {
    const oc = HTMLElement.prototype.click;
    if (!oc.__lazyDbg) {
      const c = function () {
        try { if (mode !== "off") emit("dom", "info", "Clicked " + C.describe(this), { by: byWhom() }); } catch (e) {}
        ours++;
        try { return oc.apply(this, arguments); } finally { ours--; }
      };
      c.__lazyDbg = true;
      HTMLElement.prototype.click = c;
    }
  } catch (e) {}
  try {
    const od = EventTarget.prototype.dispatchEvent;
    if (!od.__lazyDbg) {
      let last = "", lastAt = 0;
      const KEEP_KEYS = /^(Enter|Escape|Tab|ArrowDown|ArrowUp|Space| )$/;
      const d = function (ev) {
        try {
          if (mode !== "off" && ev && this && this.nodeType === 1) {
            const t = ev.type;
            const key = t + "|" + (this.id || this.tagName);
            const now = Date.now();
            const keyEv = /^key/.test(t);
            if (!(keyEv && !KEEP_KEYS.test(ev.key || "")) && !(key === last && now - lastAt < 400) && !/^(pointermove|mousemove|mouseover|mouseout|mouseenter|mouseleave|pointerover|pointerout|scroll|wheel)$/.test(t)) {
              last = key; lastAt = now;
              emit("dom", /^(click|submit|change)$/.test(t) ? "info" : "debug", "Fired " + t + (keyEv ? " " + ev.key : "") + " on " + C.describe(this), /^(click|submit|change)$/.test(t) ? { by: byWhom() } : undefined);
            }
          }
        } catch (e) {}
        ours++;
        try { return od.apply(this, arguments); } finally { ours--; }
      };
      d.__lazyDbg = true;
      EventTarget.prototype.dispatchEvent = d;
    }
  } catch (e) {}
  try {
    const os = HTMLFormElement.prototype.submit;
    HTMLFormElement.prototype.submit = function () {
      try { emit("dom", "info", "Submitted form " + C.describe(this)); shot("Form submitted"); } catch (e) {}
      return os.apply(this, arguments);
    };
  } catch (e) {}

  // ---- everything that happens on the page, whoever does it ------------------------
  // You (a real press or key), LazyApply, or the page / another extension.
  const WATCH = !/(^|\.)(lazyapply\.com|google\.com)$/.test(location.hostname);
  const who = (e) => (ours > 0 ? "LazyApply" : e.isTrusted ? "you" : "the page or another extension");
  const GO = /^\s*(next|continue|save|submit|apply|review|send|proceed|finish|done|create account|sign in|upload|weiter|absenden|bewerben|speichern|suivant|envoyer|postuler|enregistrer)\b/i;
  const pressText = (b) => clean(b.innerText || b.value || b.getAttribute("aria-label") || b.title).slice(0, 80);
  const errorsNow = () => {
    const out = [];
    try {
      for (const el of deepAll(ERR_SEL)) {
        if (out.length >= 40 || el.querySelector(ERR_SEL)) continue;
        const t = clean(el.innerText || el.textContent);
        if (t.length >= 3 && t.length <= 300 && visible(el) && !out.includes(t)) out.push(t);
      }
    } catch (e) {}
    return out;
  };
  const stepNow = () => {
    const s = document.querySelector('[data-automation-id="progressBarActiveStep"], [aria-current="step"], .active-step, [class*="step"][class*="active"]');
    const h = s ? null : Array.prototype.find.call(document.querySelectorAll("h1, h2"), (x) => clean(x.textContent) && !/cookie|privacy|consent/i.test(x.textContent) && visible(x));
    return clean((s && s.textContent) || (h && h.textContent)).slice(0, 120);
  };
  let presses = 0, endLast = null;
  // A press on Next / Save / Submit: the answers as they stand, then what the
  // press did (new step, errors, or nothing at all).
  function pressed(e, btn) {
    if (endLast) endLast(); // the press before this one: what it did is known now
    const text = pressText(btn), by = who(e), script = by === "LazyApply" ? byWhom() : "", n = ++presses;
    const before = { href: location.href, step: stepNow(), errors: errorsNow(), len: document.body ? document.body.innerHTML.length : 0 };
    let reached = false;
    // Another extension can stop a press before it gets to the button.
    btn.addEventListener("click", () => { reached = true; }, { capture: true, once: true });
    const off = !!(btn.disabled || btn.getAttribute("aria-disabled") === "true");
    sheet('Before "' + text + '" was pressed');
    seenErr.clear();
    const at = Date.now();
    const look = (last) => {
      if (mode === "off") return true;
      const now = { href: location.href, step: stepNow(), errors: errorsNow() };
      const moved = now.href !== before.href || (now.step && now.step !== before.step) || !btn.isConnected;
      const fresh = now.errors.filter((x) => !before.errors.includes(x));
      const stands = now.errors.length && Date.now() - at > 1900; // the same errors, still there
      if (!moved && !fresh.length && !stands && !last) return false;
      const same = !fresh.length && now.errors.length ? now.errors : fresh;
      const r = !reached ? (off ? "the button is switched off" : "the press never reached the button: another extension or script stopped it") : moved ? "moved on" + (now.step ? ' to "' + now.step + '"' : "") : same.length ? "the page refused it: " + same.slice(0, 6).join(" | ") : "nothing happened";
      emit("press", moved && reached ? "info" : "warn", '"' + text + '" pressed by ' + by + ": " + r + " (" + ((Date.now() - at) / 1000).toFixed(1) + " s)", { button: C.describe(btn), by, script, reached, disabled: off || undefined, from: before.step, to: now.step, errors: now.errors, moved, n });
      return true;
    };
    let k = 0;
    const end = () => { clearInterval(timer); if (endLast === fin) endLast = null; };
    const fin = () => { end(); look(true); };
    const timer = setInterval(() => { k++; if (k >= 16) fin(); else if (k >= 2 && look(false)) end(); }, 500);
    endLast = fin;
  }
  if (WATCH) {
    window.addEventListener("click", (e) => {
      try {
        if (mode === "off") return;
        const t = (e.composedPath && e.composedPath()[0]) || e.target;
        if (!t || t.nodeType !== 1) return;
        const btn = t.closest("button, [role=button], input[type=submit], input[type=button], a");
        if (ours === 0) emit("dom", "info", (e.isTrusted ? "You clicked " : "The page or another extension clicked ") + C.describe(btn || t), { by: who(e), x: e.clientX, y: e.clientY });
        if (btn && GO.test(pressText(btn))) pressed(e, btn);
      } catch (x) {}
    }, true);
    const outside = (e) => {
      try {
        if (mode === "off" || ours > 0) return;
        const el = (e.composedPath && e.composedPath()[0]) || e.target;
        if (!el || el.nodeType !== 1 || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
        const type = String(el.type || "").toLowerCase();
        if (/^(hidden|submit|button)$/.test(type)) return;
        const label = questionOf(el) || C.describe(el), by = who(e);
        const v = type === "checkbox" || type === "radio" ? (el.checked ? optionOf(el) || "ticked" : "not ticked") : C.fieldValue(el, shown(el));
        const key = "x:" + v;
        if (lastVal.get(el) === key || lastVal.get(el) === "value:" + String(el.value).slice(0, 200)) return;
        lastVal.set(el, key);
        emit("field", "info", (e.isTrusted ? "You" : "The page or another extension") + (type === "file" ? " attached to " : " set ") + '"' + label.slice(0, 160) + '" = ' + JSON.stringify(C.clip(v, 400)), { el: C.describe(el), type, label, answer: v, by });
      } catch (x) {}
    };
    window.addEventListener("change", outside, true);
    window.addEventListener("submit", (e) => { try { emit("dom", "info", "Form submitted (" + who(e) + "): " + C.describe(e.target), { by: who(e) }); } catch (x) {} }, true);
    window.addEventListener("invalid", (e) => { try { emit("page", "warn", 'The browser refused "' + (questionOf(e.target) || C.describe(e.target)).slice(0, 160) + '": ' + e.target.validationMessage, { el: C.describe(e.target), holds: C.fieldValue(e.target, shown(e.target)) }); } catch (x) {} }, true);
    window.addEventListener("paste", () => emit("dom", "debug", "You pasted text"), true);
  }

  // ---- requests made by the extension's scripts ---------------------------------------
  const isAi = (u) => /saveQuestions|answers|openai|gpt|generate/i.test(u);
  function parse(t) { if (typeof t !== "string") return t; try { return JSON.parse(t); } catch (e) { return t; } }
  function netDone(method, url, status, ms, reqBody, resText, err) {
    url = C.scrubString(String(url || ""));
    const lazy = /lazyapply\.com/.test(url);
    const lvl = err ? "error" : status >= 500 || status === 0 ? "error" : status >= 400 ? "warn" : lazy ? "info" : "debug";
    const cat = lazy && isAi(url) ? "ai" : "net";
    const msg = method + " " + (err ? "FAILED" : status) + " " + ms + "ms " + url.replace(/^https?:\/\//, "").slice(0, 160) + (err ? ": " + err : "");
    emit(cat, lvl, msg, lazy || lvl !== "debug" ? { request: parse(reqBody), response: parse(resText) } : undefined);
  }
  try {
    const of = self.fetch;
    if (typeof of === "function" && !of.__lazyDbg) {
      const f = function (input, init) {
        const url = typeof input === "string" ? input : (input && input.url) || String(input);
        const method = ((init && init.method) || (input && input.method) || "GET").toUpperCase();
        const body = init && typeof init.body === "string" ? init.body : undefined;
        const t = Date.now();
        const p = of.apply(this, arguments);
        p.then((res) => {
          if (/lazyapply\.com/.test(url)) res.clone().text().then((txt) => netDone(method, url, res.status, Date.now() - t, body, txt)).catch(() => netDone(method, url, res.status, Date.now() - t, body));
          else netDone(method, url, res.status, Date.now() - t, undefined);
        }, (e) => netDone(method, url, 0, Date.now() - t, body, undefined, (e && e.message) || String(e)));
        return p;
      };
      f.__lazyDbg = true;
      self.fetch = f;
    }
  } catch (e) {}
  try {
    const X = XMLHttpRequest.prototype;
    const oo = X.open, osd = X.send;
    if (!oo.__lazyDbg) {
      X.open = function (m, u) { try { this.__lazyDbg = { m: String(m || "GET").toUpperCase(), u: String(u) }; } catch (e) {} return oo.apply(this, arguments); };
      X.open.__lazyDbg = true;
      X.send = function (body) {
        const info = this.__lazyDbg;
        if (info) {
          const t = Date.now();
          this.addEventListener("loadend", () => {
            let txt;
            try { if (/lazyapply\.com/.test(info.u) && (this.responseType === "" || this.responseType === "text")) txt = this.responseText; } catch (e) {}
            netDone(info.m, info.u, this.status, Date.now() - t, typeof body === "string" ? body : undefined, txt, this.status === 0 ? "network error or blocked" : "");
          });
        }
        return osd.apply(this, arguments);
      };
    }
  } catch (e) {}

  // ---- error messages shown on the page ---------------------------------------
  const ERR_SEL = '[role="alert"], [aria-live="assertive"], .error, .errors, .error-message, .field-error, .invalid-feedback, .helper-text--error, [data-automation-id*="error" i], [data-automation-id*="Error"], [class*="error" i]:not(input):not(textarea):not(select):not(body):not(html), [id*="error" i]:not(input)';
  const seenErr = new Set();
  let errScan = null;
  function visible(el) { try { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; } catch (e) { return false; } }
  function scanErrors() {
    errScan = null;
    if (mode === "off" || seenErr.size > 300) return;
    try {
      for (const el of document.querySelectorAll(ERR_SEL)) {
        if (el.querySelector(ERR_SEL)) continue; // the innermost one
        const t = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
        if (t.length < 3 || t.length > 300 || seenErr.has(t) || !visible(el)) continue;
        seenErr.add(t);
        const field = el.closest("[role=group], fieldset, .field, .form-group, [data-automation-id*='formField'], .application-question, .field-wrapper");
        emit("page", "warn", "Page shows: " + t, field ? { near: C.clip((field.innerText || "").replace(/\s+/g, " "), 200) } : undefined);
      }
    } catch (e) {}
  }
  try {
    new MutationObserver(() => { if (!errScan) errScan = setTimeout(scanErrors, 900); }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-invalid", "class", "style", "hidden"] });
  } catch (e) {}

  // ---- form snapshots ---------------------------------------------------------------
  // Fields inside web components (SmartRecruiters and others) count too.
  function deepAll(sel, root, out, depth) {
    root = root || document; out = out || []; depth = depth || 0;
    try {
      for (const el of root.querySelectorAll(sel)) out.push(el);
      if (depth < 6) for (const el of root.querySelectorAll("*")) if (el.shadowRoot) deepAll(sel, el.shadowRoot, out, depth + 1);
    } catch (e) {}
    return out;
  }
  const GROUP = "fieldset, [role=radiogroup], [role=group], [data-automation-id^='formField'], .application-question, .field, .field-wrapper, .form-group, [class*='fieldEntry'], [class*='question' i], li";
  // The option a tick box or radio stands for.
  function optionOf(el) {
    try {
      const l = (el.labels && el.labels[0]) || el.closest("label");
      return clean((l && l.textContent) || el.getAttribute("aria-label") || (el.value !== "on" ? el.value : "")).slice(0, 300);
    } catch (e) { return ""; }
  }
  // The question a field answers, in full (not only the option's own label).
  function questionOf(el) {
    try {
      const type = String(el.type || "").toLowerCase();
      const own = clean(C.labelOf(el));
      if (type === "radio" || type === "checkbox") {
        const box = el.closest("fieldset, [role=radiogroup], [role=group], [data-automation-id^='formField'], .application-question, .field-wrapper, [class*='fieldEntry']");
        if (box) {
          const by = box.getAttribute("aria-labelledby");
          const byT = by ? clean(by.split(/\s+/).map((i) => (box.ownerDocument.getElementById(i) || {}).textContent || "").join(" ")) : "";
          const h = box.querySelector("legend, .application-label, [class*='label' i]:not(label), [class*='title' i]");
          const q = byT || clean(h && !h.contains(el) ? h.textContent : "") || clean(box.getAttribute("aria-label"));
          if (q && q !== optionOf(el)) return q.slice(0, 600);
        }
      }
      if (own.length < 158) return own;
      // labelOf cuts at 160: the whole question.
      const l = (el.labels && el.labels[0]) || null;
      return clean(l && l.textContent).slice(0, 600) || own;
    } catch (e) { return clean(C.labelOf(el)); }
  }
  // What the page says is wrong with this very field.
  function complaint(el) {
    try {
      const ids = ((el.getAttribute("aria-describedby") || "") + " " + (el.getAttribute("aria-errormessage") || "")).trim().split(/\s+/).filter(Boolean);
      for (const i of ids) { const x = el.ownerDocument.getElementById(i); const t = clean(x && x.textContent); if (t && /error|required|invalid|must|please|enter|select/i.test(t + " " + (x.className || "") + " " + i) && visible(x)) return t.slice(0, 200); }
      const box = el.closest("[data-automation-id^='formField'], fieldset, .field, .field-wrapper, .form-group, .application-question");
      const m = box && box.querySelector("[data-automation-id='errorMessage'], .helper-text--error, .invalid-feedback, .field-error, .error-message, [role=alert]");
      if (m && visible(m)) return clean(m.textContent).slice(0, 200);
    } catch (e) {}
    return "";
  }
  function readForm() {
    const fields = [], groups = new Map();
    for (const el of deepAll("input, textarea, select, [role=combobox], [contenteditable=true], button[aria-haspopup=listbox], [role=radio], [role=checkbox], [role=switch]")) {
      if (fields.length >= 480) break;
      const tag = el.tagName, isDrop = tag === "BUTTON";
      const role = el.getAttribute("role") || "";
      const type = isDrop ? "dropdown" : String(tag === "SELECT" ? "select" : tag === "TEXTAREA" ? "textarea" : tag === "INPUT" ? el.type || "text" : role || "text").toLowerCase();
      if (/^(hidden|submit|button|image|reset)$/.test(type)) continue;
      const vis = visible(el);
      const tick = /^(radio|checkbox|switch)$/.test(type);
      if (!vis && type !== "file" && !tick) continue;
      if (tick && tag !== "INPUT" && el.querySelector("input")) continue;
      let q = questionOf(el) || clean(el.getAttribute("aria-label")) || C.describe(el);
      const starred = /\*|\(required\)/i.test(q) || /\*\s*$/.test(C.labelOf(el));
      const req = !!(el.required || el.getAttribute("aria-required") === "true" || starred);
      const wrong = complaint(el);
      const invalid = el.getAttribute("aria-invalid") === "true" || !!wrong;
      if (tick) {
        const on = tag === "INPUT" ? el.checked : el.getAttribute("aria-checked") === "true";
        const opt = optionOf(el) || clean(el.textContent);
        const key = type === "radio" ? "r:" + (el.name || q) : q === opt || !q ? "c:" + opt + fields.length : "c:" + (el.closest(GROUP) ? q : el.name || q);
        let gr = groups.get(key);
        if (!gr) { gr = { label: q.slice(0, 600), type, options: [], picked: [], required: undefined, hidden: true }; groups.set(key, gr); fields.push(gr); }
        gr.options.push(opt.slice(0, 160));
        if (on) gr.picked.push(opt.slice(0, 300) || "ticked");
        if (req) gr.required = true;
        if (invalid) { gr.invalid = true; if (wrong) gr.error = wrong; }
        const l = (el.labels && el.labels[0]) || el.parentElement;
        if (vis || (l && visible(l))) gr.hidden = undefined;
        continue;
      }
      let v = shown(el);
      if (isDrop && /^(select one|select|choose one|please select|-+|select\.\.\.)?$/i.test(v)) v = "";
      const f = { label: q.slice(0, 600), type, required: req || undefined, value: C.fieldValue(el, String(v || "").trim()), empty: !String(v || "").trim() || undefined, invalid: invalid || undefined, error: wrong || undefined, disabled: el.disabled || undefined, hidden: !vis || undefined };
      if (tag === "SELECT") f.options = Array.prototype.slice.call(el.options, 0, 60).map((o) => clean(o.text).slice(0, 100));
      if (el.maxLength > 0 && el.maxLength < 100000) { f.max = el.maxLength; if (String(v || "").length >= el.maxLength) f.full = true; }
      fields.push(f);
    }
    for (const x of groups.values()) {
      x.value = x.picked.length ? (x.options.length === 1 && x.picked[0] === x.label ? "ticked" : x.picked.join(" + ")) : "";
      x.empty = x.picked.length ? undefined : true;
      if (x.options.length < 2) delete x.options;
      delete x.picked;
    }
    return fields;
  }
  function snapshot(why) {
    const out = { why, url: location.href.slice(0, 300), title: document.title.slice(0, 160), frame: TOP ? "top" : "iframe" };
    try {
      const h = document.querySelector("h1, h2");
      if (h) out.heading = clean(h.textContent).slice(0, 160);
      out.step = stepNow() || undefined;
      const fields = readForm();
      out.fields = fields;
      out.requiredEmpty = fields.filter((f) => f.required && f.empty && !f.hidden).map((f) => f.label.slice(0, 200));
      out.errors = errorsNow();
      out.buttons = Array.prototype.filter.call(deepAll("button, [role=button], input[type=submit], a.btn, a[class*='button' i]"), visible).slice(0, 60).map((b) => clean(b.innerText || b.value || b.getAttribute("aria-label")).slice(0, 60) + (b.disabled ? " (off)" : "")).filter(Boolean);
      out.text = C.clip(clean(document.body && document.body.innerText), 3000);
      out.iframes = document.querySelectorAll("iframe").length;
    } catch (e) { out.snapshotError = String(e && e.message); }
    return out;
  }
  // The answer sheet: every question on this page with the answer it holds,
  // written down before each Next / Save / Submit and when the page is left.
  let lastSheet = "";
  function sheet(why) {
    if (mode === "off" || !WATCH) return;
    try {
      const fields = readForm().filter((f) => !f.hidden || f.value);
      if (!fields.length) return;
      const key = JSON.stringify([location.pathname, stepNow(), fields]);
      if (key === lastSheet) return;
      lastSheet = key;
      const bad = fields.filter((f) => f.required && f.empty), wrong = fields.filter((f) => f.error || f.invalid);
      emit("sheet", bad.length || wrong.length ? "warn" : "info", why + ": " + fields.filter((f) => f.value).length + " of " + fields.length + " questions answered" + (bad.length ? ", required and empty: " + bad.slice(0, 6).map((f) => f.label.slice(0, 120)).join(" | ") : "") + (wrong.length ? ", marked wrong by the page: " + wrong.slice(0, 6).map((f) => f.label.slice(0, 80) + (f.error ? " (" + f.error + ")" : "")).join(" | ") : ""), { why, step: stepNow(), url: location.href.slice(0, 300), title: document.title.slice(0, 160), fields });
    } catch (e) { emit("sheet", "warn", "The answers could not be read: " + (e && e.message)); }
  }
  let lastShot = 0;
  function shot(why) {
    if (mode === "off") return;
    if (!TOP && !document.querySelector("form, input, textarea, select")) return; // empty frames say nothing
    lastShot = Date.now();
    const s = snapshot(why);
    emit("snapshot", s.requiredEmpty && s.requiredEmpty.length ? "warn" : "info", why + ": " + (s.fields ? s.fields.length : 0) + " fields" + (s.requiredEmpty && s.requiredEmpty.length ? ", required and empty: " + s.requiredEmpty.slice(0, 4).join(" | ") : "") + (s.errors && s.errors.length ? ", errors shown: " + s.errors.slice(0, 3).join(" | ") : ""), s);
  }
  function shotSoon(why) { if (Date.now() - lastShot > 15000) setTimeout(() => shot(why), 300); }

  chrome.runtime.onMessage.addListener((req, sender, sendResponse) => {
    if (!req || req.type !== "LAZY_DBG_SNAPSHOT") return;
    sheet(req.why || "Snapshot");
    shot(req.why || "Snapshot");
    send();
    if (TOP) sendResponse({ ok: true });
  });

  // ---- page loads and address changes -------------------------------------------------
  let href = location.href;
  if (TOP) emit("nav", "debug", "Recorder started on " + href.slice(0, 200) + " (" + document.readyState + ")");
  window.addEventListener("load", () => {
    if (TOP) emit("nav", "info", "Page loaded: " + document.title.slice(0, 120) + " — " + location.href.slice(0, 200));
    setTimeout(() => shot("Page loaded"), 4000);
  });
  setInterval(() => {
    if (location.href !== href) {
      emit("nav", "info", "Address changed: " + location.href.slice(0, 250));
      lastSheet = "";
      href = location.href;
      seenErr.clear();
      setTimeout(() => shot("Address changed"), 3000);
    }
  }, 1000);
  window.addEventListener("beforeunload", () => { if (endLast) endLast(); sheet("When the page was left"); if (TOP) emit("nav", "debug", "Leaving page " + location.href.slice(0, 200)); send(); });
  document.addEventListener("visibilitychange", () => emit("nav", "debug", "Page " + document.visibilityState));

  // ---- events from the extension's main-world scripts (dashboard search) --------------
  window.addEventListener("message", (e) => {
    const d = e && e.data;
    if (e.source !== window || !d || d.__lazyDbg !== 1) return;
    emit(String(d.cat || "page").slice(0, 20), ["error", "warn", "info", "debug"].includes(d.lvl) ? d.lvl : "info", d.msg, d.data);
  });

  self.__lazyDbg = { log: (cat, lvl, msg, data) => emit(cat, lvl, msg, data), snapshot: shot, flush: send, get mode() { return mode; } };
})();
