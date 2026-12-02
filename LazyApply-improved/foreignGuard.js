/*
 * Keeps LazyApply's form filling out of other extensions' panels.
 *
 * Another extension ("ATS TAILOR") adds its own panel to job pages, with
 * inputs such as #ua-url, #ua-resp-search, #ua-selall ("Select all") and a
 * hidden #ua-resume-file. LazyApply's scripts look for "every input on the
 * page", so they typed into that panel, read its "Queue (9)" box as a job
 * question, and attached the resume to its hidden file box instead of the
 * job's (the job's resume field then stayed empty and the job was skipped).
 *
 * This runs first in LazyApply's own script world (content scripts have their
 * own copy of the DOM functions, so the page and other extensions are not
 * affected) and leaves such elements out of querySelector / querySelectorAll
 * results. A result with nothing foreign in it is returned unchanged.
 */
(function () {
  "use strict";
  const g = typeof globalThis !== "undefined" ? globalThis : window;
  if (g.__lazyForeignGuard || typeof Element === "undefined") return;
  g.__lazyForeignGuard = true;

  // Other extensions' UI. Add a selector here when another one shows up.
  const FOREIGN = '[id^="ua-"], [id*="ats-tailor" i], [class*="ats-tailor" i], [id*="optimhire" i], [class*="optimhire" i], #ats-auto-banner, #ats-success-ribbon, [id^="jg-"]';
  const isForeign = (el) => {
    try { return !!(el && el.nodeType === 1 && el.closest(FOREIGN)); } catch (e) { return false; }
  };

  function wrap(proto) {
    const qsa = proto.querySelectorAll;
    const qs = proto.querySelector;
    if (!qsa || qsa.__lazyGuard) return;
    const guardedAll = function (sel) {
      const list = qsa.call(this, sel);
      let foreign = false;
      for (let i = 0; i < list.length; i++) if (isForeign(list[i])) { foreign = true; break; }
      if (!foreign) return list;
      const out = Array.prototype.filter.call(list, (el) => !isForeign(el));
      out.item = (i) => out[i] || null;
      return out;
    };
    guardedAll.__lazyGuard = true;
    proto.querySelectorAll = guardedAll;
    proto.querySelector = function (sel) {
      const el = qs.call(this, sel);
      if (!el || !isForeign(el)) return el;
      return guardedAll.call(this, sel)[0] || null;
    };
  }
  wrap(Document.prototype);
  wrap(Element.prototype);
  if (typeof DocumentFragment !== "undefined") wrap(DocumentFragment.prototype);
  g.__lazyForeign = { isForeign, FOREIGN };
})();
