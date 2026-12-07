/*
 * Choosing an option only when it is the answer.
 *
 * LazyApply's scripts fell back to the FIRST option of a list whenever the
 * answer was missing or not in it: school "Acadia University", degree
 * "Associate's Degree", Hispanic "Yes", "Yes" to needing sponsorship. These
 * helpers return the option that says the answer, or -1 / null: the question
 * is then left to the rules (ghFix.js) and to you.
 *
 * Also here: telling LazyApply's own clicks from other extensions' clicks,
 * keeping the chosen resume at hand, and waiting for a captcha only when one
 * can be seen (it is never solved or got around here).
 */
(function () {
  "use strict";
  const g = typeof globalThis !== "undefined" ? globalThis : window;
  if (g.__lazyPick) return;
  const norm = (s) => String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/['’]s\b/g, "s").replace(/[^a-z0-9+#]+/g, " ").trim();
  const NEG = /\b(no|not|never|none|neither|nor|don t|dont|do not|without|non|cannot|can t|unable|decline|prefer not)\b/;
  const YES = /^(yes|true|y|agree|i agree|checked|on|accept|i accept|i consent|consent|confirm|i confirm|acknowledge|i acknowledge)$/;

  /** Index of the option that says `want`, or -1. */
  function pick(texts, want) {
    const list = Array.from(texts || [], norm);
    const w = norm(want);
    if (!w) return -1;
    let i = list.indexOf(w);
    if (i >= 0) return i;
    const only = (f) => { const h = []; list.forEach((o, k) => { if (o && f(o)) h.push(k); }); return h.length === 1 ? h[0] : -1; };
    if (w === "yes" || w === "no" || w === "true" || w === "false") {
      const y = w === "yes" || w === "true";
      return only((o) => o.split(" ")[0] === (y ? "yes" : "no") || o === (y ? "true" : "false"));
    }
    if (w.length < 3) return -1;
    const sameSign = (o) => NEG.test(o) === NEG.test(w);
    // "Ireland" -> "Ireland +353"; "Master's Degree" -> "Master's Degree (MSc)".
    i = only((o) => o.startsWith(w + " ") && sameSign(o));
    if (i >= 0) return i;
    // "Computer Science and AI" -> "Computer Science". Not for a single word such as "Engineering".
    const within = [];
    list.forEach((o, k) => { if (o.split(" ").length >= 2 && (w.startsWith(o + " ") || (" " + w + " ").includes(" " + o + " ")) && sameSign(o)) within.push(k); });
    if (within.length) {
      within.sort((a, b) => list[b].length - list[a].length);
      if (within.length === 1 || list[within[0]].length > list[within[1]].length) return within[0];
    }
    return -1;
  }
  /** A box that stands alone ("I agree") is ticked by an answer that says yes. */
  function pickBox(texts, want) {
    const i = pick(texts, want);
    if (i >= 0) return i;
    return (texts || []).length === 1 && YES.test(norm(want)) ? 0 : -1;
  }
  const pickEl = (els, want) => { const l = Array.from(els || []); const i = pick(l.map((e) => e.textContent), want); return i >= 0 ? l[i] : null; };
  /** The option for a place: its first part is the city itself ("Lucan", not "Lucan Heights"). */
  function pickCity(els, city, country) {
    const c = norm(city), k = norm(country);
    if (!c) return null;
    const l = Array.from(els || []);
    const same = l.filter((e) => norm(String(e.textContent).split(",")[0]) === c);
    const inCountry = same.filter((e) => k && (" " + norm(e.textContent) + " ").includes(" " + k + " "));
    return k ? inCountry[0] || null : same.length === 1 ? same[0] : null;
  }

  // Clicks made by LazyApply go through its own copy of these functions (each
  // extension and the page have their own), so anything else is not ours.
  let own = 0;
  try {
    const c = HTMLElement.prototype.click;
    HTMLElement.prototype.click = function () { own++; try { return c.apply(this, arguments); } finally { own--; } };
    const d = EventTarget.prototype.dispatchEvent;
    EventTarget.prototype.dispatchEvent = function (e) { own++; try { return d.call(this, e); } finally { own--; } };
  } catch (e) {}

  // ---- captcha
  const shown = (e) => {
    for (let n = e; n; n = n.assignedSlot || n.parentNode || n.host) {
      if (n.nodeType !== 1) continue;
      if (n.classList && n.classList.contains("grecaptcha-badge")) return false;
      const s = getComputedStyle(n);
      if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity) === 0) return false;
    }
    const r = e.getBoundingClientRect();
    return r.width >= 20 && r.height >= 20 && r.bottom + scrollY > 0 && r.right + scrollX > 0;
  };
  function captcha() {
    const q = (s) => Array.from(document.querySelectorAll(s));
    const done = q('input[name="cf-turnstile-response"], textarea[name="g-recaptcha-response"], textarea[name="h-captcha-response"]').some((e) => (e.value || "").length > 20);
    if (done) return "solved";
    const box = q('iframe[src*="challenges.cloudflare.com"], .cf-turnstile, iframe[src*="recaptcha"], iframe[src*="hcaptcha"]').filter((e) => !/size=invisible/.test(e.src || "") && shown(e));
    if (box.length) return "pending";
    // An invisible Turnstile puts its own token here by itself, within a moment.
    return q('input[name="cf-turnstile-response"]').length ? "token" : "none";
  }
  /** Resolves true at once unless a captcha is on screen; then when you solved it. */
  async function waitCaptcha(say, ms) {
    const t0 = Date.now();
    let told = false;
    for (;;) {
      const s = captcha();
      if (s === "none" || s === "solved") return true;
      const t = Date.now() - t0;
      if ((s === "token" && t > 10000) || t > (ms || 90000)) return false;
      if (s === "pending" && !told) { told = true; try { say && say({ automationControlMessageMain: "Please solve the captcha on this page", automationControlMessage: "It submits as soon as it is solved", automationControlProgressBar: false }); } catch (e) {} }
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  g.__lazyPick = { pick, pickBox, pickEl, pickCity, own: () => own > 0, captcha, waitCaptcha, norm };
})();
