/*
 * Awake timers: keeps the application script moving in a tab that is not in
 * view (several tabs applying at once, a covered or minimised window).
 *
 * Chrome slows the timers of a hidden page to once a second, and after five
 * minutes to once a MINUTE for chains of timers. The application script is
 * made of such chains (click, wait, type, wait ...), so a tab that was not in
 * front looked frozen. While the page is hidden, this file asks the
 * extension's background to time the waits instead (its timers are not
 * slowed) and runs the step when the answer comes back.
 *
 * Only the extension's own script world is touched, never the page's timers.
 * While the page is in view, the browser's own timers are used, unchanged.
 */
(function () {
  "use strict";
  if (window.__lazyAwakeTimers) return;
  // Only in the extension's own script world (never the page's).
  try { if (!(chrome && chrome.runtime && chrome.runtime.id && chrome.runtime.connect)) return; } catch (e) { return; }
  window.__lazyAwakeTimers = true;

  const native = {
    setTimeout: window.setTimeout.bind(window),
    clearTimeout: window.clearTimeout.bind(window),
    setInterval: window.setInterval.bind(window),
    clearInterval: window.clearInterval.bind(window),
  };
  const ID0 = 2000000000; // our ids never collide with the browser's
  let seq = ID0;
  const jobs = new Map(); // id -> { fn, args, ms, due, every, nativeId }
  let port = null;

  const hidden = () => document.visibilityState === "hidden";

  function connect() {
    if (port) return port;
    try {
      port = chrome.runtime.connect({ name: "lazy-awake-timers" });
    } catch (e) {
      port = null;
      return null;
    }
    port.onMessage.addListener((m) => {
      const j = m && jobs.get(m.id);
      // A late answer for a wait the backup timer already ran is ignored.
      if (j && !j.nativeId && Date.now() >= j.due - 50) fire(m.id, j);
    });
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      port = null;
      // The background restarted: ask again for every wait still running.
      const now = Date.now();
      for (const [id, j] of jobs) if (!j.nativeId) send(id, Math.max(0, j.due - now));
    });
    return port;
  }

  function send(id, ms) {
    const j = jobs.get(id);
    if (!j) return;
    const p = connect();
    try {
      if (!p) throw new Error("no port");
      p.postMessage({ id, ms });
      // Backup: if the background's answer never comes (9 Dec run: three
      // Ashby jobs filled, then sat until the 5-minute timeout), the
      // browser's own timer runs the wait. Slowed in a hidden tab, so it can
      // be late, but the job never stops for good.
      if (j.backupId) native.clearTimeout(j.backupId);
      const due = j.due;
      j.backupId = native.setTimeout(() => { if (jobs.get(id) === j && !j.nativeId && j.due === due) fire(id, j); }, ms + 2000);
    } catch (e) {
      // Extension reloaded or unreachable: fall back to the browser's timer.
      port = null;
      j.nativeId = native.setTimeout(() => fire(id, j), ms);
    }
  }

  function run(j) {
    if (typeof j.fn === "function") j.fn.apply(window, j.args);
    else (0, eval)(String(j.fn)); // string form, as setTimeout allows
  }

  function fire(id, j) {
    if (j.backupId) { native.clearTimeout(j.backupId); j.backupId = 0; }
    if (j.every == null) jobs.delete(id);
    else {
      j.due = Date.now() + j.every;
      j.nativeId = 0;
      schedule(id, j);
    }
    try {
      run(j);
    } catch (e) {
      native.setTimeout(() => { throw e; }, 0); // report, never break the loop
    }
  }

  function schedule(id, j) {
    const ms = Math.max(0, j.due - Date.now());
    if (hidden()) send(id, ms);
    else j.nativeId = native.setTimeout(() => fire(id, j), ms);
  }

  function add(fn, ms, args, repeat) {
    ms = Math.max(0, Number(ms) || 0);
    const id = ++seq;
    const j = { fn, args, ms, due: Date.now() + ms, every: repeat ? Math.max(4, ms) : null, nativeId: 0 };
    jobs.set(id, j);
    schedule(id, j);
    return id;
  }

  function clear(id) {
    if (typeof id === "number" && id > ID0) {
      const j = jobs.get(id);
      if (j) {
        jobs.delete(id);
        if (j.nativeId) native.clearTimeout(j.nativeId);
        if (j.backupId) native.clearTimeout(j.backupId);
      }
      return;
    }
    native.clearTimeout(id);
    native.clearInterval(id);
  }

  window.setTimeout = function (fn, ms) {
    // Zero-delay ticks are not slowed in the same way: leave them native.
    // Any other wait is kept here, so one still running when the tab is
    // covered moves to the background instead of being slowed.
    if (!(Number(ms) > 0)) return native.setTimeout.apply(null, arguments);
    return add(fn, ms, Array.prototype.slice.call(arguments, 2), false);
  };
  // Repeating waits are always kept here, even when set while in view: a
  // Workday page starts its checks at load (often in front), then the tab is
  // covered and Chrome ran them once a minute (9 Dec: the "filled but
  // required" salary fix never got a turn before the 25 s stuck check left
  // Sanofi, AT&T, JLL and Harris). Each turn is timed by the browser while in
  // view and by the background while hidden.
  window.setInterval = function (fn, ms) {
    return add(fn, ms, Array.prototype.slice.call(arguments, 2), true);
  };
  window.clearTimeout = clear;
  window.clearInterval = clear;

  // Back in view: hand the waits still running back to the browser.
  document.addEventListener("visibilitychange", () => {
    const now = Date.now();
    if (hidden()) {
      // Going out of view: waits this file holds on a browser timer move to
      // the background, so they are not slowed from here on.
      for (const [id, j] of jobs) {
        if (!j.nativeId) continue;
        native.clearTimeout(j.nativeId);
        j.nativeId = 0;
        send(id, Math.max(0, j.due - now));
      }
      return;
    }
    for (const [id, j] of jobs) {
      if (j.nativeId) continue;
      j.nativeId = native.setTimeout(() => fire(id, j), Math.max(0, j.due - now));
    }
  });

  window.__lazyAwake = { native, pending: () => jobs.size };
})();
