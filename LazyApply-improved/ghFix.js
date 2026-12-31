/*
 * Greenhouse (job-boards.greenhouse.io): finish two search boxes the
 * application script leaves half done.
 *
 *  - "Location (City)": the script types the profile's city, but Greenhouse
 *    only accepts a city picked from its suggestions. When the box holds typed
 *    text and nothing is picked, search again (the city's first part, e.g.
 *    "Swords" for "Swords, County Dublin") and pick the suggestion that matches
 *    the city, preferring one in the profile's country.
 *  - "Country" (next to the phone number): when it is empty while the phone is
 *    filled, pick the profile's country.
 *
 * It only acts after the form's name and email are filled (that is, while
 * LazyApply is filling it), uses only the profile LazyApply already holds
 * (the city and country the script typed / the phone's country), and sends
 * nothing anywhere.
 *
 * Lever "Current location": the same as Greenhouse's Location (City). Lever
 * only accepts a place picked from its suggestions (it fills a hidden
 * "selectedLocation"); typed text alone fails with "Please select a location
 * from the dropdown". The city is searched and the matching suggestion picked.
 *
 * Second pass (Greenhouse, Lever, Ashby, iCIMS, Rippling): required questions still empty when
 * LazyApply presses Submit, or when the site shows "This field is required",
 * are answered with the same profile rules as the AI's answers (answerFix.js):
 * dropdowns (sponsorship, right to work, diversity questions, notices...),
 * the user's standard answers for salary / notice period / start date, and
 * required boxes consenting to the company processing the application, and
 * start-date pickers (one month from the day of applying). A
 * question the rules cannot settle is left for the user. Submit is held at
 * most once per page, for up to 15 seconds, then pressed again.
 */
(function () {
  "use strict";
  const g = typeof globalThis !== "undefined" ? globalThis : window;
  if (g.__lazyGhFix) return;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const log = (lvl, msg) => { try { if (self.__lazyDbg) self.__lazyDbg.log("field", lvl, "Greenhouse: " + msg); } catch (e) {} };

  function nativeSet(el, v) {
    const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    if (d && d.set) d.set.call(el, v); else el.value = v;
  }
  let ours = false;
  function typeInto(el, v) {
    ours = true;
    setTimeout(() => { ours = false; }, 50);
    el.focus();
    nativeSet(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  // The react-select around an input, and whether something is picked.
  function boxOf(input) { return input.closest('[class*="select__control"]') || input.closest('[class*="select-shell"]') || input.parentElement; }
  const onAshby = () => /(^|\.)ashbyhq\.com$/i.test(location.hostname);
  function picked(input) {
    if (onAshby() && !input.closest('[class*="select__control"]')) return (input.value || "").trim();
    const shell = input.closest('[class*="select__container"], [class*="select-shell"], .select') || boxOf(input);
    const v = shell && shell.querySelector('[class*="single-value"], [class*="multi-value__label"]');
    if (v && v.textContent.trim()) return v.textContent.trim();
    // Text left in the search box hides the choice, but it is still made: the
    // box says so itself (22 Dec run: "Ireland" was typed over a chosen
    // country again and again, 245 times in one run).
    return shell && shell.querySelector('[class*="value-container--has-value"]') ? CHOSEN : "";
  }
  const CHOSEN = "(chosen)";
  // Takes our own search text out of the box again, so the choice shows.
  function clearTyped(input) { if (input.value) typeInto(input, ""); }
  function options(input) {
    const id = input.getAttribute("aria-controls") || (input.id ? "react-select-" + input.id + "-listbox" : "");
    const own = id && document.getElementById(id);
    // Another question's open list is not this one's.
    const list = own || (input.id && document.querySelector('[id^="react-select-"][id$="-listbox"]') && Array.from(document.querySelectorAll('[id^="react-select-"][id$="-listbox"]')).every((l) => document.getElementById(l.id.slice(13, -8))) ? null : document.querySelector('[id^="react-select-"][id$="-listbox"]'));
    return list ? Array.from(list.querySelectorAll('[role="option"], [class*="select__option"]')) : [];
  }
  async function waitOptions(input, ms) {
    for (let t = 0; t < ms; t += 200) {
      const o = options(input).filter((x) => !/no options|loading|searching/i.test(x.textContent));
      if (o.length) return o;
      await sleep(200);
    }
    return [];
  }
  function choose(opt) {
    for (const t of ["mouseover", "mousedown", "mouseup", "click"]) opt.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }));
  }
  function labelText(input) {
    const l = input.id && document.querySelector('label[for="' + CSS.escape(input.id) + '"]');
    return l ? l.textContent : input.getAttribute("aria-label") || "";
  }
  const filled = (sel) => { const e = document.querySelector(sel); return !!(e && e.value && e.value.trim()); };

  // Country from the phone's own country, or the city text "..., Ireland".
  function countryGuess(cityText) {
    const parts = String(cityText || "").split(",").map((x) => x.trim()).filter(Boolean);
    return parts.length > 1 ? parts[parts.length - 1] : "";
  }

  const countyOf = (me) => String((me && me.state) || "").replace(/^\s*(co\.?|county)\s+/i, "").trim();
  // The city a location question means (Dublin), and the postal town (Lucan).
  const homeOf = (me) => (g.__lazyPick && g.__lazyPick.homeCity ? g.__lazyPick.homeCity(me) : (me && me.city) || "");
  async function fixLocation(input, country) {
    if (picked(input)) return true;
    let typed = (input.value || input.getAttribute("data-lazy-typed") || "").trim();
    if (!typed) return false;
    // LazyApply tries the country alone when the town gave no suggestions in
    // time; "Ireland" then found "Ireland, West Virginia". The town is yours.
    const me = (profile().resume_data || {}).personalInformation || {};
    const home = homeOf(me), town = norm(me.city);
    if (home && (!norm(typed).includes(norm(home)) || norm(typed) === norm(country) || (town !== norm(home) && (" " + norm(typed) + " ").includes(" " + town + " ")))) typed = [home, me.country].filter(Boolean).join(", ");
    input.setAttribute("data-lazy-typed", typed);
    const parts = typed.split(",").map((x) => x.trim()).filter(Boolean);
    const city = parts[0];
    const want = norm(country || countryGuess(typed));
    // A town the list does not know ("Lucan": Cognism, Commvault, 28 Dec 2026)
    // is given as the county town it lies in, from your profile's county.
    const county = countyOf(me);
    const queries = Array.from(new Set([typed, city].filter(Boolean))).map((q) => [q, city]);
    if (county && norm(county) !== norm(city) && (!me.city || norm(city) === norm(me.city))) queries.push([[county, me.country].filter(Boolean).join(", "), county], [county, county]);
    for (const [q, city] of queries) {
      typeInto(input, q);
      let opts = await waitOptions(input, 5000);
      if (!opts.length) continue;
      const nc = norm(city);
      const near = () => opts.filter((o) => (" " + norm(o.textContent) + " ").includes(" " + nc + " "));
      let hits = near();
      // The suggestions of the text before this one can still be showing.
      for (let w = 0; !hits.length && w < 12; w++) { await sleep(250); opts = options(input); hits = near(); }
      const best = (g.__lazyPick && g.__lazyPick.pickCity(hits, city, want)) || (want && hits.find((o) => norm(o.textContent).includes(want))) || (want ? null : hits[0]);
      if (best) {
        const text = best.textContent.trim();
        choose(best);
        await sleep(400);
        if (picked(input)) { log("info", 'Location (City) picked "' + text + '" from the suggestions'); return true; }
      }
    }
    log("warn", 'no suggestion for Location (City) matched "' + city + '"');
    return false;
  }

  async function fixCountry(input, country) {
    if (picked(input)) { clearTyped(input); return true; }
    if (!country) return true;
    typeInto(input, country);
    let opts = await waitOptions(input, 3000);
    const n = norm(country);
    if (!opts.length) {
      // Typing did not open the list (a page not in front): open it, whole.
      typeInto(input, "");
      const b = boxOf(input);
      if (b) b.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, view: window }));
      opts = await waitOptions(input, 600);
      if (!opts.length) input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", keyCode: 40, bubbles: true }));
      if (!opts.length) opts = await waitOptions(input, 3000);
    }
    const inList = () => opts.find((o) => norm(o.textContent) === n) || opts.find((o) => norm(o.textContent).startsWith(n + " ")) || opts.find((o) => norm(o.textContent).startsWith(n));
    let best = inList();
    // The list was read before it was filtered, or the text typed went to a
    // box Greenhouse had just drawn again: type it once more and wait.
    for (let k = 0; !best && k < 3; k++) {
      typeInto(input, "");
      await sleep(250);
      typeInto(input, country);
      for (let w = 0; !best && w < 8; w++) { await sleep(250); opts = options(input); best = inList(); }
    }
    if (!best) { clearTyped(input); log("warn", 'no Country option for "' + country + '"'); return !!picked(input); }
    const text = best.textContent.trim();
    choose(best);
    await sleep(300);
    if (picked(input)) log("info", 'Country picked "' + text + '"');
    return !!picked(input);
  }

  const phone0 = () => { const p = document.getElementById("phone"); return !!(p && p.value.trim()); };
  // A phone country that is picked but is not the profile's ("US +1" for an
  // Irish number ends in "invalid phone number").
  async function checkCode(input, country) {
    const now = picked(input), n = norm(country);
    // Greenhouse shows the chosen phone country as its code only ("+353").
    const dial = (/_(\d{1,4})$/.exec(String(((profile().resume_data || {}).personalInformation || {}).countryCode || "")) || [])[1];
    if (now === CHOSEN || (dial && (/^\+\s?(\d+)$/.exec(now) || [])[1] === dial)) { clearTyped(input); input.setAttribute("data-lazy-ok", picked(input)); return; }
    if ((" " + norm(now) + " ").includes(" " + n + " ")) { input.setAttribute("data-lazy-ok", now); return; }
    typeInto(input, country);
    const opts = await waitOptions(input, 3000);
    const best = opts.find((o) => norm(o.textContent) === n) || opts.find((o) => norm(o.textContent.replace(/\+?\d+/g, "")) === n);
    const code = best && (/\+\s?(\d+)/.exec(best.textContent) || [])[1];
    if (!best || (code && (/\+\s?(\d+)/.exec(now) || [])[1] === code)) {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true }));
      clearTyped(input);
      input.setAttribute("data-lazy-ok", now);
      return;
    }
    choose(best);
    await sleep(300);
    input.setAttribute("data-lazy-ok", picked(input));
    log("info", 'phone country changed from "' + now + '" to "' + picked(input) + '"');
  }

  let busy = false, tries = 0;
  async function check() {
    if (busy || tries > 6) return;
    // Only while the form is being filled for the user.
    if (!filled("#first_name") || !filled("#email")) return;
    const loc = document.getElementById("candidate-location");
    const ctry = document.querySelector('input#country[role="combobox"], input#country[aria-autocomplete]');
    const locTodo = loc && !picked(loc) && (loc.value || loc.getAttribute("data-lazy-typed"));
    const phone = document.getElementById("phone");
    const codeBad = ctry && picked(ctry) && g.__lazyProfileCountry && phone0() && ctry.getAttribute("data-lazy-ok") !== picked(ctry);
    const ctryTodo = ctry && !picked(ctry) && phone && phone.value.trim();
    if (!locTodo && !ctryTodo && !codeBad) return;
    busy = true; tries++;
    try {
      const country = (g.__lazyProfileCountry || "") || countryGuess(loc && (loc.value || loc.getAttribute("data-lazy-typed")));
      if (codeBad) await checkCode(ctry, g.__lazyProfileCountry);
      if (locTodo) await fixLocation(loc, country);
      if (ctryTodo) await fixCountry(ctry, country || countryGuess(loc && loc.getAttribute("data-lazy-typed")));
    } catch (e) {} finally { busy = false; }
  }

  // The profile's country, read once from LazyApply's stored profile.
  try {
    chrome.storage.local.get(["lazyOwnMailProfile"], (r) => {
      const p = r && r.lazyOwnMailProfile;
      const c = p && ((p.personalInformation && p.personalInformation.country) || p.country);
      if (c && typeof c === "string") g.__lazyProfileCountry = c;
    });
  } catch (e) {}

  // ------------------------------------------------------------ second pass --
  try {
    chrome.storage.local.get(["lazyAnswerProfile"], (r) => { if (r && r.lazyAnswerProfile) g.__lazyAnsProfile = r.lazyAnswerProfile; });
  } catch (e) {}
  const CONSENT = /\b(consent|agree|acknowledge|confirm|accept|i have read|understood|privacy|personal data|data protection|processing|gdpr)\b/;
  const NO_CONSENT = /\b(marketing|newsletter|future (roles|opportunit|positions|vacanc|recruitment|application|job)\w*|other (roles|opportunit|positions|recruitment|vacanc|job (offers|openings))\w*|(inn|przysz|kolejn)\w*( l\w*)? (proces\w* )?rekrutac\w*|talent (pool|community|network)|sms|text message|whatsapp|promotional|keep me (informed|updated)|job alerts)\b/;
  // The hidden box a list keeps so the browser can say "required" is not a question: the answer
  // was typed there and the list stayed empty (Real Chemistry, 29 Dec 2026).
  const visible = (el) => !!(el && !(el.tagName === "INPUT" && el.getAttribute("aria-hidden") === "true" && el.tabIndex === -1) && (el.offsetParent || (el.getClientRects && el.getClientRects().length)));
  function questionOf(el) {
    const own = el.id && document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
    if (own && own.textContent.trim()) return own.textContent.trim();
    const by = el.getAttribute("aria-labelledby");
    if (by) { const t = by.split(/\s+/).map((i) => (document.getElementById(i) || {}).textContent || "").join(" ").trim(); if (t) return t; }
    const box = el.closest('fieldset, .field, .application-question, [class*="question"], [class*="_fieldEntry"], [class*="field-wrapper"], .select__container, li');
    const l = box && box.querySelector("label, legend, [class*='label']");
    return (l && l.textContent.trim()) || el.getAttribute("aria-label") || "";
  }
  const STAR = /[*✱]\s*$/; // Lever marks a required question with a heavy asterisk
  const required = (el, q) => el.required || el.getAttribute("aria-required") === "true" || el.getAttribute("aria-invalid") === "true" || STAR.test(q) || ashbyRequired(el);
  // Ashby says "required" only in the class of the question's label: a list left
  // empty there ("How did you find this opportunity?") was never seen (30 Dec 2026).
  function ashbyRequired(el) {
    if (!onAshby()) return false;
    const box = el.closest('fieldset, [class*="_fieldEntry"], .ashby-application-form-field-entry');
    const l = box && box.querySelector("label, legend");
    return !!l && /(^|\s|_)required(_|\s|$)/i.test(l.getAttribute("class") || "");
  }
  function answers() { return g.__lazyAnswers || null; }
  function profile() { return g.__lazyAnsProfile || { resume_data: {} }; }
  // The job's place from the page's own job data (schema.org JobPosting):
  // "New York City, New York, United States".
  function ldPlace() {
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const d = JSON.parse(s.textContent);
        for (const x of [].concat((d && d["@graph"]) || d)) {
          if (!x || !/JobPosting/.test([].concat(x["@type"] || "").join(" "))) continue;
          const parts = [].concat(x.jobLocation || []).map((l) => {
            const a = (l && l.address) || {};
            const c = a.addressCountry && typeof a.addressCountry === "object" ? a.addressCountry.name : a.addressCountry;
            return [a.addressLocality, a.addressRegion, c].filter(Boolean).join(", ");
          }).filter(Boolean);
          if (parts.length) return parts.join("; ");
        }
      } catch (e) {}
    }
    return "";
  }
  function jobPlace() {
    // Ashby (12 Dec 2026, Clera): no location box the selectors below know,
    // so "work authorization to work in that country?" had no country.
    if (/(^|\.)ashbyhq\.com$/i.test(location.hostname)) { const p = ldPlace(); if (p) return p; }
    const el = document.querySelector('.job__location, .location, [class*="job-location"], .posting-categories .location, [class*="_location"]');
    return (el && el.textContent.trim()) ? el.textContent : ldPlace();
  }

  // ------------------------------------------------- your contact details --
  // Ashby (12 Dec 2026, Clera): LazyApply attached the CV and pressed Submit
  // with Name, Email and LinkedIn empty, and the job was skipped. A box that
  // asks for your own name, email, phone or profile link is filled from your
  // LazyApply profile. Anyone else's details (a referrer, a reference) are not.
  const CONTACT = [
    ["first", /^(legal |preferred )?first name$|^given name$|^forename$|^vorname$/],
    ["last", /^(legal )?(last name|surname|family name)$|^(nachname|familienname)$/],
    ["name", /^(your )?(full |legal )?name$|^name and surname$|^first and last name$/],
    ["email", /^(your )?e ?mail( address)?$|^(please )?(confirm|re ?enter|re ?type|repeat|verify) (your )?e ?mail( address)?$|^e ?mail( address)? confirmation$/],
    ["phone", /^(your )?(mobile |cell |contact )?(phone|telephone)( number)?$|^mobile( number)?$|^telefon(nummer)?$/],
    ["linkedin", /^(please )?((link|share|provide|enter|add|paste|include|insert|give us) )?((a |the )?(link|url) (to|of|for) )?(your |us your )?linked ?in( profile)?( page| account)?( url| link| address)?$/],
    ["github", /^(please )?((link|share|provide|enter|add|paste|include|insert|give us) )?((a |the )?(link|url) (to|of|for) )?(your |us your )?git ?hub( profile)?( page| account)?( url| link| address)?$/],
    ["website", /^(your )?(personal )?(website|portfolio)( url| link| website)?$/],
  ];
  function contactKind(q) {
    const n = norm(q).replace(/\s+(required|optional)$/, "");
    const hit = CONTACT.find(([, re]) => re.test(n));
    return hit ? hit[0] : "";
  }
  function contactValue(kind) {
    const r = profile().resume_data || {};
    const me = r.personalInformation || {}, m = r.miscellaneous || {};
    const first = String(me.firstName || "").trim(), last = String(me.lastName || "").trim();
    if (kind === "first") return first;
    if (kind === "last") return last;
    if (kind === "name") return first && last ? first + " " + last : "";
    if (kind === "email") return String(me.email || "").trim();
    if (kind === "phone") {
      const digits = String(me.phoneNumber || "").replace(/\D/g, "");
      if (!digits) return "";
      if (/^\+/.test(String(me.phoneNumber).trim())) return "+" + digits;
      const dial = (/_(\d{1,4})$/.exec(String(me.countryCode || "")) || [])[1];
      return dial ? "+" + dial + digits.replace(/^0/, "") : digits;
    }
    if (kind === "linkedin") return String(m.linkedinUrl || "").trim();
    if (kind === "github") return String(m.githubUrl || "").trim();
    if (kind === "website") return String(m.portfolioUrl || m.otherUrl || "").trim();
    return "";
  }
  // A number box takes digits only: "60000 EUR" left it empty.
  const numberOnly = (v) => { const m = /\d[\d,. ]*/.exec(String(v)); return m ? m[0].replace(/[, ](?=\d{3}\b)/g, "").replace(/[^\d.]/g, "").replace(/\.$/, "") : ""; };
  function setText(el, v) {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const d = Object.getOwnPropertyDescriptor(proto, "value");
    el.focus();
    if (el.type === "number") v = numberOnly(v);
    if (d && d.set) d.set.call(el, v); else el.value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  }
  // ------------------------------------------------ resume really attached --
  // Ashby's "Autofill from resume" box is not a question: a CV put there makes Ashby
  // rewrite the form a few seconds later, and Name, Phone, "Confirm your email" were
  // emptied after they had been filled (31 Dec 2026: 6 Doit and Act jobs lost).
  if (/(^|\.)ashbyhq\.com$/i.test(location.hostname)) {
    const stop = (e) => {
      const el = e.target;
      if (e.isTrusted || !el || el.type !== "file" || el.id === "_systemfield_resume" || !(g.__lazyPick && g.__lazyPick.own())) return;
      let box = el.parentElement;
      for (let i = 0; i < 6 && box && !/autofill from resume/i.test(box.textContent || ""); i++) box = box.parentElement;
      if (!box || box.querySelector("#_systemfield_resume") || box.querySelectorAll('input[type="text"], input[type="email"], textarea').length) return;
      e.stopImmediatePropagation();
      try { el.files = new DataTransfer().files; } catch (x) {}
      if (e.type === "change") log("info", "the CV was not given to Ashby's autofill box, which rewrites the answers");
    };
    window.addEventListener("input", stop, true);
    window.addEventListener("change", stop, true);
  }
  const CV = /\b(resume|cv|curriculum vitae|lebenslauf)\b/i;
  // Lever prints the name against the next words ("CV.pdfATTACH RESUME/CV"):
  // read as "no file", so every Lever CV was attached twice and waited for.
  const FILE = { test: (t) => /\.(pdf|docx?|rtf|odt|txt)(?![a-z])/.test(t) || /\.(PDF|DOCX?|RTF|ODT|TXT)(?![A-Z])/.test(t) };
  function cvFields() {
    const out = [];
    for (const inp of document.querySelectorAll('input[type="file"]')) {
      if (/image/i.test(inp.accept || "")) continue;
      const box = inp.closest('[class*="_fieldEntry"], .ashby-application-form-field-entry, .file-upload, .application-question, .field, li') || inp.parentElement;
      if (!box || box.closest('[class*="autofill" i], [class*="Autofill"]') || /autofill from resume/i.test(box.textContent)) continue;
      const lab = box.querySelector("label, legend, [class*='label' i]");
      const q = ((lab && lab.textContent) || "") + " " + (inp.name || "") + " " + (inp.id || "");
      if (!CV.test(q.replace(/[_-]/g, " ")) || /cover/i.test(q)) continue;
      const need = inp.required || /\*|✱/.test((lab && lab.textContent) || "") || /required/i.test((lab && lab.className) || "") || /missing entry for required field:?\s*(resume|cv)/i.test(document.body.textContent);
      out.push({ inp, box, need, attached: FILE.test(box.textContent.replace(/(accepted|file types?|\(.*?\))[^.]*(\.?(pdf|docx?|rtf|odt|txt)[,\s)]*)+/gi, " ")) });
    }
    return out;
  }
  async function attachCv() {
    // Job Genie takes the old file off before it puts the tailored one on.
    if (g.__lazyTailor && g.__lazyTailor.working()) return false;
    const cv = g.__lazyCv;
    const f = cvFields().find((x) => x.need && !x.attached);
    if (!f || !cv || !cv.url) return false;
    const r = await new Promise((res) => { try { chrome.runtime.sendMessage({ method: "getFile", fileURL: cv.url, name: cv.name }, (x) => { void chrome.runtime.lastError; res(x); }); } catch (e) { res(null); } });
    if (!r || !r.arrayBuffer) { log("warn", "resume could not be loaded for the check before Submit"); return false; }
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(r.arrayBuffer).buffer], r.fileName, { type: r.type }));
    const inp = f.inp.isConnected ? f.inp : (cvFields().find((x) => x.need && !x.attached) || {}).inp;
    if (!inp) return false;
    inp.files = dt.files;
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    inp.dispatchEvent(new Event("change", { bubbles: true }));
    for (let t = 0; t < 10000; t += 250) {
      await sleep(250);
      if (!cvFields().some((x) => x.need && !x.attached)) { log("info", "resume was missing from the form: attached again"); return true; }
    }
    log("warn", "resume still not shown on the form");
    return false;
  }
  // A sponsorship question whose shown answer is not the one you confirmed.
  function wrongSponsor(q, shown, opts) {
    const A = answers();
    if (!A || !shown || !/sponsor/i.test(q)) return false;
    const a = A.answerFor({ question: q.replace(/\s*\*\s*$/, ""), options: opts }, profile(), jobPlace());
    return !!a && norm(a) !== norm(shown);
  }

  // ---------------------------------- text another extension wrote over --
  const typed = new Map();
  const isText = (el) => el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && /^(text|email|tel|url|number|)$/.test(el.getAttribute("type") || ""))) && el.getAttribute("role") !== "combobox" && !el.getAttribute("aria-autocomplete") && !/location/i.test((el.id || "") + (el.name || ""));
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (!isText(el)) return;
    if (e.isTrusted) typed.delete(el); // you typed: yours stays
    else if (g.__lazyPick && g.__lazyPick.own() && el.value.trim()) typed.set(el, el.value);
  }, true);
  function restoreTyped() {
    let n = 0;
    for (const [el, v] of typed) {
      if (!el.isConnected || el.value === v || false) continue;
      // The site's own formatting of the same value ("+353 87..." / spaces) is not a change.
      const bare = (x) => String(x).toLowerCase().replace(/[^a-z0-9]/g, "");
      if (bare(el.value) === bare(v) || (el.type === "tel" && bare(el.value).slice(-7) === bare(v).slice(-7))) continue;
      setText(el, v);
      n++;
    }
    if (n) log("info", n + " field(s) another extension had changed were put back");
    return n;
  }

  const ownText = (A, el, q) => { const d = A.schoolDate ? A.schoolDate(el.id, profile()) : null; return d !== null ? d : A.textAnswer(q, profile()); };
  // "What is your city of residence?" held "Ireland" when other extensions had filled the page first
  // (Real Chemistry, 29 Dec 2026): your country is not your city.
  function countryForCity(q, v) {
    const me = (profile().resume_data || {}).personalInformation || {};
    const land = norm(me.country), t = norm(q);
    return !!land && norm(v) === land && norm(me.city) !== land && /\b(city|town)\b/.test(t) && !/\b(country|region|office|preferred)\b/.test(t);
  }
  // What is left to do: [{kind, el, q}].
  function todo() {
    const A = answers();
    const out = [];
    for (const el of document.querySelectorAll('input[role="combobox"]')) {
      if (!visible(el) || el.id === "candidate-location") continue;
      const q = questionOf(el);
      if (picked(el) && !el.hasAttribute("data-lazy-citizen") && /citizenship|nationalit/i.test(q || "") && chips(el).length) { out.push({ kind: "citizen", el, q }); continue; }
      if (picked(el) && !(/^(yes|no)$/i.test(picked(el)) && wrongSponsor(q, picked(el), ["Yes", "No"]))) continue;
      if (q && required(el, q) && el.id !== "country") out.push({ kind: "combo", el, q });
    }
    for (const el of document.querySelectorAll("select")) {
      if (!visible(el) || (el.value && el.selectedIndex > 0)) continue;
      const q = questionOf(el);
      if (q && required(el, q)) out.push({ kind: "select", el, q });
    }
    for (const el of document.querySelectorAll('input[type="checkbox"]')) {
      if (el.checked || !(el.required || el.getAttribute("aria-required") === "true")) continue;
      const q = questionOf(el) || (el.closest("label") || {}).textContent || "";
      const n = norm(q);
      // A lone required box (not one choice of a multi-choice question).
      const group = el.name ? document.querySelectorAll('input[type="checkbox"][name="' + CSS.escape(el.name) + '"]').length : 1;
      if (group === 1 && CONSENT.test(n) && !NO_CONSENT.test(n)) out.push({ kind: "consent", el, q });
    }
    // Radio questions with nothing chosen.
    const groups = new Map();
    for (const el of document.querySelectorAll('input[type="radio"]')) {
      if (!el.name) continue;
      if (!groups.has(el.name)) groups.set(el.name, []);
      groups.get(el.name).push(el);
    }
    for (const [, radios] of groups) {
      const box = radios[0].closest('fieldset, [class*="_fieldEntry"], .application-question, [class*="question"], .field');
      const lg = box && box.querySelector("legend, label:not(:has(input)), [class*='_label'], [class*='question-label'], [class*='application-label']");
      const q = (lg && lg.textContent.trim()) || "";
      const on = radios.find((r) => r.checked), txt = (r) => ((r.id && document.querySelector('label[for="' + CSS.escape(r.id) + '"]')) || r.closest("label") || { textContent: r.value }).textContent.trim();
      if (on) { if (wrongSponsor(q, txt(on), radios.map(txt))) out.push({ kind: "radio", radios, q }); continue; }
      // Ashby marks a required question by its label's class, not "*".
      const reqLabel = !!(lg && (/required/i.test(lg.className || "") || lg.querySelector('[class*="required" i]')));
      // A lone "I agree" / "I acknowledge" choice under a notice: the notice is accepted.
      const lone = radios.length === 1 && /^(yes,? )?(i )?(agree|acknowledge|accept|understand|confirm)\b/i.test(txt(radios[0])) && !NO_CONSENT.test(norm(q));
      if (lone && q) { out.push({ kind: "agree", el: radios[0], q }); continue; }
      if (q && (radios.some((r) => r.required || r.getAttribute("aria-required") === "true") || STAR.test(q) || reqLabel)) out.push({ kind: "radio", radios, q });
    }
    // Ashby's Yes / No buttons with neither chosen.
    for (const wrap of document.querySelectorAll('[class*="_yesno"], [class*="yesno" i]')) {
      const btns = Array.from(wrap.querySelectorAll("button")).filter(visible);
      if (btns.length < 2) continue;
      const onB = btns.find((b) => b.getAttribute("aria-pressed") === "true" || /_active|active|selected/i.test(b.className));
      const box = wrap.closest('[class*="_fieldEntry"], fieldset, .field') || wrap.parentElement;
      const lab = box && box.querySelector("label, legend, [class*='_label']");
      const q = (lab && lab.textContent.trim()) || "";
      if (onB ? wrongSponsor(q, onB.textContent.trim(), btns.map((b) => b.textContent.trim())) : q) out.push({ kind: "buttons", btns, q });
    }
    if (A && A.isStartQuestion) {
      for (const el of document.querySelectorAll('input[type="date"], input[placeholder], input[class*="date" i]')) {
        if (!visible(el) || el.value.trim() || el.getAttribute("role") === "combobox") continue;
        const ph = el.getAttribute("placeholder") || "";
        if (el.type !== "date" && !/pick (a )?date|select (a )?date|mm|dd|yyyy|date/i.test(ph + " " + el.className)) continue;
        const q = questionOf(el);
        if (q && A.isStartQuestion(q)) out.push({ kind: "date", el, q });
      }
    }
    for (const el of document.querySelectorAll('input[type="text"], input[type="email"], input[type="tel"], input[type="url"], input:not([type])')) {
      if (!visible(el) || el.value.trim() || el.getAttribute("role") === "combobox" || out.some((x) => x.el === el)) continue;
      const q = questionOf(el);
      const kind = q && contactKind(q);
      const v = kind && contactValue(kind);
      if (v) out.push({ kind: "contact", el, q, v });
    }
    if (A && A.textAnswer) {
      for (const el of document.querySelectorAll('input[type="text"], input[type="number"], input:not([type]), textarea')) {
        if (!visible(el) || el.getAttribute("role") === "combobox") continue;
        const q = questionOf(el);
        if (el.value.trim() && !(q && countryForCity(q, el.value))) continue;
        const own = ownText(A, el, q);
        if (el.type === "number" && q && !numberOnly(own)) continue;
        if (q && required(el, q) && own && !out.some((x) => x.el === el)) out.push({ kind: "text", el, q });
      }
    }
    return out;
  }
  // A list that takes several citizenships gets all of yours (Isar Aerospace, 29 Dec 2026).
  const chips = (el) => { const b = boxOf(el); return b ? Array.from(b.querySelectorAll('[class*="multi-value__label"]')).map((x) => x.textContent.trim()) : []; };
  async function openList(el) {
    let o = options(el);
    for (let i = 0; !o.length && i < 3; i++) {
      el.focus();
      for (const t of ["mousedown", "mouseup"]) el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, button: 0, view: window }));
      o = await waitOptions(el, 800);
    }
    return o;
  }
  async function moreCitizenships(el, q) {
    const A = answers();
    if (!A || !A.everyCitizenship || !chips(el).length) return false;
    let added = 0;
    for (let i = 0; i < 6; i++) {
      const have = chips(el), opts = await openList(el);
      const texts = have.concat(opts.map((o) => o.textContent.trim()));
      const all = A.everyCitizenship(q, texts, profile());
      if (!all.length || have.some((h) => !all.includes(h))) break;
      const next = opts.find((o) => all.includes(o.textContent.trim()) && !have.includes(o.textContent.trim()));
      if (!next) break;
      choose(next);
      await sleep(250);
      if (chips(el).length <= have.length) break;
      added++;
    }
    if (el.getAttribute("aria-expanded") === "true") el.blur();
    if (added) log("info", '"' + q.slice(0, 80) + '" set to "' + chips(el).join(", ") + '"');
    return added > 0;
  }
  // A school list shows its first names only: yours is searched for, then "Other".
  async function schoolBySearch(el, q) {
    if (!/^(school|university|college|institution|school name)$/.test(norm(q))) return false;
    const mine = ((profile().resume_data || {}).education || []).map((e) => e && e.institution && e.institution.name).filter(Boolean);
    const i = Math.max(0, +(/--(\d+)$/.exec(el.id || "") || [0, 0])[1]);
    if (!mine.length) return false;
    for (const name of [mine[i] || mine[0], "Other"]) {
      typeInto(el, name);
      await sleep(900);
      let opts = await waitOptions(el, 1500);
      // Typing into a shut list searches, and shows nothing until the list is opened.
      if (!opts.length && el.getAttribute("aria-expanded") !== "true") {
        for (const t of ["mousedown", "mouseup"]) el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, button: 0, view: window }));
        opts = await waitOptions(el, 2500);
      }
      const hit = opts.find((o) => norm(o.textContent) === norm(name)) || (name !== "Other" && opts.length === 1 && norm(opts[0].textContent).includes(norm(name)) ? opts[0] : null);
      if (!hit) continue;
      const t = hit.textContent.trim();
      choose(hit);
      await sleep(300);
      if (picked(el)) { log("info", '"' + q.slice(0, 80) + '" set to "' + t.slice(0, 60) + '"'); return true; }
    }
    clearTyped(el);
    return false;
  }
  async function answerOne(it) {
    const A = answers();
    const q = it.q.replace(/\s*[*✱]\s*$/, "");
    if (it.kind === "citizen") { it.el.setAttribute("data-lazy-citizen", "1"); return moreCitizenships(it.el, q); }
    if (it.kind === "consent") {
      it.el.click();
      if (it.el.checked) log("info", 'ticked the required box "' + q.slice(0, 80) + '"');
      return it.el.checked;
    }
    if (it.kind === "date") return pickDate(it.el, q);
    if (it.kind === "contact") {
      setText(it.el, it.v);
      log("info", '"' + q.slice(0, 80) + '": from your profile');
      return it.el.value.trim() !== "";
    }
    if (it.kind === "agree") {
      it.el.click();
      if (it.el.checked) log("info", 'accepted the notice "' + q.slice(0, 80) + '"');
      return it.el.checked;
    }
    if (it.kind === "radio" || it.kind === "buttons") {
      if (!A) return false;
      const items = it.kind === "radio"
        ? it.radios.map((r) => ({ el: r, t: ((r.id && document.querySelector('label[for="' + CSS.escape(r.id) + '"]')) || r.closest("label") || { textContent: r.value }).textContent.trim() }))
        : it.btns.map((b) => ({ el: b, t: b.textContent.trim() }));
      const ans = A.answerFor({ question: q, options: items.map((x) => x.t) }, profile(), jobPlace());
      // "...preferred work arrangement?" with a "no preference" choice: that one.
      const hit = (ans && items.find((x) => x.t === ans)) || (!ans && /\bprefer(red|ence)?\b/i.test(q) && /\b(work|office|remote|hybrid|location)\b/i.test(q) && items.find((x) => /\bno preference\b|\bflexible\b/i.test(x.t))) || null;
      if (!hit) { log("warn", '"' + q.slice(0, 80) + '": left for you (your profile does not settle it)' + " | options: " + items.map((x) => x.t).slice(0, 25).map((x) => String(x).slice(0, 60)).join(" / ")); return false; }
      hit.el.click();
      log("info", '"' + q.slice(0, 80) + '" set to "' + hit.t.slice(0, 60) + '"');
      return true;
    }
    if (it.kind === "text") {
      const v = ownText(A, it.el, q);
      if (!v) return false;
      setText(it.el, v);
      log("info", '"' + q.slice(0, 80) + '": your standard answer');
      return true;
    }
    if (!A) return false;
    if (it.kind === "select") {
      const opts = Array.from(it.el.options).filter((o) => o.value && !/^(select|choose|please select|--)/i.test(o.textContent.trim()));
      const ans = A.answerFor({ question: q, options: opts.map((o) => o.textContent.trim()) }, profile(), jobPlace());
      const hit = ans && opts.find((o) => o.textContent.trim() === ans);
      if (!hit) { log("warn", '"' + q.slice(0, 80) + '": left for you (your profile does not settle it)' + " | options: " + opts.map((o) => o.textContent.trim()).slice(0, 25).map((x) => String(x).slice(0, 60)).join(" / ")); return false; }
      it.el.value = hit.value;
      it.el.dispatchEvent(new Event("change", { bubbles: true }));
      log("info", '"' + q.slice(0, 80) + '" set to "' + ans.slice(0, 60) + '"');
      return true;
    }
    // react-select: open the list, read the options, pick the rule's answer.
    const el = it.el;
    if (A.shutOthers) A.shutOthers(el);
    // Text a failed search left behind hides every choice of a list that is not searched.
    if (el.value && !onAshby() && !picked(el)) { clearTyped(el); await sleep(150); }
    el.focus();
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", keyCode: 40, bubbles: true }));
    // The arrow key opens the list, and a press on the box then closes it
    // again: both at once left every list shut (GWI, 22 Dec: 7 questions
    // empty). The box is pressed only when the key opened nothing.
    let opts = await waitOptions(el, 800);
    const box = boxOf(el);
    if (!opts.length && el.getAttribute("aria-expanded") === "true") opts = await waitOptions(el, 1200); // open, still loading: a press would shut it
    if (!opts.length && box) { box.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, view: window })); opts = await waitOptions(el, 1200); }
    if (!opts.length) { el.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", keyCode: 40, bubbles: true })); opts = await waitOptions(el, 1500); }
    // Ashby's lists open on a click.
    if (!opts.length && onAshby()) { if (el.getAttribute("aria-expanded") !== "true") el.click(); opts = await waitOptions(el, 1500); }
    const texts = opts.map((o) => o.textContent.trim());
    const month = A.schoolDate ? A.schoolDate(el.id, profile()) : null;
    const ans = !texts.length ? null : month !== null ? texts.find((x) => month && norm(x) === norm(month)) : A.answerFor({ question: q, options: texts }, profile(), jobPlace());
    const hit = ans && opts.find((o) => o.textContent.trim() === ans);
    if (!hit && month === null && (await schoolBySearch(el, q))) return true;
    if (!hit) {
      if (A.shutList) A.shutList(el); else el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true }));
      if (texts.length) log("warn", '"' + q.slice(0, 80) + '": left for you (your profile does not settle it)' + " | options: " + texts.slice(0, 25).map((x) => String(x).slice(0, 60)).join(" / "));
      return false;
    }
    choose(hit);
    await sleep(300);
    if (picked(el)) { log("info", '"' + q.slice(0, 80) + '" set to "' + ans.slice(0, 60) + '"'); if (/citizenship|nationalit/i.test(q)) { el.setAttribute("data-lazy-citizen", "1"); await moreCitizenships(el, q); } return true; }
    return false;
  }
  const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  function formatFor(el, d) {
    const p2 = (n) => String(n).padStart(2, "0");
    const ph = (el.getAttribute("placeholder") || "").toLowerCase();
    if (el.type === "date" || /yyyy-mm-dd/.test(ph)) return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
    if (/dd[\/.-]mm/.test(ph)) return p2(d.getDate()) + "/" + p2(d.getMonth() + 1) + "/" + d.getFullYear();
    return p2(d.getMonth() + 1) + "/" + p2(d.getDate()) + "/" + d.getFullYear();
  }
  // The day button for `d` in an open calendar, if shown.
  function dayButton(d) {
    const m = MONTHS[d.getMonth()], day = d.getDate(), y = d.getFullYear();
    const cells = Array.from(document.querySelectorAll('[role="gridcell"], [role="option"], .react-datepicker__day, button, td')).filter(visible);
    const byLabel = cells.find((c) => {
      const l = norm(c.getAttribute("aria-label") || c.getAttribute("title") || "");
      return l && l.includes(m) && new RegExp("\\b" + day + "(st|nd|rd|th)?\\b").test(l) && l.includes(String(y)) && !/disabled|not available|outside/.test(l);
    });
    if (byLabel) return byLabel;
    // A calendar whose heading names the month: the cell with the day's number.
    const cal = Array.from(document.querySelectorAll('.react-datepicker, [role="dialog"], [class*="calendar" i], [class*="datepicker" i]')).filter(visible)
      .find((c) => norm(c.textContent).includes(m + " " + y) || norm(c.textContent).includes(m));
    if (!cal) return null;
    return Array.from(cal.querySelectorAll('[role="gridcell"], .react-datepicker__day, button, td')).filter(visible)
      .find((c) => c.textContent.trim() === String(day) && !/outside|disabled|muted|other-month/i.test(c.className + " " + (c.getAttribute("aria-disabled") || "")));
  }
  async function pickDate(el, q) {
    const A = answers();
    const d = A.startDate();
    const label = d.toDateString();
    // A calendar: open it, go forward a month if needed, click the day.
    el.focus();
    el.click();
    await sleep(400);
    for (let i = 0; i < 3; i++) {
      const b = dayButton(d);
      if (b) {
        choose(b);
        await sleep(300);
        if (el.value.trim()) { log("info", '"' + q.slice(0, 80) + '" set to ' + label + " (one month from today)"); return true; }
        break;
      }
      const next = Array.from(document.querySelectorAll('button, [role="button"]')).filter(visible).find((x) => /next month|next/i.test((x.getAttribute("aria-label") || x.title || x.textContent || "").trim()) && !/step|page|continue/i.test(x.textContent));
      if (!next) break;
      choose(next);
      await sleep(300);
    }
    // A typed date: in the box's own format.
    setText(el, formatFor(el, d));
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true }));
    await sleep(300);
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true }));
    if (el.value.trim()) { log("info", '"' + q.slice(0, 80) + '" set to ' + label + " (one month from today)"); return true; }
    return false;
  }

  let assisting = false;
  // Greenhouse's required "Location (City)" never touched by the first pass:
  // your own town, picked from its suggestions.
  async function ownPlace() {
    const el = document.getElementById("candidate-location");
    const me = (profile().resume_data || {}).personalInformation || {};
    if (!el || !visible(el) || picked(el) || busy || !me.city || !required(el, questionOf(el))) return false;
    if (!el.value.trim() && !el.getAttribute("data-lazy-typed")) el.setAttribute("data-lazy-typed", [homeOf(me), me.country].filter(Boolean).join(", "));
    busy = true;
    try { return await fixLocation(el, g.__lazyProfileCountry || me.country || ""); } finally { busy = false; }
  }
  async function assist(why) {
    if (assisting) return 0;
    assisting = true;
    let n = 0;
    try {
      try { if (await attachCv()) n++; } catch (e) {}
      try { if (await ownPlace()) n++; } catch (e) {}
      try { if (/(^|\.)ashbyhq\.com$/i.test(location.hostname) && await ashbyLocation(true)) n++; } catch (e) {}
      // Boxes that fill at once come before lists, which can take seconds each: the time ran
      // out on lists while the name and e-mail were still empty (29 Dec 2026).
      const slow = (it) => (it.kind === "combo" || it.kind === "citizen" || it.kind === "date" ? 1 : 0);
      const list = todo().sort((a, b) => slow(a) - slow(b));
      if (list.length) log("info", "second pass (" + why + "): " + list.length + " required question(s) still empty");
      for (const it of list) { try { if (await answerOne(it)) n++; } catch (e) {} }
    } finally { assisting = false; }
    return n;
  }
  const ATS_HOST = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|icims\.com|rippling\.com)$/i;
  const SUBMIT = /^(submit( application| your application)?|apply|send application|apply now)$/i;
  const isSubmit = (b) => SUBMIT.test((b.textContent || b.value || "").replace(/\s+/g, " ").trim()) || !!(g.__lazyAts && g.__lazyAts.isSubmit && g.__lazyAts.isSubmit(b));
  function errorsShown() {
    const t = Array.from(document.querySelectorAll('.helper-text--error, .ashby-application-form-failure-container, [class*="_errors"], [class*="failure"], .error-message, [class*="error-message"], [class*="_errorMessage"], [role="alert"], .application-error, .iCIMS_ErrorText, .iCIMS_Error, .field-error, [class*="FieldError"], [class*="field-error"]'))
      .filter(visible).map((e) => e.textContent || "").join(" ");
    return /required|missing entry|can.t be blank|please (select|enter|fill|answer|choose)|must be/i.test(t);
  }

  // ------------------------------------------------------- Lever location --
  let leverTries = 0, leverTypedAt = 0, leverTyped = "";
  async function leverLocation() {
    const inp = document.getElementById("location-input") || document.querySelector('input[name="location"].location-input, input[data-qa="location-input"]');
    const hidden = document.getElementById("selected-location") || document.querySelector('input[name="selectedLocation"]');
    if (!inp || !hidden || hidden.value || leverTries >= 3 || assisting) return;
    const mine = (profile().resume_data || {}).personalInformation || {};
    // Required and still empty: your own place.
    const typed = (inp.value || leverTyped || (inp.required && mine.city ? [homeOf(mine), mine.country].filter(Boolean).join(", ") : "")).trim();
    if (!typed || document.activeElement === inp || Date.now() - leverTypedAt < 4000) return;
    leverTries++;
    assisting = true;
    try {
      const me = (profile().resume_data || {}).personalInformation || {};
      const home = homeOf(me), town = norm(me.city);
      const place = town && town !== norm(home) && (" " + norm(typed) + " ").includes(" " + town + " ") ? [home, me.country].filter(Boolean).join(", ") : typed;
      const parts = place.split(",").map((x) => x.trim()).filter(Boolean);
      const city = parts[0];
      const want = norm(g.__lazyProfileCountry || (parts.length > 1 ? parts[parts.length - 1] : ""));
      const county = countyOf(me);
      const queries = Array.from(new Set([place, city])).map((q) => [q, city]);
      if (county && norm(county) !== norm(city) && (!me.city || norm(city) === norm(me.city))) queries.push([[county, me.country].filter(Boolean).join(", "), county], [county, county]);
      for (const [q, city] of queries) {
        const before = new Set(document.querySelectorAll(".dropdown-location"));
        ours = true; setTimeout(() => { ours = false; }, 50);
        inp.focus();
        nativeSet(inp, q);
        inp.dispatchEvent(new Event("input", { bubbles: true }));
        // Lever searches on keydown, half a second later, and empties the box when it loses focus.
        for (const t of ["keydown", "keyup"]) inp.dispatchEvent(new KeyboardEvent(t, { key: q.slice(-1), bubbles: true }));
        let opts = [];
        for (let t = 0; t < 5000 && !opts.length; t += 250) {
          await sleep(250);
          opts = Array.from(document.querySelectorAll(".dropdown-location, .dropdown-results [role='option']")).filter((o) => visible(o) && !before.has(o) && !/no location|no results/i.test(o.textContent));
        }
        const nc = norm(city);
        const hits = opts.filter((o) => (" " + norm(o.textContent) + " ").includes(" " + nc + " "));
        const best = (g.__lazyPick && g.__lazyPick.pickCity(hits, city, want)) || (want && hits.find((o) => norm(o.textContent).includes(want))) || (want ? null : hits[0]);
        if (!best) continue;
        const text = best.textContent.trim();
        choose(best);
        await sleep(400);
        if (hidden.value) { log("info", 'Lever location picked "' + text + '" from the suggestions'); return; }
      }
      log("warn", 'no Lever location suggestion matched "' + city + '"');
    } catch (e) {} finally { assisting = false; }
  }


  // ------------------------------------------------------- Ashby location --
  // Ashby's "Current Location" / "Location" box only takes a place picked from
  // its suggestions; typed text alone ends in "Missing entry for required
  // field: Current Location" and the job was skipped. When Ashby shows that
  // error, the profile's city is searched (then "city, county", then the
  // county) and the suggestion in the profile's country is picked.
  let ashTries = 0;
  // early: called before Submit for a required location box still empty (n8n,
  // 28 Dec 2026: three jobs lost on "What would be your preferred main location").
  async function ashbyLocation(early) {
    if (ashTries >= 3 || (assisting && !early)) return false;
    const err = Array.from(document.querySelectorAll('[class*="error" i], [role="alert"]')).filter(visible).map((e) => e.textContent || "").join(" ");
    const m = /missing entry for required field:?\s*([^|\n]*?(?:location|country (?:are you|do you|you are) [a-z ]{0,30}(?:in|from)))\b/i.exec(err);
    const empty = early ? emptyAshbyPlace() : null;
    if (!m && !empty) return false;
    const want = m ? norm(m[1]) : "";
    const inp = empty || Array.from(document.querySelectorAll('input[role="combobox"], input[aria-autocomplete], input[placeholder*="typing" i], input[type="text"]')).filter(visible).find((i) => {
      const f = i.closest('[class*="fieldEntry" i], [class*="_field" i], fieldset, .ashby-application-form-field-entry') || i.parentElement;
      const lab = (f && (f.querySelector("label") || {}).textContent) || i.getAttribute("aria-label") || "";
      return norm(lab).includes(want) || (want.endsWith("location") && /location/i.test(lab));
    });
    if (!inp) return;
    const pi = (profile().resume_data || {}).personalInformation || {};
    const city = homeOf(pi), county = String(pi.state || "").trim(), country = norm(pi.country || "");
    if (!city && !county) return false;
    ashTries++;
    const held = assisting;
    assisting = true;
    try {
      for (const q of Array.from(new Set([city, city && county && norm(city) !== norm(county) ? city + ", " + county : "", county, String(pi.country || "").trim()].filter(Boolean)))) {
        // Last the country: some boxes list countries only (n8n, 29 Dec 2026).
        const before = new Set(document.querySelectorAll('[role="option"]'));
        inp.focus();
        nativeSet(inp, q);
        inp.dispatchEvent(new Event("input", { bubbles: true }));
        let opts = [];
        for (let t = 0; t < 5000 && !opts.length; t += 250) {
          await sleep(250);
          opts = Array.from(document.querySelectorAll('[role="option"]')).filter((o) => visible(o) && !before.has(o) && !/no (results|options|location)/i.test(o.textContent));
        }
        const words = norm(q.split(",")[0]);
        const hits = opts.filter((o) => (" " + norm(o.textContent) + " ").includes(" " + words + " "));
        const best = (norm(q) === country ? hits.find((o) => norm(o.textContent) === country) : null) || (g.__lazyPick && g.__lazyPick.pickCity(hits, q.split(",")[0], country)) || (country && hits.find((o) => norm(o.textContent).includes(country))) || (country ? null : hits[0]);
        if (!best) continue;
        const text = best.textContent.trim();
        choose(best);
        await sleep(500);
        inp.setAttribute("data-lazy-place", "1");
        log("info", 'Ashby location picked "' + text.slice(0, 80) + '" from the suggestions');
        return true;
      }
      log("warn", 'no Ashby location suggestion matched "' + (city || county) + '"');
    } catch (e) {} finally { assisting = held; }
    return false;
  }
  function emptyAshbyPlace() {
    for (const f of document.querySelectorAll('[class*="_fieldEntry"], .ashby-application-form-field-entry')) {
      const inp = f.querySelector('input[role="combobox"][aria-autocomplete]');
      const lab = f.querySelector("label");
      // Typed text that is no suggestion ("Ireland", 29 Dec 2026, three n8n jobs) is not an answer:
      // a picked place reads "City, Region, Country".
      if (!inp || !lab || !visible(inp) || /,/.test(inp.value) || inp.getAttribute("data-lazy-place")) continue;
      const must = /required/i.test(lab.className || "") || required(inp, lab.textContent || "");
      if (must && (f.getAttribute("data-field-path") === "_systemfield_location" || /\blocation\b|\bcity\b/i.test(lab.textContent || ""))) return inp;
    }
    return null;
  }

  g.__lazyGhFix = { restoreTyped, typed, cvFields, attachCv, checkCode, check, fixLocation, fixCountry, picked, norm, assist, todo, leverLocation, ashbyLocation, jobPlace, contactKind, contactValue };
  if (!ATS_HOST.test(location.hostname)) return;
  if (/(^|\.)lever\.co$/i.test(location.hostname)) {
    document.addEventListener("input", (e) => {
      const t = e.target;
      if (t && (t.id === "location-input" || t.name === "location") && !e.isTrusted && !ours && t.value && t.value.trim().length > 2) { leverTyped = t.value.trim(); leverTypedAt = Date.now(); }
    }, true);
    setInterval(leverLocation, 3000);
  }
  // A place picked after Submit was refused: Submit is pressed once more, or the job is left unsent.
  if (/(^|\.)ashbyhq\.com$/i.test(location.hostname)) setInterval(() => { ashbyLocation().then((ok) => {
    if (!ok || !pressedAt || again >= 2 || !running || !pressed) return;
    const b = pressed.isConnected ? pressed : Array.from(document.querySelectorAll("button")).find((x) => visible(x) && isSubmit(x));
    if (b) { again++; log("info", "repaired what the site asked for: Submit pressed again"); ashbyPress(b, () => { holding = false; repressAt = Date.now(); b.click(); }); }
  }, () => {}); }, 3000);
  // Before LazyApply's Submit: fill what is still empty, once per page, then press it again.
  let waiting = false, held = "", pressedAt = 0, pressed = null, running = false, again = 0;
  // A held Submit not pressed again yet, or pressed again in the last 25 s:
  // the run's "no confirmation" check waits for it (Clera on Ashby, 12 Dec
  // 2026: the run left the page while the corrected form was being sent).
  let holding = false, repressAt = 0;
  // ASHBY SAVES EACH ANSWER TO ITS SERVER (ApiSetFormValue, about 2 s after
  // the last change) and ignores Submit while those saves are under way:
  // pressed 0.4 s after the form was finished, nothing was sent (Clera, 12 Dec
  // 2026; proven live: 0.1 s ignored, 3 s accepted). Submit is pressed again
  // once the saves have finished, and once more if the site did nothing.
  const ASHBY = /(^|\.)ashbyhq\.com$/i.test(location.hostname);
  const lastSave = () => { try { return Math.max(0, ...performance.getEntriesByType("resource").filter((r) => /ApiSetFormValue/.test(r.name)).map((r) => r.responseEnd || r.startTime)); } catch (e) { return 0; } };
  const ashbyBusy = (b) => !!(b && (b.disabled || b.getAttribute("aria-busy") === "true" || b.querySelector('[class*="spinner" i], [class*="loading" i], [role="progressbar"]')));
  async function ashbySettled() {
    const t0 = performance.now();
    while (performance.now() - t0 < 12000) {
      await sleep(250);
      const ls = lastSave(), now = performance.now();
      if (now - t0 >= 3000 && (!ls || ls < t0 ? now - t0 >= 3500 : now - ls >= 800)) return;
    }
  }
  async function ashbyPress(b, press) {
    holding = true;
    await ashbySettled();
    const btn = () => (b.isConnected ? b : Array.from(document.querySelectorAll("button")).find((x) => visible(x) && SUBMIT.test((x.textContent || "").replace(/\s+/g, " ").trim())));
    press();
    log("info", "Ashby saved the answers: Submit pressed again");
    await sleep(5000);
    const x = btn();
    if (x && x.isConnected && visible(x) && !ashbyBusy(x) && !errorsShown() && !(g.__lazyPick && g.__lazyPick.captcha() === "pending")) {
      await ashbySettled();
      const y = btn();
      if (y && !ashbyBusy(y)) { log("info", "Ashby did not react to Submit: pressed once more"); press(); }
    }
  }
  // LazyApply's press on Submit can be stopped on its way by another extension,
  // which may never let it through: 6 jobs of 30 Dec 2026 were left 29 s later as
  // "no confirmation" with the finished form still there. Pressed again, twice at
  // most, and only when the button never got the first press.
  let stopped = 0, again2 = 0;
  try {
    const c = HTMLElement.prototype.click;
    HTMLElement.prototype.click = function () { try { if (running && /^(BUTTON|INPUT)$/.test(this.tagName) && isSubmit(this)) g.__lazyGhFix.watchPress(this); } catch (e) {} return c.apply(this, arguments); };
  } catch (e) {}
  g.__lazyGhFix.watchPress = (b) => {
    if (!b || !b.isConnected || stopped || again2 >= 2 || holding || waiting) return;
    let got = false;
    b.addEventListener("click", () => { got = true; }, { capture: true, once: true });
    setTimeout(() => {
      if (got || !running || holding || waiting || assisting) return;
      stopped = Date.now();
      log("warn", "another extension stopped the press on Submit: pressing it again shortly");
      setTimeout(() => {
        stopped = 0;
        const x = b.isConnected ? b : Array.from(document.querySelectorAll('button, input[type="submit"]')).find((y) => visible(y) && isSubmit(y));
        if (got || !x || x.disabled || errorsShown() || (g.__lazyPick && g.__lazyPick.captcha() === "pending")) return;
        again2++; pressedAt = pressedAt || Date.now(); repressAt = Date.now();
        try { x.click(); } catch (e) {}
      }, 9000);
    }, 1500);
  };
  g.__lazyGhFix.submitPending = () => !!stopped || holding || waiting || (assisting && !!pressedAt) || (!!repressAt && Date.now() - repressAt < 25000);
  const startedAt = Date.now();
  // Is this the tab of a running run? (asked again as the run moves on)
  function readRun() {
    try {
      chrome.runtime.sendMessage({ type: "LAZY_IS_RUN_TAB" }, (r) => { void chrome.runtime.lastError; running = !!(r && r.ok); });
    } catch (e) { running = false; }
  }
  readRun();
  setInterval(readRun, 3000);
  document.addEventListener("click", (e) => {
    const b = e.target && e.target.closest && e.target.closest('button, input[type="submit"]');
    if (!b || e.isTrusted) return;
    if (!isSubmit(b)) return;
    const form = document.querySelector('input[type="email"], #email, input[name="email"], input[type="file"]');
    const mine = !g.__lazyPick || g.__lazyPick.own();
    if (!mine && window === window.top && !/icims/i.test(location.hostname)) {
      // Another extension pressing Submit while LazyApply is still filling
      // sends a half-filled form: held until LazyApply pressed it itself.
      if (running && form && !pressedAt && Date.now() - startedAt < 240000) {
        e.preventDefault(); e.stopImmediatePropagation();
        log("warn", "another extension pressed Submit before the form was finished: held");
        return;
      }
    }
    if (form && mine) { pressedAt = Date.now(); pressed = b; }
    if (mine && running) { try { restoreTyped(); } catch (x) {} }
    if (form && mine && running && g.__lazyTailor && g.__lazyTailor.pending()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      // The filler presses again by itself meanwhile: one press is enough.
      if (!waiting) { waiting = true; g.__lazyTailor.wait().then(() => { waiting = false; const x = b.isConnected ? b : Array.from(document.querySelectorAll('button, input[type="submit"]')).find((y) => visible(y) && isSubmit(y)); try { if (x) x.click(); } catch (z) {} }, () => { waiting = false; }); }
      return;
    }
    if (held === location.href) return;
    if (!todo().length && !cvFields().some((x) => x.need && !x.attached)) return;
    held = location.href;
    e.preventDefault();
    e.stopImmediatePropagation();
    holding = true;
    const press = () => { holding = false; repressAt = Date.now(); try { b.click(); } catch (x) {} };
    const go = () => { if (ASHBY) ashbyPress(b, press); else press(); };
    const timer = setTimeout(go, 40000); // 15 s pressed it half filled on a long form
    assist("before Submit").then(() => { clearTimeout(timer); setTimeout(go, 400); }, () => { clearTimeout(timer); go(); });
  }, true);
  // After the site complained: up to three more passes.
  let afterErrors = 0;
  setInterval(() => { if (afterErrors < 3 && !assisting && errorsShown() && (todo().length || cvFields().some((x) => x.need && !x.attached))) {
      afterErrors++;
      assist("site shows required fields").then((n) => {
        // LazyApply had pressed Submit and something was repaired since: press it once more.
        if (!n || !pressedAt || again >= 2 || !running || !pressed) return;
        const b = pressed.isConnected ? pressed : Array.from(document.querySelectorAll('button, input[type="submit"]')).find((x) => visible(x) && isSubmit(x));
        if (b && !todo().length && !cvFields().some((x) => x.need && !x.attached)) { again++; log("info", "repaired what the site asked for: Submit pressed again"); b.click(); }
      });
    } }, 2000);
  if (!/(^|\.)greenhouse\.io$/i.test(location.hostname)) return;
  // Typed text is lost when the box loses focus; remember what was typed.
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t && t.id === "candidate-location" && !e.isTrusted && !ours && t.value && t.value.trim().length > 2) t.setAttribute("data-lazy-typed", t.value.trim());
  }, true);
  setInterval(check, 4000);
})();
