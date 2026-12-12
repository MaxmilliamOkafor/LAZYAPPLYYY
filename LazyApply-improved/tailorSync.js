/*
 * Working next to Job Genie (the user's own CV tailoring extension).
 *
 * LazyApply fills and submits; Job Genie tailors the CV and cover letter and
 * puts them on the form. Job Genie marks the page from the moment it starts
 * until both tailored documents are attached
 * (data-jobgenie-tailor="working|time"). Every Submit LazyApply presses waits
 * for that mark to clear: the tailoring is never cut short. The job's own time
 * limit is held while it waits, so a slow tailoring is not "Application took
 * too long". A ceiling of 6 minutes only guards against a Job Genie that
 * stopped answering; without Job Genie there is no mark and nothing waits.
 */
(function () {
  "use strict";
  const g = typeof globalThis !== "undefined" ? globalThis : window;
  if (g.__lazyTailor) return;
  const MAX = 6 * 60000, FRESH = 100000;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = (m) => { try { if (self.__lazyDbg) self.__lazyDbg.log("field", "info", "Job Genie: " + m); } catch (e) {} };
  let used = 0, page = "", far = 0;
  const markOf = (d) => { try { return (d && d.documentElement && d.documentElement.getAttribute("data-jobgenie-tailor")) || ""; } catch (e) { return ""; } };
  const fresh = (v) => { const m = /^working\|(\d+)$/.exec(v || ""); return !!m && Date.now() - Number(m[1]) < FRESH; };
  const here = () => { if (fresh(markOf(document))) return true; try { return window.top !== window && fresh(markOf(window.top.document)); } catch (e) { return false; } };
  // An application form in another site's frame: the mark is on the page around it.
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
  // The job's clock does not run while it waits for Job Genie.
  const hold = () => { try { chrome.runtime.sendMessage({ type: "LAZY_TAILOR_HOLD" }, () => void chrome.runtime.lastError); } catch (e) {} };
  /** Is Submit to wait now? */
  const pending = () => budget() > 0 && working();
  let going = null;
  function wait(say) {
    if (going) return going;
    going = (async () => {
      const t0 = Date.now(), max = budget();
      if (window !== window.top) { refresh(); await sleep(1300); }
      if (!pending()) return false;
      log("tailoring your CV and cover letter; Submit waits until both are attached");
      try { say && say({ automationControlMessageMain: "Waiting for Job Genie to finish tailoring your CV and cover letter...", automationControlMessage: "Submit waits until both are attached", automationControlProgressBar: false }); } catch (e) {}
      let beat = 0;
      while (working() && Date.now() - t0 < max) {
        if (Date.now() - beat > 10000) { beat = Date.now(); hold(); }
        await sleep(500);
      }
      used += Date.now() - t0;
      hold();
      log(working() ? "Job Genie gave no answer for 6 minutes: going on with the CV on the form" : "finished after " + Math.round((Date.now() - t0) / 1000) + " s");
      // The page settles after the attach (file names drawn, uploads sent).
      await sleep(1500);
      return true;
    })().finally(() => { going = null; });
    return going;
  }
  g.__lazyTailor = { working, pending, wait, MAX };
})();
