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
  // Lever ends its places in a three-letter code: "Dublin, IRL", "Lucan, MN, USA".
  const LAND = { ireland: ["irl", "ie", "republic of ireland"], "united kingdom": ["gbr", "uk", "gb", "great britain", "england", "scotland", "wales", "northern ireland"], "united states": ["usa", "us", "united states of america"], germany: ["deu", "de"], france: ["fra", "fr"], spain: ["esp", "es"], netherlands: ["nld", "nl"], canada: ["can"], australia: ["aus"], india: ["ind"], poland: ["pol"], portugal: ["prt"], italy: ["ita"], switzerland: ["che"], sweden: ["swe"], belgium: ["bel"], austria: ["aut"], denmark: ["dnk"], norway: ["nor"], finland: ["fin"] };
  const inLand = (text, k) => (" " + norm(text) + " ").includes(" " + k + " ") || (LAND[k] || []).includes(norm(String(text).split(",").pop()));
  /** The option for a place: its first part is the city itself ("Swords", not "Swords Heights"). */
  function pickCity(els, city, country) {
    const c = norm(city), k = norm(country);
    if (!c) return null;
    const l = Array.from(els || []);
    const same = l.filter((e) => norm(String(e.textContent).split(",")[0]) === c);
    const inCountry = same.filter((e) => k && inLand(e.textContent, k));
    return k ? inCountry[0] || null : same.length === 1 ? same[0] : null;
  }

  // A suggestion chosen by LazyApply's server is taken only when it is the
  // user's own town or county in their own country ("Tuam, Ireland" once came
  // back as "National University of Ireland, Galway, Ireland").
  function cityOk(text, city, state, country) {
    const first = norm(String(text).split(",")[0]), all = " " + norm(text) + " ", c = norm(city), k = norm(country);
    const county = (x) => norm(x).replace(/^(county|co) /, "");
    if (k && !inLand(text, k)) return false;
    return !!c && (first === c || (" " + first + " ").includes(" " + c + " ") || (!!norm(state) && county(first) === county(state)));
  }

  // WHERE YOU LIVE, AS A FORM ASKS IT (28 Dec 2026): a "Location" question gets
  // the city ("Dublin, Ireland"), not the postal town inside it ("Lucan"). Only a
  // real postal address, with its street and postcode, keeps the town.
  const IE_CITY = /^(dublin|cork|galway|limerick|waterford)$/;
  function homeCity(who) {
    const p = (who && who.resume_data && who.resume_data.personalInformation) || who || {};
    const town = String(p.city || "").trim();
    const county = String(p.state || p.county || "").replace(/^\s*(co\.?|county)\s+/i, "").trim();
    return town && /^(ireland|ie|republic of ireland)$/.test(norm(p.country)) && IE_CITY.test(norm(county)) ? county : town;
  }
  const POST_BOX = /\b(post ?code|postal( ?code)?|zip( ?code)?|eircode)\b/, STREET_BOX = /\b(street|address ?(line ?)?1|addressline1|address)\b/;
  /** Does this page ask for a postal address in boxes of its own? */
  function addressForm() {
    try {
      let post = false, street = false;
      for (const e of document.querySelectorAll("input, textarea")) {
        if (/^(hidden|file|checkbox|radio|submit|button)$/i.test(e.type || "") || !e.getClientRects().length) continue;
        const lab = e.labels && e.labels[0];
        const t = norm([lab && lab.textContent, e.getAttribute("aria-label"), e.name, e.id, e.placeholder].filter(Boolean).join(" ").replace(/([a-z])([A-Z0-9])/g, "$1 $2"));
        if (/e ?mail/.test(t)) continue;
        if (POST_BOX.test(t)) post = true; else if (STREET_BOX.test(t)) street = true;
        if (post && street) return true;
      }
    } catch (e) {}
    return false;
  }
  /** A box that asks for the city alone. */
  const cityBox = (who) => (addressForm() ? String(((who && who.resume_data && who.resume_data.personalInformation) || who || {}).city || "").trim() : homeCity(who));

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
  // Cloudflare and some sites keep the captcha frame in a (closed) shadow
  // root, where document.querySelectorAll never looks: search those too.
  const rootOf = (el) => {
    try { if (typeof chrome !== "undefined" && chrome.dom && chrome.dom.openOrClosedShadowRoot) return chrome.dom.openOrClosedShadowRoot(el); } catch (e) {}
    return el.shadowRoot || null;
  };
  function deep(sel, root, out, depth) {
    out = out || [];
    root = root || document;
    depth = depth || 0;
    out.push.apply(out, root.querySelectorAll(sel));
    if (depth > 4) return out;
    const all = root.querySelectorAll("*");
    for (let i = 0; i < all.length; i++) {
      const r = rootOf(all[i]);
      if (r) deep(sel, r, out, depth + 1);
    }
    return out;
  }
  function captcha() {
    const q = (s) => deep(s);
    const done = q('input[name="cf-turnstile-response"], textarea[name="g-recaptcha-response"], textarea[name="h-captcha-response"]').some((e) => (e.value || "").length > 20);
    if (done) return "solved";
    const box = q('iframe[src*="challenges.cloudflare.com"], .cf-turnstile, iframe[src*="recaptcha"], iframe[src*="hcaptcha"]').filter((e) => !/size=invisible/.test(e.src || "") && (e.getRootNode() !== document ? shown(e.getRootNode().host || e) : shown(e)));
    if (box.length) return "pending";
    // An invisible Turnstile puts its own token here by itself, within a moment.
    return q('input[name="cf-turnstile-response"]').length ? "token" : "none";
  }
  /** Resolves true at once unless a captcha is on screen; then when you solved it. */
  async function waitCaptcha(say, ms) {
    // Job Genie still tailoring this job's CV and cover letter: Submit waits for it.
    try { const T = (typeof globalThis !== "undefined" ? globalThis : window).__lazyTailor; if (T && (T.pending() || window !== window.top)) await T.wait(say); } catch (e) {}
    // A cover letter file still being written for a form that requires one (letterFile.js).
    try { const F = (typeof globalThis !== "undefined" ? globalThis : window).__lazyLetter; if (F) await F.wait(); } catch (e) {}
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
  // After Submit some sites keep the button on "Submitting..." for a while.
  // Judging the page before it is done reads as "no confirmation": wait for
  // the button to change (at most ms, 20 s by default).
  const BUSY = /^(submitting|sending|processing|please wait|uploading)/i;
  function busy() {
    return Array.from(document.querySelectorAll("button, input[type='submit']")).some((e) => (e.offsetWidth || e.offsetHeight || e.getClientRects().length) && BUSY.test(String(e.innerText || e.value || "").trim()));
  }
  async function waitSubmitting(say, ms) {
    if (!busy()) return true;
    const t0 = Date.now();
    try { say && say({ automationControlMessageMain: "Waiting for the application to finish submitting...", automationControlMessage: "", automationControlProgressBar: false }); } catch (e) {}
    while (Date.now() - t0 < (ms || 20000)) {
      await new Promise((r) => setTimeout(r, 500));
      if (!busy()) { await new Promise((r) => setTimeout(r, 1500)); return true; }
    }
    return false;
  }
  g.__lazyPick = { homeCity, addressForm, cityBox, pick, pickBox, pickEl, pickCity, cityOk, own: () => own > 0, captcha, waitCaptcha, busy, waitSubmitting, norm };
})();
