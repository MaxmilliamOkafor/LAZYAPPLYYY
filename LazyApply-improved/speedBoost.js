/*
 * Speed Boost — shortens the fixed pauses the automation scripts take between
 * steps (click, wait 2s, type, wait 1s, ...).
 *
 * Runs first in the extension's own script world on job sites, so only the
 * extension's timers are touched, never the page's.
 *
 *  - Pauses of 250 ms – 3 s are multiplied by a per-site factor.
 *  - Shorter timers (polling) and longer ones (safety timeouts, "give up
 *    after 15 s") are left exactly as they are.
 *  - Sites that challenge fast robots (LinkedIn, Indeed, Glassdoor, ...) get
 *    a gentler factor than plain application forms.
 *
 * To change the speed, set `lazySpeedFactor` in chrome.storage.local:
 * 1 = original speed, 0.5 = pauses halved. Values are kept within 0.35 – 1.
 */
(function () {
  "use strict";
  if (window.__lazySpeedBoost) return;
  window.__lazySpeedBoost = true;

  const host = location.hostname;
  const SIMPLE_FORMS = /(greenhouse\.io|lever\.co|ashbyhq\.com|rippling\.com|vivahr\.com|wellfound\.com)$/i;
  const ACCOUNT_FORMS = /(myworkdayjobs\.com|icims\.com)$/i;
  const DEFAULT_FACTOR = SIMPLE_FORMS.test(host) ? 0.5 : ACCOUNT_FORMS.test(host) ? 0.65 : 0.8;

  const MIN_SCALED = 250; // pauses shorter than this are not touched
  const MAX_SCALED = 3000; // pauses longer than this are not touched
  const FLOOR = 200; // a scaled pause is never shorter than this

  let factor = DEFAULT_FACTOR;
  const clamp = (v) => Math.min(1, Math.max(0.35, v));

  let base = DEFAULT_FACTOR;
  let panelSpeed = 1; // the panel's 1x / 1.5x / 2x / 3x
  const apply = () => { factor = clamp(base / (panelSpeed > 0 ? panelSpeed : 1)); };
  try {
    chrome.storage.local.get(["lazySpeedFactor", "lazyAutomationSpeed"], (r) => {
      if (chrome.runtime.lastError) return;
      const v = Number(r && r.lazySpeedFactor);
      // The user's value is the speed on simple forms; other sites keep
      // their extra caution on top of it.
      if (v > 0) base = clamp(v * (DEFAULT_FACTOR / 0.5));
      panelSpeed = Number(r && r.lazyAutomationSpeed) || 1;
      apply();
    });
    chrome.storage.onChanged.addListener((c, area) => {
      if (area === "local" && c.lazyAutomationSpeed) { panelSpeed = Number(c.lazyAutomationSpeed.newValue) || 1; apply(); }
    });
  } catch (e) {}

  const nativeSetTimeout = window.setTimeout;

  window.setTimeout = function (fn, delay) {
    if (typeof delay === "number" && delay >= MIN_SCALED && delay <= MAX_SCALED && factor < 1) {
      const args = Array.prototype.slice.call(arguments);
      args[1] = Math.max(FLOOR, Math.round(delay * factor));
      return nativeSetTimeout.apply(window, args);
    }
    return nativeSetTimeout.apply(window, arguments);
  };

  // Is anything on the page visibly still working (upload, spinner)?
  const BUSY =
    '[aria-busy="true"], [role="progressbar"], progress, ' +
    '[class*="uploading" i], [class*="spinner" i], [class*="loading" i], [class*="progress" i]';
  // Many pages carry an element named "loading" / "progress" that is always
  // there (Lever's location box, step bars): the wait ran to its 15 s limit on
  // every job. One that looks exactly the same for STILL_MS is decoration,
  // unless it is moving (a running animation) or says aria-busy.
  const STILL_MS = 1500;
  const seenBusy = new Map(); // element -> [look, since]
  const moving = (el) => {
    try { return !!el.getAnimations && el.getAnimations({ subtree: true }).some((a) => a.playState === "running"); } catch (e) { return false; }
  };
  function pageBusy() {
    try {
      const now = Date.now();
      for (const el of document.querySelectorAll(BUSY)) {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (!(r.width > 1 && r.height > 1) || cs.visibility === "hidden" || cs.opacity === "0") continue;
        if (el.getAttribute("aria-busy") === "true" || moving(el)) return true;
        const look = [Math.round(r.width), Math.round(r.height), el.getAttribute("aria-valuenow"), (el.textContent || "").length].join("|");
        const was = seenBusy.get(el);
        if (!was || was[0] !== look) { seenBusy.set(el, [look, now]); return true; }
        if (now - was[1] < STILL_MS) return true;
      }
    } catch (e) {}
    return false;
  }

  /** iCIMS job page: resolves as soon as its Apply link is there (maxMs at most). */
  window.__lazyIcimsReady = function (maxMs) {
    return new Promise((resolve) => {
      const started = Date.now();
      (function tick() {
        let ready = false;
        try {
          const fr = document.querySelector("iframe#icims_content_iframe");
          const d = fr ? fr.contentDocument : document;
          ready = !!d && d.readyState === "complete" && Array.from(d.querySelectorAll("a[title]")).some((a) => a.title.includes("Apply"));
        } catch (e) {}
        if (ready || Date.now() - started >= maxMs) return resolve();
        nativeSetTimeout(tick, 150);
      })();
    });
  };

  /**
   * Used in place of a long fixed pause: waits at least `minMs`, then returns
   * as soon as the page has looked idle for a full second, and never waits
   * longer than `maxMs` (the pause it replaces).
   */
  window.__lazySettle = function (minMs, maxMs) {
    return new Promise((resolve) => {
      const started = Date.now();
      let quietSince = 0;
      (function tick() {
        const now = Date.now();
        const waited = now - started;
        if (waited >= maxMs) return resolve();
        if (pageBusy()) quietSince = 0;
        else if (!quietSince) quietSince = now;
        if (waited >= minMs && quietSince && now - quietSince >= 1000) return resolve();
        nativeSetTimeout(tick, 200);
      })();
    });
  };
})();
