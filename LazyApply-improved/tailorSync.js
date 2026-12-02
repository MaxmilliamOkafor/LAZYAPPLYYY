/*
 * Working next to Job Genie (the user's own CV tailoring extension).
 *
 * LazyApply fills and submits; Job Genie tailors the CV and cover letter and
 * puts them on the form. Job Genie marks the page while it is tailoring or
 * attaching (data-jobgenie-tailor="working|time"), so Submit waits for it, up
 * to 90 seconds. Without Job Genie there is no mark and nothing waits.
 */
(function () {
  "use strict";
  const g = typeof globalThis !== "undefined" ? globalThis : window;
  if (g.__lazyTailor) return;
  const MAX = 90000, FRESH = 100000;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = (m) => { try { if (self.__lazyDbg) self.__lazyDbg.log("field", "info", "Job Genie: " + m); } catch (e) {} };
  let used = 0, page = "", far = 0;
  const here = () => {
    const m = /^working\|(\d+)$/.exec(document.documentElement.getAttribute("data-jobgenie-tailor") || "");
    return !!m && Date.now() - Number(m[1]) < FRESH;
  };
  // An application form in a frame: the mark may be on the page around it.
  function askFar() {
    if (window === window.top) return Promise.resolve(false);
    return new Promise((res) => {
      try { chrome.runtime.sendMessage({ type: "LAZY_TAILOR_STATE" }, (r) => { void chrome.runtime.lastError; res(!!(r && r.working)); }); } catch (e) { res(false); }
      setTimeout(() => res(false), 1500);
    });
  }
  let asking = 0;
  const refresh = () => { if (window === window.top || Date.now() - asking < 1200) return; asking = Date.now(); askFar().then((w) => { far = w ? Date.now() : 0; }); };
  const working = () => { refresh(); return here() || (!!far && Date.now() - far < 10000); };
  const budget = () => { if (page !== location.pathname) { page = location.pathname; used = 0; } return MAX - used; };
  /** Is Submit to wait now? */
  const pending = () => budget() > 0 && working();
  let going = null;
  function wait() {
    if (going) return going;
    going = (async () => {
      const t0 = Date.now(), max = budget();
      if (window !== window.top) { refresh(); await sleep(1300); }
      if (!pending()) return false;
      log("tailoring your CV; Submit waits for it (90 s at most)");
      while (working() && Date.now() - t0 < max) await sleep(400);
      used += Date.now() - t0;
      log(working() ? "still tailoring after 90 s: going on with the CV on the form" : "finished after " + Math.round((Date.now() - t0) / 1000) + " s");
      await sleep(800);
      return true;
    })().finally(() => { going = null; });
    return going;
  }
  g.__lazyTailor = { working, pending, wait };
})();
