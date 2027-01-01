/*
 * Workday "How Did You Hear About Us?": finish the pick list the application
 * script leaves empty.
 *
 * It only acts after Workday has shown "The field How Did You Hear About Us?
 * is required" (that is, after LazyApply pressed Save and Continue) and only
 * while nothing is chosen. It then opens the list and picks, in this order:
 * the company's own careers site / website, a job board or job website, or
 * "Other". It never claims a referral, a recruiter, an agency, an event or a
 * social network, since nothing says that happened. LazyApply finds Workday
 * jobs on the company's own Workday careers site, so that is the true answer.
 *
 * Also on Workday:
 *  - "School or University" search boxes: the application script types the
 *    school's name but never picks it from the search results, so Workday
 *    clears it. The name is searched and the matching result picked (else a
 *    result such as "Other" / "Not listed", never a different school).
 *  - Required dropdowns ("Select One") that Workday flags as missing: answered
 *    with the same profile rules as the AI's answers (answerFix.js). A
 *    question the profile cannot settle is left for the user.
 */
(function () {
  "use strict";
  const g = typeof globalThis !== "undefined" ? globalThis : window;
  if (g.__lazyWdSource) return;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const log = (lvl, msg) => { try { if (self.__lazyDbg) self.__lazyDbg.log("field", lvl, "Workday: " + msg); } catch (e) {} };

  const QUESTION = /how did you (hear|find|learn)|where did you (hear|find|see)|source of (this )?(application|referral)|how were you referred|^source$/i;
  const PREFER = [
    /career(s)? ?(site|web ?site|page|portal|section)|company (career|web ?site|site)|corporate (web ?site|site|career)|our (web ?site|career)|\bwebsite\b.*\bcompany\b|employer web ?site|careers$/,
    // The employer's own site ("Northern Trust Web Site"): any web site that
    // is not a job site.
    // "Websites" (Coca-Cola: Advertising, Career Events, ..., Websites) too.
    /^(?!.*\b(job|jobs|board|social|news)\b).*\bweb ?sites?\b/,
    /job ?board|job (site|web ?site|portal|search)|online job|internet|\bweb ?sites?\b|online/,
    // The employer's careers address ("careers.jnj.com"), named under "Company Web Site".
    /^(www )?(careers?|jobs?)( [a-z0-9]+){1,3} (com|net|org|co|io|eu|de|fr|uk|ie|nl|ch)$/,
    /search engine|web search|karriere(seite|portal)|stellenborse|site (carriere|emploi|internet)|offre en ligne/,
    /^others?\b|^(autres?|sonstiges?|andere[rs]?|otros?|otra|altro|anders|overige|inne|annat|andet|annet|muu)\b/,
    /\b(corporate|company|external) careers?\b/, // "External Career Site", cut or worded otherwise
  ];
  const NEVER = /refer|recruit|agency|head ?hunt|employee|friend|event|fair|university|campus|linkedin|facebook|twitter|instagram|social|newspaper|radio|tv|magazine|indeed|glassdoor|monster|seek|xing|stepstone/;

  // "104 Job Board (Taiwan)" is another country's own board: it was ticked on
  // Citi's form for a job in Dublin (25 Dec 2026). A bracket naming a kind of
  // site or the applicant's own country is fine.
  const AREA = /\b(taiwan|china|hong kong|india|japan|korea|singapore|malaysia|philippines|indonesia|thailand|vietnam|brazil|mexico|colombia|chile|argentina|apac|asia|latam|usa?|united states|canada|australia|new zealand|poland|hungary|czech\w*|romania|bulgaria|turkey|israel|uae|saudi arabia|south africa|africa|germany|france|spain|italy|portugal|netherlands|belgium|switzerland|austria|sweden|norway|denmark|finland|uk|united kingdom|ireland)\b/;
  function elsewhere(raw) {
    const m = /\(([^()]{2,40})\)\s*$/.exec(String(raw || "")), a = m && AREA.exec(norm(m[1]));
    if (!a) return false;
    const home = norm(profile && profile.resume_data && profile.resume_data.personalInformation && profile.resume_data.personalInformation.country);
    return !(home && norm(m[1]).includes(home)) && !/\b(global|worldwide|emea|europe)\b/.test(norm(m[1]));
  }
  // "Add up to 10 skills" / "Maximum of 15 skills": no more than that are added.
  function skillLimit(t) {
    const m = /\b(?:up to|maximum(?: of)?|max\.?|no more than|at most)\s+(\d{1,2})\b[^.]{0,40}\bskills?\b/i.exec(String(t || ""));
    return m ? Number(m[1]) : 0;
  }
  const visible = (el) => !!(el && (el.offsetParent || (el.getClientRects && el.getClientRects().length)));
  function sourceField() {
    for (const f of document.querySelectorAll('[data-automation-id^="formField"]')) {
      const lab = f.querySelector("label, legend");
      if (lab && QUESTION.test((lab.textContent || "").replace(/\*/g, "").trim()) && f.querySelector('[data-automation-id="searchBox"], input')) return f;
    }
    return null;
  }
  // Workday goes from step to step without loading a new page: what was tried
  // is counted for each step (it used to be for the whole application, so
  // after a long My Experience nothing was put right on the later pages).
  const tried = new Map();
  const stepKey = () => location.pathname + "|" + norm((document.querySelector('[data-automation-id="progressBarActiveStep"]') || {}).textContent);
  const left = (kind, max, what) => (tried.get(stepKey() + "|" + kind + "|" + (what || "")) || 0) < max;
  const againFor = (kind, max) => { // tries given back when Workday names the field again
    const k = stepKey() + "|" + kind + "|again", n = tried.get(k) || 0;
    if (n >= max) return;
    tried.set(k, n + 1);
    for (const x of [...tried.keys()]) if (x.startsWith(stepKey() + "|" + kind + "|") && x !== k) tried.delete(x);
  };
  const count = (kind, what) => { const k = stepKey() + "|" + kind + "|" + (what || ""); tried.set(k, (tried.get(k) || 0) + 1); };
  const chosen = (f) => !!f.querySelector('[data-automation-id="selectedItem"]');
  function errorShown() {
    const t = Array.from(document.querySelectorAll('[data-automation-id="errorMessage"], [data-automation-id="errorBanner"], [role="alert"]')).map((e) => e.textContent || "").join(" ");
    if (/how did you hear|how did you find|source/i.test(t) && /required/i.test(t)) return true;
    return Array.from(requiredErrors()).some((n) => QUESTION.test(n));
  }
  function options() {
    // A pick already made (the phone country code "Ireland (+353)") is a
    // promptOption too, inside its selected pill: not an open list.
    return Array.from(document.querySelectorAll('[data-automation-id="promptOption"], [role="listbox"] [role="option"]'))
      .filter((o) => visible(o) && !o.closest('[data-automation-id="selectedItem"], [data-automation-id="selectedItemList"]'))
      // A row (role=option) wraps its promptOption: keep the inner one, the
      // one Workday answers to (clicking the row does not open a category).
      .filter((o, i, all) => !all.some((x) => x !== o && o.contains(x)));
  }
  // Options that appeared after `before` (a list left open by another
  // question must not be read as this one's).
  // "No Items." is what Workday shows until the rows arrive, not a row.
  const NO_ROWS = /^\s*no (items|results|matches)( found)?\.?\s*$/i;
  async function freshOptions(before, ms, mine) {
    const now = () => { const l = options().filter((o) => !before.has(o) && !NO_ROWS.test(o.textContent || "")); return mine ? mine(l) : l; };
    for (let t = 0; t < ms; t += 200) {
      await sleep(200);
      if (now().length) { await sleep(150); return now(); }
    }
    return [];
  }
  const listOf = (o) => o.closest('[role="listbox"], [data-automation-id="activeListContainer"], [data-automation-id="responsiveMonikerPrompt"]');
  // The site's own menus (Settings: "Change Email"; the page's language:
  // "Deutsch (Deutschland), English, ..."): never a question's list. The
  // application script opens them while it reads the page, and "Degree" was
  // given them 10 times on 22 Dec 2026 and left empty.
  function siteMenu(rows) {
    const t = rows.map((o) => String(o.getAttribute("data-automation-label") || o.textContent || "").trim());
    if (t.some((x) => /^(change email|change password|delete my information)$/i.test(x))) return true;
    if (rows.some((o) => o.closest('[data-automation-id="utilityMenu"], [data-automation-id="settingsMenu"], [aria-labelledby="languageSelectorButton"], [aria-labelledby="settingsSelectorButton"]'))) return true;
    return t.some((x) => /\u200f/.test(x)) && t.some((x) => /^(english|deutsch|espa\u00f1ol|fran\u00e7ais)\b/i.test(x));
  }
  // The rows of the list a button opened: the one it names, else the one that
  // starts with "Select One". Several lists can be open while the application
  // script fills the page ("County" was given the site's language menu).
  function rowsOfButton(btn) {
    return (l) => {
      const id = btn.getAttribute("aria-controls") || btn.getAttribute("aria-owns");
      const named = id && document.getElementById(id);
      if (named) { const r = l.filter((o) => named.contains(o)); if (r.length) return r; }
      const groups = [...new Set(l.map(listOf))].map((x) => l.filter((o) => listOf(o) === x)).filter((r) => !siteMenu(r));
      if (groups.length < 2) return groups[0] || [];
      const own = groups.filter((r) => /^select one$/i.test((r[0].textContent || "").trim()));
      return own.length === 1 ? own[0] : [];
    };
  }
  // The rows of a search list: a dropdown's list ("Select One, ...") open at
  // the same time is another question's, and so is the site's own menu.
  function rowsOfSearch(l) {
    const groups = [...new Set(l.map(listOf))].map((x) => l.filter((o) => listOf(o) === x));
    if (groups.length < 2) return l;
    const own = groups.filter((r) => !r.some((o) => /^select one$/i.test((o.textContent || "").trim())) && !r.some((o) => /^(change email|delete my info\w*|english)$/i.test((o.textContent || "").trim())));
    return own.length ? [].concat(...own) : l;
  }
  // Workday draws only the rows in view: scroll the list until one fits.
  async function bestBelow(opts, skip) {
    let sc = opts[0] && listOf(opts[0]) || (opts[0] && opts[0].parentElement);
    while (sc && sc !== document.body && !(sc.scrollHeight > sc.clientHeight + 4)) sc = sc.parentElement;
    if (!sc || sc === document.body) return null;
    const rows = () => options().filter((o) => sc.contains(o) && !(skip && skip(o)));
    for (let n = 0; n < 60; n++) {
      if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2) break;
      sc.scrollTop += Math.max(40, Math.floor(sc.clientHeight * 0.8));
      sc.dispatchEvent(new Event("scroll", { bubbles: true }));
      await sleep(150);
      const hit = best(rows());
      if (hit) return hit;
    }
    return null;
  }
  // Another question's list opened by the application script at the same
  // moment (Genesys, 14 Dec 2026: the Country list "Select One, Afghanistan,
  // Aland Islands, ..." was read as this question's and nothing was picked).
  const COUNTRY = /^(select one|afghanistan|aland islands|albania|algeria|american samoa|andorra|angola|anguilla|argentina|armenia|australia|austria)$/;
  // A search box's list never starts with "Select One": that is a dropdown's (County,
  // Title, Phone Device Type), nor holds the site's languages (31 Dec 2026: GE Vernova,
  // Thales, Philips and Hitachi were given up on, each after reading one of those).
  const foreignList = (opts) => opts.some((o) => /^select one$/i.test(String(o.getAttribute("data-automation-label") || o.textContent || "").trim())) || siteMenu(opts) || opts.filter((o) => COUNTRY.test(norm(o.getAttribute("data-automation-label") || o.textContent))).length >= 3;
  function best(opts) {
    // Your own standard answer first, whatever it is.
    let own = "";
    try { own = norm(g.__lazyAnswers && g.__lazyAnswers.STD && g.__lazyAnswers.STD.heardAbout); } catch (e) {}
    if (own) { const h = opts.find((o) => norm(o.getAttribute("data-automation-label") || o.textContent) === own) || opts.find((o) => norm(o.getAttribute("data-automation-label") || o.textContent).startsWith(own + " ")); if (h) return h; }
    const named = opts.map((o) => ({ o, t: norm(o.getAttribute("data-automation-label") || o.textContent) })).filter((x) => x.t && !NEVER.test(x.t) && !elsewhere(x.o.getAttribute("data-automation-label") || x.o.textContent));
    for (const re of PREFER) {
      const hit = named.find((x) => re.test(x.t));
      if (hit) return hit.o;
    }
    return null;
  }
  function press(el) {
    for (const t of ["mousedown", "mouseup", "click"]) el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }));
  }

  // A pick the application script made by typing "Job board" into the search
  // and taking the first result (Northern Trust: "ACCA (Association of
  // Chartered Certified Accountants)"): kept only when it is the user's own
  // standard answer or a careers-site / job-board / Other option.
  function pickedText(f) {
    const it = f.querySelector('[data-automation-id="selectedItem"]');
    return it ? String(it.getAttribute("title") || it.getAttribute("data-automation-label") || it.textContent || "").trim() : "";
  }
  function fairPick(t) {
    const x = norm(t);
    if (!x) return true;
    let own = "";
    try { own = norm(g.__lazyAnswers && g.__lazyAnswers.STD && g.__lazyAnswers.STD.heardAbout); } catch (e) {}
    if (own && (x.includes(own) || own.includes(x))) return true;
    return !NEVER.test(x) && !elsewhere(t) && PREFER.some((re) => re.test(x));
  }
  function unpick(f) {
    const it = f.querySelector('[data-automation-id="selectedItem"]');
    if (!it) return false;
    const del = it.querySelector('[data-automation-id="DELETE_charm"], [data-automation-id*="delete" i], [aria-label*="delete" i], [aria-label*="remove" i]') ||
      Array.from(it.querySelectorAll("*")).find((e) => /^[x×✕]$/i.test(String(e.textContent || "").trim()));
    if (!del) return false;
    press(del);
    return true;
  }

  let busy = false;
  // One helper works at a time. The Field of Study search (often optional) held
  // the page for 30-60 s while the required School and Skills boxes waited, and
  // the job was left with them empty (28 Dec 2026: Citi twice, Caterpillar, 7
  // IQVIA jobs). A helper with a required box to fill says so and goes first.
  const RANK = { school: 1, list: 2, skills: 3 };
  const claims = new Map();
  const claim = (kind, wants) => { if (wants) claims.set(kind, Date.now()); else claims.delete(kind); };
  const mustWait = (kind) => { for (const [k, at] of claims) if ((RANK[k] || 9) < (RANK[kind] || 9) && Date.now() - at < 9000) return true; return false; };
  const emptied = new WeakSet(); // source fields this script cleared
  let foreignSeen = 0; // times another field's list was open instead
  async function check() {
    if (busy || !left("heardTry", 4)) return;
    const f = sourceField();
    if (!f) return;
    let wrong = "";
    if (chosen(f)) {
      const t = pickedText(f);
      if (fairPick(t) || Date.now() - lastTyping < 4000 || !left("heardFix", 3)) return;
      wrong = t;
    } else if (!errorShown() && !emptied.has(f) && !(/\*\s*$/.test(((f.querySelector("label, legend") || {}).textContent || "").trim()) && Date.now() - otherTyping > 2500 && !(g.__lazyWdSaving && g.__lazyWdSaving()))) return;
    busy = true; count("heardTry");
    const mark = (m) => log("info", '"How Did You Hear About Us?": ' + m);
    try {
      if (wrong) {
        count("heardFix");
        if (!unpick(f)) { mark("cannot-remove"); log("warn", '"How Did You Hear About Us?" is "' + wrong.slice(0, 60) + '" (not a careers site or job board) and could not be removed'); return; }
        await sleep(700);
        if (chosen(f)) return;
        emptied.add(f); mark("removed");
        log("info", '"How Did You Hear About Us?" was "' + wrong.slice(0, 60) + '" (the first search result, not how the job was found): picking again');
      }
      const box = f.querySelector('[data-automation-id="searchBox"]') || f.querySelector("input");
      // Clear what was typed (it matched nothing) and open the full list.
      if (box.value) {
        const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
        d.set.call(box, "");
        box.dispatchEvent(new Event("input", { bubbles: true }));
      }
      // Removing the old pick opens the list (Northern Trust): close it first,
      // or its options are taken as "already there" and none looks new.
      try { box.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); } catch (e) {}
      await sleep(500);
      const esc = () => { try { box.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); } catch (e) {} };
      const label = (o) => (o.getAttribute("data-automation-label") || o.textContent || "").trim();
      // A two-level list (Northern Trust: Job Board > Indeed, Glassdoor, ...;
      // Northern Trust Web Site > Careers Web Site): when a category holds
      // nothing fair, go back and open the next fair category.
      const doneCats = new Set();
      let foreign = false;
      for (let round = 0; round < 3 && !chosen(f); round++) {
        if (round) {
          // Back to the top level: close the category that held nothing fair.
          esc(); await sleep(500);
          if (options().length) { press(box); await sleep(600); }
        }
        // A list still open (Escape does not always close it) is used as it
        // is: clicking the box again would close it.
        let before = new Set();
        if (!options().length) { box.focus(); press(box); }
        let opened = false;
        for (let level = 0; level < 3 && !chosen(f); level++) {
          let opts = await freshOptions(before, 6000, rowsOfSearch);
          mark("r" + round + "L" + level + ": " + opts.map((o) => label(o).slice(0, 14)).join(","));
          // The list stayed open through Escape: read it as it is.
          if (!opts.length && level === 0) opts = rowsOfSearch(options());
          if (level === 0 && foreignList(opts)) {
            foreignSeen++;
            // Not this question's list: close it, wait for the other field to
            // settle and try again later (this try is not counted).
            foreign = true;
            mark("another field's list was open (" + opts.slice(0, 3).map((o) => label(o).slice(0, 14)).join(",") + "): trying again");
            esc();
            for (let t = 0; t < 4000 && foreignList(options()); t += 200) await sleep(200);
            break;
          }
          before = new Set(opts);
          const done = level === 0 ? (o) => doneCats.has(label(o)) : null;
          const pick = best(done ? opts.filter((o) => !done(o)) : opts) || (await bestBelow(opts, done));
          if (!pick) break;
          const text = label(pick);
          if (level === 0) doneCats.add(text);
          opened = true;
          press(pick);
          await sleep(700);
          if (chosen(f)) log("info", '"How Did You Hear About Us?" set to "' + text.slice(0, 60) + '"');
        }
        if (!opened || foreign) break;
      }
      if (!chosen(f) && foreign && foreignSeen < 15) { tried.set(stepKey() + "|heardTry|", Math.max(0, (tried.get(stepKey() + "|heardTry|") || 1) - 1)); return; }
      if (!chosen(f)) { mark("no-pick"); log("warn", '"How Did You Hear About Us?": no careers-site, job-board or Other option to pick'); }
      else { emptied.delete(f); mark("picked"); }
      try { box.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); } catch (e) {}
    } catch (e) {
    } finally { busy = false; }
  }

  // ------------------------------------------------------------- schools --
  const typedSchool = new WeakMap(); // search box -> the name the script typed
  const typedAt = new WeakMap(); // search box -> when
  let profile = null;
  try { chrome.storage.local.get(["lazyAnswerProfile"], (r) => { profile = (r && r.lazyAnswerProfile) || null; }); } catch (e) {}
  // The saved profile is renewed when a job loads the resume, or when you edit
  // it: the copy used here follows, so an old job title or date is not put back.
  try {
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area === "local" && ch && ch.lazyAnswerProfile) profile = ch.lazyAnswerProfile.newValue || null;
    });
  } catch (e) {}
  function schoolNames() {
    const list = (profile && profile.resume_data && profile.resume_data.education) || [];
    return (Array.isArray(list) ? list : []).map((e) => { const i = e && e.institution; return String((i && typeof i === "object" ? i.name || i.title : i) || "").trim(); }).filter(Boolean);
  }
  const SCHOOL = /\b(school|university|college|institution)\b/i;
  // The school search box. Most sites mark it searchBox; some (Novartis, 9 Dec)
  // give it only the id "education-N--school". A plain text box
  // ("schoolName") is typed, not searched, and is left alone here.
  const SEARCH_INPUT = '[data-automation-id="searchBox"], input[id$="--school"], input[id$="--fieldOfStudy"]';
  function isSearchInput(el) {
    if (!el || !el.matches) return false;
    if (/schoolname/i.test((el.name || "") + " " + (el.id || ""))) return false;
    return el.matches(SEARCH_INPUT) || !!el.closest('[data-automation-id="multiSelectContainer"], [data-automation-id="multiselectInputContainer"]');
  }
  function schoolBox(f) {
    return Array.from(f.querySelectorAll('[data-automation-id="searchBox"], input[id$="--school"], input:not([type]), input[type="text"]')).find(isSearchInput) || null;
  }
  function schoolFields() {
    return Array.from(document.querySelectorAll('[data-automation-id^="formField"]')).filter((f) => {
      const lab = f.querySelector("label, legend");
      return lab && SCHOOL.test(lab.textContent || "") && schoolBox(f) && !chosen(f);
    });
  }
  // "Other", "Not listed", and the per-country ones ("Others – Spain" at
  // Novartis, with a long dash).
  const OTHER_SCHOOL = /^(other|others|not listed|school not listed|institution not listed|my school is not listed|other (school|institution|university|college)|none of the above)(\s*[-–—(,/:].*)?$/i;
  const sameName = (a, b) => { const x = norm(a).replace(/\bthe\b/g, "").trim(), y = norm(b).replace(/\bthe\b/g, "").trim(); return x && y && (x === y || x.startsWith(y + " ") || y.startsWith(x + " ")); };
  // The country of a school: from the profile entry when it says, else from
  // the town in its name. Only used to pick "Others – <country>".
  const COUNTRY_OF = [
    [/\b(united kingdom|uk|england|scotland|wales|great britain|britain|london|derby|manchester|oxford|cambridge|edinburgh|glasgow|birmingham|leeds|bristol|nottingham|sheffield|liverpool|warwick|leicester|coventry|southampton|imperial college)\b/, ["united kingdom", "uk", "great britain", "britain", "england"]],
    [/\b(ireland|dublin|cork|galway|limerick|maynooth|trinity college|ucd)\b/, ["ireland", "republic of ireland"]],
  ];
  function schoolCountry(entry, name) {
    const parts = [];
    if (entry) for (const v of [entry.location, entry.country, entry.institution && entry.institution.location, entry.institution && entry.institution.country]) {
      if (v && typeof v === "object") parts.push(v.country || v.name || v.city || ""); else if (v) parts.push(v);
    }
    const t = norm(parts.join(" ") + " " + name);
    for (const [re, names] of COUNTRY_OF) if (re.test(t)) return names;
    return [];
  }
  // The "Other" option to take: one for the school's own country, else a
  // plain "Other". An "Others – Spain" is never taken for a UK school.
  function otherOption(texts, country) {
    let plain = -1;
    for (let i = 0; i < texts.length; i++) {
      const m = OTHER_SCHOOL.exec(texts[i].trim());
      if (!m) continue;
      const rest = norm(m[3] || "");
      if (!rest || /\b(school|listed|specify|please|institution|university|college|e g)\b/.test(rest)) { if (plain < 0) plain = i; continue; }
      if (country.some((c) => rest === c || rest.endsWith(" " + c) || rest.startsWith(c + " "))) return i;
    }
    return plain;
  }
  // The profile school a box is for: the one its typed text names (the text
  // may hold leftovers, "OtherImperial College London"), else by position.
  function wantedSchool(box, idx) {
    const names = schoolNames();
    const typed = [typedSchool.get(box), box.value].map((x) => String(x || "").trim()).filter(Boolean);
    for (const t of typed) { const n = names.find((x) => sameName(x, t)); if (n) return n; }
    for (const t of typed) { const n = names.find((x) => norm(t).includes(norm(x))); if (n) return n; }
    return names[idx] || "";
  }
  let selfTyping = 0, otherTyping = 0, otherPress = 0; // otherPress: another script's click on a box, list or button
  const gaveUp = new WeakMap(); // search box -> school not in its list (searched once is enough)
  const label = (o) => (o.getAttribute("data-automation-label") || o.textContent || "").trim();
  function noItems() {
    return Array.from(document.querySelectorAll('[data-automation-id="noItemsMessage"], [data-automation-id="promptNoItems"], [role="listbox"], [data-automation-id="activeListContainer"]'))
      .some((el) => visible(el) && /^\s*no (items|matches|results)( found)?\.?\s*$/i.test(el.textContent || ""));
  }
  function enterKey(box) {
    for (const t of ["keydown", "keypress", "keyup"]) box.dispatchEvent(new KeyboardEvent(t, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  }
  function escKey(box) { try { box.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true })); } catch (e) {} }
  // Search a list box and read it until a row `want` accepts shows. Workday
  // first shows the list's unfiltered rows and filters a moment later (9 Dec,
  // Visa: read before the filter came, so "no result"), reuses the same rows
  // for the new results, and draws only the rows in view.
  // test(text): would a row with this text do? A list Workday shows whole
  // whatever is searched ("No matches" above A-Z) is read to its end once.
  const wholeList = new WeakMap(); // box -> {sig, texts}
  const nothingFound = new WeakMap(); // box -> searches that ended on "No Items."
  async function searchFor(box, text, want, test) {
    const seenAll = wholeList.get(box);
    if (test && seenAll && seenAll.whole && !seenAll.texts.some(test)) return null;
    const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    selfTyping++;
    try {
      escKey(box);
      await sleep(250);
      box.focus();
      d.set.call(box, "");
      box.dispatchEvent(new Event("input", { bubbles: true }));
      d.set.call(box, text);
      box.dispatchEvent(new Event("input", { bubbles: true }));
      enterKey(box);
    } finally { selfTyping--; }
    let sig = "", since = Date.now();
    const t0 = Date.now();
    while (Date.now() - t0 < 6000) {
      await sleep(250);
      const o = options();
      const hit = want(o);
      if (hit) return hit;
      const s = o.map(label).join("|");
      if (s !== sig) { sig = s; since = Date.now(); }
      if (Date.now() - t0 > 1500 && (noItems() || (Date.now() - since > 900 && s))) break;
    }
    const full = wholeList.get(box);
    if (test && full && sig && full.sig === sig && full.text !== text) { full.whole = true; if (!full.texts.some(test)) return null; }
    if (noItems()) nothingFound.set(box, (nothingFound.get(box) || 0) + 1);
    const read = new Set(options().map(label));
    const lb = options().map((o) => o.closest('[role="listbox"]')).find(Boolean);
    let sc = lb;
    while (sc && sc !== document.body && !(sc.scrollHeight > sc.clientHeight + 4)) sc = sc.parentElement;
    if (sc && sc !== document.body) {
      sc.scrollTop = 0;
      for (let n = 0; n < 60; n++) {
        await sleep(150);
        const hit = want(options());
        if (hit) return hit;
        options().forEach((o) => read.add(label(o)));
        if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2) { if (sig) wholeList.set(box, { sig, text, texts: [...read] }); break; }
        sc.scrollTop += Math.max(40, Math.floor(sc.clientHeight * 0.8));
        sc.dispatchEvent(new Event("scroll", { bubbles: true }));
      }
    } else if (sig) wholeList.set(box, { sig, text, texts: [...read] }); // short: all in view
    return null;
  }
  async function pickSchool(f, idx) {
    const box = schoolBox(f);
    if (!box) return false;
    const name = wantedSchool(box, idx);
    if (!name || gaveUp.get(box) === name) return false;
    const ed = (profile && profile.resume_data && profile.resume_data.education) || [];
    const entry = (Array.isArray(ed) ? ed : []).find((e) => { const i = e && e.institution; return sameName(String((i && typeof i === "object" ? i.name || i.title : i) || ""), name); });
    const country = schoolCountry(entry, name);
    const started = Date.now();
    // Not found under its full name ("Imperial College London" is listed as
    // "Imperial College of Science, Technology and Medicine" on some sites):
    // a result holding its distinctive words, else a shorter search. Never a
    // different school.
    const words = norm(name).split(" ").filter((w) => w.length > 2 && !/^(the|of|and|for|university|college|school|institute|london)$/.test(w));
    const holds = (x) => { const t = " " + norm(x) + " "; return words.length > 0 && words.every((w) => t.includes(" " + w + " ")); };
    const byName = (opts) => opts.find((o) => sameName(label(o), name)) || opts.find((o) => holds(label(o))) || null;
    const byOther = (opts) => { const i = otherOption(opts.map(label), country); return i >= 0 ? opts[i] : null; };
    let hit = null, other = null;
    const tries = [name, name.split(/\s+/).slice(0, 2).join(" "), words[0] || ""].filter((x, i, a) => x && x.length >= 4 && a.findIndex((y) => norm(y) === norm(x)) === i);
    for (const q of tries) {
      if (otherTyping > started) break; // the application script is typing here: try again later
      hit = await searchFor(box, q, (o) => { const h = byName(o); if (!h && !other) other = byOther(o); return h; });
      if (hit) break;
    }
    if (!hit && otherTyping <= started) {
      other = null; // a row from an earlier search now holds something else
      for (const q of ["Other", "Others"]) {
        other = await searchFor(box, q, byOther);
        if (other) break;
      }
    }
    const pick = hit || other;
    const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    if (pick && otherTyping <= started) {
      const text = label(pick);
      try { pick.scrollIntoView({ block: "nearest" }); } catch (e) {}
      press(pick);
      await sleep(700);
      if (chosen(f)) {
        log("info", '"School or University" set to "' + text.slice(0, 60) + '"' + (hit ? "" : " (" + name.slice(0, 50) + " is not in this list)"));
        escKey(box);
        return true;
      }
    }
    // Nothing picked: the search text is taken out of the box, so the next
    // typing does not run into it ("OtherImperial College London").
    selfTyping++;
    try { d.set.call(box, ""); box.dispatchEvent(new Event("input", { bubbles: true })); escKey(box); box.blur(); } finally { selfTyping--; }
    if (otherTyping <= started) gaveUp.set(box, name);
    if (otherTyping <= started) log("warn", '"School or University": neither "' + name.slice(0, 60) + '" nor an "Other" option is in this list');
    return false;
  }
  async function schools() {
    if (!left("school", 4)) return claim("school", false);
    // Only once the script has moved on (box not focused, or long left alone).
    const list = schoolFields().filter((f) => { const b = schoolBox(f); return b && typedSchool.has(b) && gaveUp.get(b) !== wantedSchool(b, -1) && Date.now() - (typedAt.get(b) || 0) > 3500 && (document.activeElement !== b || Date.now() - (typedAt.get(b) || 0) > 9000); });
    claim("school", list.length > 0);
    if (busy || !list.length || Date.now() - otherTyping < 3000) return;
    busy = true; count("school");
    try {
      const all = Array.from(document.querySelectorAll('[data-automation-id^="formField"]')).filter((f) => { const l = f.querySelector("label, legend"); return l && SCHOOL.test(l.textContent || ""); });
      for (const f of list) { await pickSchool(f, Math.max(0, all.indexOf(f))); await sleep(500); }
    } catch (e) {} finally { busy = false; claim("school", false); }
  }


  // ------------------------------------------------------- field of study --
  // Workday's Field of Study list is searched by name. When the profile's field
  // ("Artificial Intelligence and Machine Learning") is not listed, the search
  // shows "No matches found" above the whole A-Z list, and the first entries
  // got picked (NT 10 Dec: "Actuarial Science" for an AI/ML master's). A pick
  // that is neither part of the profile's field nor holds all of it is removed
  // (the field is then left empty, never guessed). A choice a person made in
  // that box is never touched.
  const FIELD_LABEL = /^\s*(field of study|major|discipline|area of study|course of study)\s*\*?\s*$/i;
  const userFields = new WeakSet();
  const FIELD_STOP = /^(and|the|for|with|studies|study|general)$/;
  const fieldWords = (t) => norm(String(t || "").replace(/&/g, " and ")).split(" ").filter((w) => w.length > 2 && !FIELD_STOP.test(w));
  function profileField(e) {
    if (!e) return "";
    const d = e.degree && typeof e.degree === "object" ? e.degree : {};
    const sp = [].concat(d.specialization || d.fieldOfStudy || e.specialization || e.fieldOfStudy || []).map((x) => String((x && typeof x === "object" ? x.label || x.name || x.value : x) || "").trim()).filter(Boolean);
    if (sp.length) return sp[0];
    const name = String(d.degreeName || (typeof e.degree === "string" ? e.degree : "") || "").trim();
    const m = /^(?:bachelor|master|doctor|associate|b\.?\s?sc|m\.?\s?sc|b\.?\s?a|m\.?\s?a|b\.?\s?s|m\.?\s?s|b\.?\s?eng|m\.?\s?eng|ph\.?\s?d|mba)[a-z.']*(?:\s+of\s+[a-z]+)?\.?\s+(?:in\s+|of\s+)?(.{3,})$/i.exec(name);
    return m ? m[1].trim() : "";
  }
  // The broader field a computing degree belongs to, for lists that name
  // neither the field nor "Other" (14 Dec 2026: Regeneron, Coca-Cola and
  // Genesys list "Artificial Intelligence and Robotics" but no "Artificial
  // Intelligence and Machine Learning", "Machine Learning" or "Other"; the
  // required field stayed empty and the jobs ran out of time).
  const COMPUTING = /\b(artificial intelligence|machine learning|data science|data analytics|deep learning|computer|computing|software|informatics)\b/i;
  const BROADER = ["Computer Science", "Computer and Information Sciences", "Computer and Information Science", "Computer Engineering", "Information Technology"];
  const broaderFits = (picked, want) => COMPUTING.test(want) && BROADER.some((b) => norm(b) === norm(picked));
  function fieldFits(picked, want) {
    if (broaderFits(picked, want)) return true;
    // "Other" is what pickField takes when the list has no such field. It was
    // then emptied here as "not your field", and picked again, over and over.
    if (OTHER_SCHOOL.test(String(picked || "").trim()) || /^others?\b/i.test(String(picked || "").trim())) return true;
    const a = fieldWords(picked), b = fieldWords(want);
    if (!a.length || !b.length) return true;
    return a.every((w) => b.includes(w)) || b.every((w) => a.includes(w));
  }
  function fieldEntrySchool(f) {
    for (let p = f.parentElement, k = 0; p && p !== document.body && k < 8; p = p.parentElement, k++) {
      const sf = Array.from(p.querySelectorAll('[data-automation-id^="formField"]')).filter((x) => { const l = x.querySelector("label, legend"); return l && SCHOOL.test(l.textContent || ""); });
      if (sf.length > 1) return "";
      if (sf.length === 1) { const x = sf[0]; const i = x.querySelector("input"); return pickedText(x) || String((i && i.value) || "").trim(); }
    }
    return "";
  }
  function fieldsOfStudy() {
    if (busy || !left("field", 4) || Date.now() - lastTyping < 2500) return;
    const ed = ((profile && profile.resume_data && profile.resume_data.education) || []).filter(Boolean);
    if (!ed.length) return;
    const all = Array.from(document.querySelectorAll('[data-automation-id^="formField"]')).filter((f) => { const l = f.querySelector("label, legend"); return l && FIELD_LABEL.test(l.textContent || "") && f.querySelector('[data-automation-id="searchBox"], [data-automation-id="selectedItem"]'); });
    all.forEach((f, i) => {
      if (userFields.has(f) || !chosen(f)) return;
      const school = fieldEntrySchool(f);
      const e = (school && ed.find((x) => sameName(x.institution && typeof x.institution === "object" ? x.institution.name : x.institution, school))) || ed[i];
      const want = profileField(e);
      const got = pickedText(f);
      if (!want || fieldFits(got, want)) return;
      if (unpick(f)) { count("field"); log("warn", '"Field of Study" emptied: "' + got.slice(0, 60) + '" is not your field ("' + want.slice(0, 60) + '"), and Workday lists no match for it'); }
    });
  }

  // ------------------------------------------- diversity search boxes --
  // Ethnicity asked in a search-and-pick box ("0 items selected"), not a
  // dropdown (9 Dec: Sky "Please specify your ethnic origin", Capital One
  // "Ethnicity"): never answered, so the job stopped there. The same answer
  // as the diversity dropdowns (answerFix eeoAnswer): the form's own "Prefer
  // not to say" option, never a guess. Searched for when the list does not
  // show it at once; left for you when the list has none.
  const EEO_LABEL = /\b(race|racial|ethnic|ethnicity|veteran|disabilit\w*|sexual orientation)\b/i;
  const eeoTried = new WeakSet();
  function eeoFields() {
    return Array.from(document.querySelectorAll('[data-automation-id^="formField"]')).filter((f) => {
      const lab = f.querySelector("label, legend");
      if (!lab || !EEO_LABEL.test(lab.textContent || "") || chosen(f) || userFields.has(f) || eeoTried.has(f)) return false;
      const box = Array.from(f.querySelectorAll("input")).find(isSearchInput);
      if (!box || document.activeElement === box) return false;
      const flagged = /\*\s*$/.test((lab.textContent || "").trim()) || !!f.querySelector('[data-automation-id="errorMessage"], [aria-invalid="true"]');
      return flagged;
    });
  }
  async function eeoBoxes() {
    const A = g.__lazyAnswers;
    if (busy || !A || !A.answerFor || Date.now() - lastTyping < 2500 || !left("eeo", 4)) return;
    const list = eeoFields();
    if (!list.length) return;
    busy = true; count("eeo");
    try {
      for (const f of list) {
        eeoTried.add(f);
        const lab = f.querySelector("label, legend");
        const q = (lab.textContent || "").replace(/\*\s*$/, "").trim();
        const box = Array.from(f.querySelectorAll("input")).find(isSearchInput);
        const pickOf = (opts) => {
          const texts = opts.map(label);
          const ans = texts.length ? A.answerFor({ question: q, options: texts, element: f }, profile || { resume_data: {} }, "") : null;
          const i = ans ? texts.indexOf(ans) : -1;
          return i >= 0 ? opts[i] : null;
        };
        // The list as it opens, then searches for the usual wordings.
        const before = new Set(options());
        selfTyping++;
        try { box.focus(); press(box); } finally { selfTyping--; }
        let hit = pickOf(await freshOptions(before, 2500));
        for (const term of ["prefer not", "not to say", "decline", "do not wish", "rather not"]) {
          if (hit) break;
          hit = await searchFor(box, term, pickOf);
        }
        if (hit) {
          const text = label(hit);
          try { hit.scrollIntoView({ block: "nearest" }); } catch (e) {}
          press(hit);
          await sleep(700);
          escKey(box);
          if (chosen(f)) { log("info", '"' + q.slice(0, 80) + '" set to "' + text.slice(0, 60) + '" (diversity questions: never guessed)'); continue; }
        }
        const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
        selfTyping++;
        try { d.set.call(box, ""); box.dispatchEvent(new Event("input", { bubbles: true })); escKey(box); box.blur(); } finally { selfTyping--; }
        log("warn", '"' + q.slice(0, 80) + '": left for you (this list has no "prefer not to say" option)');
      }
    } catch (e) {} finally { busy = false; }
  }

  // ------------------------------------------ field of study: picking --
  // The application script types the field into Workday's search box and
  // moves on without picking a row, so the box stays empty ("Field of Study
  // is required", 9 Dec: MSD, Pfizer, webtravelgroup). The profile's field is
  // searched and picked; when the list does not hold it, a row that is part
  // of it ("Artificial Intelligence" for "Artificial Intelligence and Machine
  // Learning"), else the list's "Other". Never a different field.
  const typedField = new WeakMap();
  const fieldGaveUp = new WeakMap();
  const fieldBox = (f) => Array.from(f.querySelectorAll("input")).find(isSearchInput) || null;
  function fieldRowFits(t, want) {
    const a = fieldWords(t), b = fieldWords(want);
    if (!a.length || !b.length) return false;
    if (norm(t) === norm(want)) return true;
    if (b.every((w) => a.includes(w))) return true; // a row holding the whole field
    return a.length >= 2 && a.every((w) => b.includes(w)); // a named part of it, never one loose word
  }
  const LIST_KEY = "lazyWdFieldLists", LIST_DAYS = 30;
  const tenant = () => location.hostname.split(".")[0].toLowerCase();
  function listMemory(want) {
    return new Promise((res) => {
      const t = setTimeout(() => res(null), 1000);
      try {
        chrome.storage.local.get(LIST_KEY, (r) => {
          void chrome.runtime.lastError; clearTimeout(t);
          const it = r && r[LIST_KEY] && r[LIST_KEY][tenant() + "|" + norm(want)];
          res(it && Date.now() - it.at < LIST_DAYS * 86400000 ? it : null);
        });
      } catch (e) { clearTimeout(t); res(null); }
    });
  }
  function rememberList(want, pick) {
    try {
      chrome.storage.local.get(LIST_KEY, (r) => {
        void chrome.runtime.lastError;
        const all = Object.assign({}, (r && r[LIST_KEY]) || {});
        all[tenant() + "|" + norm(want)] = { pick: String(pick || ""), at: Date.now() };
        const keys = Object.keys(all);
        if (keys.length > 800) keys.sort((a, b) => all[a].at - all[b].at).slice(0, keys.length - 800).forEach((k) => delete all[k]);
        chrome.storage.local.set({ [LIST_KEY]: all }, () => void chrome.runtime.lastError);
      });
    } catch (e) {}
  }
  function clearSearch(box) {
    const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    selfTyping++;
    try { d.set.call(box, ""); box.dispatchEvent(new Event("input", { bubbles: true })); escKey(box); box.blur(); } finally { selfTyping--; }
    return false;
  }
  async function pickField(f, want) {
    const box = fieldBox(f);
    if (!box || !want || fieldGaveUp.get(box) === want) return false;
    const started = Date.now();
    nothingFound.delete(box); wholeList.delete(box);
    // Only this box's list: another entry's list still open (the Derby entry
    // below) holds "Computer Science" too, and that one got picked.
    const mine = (opts) => opts.filter((o) => { const ff = o.closest('[data-automation-id^="formField"]'); return !ff || ff === f; });
    const exact = (opts) => mine(opts).find((o) => norm(label(o)) === norm(want)) || null;
    const byFit = (opts) => exact(opts) || mine(opts).find((o) => fieldRowFits(label(o), want)) || null;
    const byOther = (opts) => { opts = mine(opts); const i = otherOption(opts.map(label), []); return i >= 0 ? opts[i] : null; };
    // What this company's list holds for the field, found on an earlier job:
    // seven searches of 2-8 s each were done again on every one (21 Dec 2026).
    const known = await listMemory(want);
    const lookup = known && known.pick;
    if (known && !known.pick) { fieldGaveUp.set(box, want); log("info", '"Field of Study": this company\'s list has no match for "' + want.slice(0, 60) + '" (looked up on an earlier job)'); return clearSearch(box); }
    const fitText = (t) => norm(t) === norm(want) || fieldRowFits(t, want);
    const otherText = (t) => otherOption([t], []) >= 0;
    const broadText = (t) => BROADER.some((b) => norm(b) === norm(t));
    const tries = (lookup ? [lookup] : []).concat([want], want.split(/\s+(?:and|&)\s+|[;,/]/i).map((x) => x.trim()).filter((x) => x.length >= 4));
    const seen = new Set();
    let hit = null, other = null;
    for (const q of tries) {
      if (seen.has(norm(q))) continue;
      seen.add(norm(q));
      if (otherTyping > started) break;
      if (mustWait("fieldpick")) { tried.set(stepKey() + "|fieldpick|", Math.max(0, (tried.get(stepKey() + "|fieldpick|") || 1) - 1)); return clearSearch(box); }
      if (q === lookup) { hit = await searchFor(box, q, (o) => mine(o).find((x) => norm(label(x)) === norm(q)) || null); if (hit) break; continue; }
      hit = await searchFor(box, q, (o) => { const h = byFit(o); if (!h && !other) other = byOther(o); return h; }, (t) => fitText(t) || otherText(t));
      if (hit) break;
    }
    // A row seen in an earlier search is no longer that row (Workday reuses its
    // rows for the next results): "Other" is always searched for again.
    if (!hit && otherTyping <= started) other = await searchFor(box, "Other", byOther, otherText);
    if (!hit && !other && COMPUTING.test(want)) {
      const byBroad = (opts) => { opts = mine(opts); for (const b of BROADER) { const o = opts.find((x) => norm(label(x)) === norm(b)); if (o) return o; } return null; };
      for (const q of ["Computer Science", "Computer and Information", "Information Technology"]) {
        if (otherTyping > started) break;
        hit = await searchFor(box, q, byBroad, broadText);
        if (hit) { log("info", '"Field of Study": "' + want.slice(0, 60) + '" and "Other" are not in this list; using the broader field "' + label(hit).slice(0, 40) + '"'); break; }
      }
    }
    const pick = hit || other;
    if (pick && otherTyping <= started) {
      const text = label(pick);
      // Workday redraws the list while it filters and reuses its rows, so the
      // row found can hold another field by the time it is pressed ("Other"
      // pressed, "Artificial Intelligence and Robotics" taken). The row is read
      // again once the list is still, and what the box holds is checked after.
      let row = pick;
      for (let k = 0, was = ""; k < 8; k++) {
        const now = mine(options()).map(label).join("|");
        if (k && now === was) break;
        was = now;
        await sleep(250);
      }
      row = mine(options()).find((o) => norm(label(o)) === norm(text)) || (pick.isConnected && norm(label(pick)) === norm(text) ? pick : null);
      if (row) {
        try { row.scrollIntoView({ block: "nearest" }); } catch (e) {}
        press(row);
        await sleep(700);
      }
      const took = chosen(f) ? pickedText(f) : "";
      if (took && norm(took) !== norm(text) && !fieldFits(took, want)) {
        log("warn", '"Field of Study": "' + text.slice(0, 60) + '" was pressed but the box took "' + took.slice(0, 60) + '"; taken out again');
        unpick(f);
        await sleep(400);
      } else if (took) {
        log("info", '"Field of Study" set to "' + took.slice(0, 60) + '"' + (hit ? "" : " (" + want.slice(0, 50) + " is not in this list)"));
        rememberList(want, took);
        escKey(box);
        return true;
      }
    }
    clearSearch(box);
    if (otherTyping <= started) { fieldGaveUp.set(box, want); if (!pick && ((wholeList.get(box) || {}).whole || (nothingFound.get(box) || 0) >= 4)) rememberList(want, ""); log("warn", '"Field of Study": neither "' + want.slice(0, 60) + '" nor an "Other" option is in this list'); }
    return false;
  }
  async function fieldPicks() {
    if (busy || mustWait("fieldpick") || !left("fieldpick", 4) || Date.now() - otherTyping < 3000) return;
    const ed = ((profile && profile.resume_data && profile.resume_data.education) || []).filter(Boolean);
    if (!ed.length) return;
    const all = Array.from(document.querySelectorAll('[data-automation-id^="formField"]')).filter((f) => { const l = f.querySelector("label, legend"); return l && FIELD_LABEL.test(l.textContent || "") && fieldBox(f); });
    const list = all.filter((f) => {
      const b = fieldBox(f);
      if (chosen(f) || userFields.has(f) || document.activeElement === b) return false;
      const typed = typedField.has(b) && Date.now() - (typedAt.get(b) || 0) > 6000;
      const flagged = !!f.querySelector('[data-automation-id="errorMessage"], [aria-invalid="true"]');
      return typed || flagged;
    });
    if (!list.length) return;
    busy = true; count("fieldpick");
    try {
      for (const f of list) {
        const school = fieldEntrySchool(f);
        const e = (school && ed.find((x) => sameName(x.institution && typeof x.institution === "object" ? x.institution.name : x.institution, school))) || ed[all.indexOf(f)];
        await pickField(f, profileField(e));
        await sleep(500);
        if (mustWait("fieldpick")) break;
      }
    } catch (e) {} finally { busy = false; }
  }

  // ----------------------------------------------------- flagged dropdowns --
  const degreeSeen = new WeakMap();
  function eduDegreeWaiting(f, btn, q) {
    if (!/^degree$/i.test(q)) return false;
    const entry = btn.closest('[data-automation-id^="education"], [role="group"]') || (f.parentElement && f.parentElement.closest('[role="group"]'));
    if (!/education/i.test(String(btn.id || "") + " " + String((entry && entry.getAttribute("data-automation-id")) || "") + " " + String((entry && entry.getAttribute("aria-labelledby")) || "") + " " + String((entry && entry.id) || ""))) return false;
    const school = entry && Array.from(entry.querySelectorAll('input[name="schoolName"], input[id$="--schoolName"], [data-automation-id="selectedItem"]')).find((x) => String(x.value || x.textContent || "").trim());
    if (!school) { degreeSeen.delete(btn); return false; }
    const now = Date.now();
    if (!degreeSeen.has(btn)) { degreeSeen.set(btn, now); return false; }
    return now - degreeSeen.get(btn) >= 8000;
  }
  // A degree picked for the other entry, or of another subject: the BSc shown
  // as "M.S." at Citi, "Bachelor of Arts in Law" at Ankura (28 Dec 2026).
  // What you pick yourself is left alone.
  const LEVEL = (s) => { const t = norm(s); return /\b(master\w*|m ?sc|m ?s|m ?eng|m ?a|mba)\b/.test(t) ? 2 : /\b(bachelor\w*|b ?sc|b ?s|b ?eng|b ?a|undergraduate)\b/.test(t) ? 1 : 0; };
  const userDegree = new WeakSet();
  document.addEventListener("click", (e) => { if (!e.isTrusted || !e.target || !e.target.closest) return; const b = e.target.closest('button[id$="--degree"]'); if (b) userDegree.add(b); }, true);
  function wrongDegree(f, btn) {
    const id = /^education-(\d+)--degree$/.exec(btn.id || "");
    const A = g.__lazyAnswers;
    if (!id || !A || userDegree.has(btn)) return false;
    const shown = (btn.textContent || "").trim();
    const is = LEVEL(shown);
    if (!is || (/\bmaster/i.test(shown) && /\bbachelor/i.test(shown))) return false;
    const ed = ((profile && profile.resume_data && profile.resume_data.education) || []).filter(Boolean);
    const ids = Array.from(new Set(Array.from(document.querySelectorAll('[id^="education-"][id*="--"]')).map((x) => (/^education-(\d+)--/.exec(x.id) || [])[1]).filter(Boolean)));
    const e = ids.length === ed.length ? ed[ids.indexOf(id[1])] : null;
    const own = e && String((e.degree && typeof e.degree === "object" ? e.degree.degreeName : e.degree) || "");
    if (!own || !LEVEL(own)) return false;
    if (LEVEL(own) !== is) return true;
    return /\b(laws?|arts)\b.*\b(in|of)\b|\bin (law|laws)\b/i.test(shown) && !/\b(laws?|arts)\b/i.test(own) && !A.degreePick(own, [shown]);
  }
  function flaggedDropdowns() {
    const out = [];
    for (const f of document.querySelectorAll('[data-automation-id^="formField"]')) {
      const btn = f.querySelector('button[aria-haspopup="listbox"]');
      if (btn && wrongDegree(f, btn)) { out.push({ f, btn, q: "Degree" }); continue; }
      if (!btn || !/^(select one|select|choose one)?$/i.test((btn.textContent || "").trim())) continue;
      let err = f.querySelector('[data-automation-id="errorMessage"], [id*="error"], [aria-invalid="true"]') || btn.getAttribute("aria-invalid") === "true";
      const lab = f.querySelector("label, legend");
      const q = lab ? (lab.textContent || "").replace(/\*\s*$/, "").trim() : "";
      // A school entry's Degree still on "Select One" 8 s after its school was
      // typed: the first fill read the list before it opened (no options) and
      // typed the profile's own words ("Master of Science in Artificial
      // Intelligence..."), which no row matches. Set it now rather than after
      // Workday refuses the page (Sharecare, 15 Dec: every Workday job lost
      // 1-2 min to "The field Degree is required").
      if (!err && q && eduDegreeWaiting(f, btn, q)) err = true;
      if (err && q && !QUESTION.test(q) && !LANG_LABEL.test(q)) out.push({ f, btn, q });
    }
    return out;
  }
  async function dropdowns() {
    const A = g.__lazyAnswers;
    if (busy || mustWait("list") || !A || Date.now() - lastTyping < 2500 || !left("list", 10)) return;
    // Each question is opened at most 3 times a step: one the profile cannot
    // settle must not use up the tries of the others.
    const flagged = flaggedDropdowns();
    let list = flagged.filter((x) => left("list", 3, x.btn.id || x.q));
    // Filled, and empty again on the page Workday refused: filled once more.
    if (!list.length && flagged.some((x) => x.btn.__lazySet && x.f.querySelector('[data-automation-id="errorMessage"]'))) { againFor("list", 2); list = flagged; }
    if (!list.length) return;
    busy = true; count("list");
    for (const it of list) count("list", it.btn.id || it.q);
    try {
      let place = (document.querySelector('[data-automation-id="locations"], [data-automation-id="jobPostingLocation"]') || {}).textContent || "";
      if (!place) { const m = /\/job\/([^/]+)\//.exec(location.pathname); if (m) place = decodeURIComponent(m[1]).replace(/-+/g, " "); }
      for (const it of list) {
        const before = new Set(options());
        press(it.btn);
        let opts = await freshOptions(before, 3000, rowsOfButton(it.btn));
        // Another menu was open in its place: closed, and this one opened again.
        for (let again = 0; again < 2 && !opts.length; again++) {
          try { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); it.btn.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); } catch (e) {}
          await sleep(900);
          press(it.btn);
          opts = await freshOptions(new Set(), 2500, rowsOfButton(it.btn));
        }
        const texts = opts.map((o) => (o.getAttribute("data-automation-label") || o.textContent || "").trim());
        const ans = texts.length ? A.answerFor({ question: it.q, options: texts, element: it.f }, profile || { resume_data: {} }, place) : null;
        const i = ans ? texts.indexOf(ans) : -1;
        if (i < 0) {
          try { it.btn.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); } catch (e) {}
          if (texts.length) log("warn", '"' + it.q.slice(0, 80) + '": left for you (your profile does not settle it)' + " | options: " + texts.slice(0, 25).map((x) => String(x).slice(0, 60)).join(" / "));
          continue;
        }
        if (texts[i] === (it.btn.textContent || "").trim()) { try { it.btn.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); } catch (e) {} continue; }
        press(opts[i]);
        await sleep(600);
        it.btn.__lazySet = true;
        log("info", '"' + it.q.slice(0, 80) + '" set to "' + texts[i].slice(0, 60) + '"');
      }
    } catch (e) {} finally { busy = false; }
  }

  // -------------------------------------------------------- start dates --
  // Start-date / availability questions with Workday's date boxes: one month
  // from the day of applying (answerFix.js startDate()).
  // A box left half-typed ("01/09/" with no year: "Invalid Date" at Regal
  // Rexnord, 9 Dec) is cleared and typed again; Workday refuses a typed
  // slash, so a one-box date gets its digits only (as Job Genie does).
  const pdv = () => Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  async function typeDigitsInto(el, digits) {
    el.focus();
    try { el.select(); } catch (e) {}
    pdv().set.call(el, "");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    let took = false;
    try { took = document.execCommand("insertText", false, digits) && String(el.value || "").replace(/\D/g, "") === digits; } catch (e) {}
    if (!took) {
      for (const ch of digits) {
        const kc = 48 + Number(ch);
        el.dispatchEvent(new KeyboardEvent("keydown", { key: ch, code: "Digit" + ch, keyCode: kc, bubbles: true, cancelable: true }));
        el.dispatchEvent(new KeyboardEvent("keypress", { key: ch, code: "Digit" + ch, keyCode: kc, charCode: kc, bubbles: true, cancelable: true }));
        el.dispatchEvent(new KeyboardEvent("keyup", { key: ch, code: "Digit" + ch, bubbles: true }));
        await sleep(25);
      }
    }
    return took;
  }
  const dateRefused = (f) => /invalid date|is required and must have a value|enter a valid (date|format)|enter today['’‘`´]?s date|must be (on or )?after|cannot be (in the past|before)/i.test(Array.from(f.querySelectorAll('[data-automation-id="errorMessage"], [id*="error" i], [role="alert"]')).map((e) => e.textContent || "").join(" "));
  // The date a form is signed (Self Identify "Date", 9 Dec at Marsh:
  // "Enter today's date" after a start date, "Invalid Date: 09//2026" with
  // no day): today.
  // (Workday also writes it with a curly apostrophe: "today’s date", 22 Dec.)
  const SIGNED = /\b(today['’‘`´]?s date|date signed|signed (on|date)|signature date|date of signature|date of signing)\b/i;
  const isSignedDate = (f, label) => !!f.querySelector('[id*="dateSignedOn" i], [id*="signedDate" i], [id*="signatureDate" i]') || SIGNED.test(String(label || ""));
  async function dates() {
    const A = g.__lazyAnswers;
    if (busy || !left("date", 3) || !A || !A.isStartQuestion) return;
    for (const f of document.querySelectorAll('[data-automation-id^="formField"]')) {
      const lab = f.querySelector("label, legend");
      if (!lab) continue;
      // Date of birth: the user's own saved date, never a guess.
      const dob = !!(A.isDobQuestion && A.isDobQuestion(lab.textContent));
      if (dob && !(A.dobDate && A.dobDate())) continue;
      const signed = !dob && isSignedDate(f, lab.textContent);
      if (!dob && !signed && !A.isStartQuestion(lab.textContent)) continue;
      if ((dob || signed) && userFields.has(f)) continue;
      const m = f.querySelector('[data-automation-id="dateSectionMonth-input"]');
      const d = f.querySelector('[data-automation-id="dateSectionDay-input"]');
      const y = f.querySelector('[data-automation-id="dateSectionYear-input"]');
      const when = dob ? A.dobDate() : signed ? new Date() : A.startDate();
      const why = dob ? " (your date of birth from Standard answers)" : signed ? " (today: the day the form is signed)" : " (one month from today)";
      const MM = String(when.getMonth() + 1).padStart(2, "0"), DD = String(when.getDate()).padStart(2, "0"), YYYY = String(when.getFullYear());
      const name = (lab.textContent || "").replace(/\*\s*$/, "").trim().slice(0, 80);
      if (m || y) {
        let full = (!m || /^\d{1,2}$/.test(m.value || "")) && (!d || /^\d{1,2}$/.test(d.value || "")) && (!y || /^\d{4}$/.test(y.value || ""));
        // A signed date holding another day (a start date typed there) is not done.
        if (full && signed && ((m && +m.value !== +MM) || (d && +d.value !== +DD) || (y && +y.value !== +YYYY))) full = false;
        if (full && !dateRefused(f)) continue;
        if (document.activeElement && [m, d, y].includes(document.activeElement) && document.hasFocus() && Date.now() - lastTyping < 3000) continue;
        busy = true; count("date");
        try {
          const parts = [[m, MM], [d, DD], [y, YYYY]].filter((x) => x[0]);
          if (g.__lazyAts && g.__lazyAts.setDateParts) await g.__lazyAts.setDateParts(parts, true);
          else for (const [el, v] of parts) { await typeDigitsInto(el, v); if (String(el.value || "").replace(/^0+/, "") !== v.replace(/^0+/, "")) { pdv().set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); } el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); await sleep(100); }
          log("info", '"' + name + '" set to ' + (dob ? "your date of birth" : when.toDateString()) + why);
        } catch (e) {} finally { busy = false; }
        continue;
      }
      // One box ("MM/DD/YYYY" typed as text).
      const box = f.querySelector('input[data-automation-id="dateWidgetInputBox"], input[placeholder*="MM" i], input[placeholder*="YYYY" i], input[type="text"][id*="date" i]');
      if (!box || box.disabled || box.readOnly) continue;
      const digits = MM + DD + YYYY;
      const now = String(box.value || "").replace(/\D/g, "");
      const ph = String(box.getAttribute("placeholder") || "").toUpperCase();
      const want = /^DD/.test(ph) ? DD + MM + YYYY : /^YYYY/.test(ph) ? YYYY + MM + DD : digits;
      if (now.length === 8 && !dateRefused(f) && !(signed && now !== want)) continue;
      busy = true; count("date");
      try {
        await typeDigitsInto(box, want);
        if (String(box.value || "").replace(/\D/g, "") !== want) {
          const shown = /^DD/.test(ph) ? DD + "/" + MM + "/" + YYYY : /^YYYY/.test(ph) ? YYYY + "-" + MM + "-" + DD : MM + "/" + DD + "/" + YYYY;
          pdv().set.call(box, shown);
          box.dispatchEvent(new Event("input", { bubbles: true }));
          box.dispatchEvent(new Event("change", { bubbles: true }));
        }
        box.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        log("info", '"' + name + '" set to ' + (dob ? "your date of birth" : when.toDateString()) + why);
      } catch (e) {} finally { busy = false; }
    }
  }

  // ------------------------------------------------------------ languages --
  // Workday refuses a page with the same language twice ("Duplicate language
  // entries are not allowed"); on sites where the language entries could not
  // be told apart they all got the same answer. A repeated (or required and
  // empty) language gets a language from the profile not used yet; when the
  // profile has none left, that entry is deleted.
  const LANG_LABEL = /^\s*languages?\s*\*?\s*$/i;
  const langKey = (t) => norm(String(t || "").replace(/\(.*?\)/g, "")).split(" ")[0] || "";
  function profileLanguages() {
    const list = (profile && profile.resume_data && profile.resume_data.languages) || [];
    const out = [];
    for (const x of Array.isArray(list) ? list : []) {
      const n = String((x && typeof x === "object" ? x.language || x.name : x) || "").trim();
      if (n && !out.some((o) => langKey(o) === langKey(n))) out.push(n);
    }
    return out;
  }
  function languageFields() {
    return Array.from(document.querySelectorAll('[data-automation-id^="formField"]')).filter((f) => {
      const lab = f.querySelector("label, legend");
      return lab && LANG_LABEL.test(lab.textContent || "") && f.querySelector('button[aria-haspopup="listbox"]');
    });
  }
  function entryGroup(f) {
    for (let n = f.closest('[role="group"]'); n; n = n.parentElement && n.parentElement.closest('[role="group"]')) {
      if (/^languages?\b/i.test(n.getAttribute("aria-labelledby") || "") || n.querySelector('button[data-automation-id="panel-set-delete-button"]')) return n;
    }
    return null;
  }
  const blankChoice = (t) => /^(select one|select|choose one)?$/i.test(String(t || "").trim());
  function languageProblems() {
    const fields = languageFields();
    const seen = new Set();
    const bad = [];
    const dupShown = /duplicate language/i.test(Array.from(document.querySelectorAll('[data-automation-id="errorMessage"], [data-automation-id="errorBanner"], [role="alert"]')).map((e) => e.textContent || "").join(" "));
    for (const f of fields) {
      const btn = f.querySelector('button[aria-haspopup="listbox"]');
      const t = (btn.textContent || "").trim();
      if (blankChoice(t)) {
        if (f.querySelector('[data-automation-id="errorMessage"], [aria-invalid="true"]') || btn.getAttribute("aria-invalid") === "true") bad.push({ f, btn, blank: true });
        continue;
      }
      const k = langKey(t);
      // A repeat is only fixed once Workday itself refuses it: while the main
      // filler is still going through the entries a repeat is often a step
      // in between, and changing it then made both fill the same rows.
      if (seen.has(k) && dupShown) bad.push({ f, btn, blank: false });
      seen.add(k);
    }
    return { fields, bad, seen, dupShown };
  }
  async function languages() {
    if (busy || !left("lang", 4) || Date.now() - lastTyping < 1500) return;
    const { bad, seen } = languageProblems();
    if (!bad.length) return;
    busy = true; count("lang");
    try {
      const unused = profileLanguages().filter((n) => !seen.has(langKey(n)));
      for (const it of bad) {
        const drop = async (why) => {
          const grp = entryGroup(it.f);
          const del = grp && (grp.querySelector('button[data-automation-id="panel-set-delete-button"]') || Array.from(grp.querySelectorAll("button")).find((b) => /^delete$/i.test((b.textContent || "").trim()) || /delete/i.test(b.getAttribute("aria-label") || "")));
          if (del) { press(del); await sleep(700); log("info", '"Language": ' + (it.blank ? "empty" : "repeated") + " entry removed (" + why + ")"); }
          else log("warn", '"Language": ' + (it.blank ? "empty" : "repeated") + " entry could not be removed");
        };
        if (!unused.length) { await drop("every language in your profile is already listed"); continue; }
        const before = new Set(options());
        press(it.btn);
        let opts = await freshOptions(before, 3000);
        if (!opts.length) opts = Array.from(document.querySelectorAll('[role="listbox"] [role="option"], [data-automation-id="promptOption"]'));
        const texts = opts.map((o) => (o.getAttribute("data-automation-label") || o.textContent || "").trim());
        // The first language of the profile this company's list has.
        let i = -1, want = "";
        for (const w of unused) {
          i = texts.findIndex((x) => norm(x) === norm(w));
          if (i < 0) i = texts.findIndex((x) => langKey(x) === langKey(w));
          if (i >= 0) { want = w; break; }
        }
        if (i >= 0) unused.splice(unused.indexOf(want), 1);
        if (i < 0) {
          try { it.btn.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); } catch (e) {}
          log("warn", '"Language": no option for "' + unused.join('", "').slice(0, 60) + '"');
          if (texts.filter((x) => !blankChoice(x)).length) { await sleep(300); await drop("this company's list has none of your other languages"); }
          continue;
        }
        try { opts[i].scrollIntoView({ block: "nearest" }); } catch (e) {}
        press(opts[i]);
        await sleep(600);
        log("info", '"Language" ' + (it.blank ? "(empty)" : "(repeated)") + ' set to "' + texts[i].slice(0, 40) + '"');
      }
    } catch (e) {} finally { busy = false; }
  }

  // ---------------------------------------------------------------- links --
  // "You can't add duplicate website URLs" (22 Dec 2026: Marsh, Citi, HP): each
  // entry gets the next link of the profile, and an entry too many is removed.
  // Nothing is touched until Workday itself refuses the page.
  const urlKey = (u) => String(u || "").trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/[/?#]+$/, "");
  async function websites() {
    const S = g.__lazyWdSections;
    if (busy || !S || !S.links || !left("web", 3) || Date.now() - lastTyping < 1500) return;
    if (!/duplicate website/i.test(refusals())) return;
    const boxes = Array.from(document.querySelectorAll('input[id^="webAddress-"][id$="--url"]')).filter(visible);
    if (boxes.length < 2) return;
    const seen = new Set(), again = [];
    for (const b of boxes) { const k = urlKey(b.value); if (!k || seen.has(k)) again.push(b); else seen.add(k); }
    // The LinkedIn address also has its own box on some sites.
    const own = Array.from(document.querySelectorAll('input[id*="linkedInAccount" i]')).filter(visible).map((x) => urlKey(x.value)).filter(Boolean);
    if (!again.length) again.push(...boxes.filter((b) => own.includes(urlKey(b.value))));
    if (!again.length) return;
    busy = true; count("web");
    try {
      const free = S.links(profile).filter((u) => !seen.has(urlKey(u)) && !own.includes(urlKey(u)));
      const drop = [];
      for (const b of again) {
        const u = free.shift();
        if (!u) { drop.push(b); continue; }
        selfTyping++;
        try { b.focus(); pdv().set.call(b, u); b.dispatchEvent(new Event("input", { bubbles: true })); b.dispatchEvent(new Event("change", { bubbles: true })); b.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); b.blur(); } finally { selfTyping--; }
        await sleep(250);
        log("info", 'repeated website changed to "' + u.slice(0, 60) + '" (the next link in your profile)');
      }
      for (const b of drop.reverse()) {
        const at = S.entryOf(b), grp = at && at.group;
        const del = grp && (grp.querySelector('button[data-automation-id="panel-set-delete-button"]') || Array.from(grp.querySelectorAll("button")).find((x) => /^delete$/i.test((x.textContent || "").trim())));
        if (del) { press(del); await sleep(700); log("info", "repeated website entry removed (every link in your profile is already listed)"); }
      }
    } catch (e) {} finally { busy = false; }
  }

  // ---------------------------------------------------- work-history dates --
  // "My Experience": the From / To boxes of the jobs were filled one entry out
  // of step (a current job has no To box, and the later values moved up one:
  // Initrode 08/2022 - 04/2021, Accenture 07/2022 - 07/2022), so Workday
  // refused the page ("Must end after start date", "From is required").
  // Each entry is matched to the profile job by its own Company / Job Title
  // and its dates are typed again from that job when they differ.
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function ym(v) {
    const t = String(v == null ? "" : v).trim().toLowerCase();
    let m;
    if (!t || /^(present|current|now)$/.test(t)) return null;
    if ((m = /^(\d{4})[-/.](\d{1,2})/.exec(t))) return { m: +m[2], y: +m[1] };
    if ((m = /^(\d{1,2})[-/.](\d{4})$/.exec(t))) return { m: +m[1], y: +m[2] };
    if ((m = /^([a-z]{3})[a-z]*\.?,? (\d{4})$/.exec(t)) && MON[m[1]]) return { m: MON[m[1]], y: +m[2] };
    if ((m = /^(\d{4})$/.exec(t))) return { m: 0, y: +m[1] };
    return null;
  }
  function profileJobs() {
    const list = (profile && profile.resume_data && profile.resume_data.workExperience) || [];
    return (Array.isArray(list) ? list : []).map((w) => {
      const c = w && w.company;
      const current = !!w && (w.currentlyWorkHere === true || /^(present|current|now)$/i.test(String(w.endDate || "")));
      return { company: norm(c && typeof c === "object" ? c.name || c.title : c), title: norm(w && w.jobTitle), start: ym(w && w.startDate), end: current ? null : ym(w && w.endDate) };
    }).filter((w) => w.company || w.title);
  }
  const inputVal = (el) => String((el && el.value) || "").trim();
  function workEntries() {
    const out = [];
    for (const sd of document.querySelectorAll('div[id*="--startDate"][data-automation-id="dateInputWrapper"]')) {
      const pre = sd.id.split("--")[0]; // "workExperience-21"
      if (!/^workExperience-\d+$/i.test(pre)) continue;
      const title = norm(inputVal(document.querySelector('input[id^="' + pre + '--jobTitle"]')));
      const company = norm(inputVal(document.querySelector('input[id^="' + pre + '--companyName"]')));
      const ed = document.getElementById(pre + "--endDate");
      out.push({ pre, title, company, sd, ed });
    }
    return out;
  }
  function boxDate(wrap) {
    if (!wrap) return null;
    const m = wrap.querySelector('[data-automation-id="dateSectionMonth-input"]');
    const y = wrap.querySelector('[data-automation-id="dateSectionYear-input"]');
    return { m, y, mv: parseInt(inputVal(m), 10) || 0, yv: parseInt(inputVal(y), 10) || 0 };
  }
  // Workday's own calendar: open it, go to the year, click the month tile.
  const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  async function pickMonth(wrap, d) {
    if (!wrap || !d || !d.m || !d.y) return false;
    const f = wrap.closest('[data-automation-id^="formField"]') || wrap.parentElement;
    const icon = f && f.querySelector('[data-automation-id="dateIcon"]');
    if (!icon) return false;
    const pickers = () => Array.from(document.querySelectorAll('[data-automation-id="monthPicker"]')).filter(visible);
    const close = () => { try { document.activeElement && document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); } catch (e) {} };
    const open = async () => {
      const before = new Set(pickers());
      icon.click();
      for (let t = 0; t < 2500; t += 100) {
        await sleep(100);
        const now = pickers();
        const fresh = now.filter((x) => !before.has(x));
        if (fresh.length) return fresh[fresh.length - 1];
        if (now.length && t >= 600) return now[now.length - 1];
      }
      return null;
    };
    const tileText = (x) => norm(x.textContent || x.getAttribute("aria-label")).replace(/^selected /, "");
    const goTo = async (pk, y) => {
      for (let k = 0; k < 80; k++) {
        const lab = pk.querySelector('[data-automation-id="monthPickerSpinnerLabel"]');
        const cur = parseInt((lab && lab.textContent) || "", 10);
        if (!cur || cur === y) return true;
        const b = pk.querySelector(cur > y ? '[data-automation-id="monthPickerLeftSpinner"]' : '[data-automation-id="monthPickerRightSpinner"]');
        if (!b) return false;
        b.click();
        await sleep(120);
      }
      return false;
    };
    const tiles = (pk) => Array.from(pk.querySelectorAll('[data-automation-id="monthPickerTileLabel"]'));
    try {
      const want = MONTH_NAMES[d.m - 1] + " " + d.y;
      let pk = await open();
      if (!pk || !(await goTo(pk, d.y))) { close(); return false; }
      let tile = tiles(pk).find((x) => tileText(x) === want);
      if (!tile) { close(); return false; }
      if (/^selected/i.test(norm(tile.textContent || tile.getAttribute("aria-label")))) {
        // Already shown as chosen but not taken: another month first, then this one.
        const other = tiles(pk).find((x) => x !== tile);
        if (!other) { close(); return false; }
        other.click();
        await sleep(400);
        pk = await open();
        if (!pk || !(await goTo(pk, d.y))) { close(); return false; }
        tile = tiles(pk).find((x) => tileText(x) === want);
        if (!tile) { close(); return false; }
      }
      tile.click();
      await sleep(500);
      const b = boxDate(wrap);
      return !!b && b.mv === d.m && b.yv === d.y;
    } catch (e) {
      return false;
    }
  }
  async function typeDate(wrap, d, force) {
    const b = boxDate(wrap);
    if (!b || !b.y || !d) return false;
    if (b.m && d.m && (await pickMonth(wrap, d))) return true;
    const parts = [];
    if (b.m && d.m) parts.push([b.m, String(d.m).padStart(2, "0")]);
    parts.push([b.y, String(d.y)]);
    if (g.__lazyAts && g.__lazyAts.setDateParts) { await g.__lazyAts.setDateParts(parts, force); return true; }
    const pd = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    for (const [el, v] of parts) { el.focus(); pd.set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); el.dispatchEvent(new Event("blur", { bubbles: true })); await sleep(150); }
    return true;
  }
  let lastTyping = 0;
  // Date boxes a person typed in or picked from the calendar (real key presses
  // and clicks; this file and the application script only send made-up events).
  // Their dates are never typed again from the profile: you corrected them.
  const userDates = new Set();
  const dateWrapOf = (t) => {
    if (!t || !t.closest) return null;
    let w = t.closest('div[id*="--startDate"][data-automation-id="dateInputWrapper"], div[id*="--endDate"][data-automation-id="dateInputWrapper"], div[id$="--startDate"], div[id$="--endDate"]');
    if (!w) {
      const f = t.closest('[data-automation-id^="formField"]');
      w = f && f.querySelector('div[id*="--startDate"], div[id*="--endDate"]');
    }
    return w && w.id ? w : null;
  };
  let pickerFor = null;
  const markUser = (e) => {
    if (!e.isTrusted || busy) return;
    const t = e.target;
    if (t && t.closest && t.closest('[data-automation-id="monthPicker"]')) { if (pickerFor) userDates.add(pickerFor); return; }
    const w = dateWrapOf(t);
    if (!w) return;
    if (e.type === "keydown" && !/^(\d|Backspace|Delete|ArrowUp|ArrowDown)$/.test(e.key || "")) return;
    if (e.type === "pointerdown") { pickerFor = w.id; return; }
    userDates.add(w.id);
  };
  document.addEventListener("keydown", markUser, true);
  document.addEventListener("input", markUser, true);
  document.addEventListener("pointerdown", markUser, true);
  document.addEventListener("click", (e) => { if (e.isTrusted && !busy && e.target && e.target.closest && e.target.closest('[data-automation-id="monthPicker"]') && pickerFor) userDates.add(pickerFor); }, true);
  const byUser = (wrap) => !!(wrap && wrap.id && userDates.has(wrap.id));
  // Workday's error under a date ("From is required", "Invalid Date: /2023").
  const dateFlagged = (wrap) => {
    const f = wrap && (wrap.closest('[data-automation-id^="formField"]') || wrap.parentElement);
    return !!f && /is required and must have a value|invalid date|must (end|be) after (the )?start date|must (start|be) before (the )?end date/i.test(f.textContent || "");
  };
  // "To: Must end after start date": the pair is wrong as a whole, so both
  // dates are typed again from the profile, whichever one Workday flags.
  const orderFlagged = (e) => [e.sd, e.ed].some((w) => { const f = w && (w.closest('[data-automation-id^="formField"]') || w.parentElement); return !!f && /must (end|be) after (the )?start date|must (start|be) before (the )?end date/i.test(f.textContent || ""); });
  async function workDates() {
    if (busy || Date.now() - lastTyping < 6000) return;
    const early = left("work", 3), late = left("workflag", 4);
    if (!early && !late) return;
    const P = profileJobs();
    if (!P.length) return;
    const entries = workEntries();
    if (!entries.length) return;
    const same = (a, b) => a && b && (a === b || a.startsWith(b + " ") || b.startsWith(a + " "));
    const fixes = [];
    const used = new Set();
    for (const e of entries) {
      let i = P.findIndex((p, k) => !used.has(k) && same(p.company, e.company) && (!p.title || !e.title || p.title === e.title));
      if (i < 0) i = P.findIndex((p, k) => !used.has(k) && same(p.company, e.company));
      if (i < 0) continue; // an entry LazyApply cannot tell: left as it is
      used.add(i);
      const p = P[i];
      const s = boxDate(e.sd), en = boxDate(e.ed);
      const userStart = byUser(e.sd), userEnd = byUser(e.ed);
      const wrongStart = !userStart && !!(p.start && s && (s.yv !== p.start.y || (p.start.m && s.mv !== p.start.m)));
      const endShown = !!(en && en.y && e.ed.offsetParent !== null);
      const wrongEnd = !userEnd && !!(endShown && p.end && (en.yv !== p.end.y || (p.end.m && en.mv !== p.end.m)));
      const cur = !p.end && p.start ? (document.querySelector('input[type="checkbox"][id^="' + e.pre + '--currentlyWorkHere"]') || Array.from(document.querySelectorAll('input[type="checkbox"][id^="' + e.pre + '--"]')).find((c) => /currently work/i.test((c.closest("[data-automation-id^='formField'], label, div") || c).textContent || ""))) : null;
      const tick = !!(cur && !cur.checked);
      // Shown as in the profile but flagged by Workday: typed again so it is taken.
      const order = orderFlagged(e);
      const flagStart = !wrongStart && !userStart && !!(p.start && s && (dateFlagged(e.sd) || order));
      const flagEnd = !wrongEnd && !userEnd && !!(endShown && p.end && (dateFlagged(e.ed) || order));
      const flagged = dateFlagged(e.sd) || (endShown && dateFlagged(e.ed));
      if ((wrongStart || wrongEnd || tick) && (early || flagged)) fixes.push({ e, p, wrongStart, wrongEnd, tick, cur, flagStart, flagEnd, flagged });
      else if ((flagStart || flagEnd) && late) fixes.push({ e, p, flagStart, flagEnd, flagged: true });
    }
    if (!fixes.length) return;
    busy = true;
    if (fixes.some((f) => f.flagged)) count("workflag"); else count("work");
    const fmt = (d) => (d ? (d.m ? d.m + "/" : "") + d.y : "current");
    try {
      for (const f of fixes) {
        if (f.tick) { f.cur.click(); await sleep(500); log("info", '"I currently work here" ticked for ' + (f.e.company || f.e.title) + " (current job in your profile)"); }
        if (f.wrongStart || f.flagStart) await typeDate(f.e.sd, f.p.start, f.flagStart);
        if (f.wrongEnd || f.flagEnd) await typeDate(f.e.ed, f.p.end, f.flagEnd);
        log("info", "Work history dates " + (f.wrongStart || f.wrongEnd || f.tick ? "corrected" : "typed again (shown but not taken by Workday)") + " from your profile for " + (f.e.company || f.e.title) + ": " + fmt(f.p.start) + " - " + fmt(f.p.end));
        await sleep(300);
      }
    } catch (e) {} finally { busy = false; }
  }

  // ------------------------------------------- errors already put right --
  // After AIHawk's Workday notes (github.com/feder-cr/Jobs_Applier_AI_Agent,
  // MIT): "read the errors at the top and fix each field before clicking
  // again". In the logs, 27 jobs were left on My Experience with "The field
  // Company is required" (and From / To) while every flagged box showed its
  // value: Save and Continue had been pressed while the CV and the entries were
  // still being filled, and nobody pressed it again. When every field Workday
  // flags now holds a value, each is committed once more (as typed) and Save
  // and Continue pressed again; at most twice a step, never on Submit.
  const REQUIRED_ERR = /The field (.+?) is required and must have a value/gi;
  function requiredErrors() {
    const t = Array.from(document.querySelectorAll('[data-automation-id="errorMessage"], [data-automation-id="errorBanner"], [role="alert"]')).filter(visible).map((e) => e.textContent || "").join(" | ") + " | " + String((document.body && document.body.innerText) || "");
    const out = new Set();
    let m;
    REQUIRED_ERR.lastIndex = 0;
    while ((m = REQUIRED_ERR.exec(t))) out.add(m[1].replace(/\s+/g, " ").trim());
    return out;
  }
  // The question's label, as the error message names it.
  const labKey = (s) => norm(String(s || "").replace(/\*\s*$/, ""));
  function labelsFor(name) {
    const k = labKey(name);
    if (!k) return [];
    const all = Array.from(document.querySelectorAll('label, legend, [data-automation-id="formLabel"]')).filter(visible);
    const same = all.filter((l) => labKey(l.textContent) === k);
    return same.length || k.length < 10 ? same : all.filter((l) => labKey(l.textContent).startsWith(k));
  }
  function formFieldFor(lab) {
    const box = lab.htmlFor ? document.getElementById(lab.htmlFor) : null;
    const f = lab.closest('[data-automation-id^="formField"]') || (box && box.closest('[data-automation-id^="formField"]'));
    if (f) return f;
    // Some sites draw a question without that wrapper (Thomson Reuters'
    // skills box, 22 Dec 2026): the smallest part of the page holding this
    // label and a box, and no other question's label.
    for (let n = lab.parentElement, k = 0; n && n !== document.body && k < 6; n = n.parentElement, k++) {
      if (Array.from(n.querySelectorAll("label, legend")).some((l) => l !== lab && !lab.contains(l) && visible(l) && labKey(l.textContent) !== labKey(lab.textContent))) return null;
      if (n.querySelector('input:not([type="hidden"]), textarea, button[aria-haspopup="listbox"]')) return n;
    }
    return null;
  }
  // The text and date boxes of the questions an error names.
  function namedBoxes(name) {
    const out = [];
    for (const lab of labelsFor(name)) {
      const own = lab.htmlFor ? document.getElementById(lab.htmlFor) : null;
      const f = formFieldFor(lab);
      const els = own && own.matches("textarea, input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file])") && !own.matches('[data-automation-id="searchBox"]') ? [own] : f ? Array.from(f.querySelectorAll('textarea, input[data-automation-id^="dateSection"], input[type="text"]:not([data-automation-id="searchBox"]), input:not([type]):not([data-automation-id="searchBox"])')) : [];
      for (const el of els) if (visible(el) && !out.includes(el)) out.push(el);
    }
    const flagged = out.filter((el) => el.getAttribute("aria-invalid") === "true");
    return flagged.length ? flagged : out;
  }
  const DATE_PART = /dateSection(Month|Day|Year)-input/;
  // The flagged fields: [box, value] for each one holding a value, and whether any is still empty.
  function flaggedFields(errs) {
    const filled = [];
    let empty = 0;
    const hold = (el) => {
      if (filled.some((x) => x[0] === el)) return;
      if (isSearchInput(el)) { empty++; return; }
      const v = String(el.value || "").trim();
      if (v) filled.push([el, v]);
      else empty++;
    };
    for (const name of errs || []) {
      const els = namedBoxes(name);
      if (!els.length) { empty++; continue; } // a list or a box not found: left to the other fixes
      els.forEach(hold);
    }
    for (const el of document.querySelectorAll('[aria-invalid="true"]')) {
      if (!visible(el)) continue;
      if (el.matches("input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea")) {
        if (filled.some((x) => x[0] === el)) continue;
        // Text left in a search box (school, field of study) is not a choice:
        // typing it again only adds to it ("OtherImperial College London").
        if (isSearchInput(el)) { if (!(el.closest('[data-automation-id^="formField"]') || el).querySelector('[data-automation-id="selectedItem"]')) empty++; continue; }
        const v = String(el.value || "").trim();
        if (v) filled.push([el, v]);
        else empty++;
      } else if (el.matches("button, [role=combobox], [data-automation-id=multiSelectContainer]")) {
        // A list: chosen when it no longer reads "Select One".
        if (blankChoice(el.textContent) && !(el.closest('[data-automation-id^="formField"]') || el).querySelector('[data-automation-id="selectedItem"]')) empty++;
      }
    }
    // Date boxes: Workday shows their error under the field, not on the boxes.
    for (const er of document.querySelectorAll('[data-automation-id="errorMessage"]')) {
      const f = visible(er) && er.closest('[data-automation-id^="formField"]');
      for (const el of f ? f.querySelectorAll('input[data-automation-id^="dateSection"]') : []) {
        if (!visible(el) || filled.some((x) => x[0] === el) || el.getAttribute("aria-invalid") === "true") continue;
        const v = String(el.value || "").trim();
        if (v) filled.push([el, v]);
        else empty++;
      }
    }
    return { filled, empty };
  }
  function nextButton() {
    const b = Array.from(document.querySelectorAll('[data-automation-id="bottom-navigation-next-button"], [data-automation-id="pageFooterNextButton"]')).find(visible);
    return b && !b.disabled && b.getAttribute("aria-disabled") !== "true" ? b : null;
  }
  const stepName = () => {
    const s = document.querySelector('[data-automation-id="progressBarActiveStep"]');
    return norm(s ? s.textContent : "");
  };
  const resent = new Map(); // step -> times pressed again
  async function staleErrors() {
    if (busy || Date.now() - lastTyping < 5000) return;
    const errs = requiredErrors();
    if (!errs.size) return;
    const { filled, empty } = flaggedFields(errs);
    if (!filled.length) return; // nothing typed yet: left to the other fixes
    const btn = nextButton();
    if (!btn || /submit/i.test(btn.textContent || "")) return;
    const key = location.pathname + "|" + stepName();
    const n = resent.get(key) || 0;
    if (n >= 2) return;
    resent.set(key, n + 1);
    busy = true;
    try {
      const pd = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      const td = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
      for (const [el, v] of filled) {
        if (DATE_PART.test(el.getAttribute("data-automation-id") || el.id || "") && g.__lazyAts && g.__lazyAts.setSpin) {
          // Emptied first: a box already showing the value was left alone, so
          // Workday never heard of it ("From is required" with a date shown).
          el.focus();
          pd.set.call(el, "");
          el.dispatchEvent(new Event("input", { bubbles: true }));
          await g.__lazyAts.setSpin(el, v);
          if (!String(el.value || "").trim()) { pd.set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); }
          el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
          continue;
        }
        const set = el.tagName === "TEXTAREA" ? td.set : pd.set;
        el.focus();
        el.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
        // Typed the way a keyboard does first: the page hears that for certain.
        let typed = false;
        try { el.select(); typed = document.execCommand("delete") && document.execCommand("insertText", false, v) && el.value === v; } catch (e) {}
        if (typed) {
          el.dispatchEvent(new Event("change", { bubbles: true }));
          el.dispatchEvent(new FocusEvent("blur", { bubbles: false }));
          el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
          await sleep(120);
          continue;
        }
        set.call(el, "");
        el.dispatchEvent(new Event("input", { bubbles: true }));
        set.call(el, v);
        try { el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: v })); } catch (e) { el.dispatchEvent(new Event("input", { bubbles: true })); }
        el.dispatchEvent(new Event("change", { bubbles: true }));
        el.dispatchEvent(new FocusEvent("blur", { bubbles: false }));
        el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        await sleep(120);
      }
      await sleep(900);
      const again = empty ? null : nextButton();
      if (again && !/submit/i.test(again.textContent || "")) {
        log("info", "errors shown for fields that now hold values (" + [...errs].slice(0, 4).join(", ") + "): committed them again and pressed " + (again.textContent || "Save and Continue").trim().slice(0, 30));
        again.click();
      } else {
        log("info", "errors shown for fields that hold values (" + [...errs].slice(0, 4).join(", ") + "): typed them again" + (empty ? "; " + empty + " flagged question(s) still have no answer" : ""));
      }
    } catch (e) {
    } finally { busy = false; }
  }

  // ---------------------------------------------- resume missing ----------
  // "Upload a file (5MB max) is required": the form was saved without the
  // resume (Workday loads a half-filled draft, or dropped the first upload).
  const OTHER_FILE = /cover letter|transcript|certificate|diploma|portfolio|photo|reference/i;
  const HAS_FILE = '[data-automation-id="file-upload-successful"], [data-automation-id="file-upload-item"], [data-automation-id="file-upload-item-name"], [data-automation-id="delete-file"]';
  async function theCv() {
    if (g.__lazyCv && g.__lazyCv.url) return g.__lazyCv;
    const r = await new Promise((res) => { try { chrome.storage.local.get(["lazyResumeCache", "resumeMeta"], (x) => { void chrome.runtime.lastError; res(x || {}); }); } catch (e) { res({}); } });
    const id = r.resumeMeta && r.resumeMeta.resumeId;
    const c = id && r.lazyResumeCache && r.lazyResumeCache[id];
    const m = c && c.json && c.json.data && c.json.data.mainFileDetails;
    return m && m.location ? { url: m.location, name: m.originalname || "resume.pdf" } : null;
  }
  // A file put into any upload box (by LazyApply's first upload, Job Genie or
  // the user): Workday keeps its "is required" message on screen while that
  // upload is still being processed, which once made the re-attach below put
  // the same CV in a second time (Ferrovial JR20374, 14 Dec 2026).
  let filePutAt = 0, errSeenAt = 0;
  const notePut = (e) => { const t = e.target; if (t && (t.type === "file" || e.type === "drop")) filePutAt = Date.now(); };
  document.addEventListener("change", notePut, true);
  document.addEventListener("drop", notePut, true);
  const UPLOADING = '[data-automation-id*="progress" i], [data-automation-id*="uploading" i], [data-automation-id*="spinner" i], [role="progressbar"]';
  const fileNames = () => Array.from(document.querySelectorAll('[data-automation-id="file-upload-item-name"], [data-automation-id="file-upload-successful"], [data-automation-id="file-upload-item"]')).filter((x) => !x.querySelector('[data-automation-id="file-upload-item-name"]')).map((x) => norm(x.textContent));
  async function resumeFile() {
    if (busy || !left("cv", 2) || Date.now() - lastTyping < 2500) return;
    if (Date.now() - filePutAt < 20000) { errSeenAt = 0; return; }
    // Job Genie is making this job's CV: it puts it in, and Save and Continue waits for it.
    if (g.__lazyTailor && g.__lazyTailor.pending()) { errSeenAt = 0; return; }
    // The error can be Workday's inline message or only the "Errors Found"
    // banner at the top; the upload box is then found from the page itself.
    const ERR = /(upload a file|resume|\bcv\b)[^.]{0,80}\brequired\b/i;
    const er = Array.from(document.querySelectorAll('[data-automation-id="errorMessage"], [data-automation-id="errorBanner"], [role="alert"], [data-automation-id*="rror" i]')).find((x) => visible(x) && ERR.test(x.textContent || ""));
    if (!er && !ERR.test((document.body && document.body.innerText) || "")) return;
    const boxOf = (i) => i.closest('[data-automation-id^="formField"], [data-automation-id="attachments-FileUpload"], [data-automation-id*="ttachments"], [role="group"]') || i.parentElement;
    let f = er && er.closest('[data-automation-id^="formField"], [data-automation-id="attachments-FileUpload"], [role="group"]');
    let inp = f && f.querySelector('input[type="file"]');
    if (!inp) {
      const all = Array.from(document.querySelectorAll('input[type="file"]')).filter((i) => !(boxOf(i) || document).querySelector(HAS_FILE));
      const words = (i) => { let t = "", n = i; for (let k = 0; k < 6 && n; k++, n = n.parentElement) t += " " + String(n.getAttribute && (n.getAttribute("aria-labelledby") || "")).split(/\s+/).map((id) => (id && document.getElementById(id) || {}).textContent || "").join(" "); const box = boxOf(i); return t + " " + ((box && box.textContent) || "").slice(0, 400); };
      inp = all.find((i) => /resume|\bcv\b|upload a file/i.test(words(i)) && !OTHER_FILE.test(words(i).replace(/resume\/cv|colorado residents[^.]*\./gi, ""))) || (all.length === 1 ? all[0] : null);
      f = inp && boxOf(inp);
    }
    if (!inp || !f || f.querySelector(HAS_FILE) || f.querySelector(UPLOADING) || (inp.files && inp.files.length)) { errSeenAt = 0; return; }
    // The message must still stand on a later look, not only right after a save.
    if (!errSeenAt) { errSeenAt = Date.now(); return; }
    if (Date.now() - errSeenAt < 3000) return;
    const part = f.closest('[role="group"][aria-labelledby]');
    const heads = part ? String(part.getAttribute("aria-labelledby")).split(/\s+/).map((id) => (document.getElementById(id) || {}).textContent || id).join(" ") : "";
    if (OTHER_FILE.test(heads + " " + ((f.querySelector("label, legend") || {}).textContent || ""))) return;
    busy = true; count("cv");
    try {
      const cv = await theCv();
      const r = cv && (await new Promise((res) => { try { chrome.runtime.sendMessage({ method: "getFile", fileURL: cv.url, name: cv.name }, (x) => { void chrome.runtime.lastError; res(x); }); } catch (e) { res(null); } }));
      if (!r || !r.arrayBuffer) { log("warn", "the resume is missing from the form and could not be loaded"); return; }
      if (!inp.isConnected || f.querySelector(HAS_FILE) || f.querySelector(UPLOADING) || Date.now() - filePutAt < 20000) return;
      const cvName = norm(String(r.fileName || cv.name || "").replace(/\.[a-z0-9]+$/i, ""));
      if (cvName && fileNames().some((n) => n.includes(cvName))) return;
      errSeenAt = 0;
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(r.arrayBuffer).buffer], r.fileName, { type: r.type }));
      inp.files = dt.files;
      inp.dispatchEvent(new Event("input", { bubbles: true }));
      inp.dispatchEvent(new Event("change", { bubbles: true }));
      log("info", "the resume was missing from the form: attached again");
      await sleep(3000);
    } catch (e) {
    } finally { busy = false; }
  }
  // The same file listed twice in one upload box (two uploads that crossed):
  // the later copy is deleted, once per file and step.
  const dupDone = new Set();
  function duplicateFiles() {
    if (busy || Date.now() - filePutAt < 4000) return;
    const seen = new Map();
    for (const item of document.querySelectorAll('[data-automation-id="file-upload-item"]')) {
      if (!visible(item)) continue;
      const nameEl = item.querySelector('[data-automation-id="file-upload-item-name"]');
      const name = norm(nameEl ? nameEl.textContent : item.textContent);
      if (!name) continue;
      const box = item.closest('[data-automation-id^="formField"], [data-automation-id="attachments-FileUpload"], [data-automation-id*="ttachments"], [role="group"]') || document.body;
      const key = name;
      const prev = seen.get(key);
      if (!prev || prev !== box) { if (!prev) seen.set(key, box); continue; }
      const del = item.querySelector('[data-automation-id="delete-file"], button[aria-label*="delete" i], button[aria-label*="remove" i]');
      const tag = stepKey() + "|" + name;
      if (!del || dupDone.has(tag)) continue;
      dupDone.add(tag);
      del.click();
      log("info", "the same file was in the upload box twice (" + name.slice(0, 50) + "): removed the second copy");
      return;
    }
  }
  // The phone number typed into "Phone Extension" as well: emptied.
  function phoneExtension() {
    for (const el of document.querySelectorAll('input[id*="extension" i], input[name*="extension" i]')) {
      if (!/phone/i.test((el.id || "") + (el.name || "")) || String(el.value || "").replace(/\D/g, "").length < 7 || document.activeElement === el && document.hasFocus()) continue;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      log("info", "the phone number was in the extension box as well: emptied");
    }
  }

  // "Address Line 2" holding what is already in the other boxes (NT, 9 Dec:
  // "Swords, Dublin, K67 X000, Ireland"): emptied. A real second line (a flat
  // number the profile gives) is kept.
  function addressLine2() {
    const pi = (profile && profile.resume_data && profile.resume_data.personalInformation) || {};
    const own = norm(pi.address2 || pi.addressLine2 || "");
    const parts = [pi.address, pi.city, pi.state, pi.zipCode, pi.country].map(norm).filter((x) => x && x.length > 1);
    for (const el of document.querySelectorAll('input[id*="addressLine2" i], input[name*="addressLine2" i], input[data-automation-id*="addressLine2" i]')) {
      const v = norm(el.value);
      if (!v || (own && v === own) || (document.activeElement === el && document.hasFocus())) continue; if (el.required || el.getAttribute("aria-required") === "true" || (el.id && /\*\s*$/.test((document.querySelector("label[for=\"" + el.id + "\"]") || {}).textContent || ""))) continue;
      const line1 = document.querySelector('input[id*="addressLine1" i], input[name*="addressLine1" i], input[data-automation-id*="addressLine1" i]');
      const known = parts.concat(line1 ? [norm(line1.value)] : []).filter(Boolean);
      const words = v.split(" ");
      const covered = words.filter((w) => known.some((k) => (" " + k + " ").includes(" " + w + " "))).length;
      if (!own && covered < Math.max(1, Math.ceil(words.length * 0.6))) continue;
      pdv().set.call(el, "");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      log("info", "Address Line 2 repeated your address (" + JSON.stringify(String(el.value || v).slice(0, 50)) + "): emptied");
    }
  }

  // "Country" of the address set to another country than the profile's
  // (NT, 9 Dec: France, which then offered no Irish counties): the
  // profile's country is picked. Twice a step at most.
  async function homeCountry() {
    const A = g.__lazyAnswers;
    if (busy || !A || !A.homeCountryAnswer || Date.now() - lastTyping < 2500 || !left("home", 2)) return;
    const pi = (profile && profile.resume_data && profile.resume_data.personalInformation) || {};
    if (!pi.country) return;
    const btn = document.querySelector('button[id="country--country"], [data-automation-id="formField-country"] button[aria-haspopup="listbox"], [data-automation-id="countryDropdown"]');
    if (!btn) return;
    const shown = (btn.textContent || "").trim();
    if (!shown || /^(select one|select|choose one)$/i.test(shown)) return;
    if (A.homeCountryAnswer("country", profile, [shown]) === shown) return;
    busy = true; count("home");
    try {
      const before = new Set(options());
      press(btn);
      const opts = await freshOptions(before, 3000);
      const texts = opts.map((o) => (o.getAttribute("data-automation-label") || o.textContent || "").trim());
      const ans = A.homeCountryAnswer("country", profile, texts);
      const i = ans ? texts.indexOf(ans) : -1;
      if (i < 0) { try { btn.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); } catch (e) {} return; }
      press(opts[i]);
      await sleep(800);
      log("info", '"Country" was ' + JSON.stringify(shown.slice(0, 40)) + ": set to " + JSON.stringify(texts[i]) + " (your profile)");
    } catch (e) {} finally { busy = false; }
  }

  // ------------------------------------------------------- robot trap --
  // Workday's sign-in and create-account forms carry a hidden text box,
  // `beecatcher` (name "website", "This input is for robots only"). Anything
  // typed there marks the visitor a robot (AIHawk's Workday notes): it is kept
  // empty, whatever fills it.
  const isTrap = (el) => {
    if (!el || el.tagName !== "INPUT") return false;
    if (el.getAttribute("data-automation-id") === "beecatcher") return true;
    if (el.name !== "website") return false;
    const f = el.closest('[data-automation-id^="formField"]') || el.parentElement;
    return /for robots only/i.test((f && f.textContent) || "") || /for robots only/i.test(el.getAttribute("aria-label") || "");
  };
  function clearTrap(el) {
    if (!el.value) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    log("info", "kept the hidden robot-trap box empty (something had typed into it)");
  }
  function traps() {
    for (const el of document.querySelectorAll('input[data-automation-id="beecatcher"], input[name="website"]')) if (isTrap(el)) clearTrap(el);
  }

  // ---------------------------------------------- citizenship lists --
  // "Citizenship Status" search lists (Thermo Fisher, 3 jobs on 2 Dec) stayed
  // at "0 items selected": the list only shows options once something is
  // typed. The citizenship in the profile is searched and picked when an
  // option names that country (or its people); otherwise nothing is chosen.
  const CIT_LABEL = /^(citizenship( status)?|country of citizenship|citizenship country|nationality|nationalities|citizenships?)$/;
  const PEOPLE = { ireland: "irish", "united kingdom": "british", "united states": "american", france: "french", germany: "german", spain: "spanish", italy: "italian", poland: "polish", portugal: "portuguese", netherlands: "dutch", india: "indian", nigeria: "nigerian", canada: "canadian" };
  async function citizenship() {
    if (busy || !left("cit", 3) || Date.now() - lastTyping < 2500) return;
    const pi = (profile && profile.resume_data && profile.resume_data.personalInformation) || {};
    const own = String(pi.citizenship || pi.nationality || "").split(/[,;/]| and /i)[0].trim();
    if (!own) return;
    for (const name of requiredErrors()) {
      if (!CIT_LABEL.test(labKey(name))) continue;
      const lab = labelsFor(name)[0];
      const f = lab && formFieldFor(lab);
      if (!f || chosen(f)) continue;
      const box = f.querySelector('[data-automation-id="searchBox"]') || f.querySelector('input[type="text"], input:not([type])');
      if (!box) continue;
      busy = true; count("cit");
      try {
        const want = [norm(own), PEOPLE[norm(own)], Object.keys(PEOPLE).find((k) => PEOPLE[k] === norm(own))].filter(Boolean);
        const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
        const before = new Set(options());
        box.focus();
        press(box);
        d.set.call(box, own);
        box.dispatchEvent(new Event("input", { bubbles: true }));
        box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true }));
        await freshOptions(before, 3000);
        const txt = (o) => norm(o.getAttribute("data-automation-label") || o.textContent);
        const match = (list) => list.find((o) => want.includes(txt(o))) || list.find((o) => want.some((w) => (txt(o).startsWith(w + " ") || txt(o).endsWith(" " + w)) && !/^northern /.test(txt(o))));
        // The list opens on its first countries (Afghanistan..Benin) and is
        // filtered a moment later (9 Dec: Thermo Fisher, Fresenius, Maersk,
        // 18 times read before the filter came, so "no option"). It is read
        // again until the country shows, then scrolled through, since Workday
        // draws only the rows in view.
        let hit = null;
        for (let t = 0; t < 6000 && !hit; t += 300) { hit = match(options()); if (!hit) await sleep(300); }
        if (!hit) {
          const lb = options().map((o) => o.closest('[role="listbox"]')).find(Boolean) || Array.from(document.querySelectorAll('[role="listbox"]')).find(visible);
          let sc = lb;
          while (sc && sc !== document.body && !(sc.scrollHeight > sc.clientHeight + 4)) sc = sc.parentElement;
          if (sc && sc !== document.body) {
            sc.scrollTop = 0;
            for (let n = 0; n < 80 && !hit; n++) {
              await sleep(150);
              hit = match(options());
              if (hit) break;
              if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2) break;
              sc.scrollTop += Math.max(40, Math.floor(sc.clientHeight * 0.8));
              sc.dispatchEvent(new Event("scroll", { bubbles: true }));
            }
          }
        }
        let said = "";
        if (hit) {
          said = (hit.textContent || "").trim();
          try { hit.scrollIntoView({ block: "nearest" }); } catch (e) {}
          press(hit);
          for (let t = 0; t < 1500 && !chosen(f); t += 250) await sleep(250);
          // Thermo Fisher (22 Dec 2026): "Ireland" is a heading that opens its
          // own short list ("Citizen (Ireland)", "Permanent Resident ..."). Only
          // the plain citizen entry is taken, never another status.
          if (!chosen(f)) {
            const NOT = /\b(non|not|no|resident|residence|refugee|asylum|visa|permit|former|dual|temporary|student|naturali[sz]ed|pending|applicant)\b/;
            let sub = null;
            for (let t = 0; t < 2500 && !sub; t += 250) {
              const l = options().filter((o) => o !== hit && !NOT.test(txt(o)));
              sub = l.find((o) => /\bcitizen(ship)?\b|\bnational(ity)?\b/.test(txt(o)) && want.some((w) => (" " + txt(o) + " ").includes(" " + w + " "))) || l.find((o) => /^(a )?citizen(ship)?$/.test(txt(o)));
              if (!sub) await sleep(250);
            }
            // A row that only answers to its own round button.
            const at = sub || hit;
            const dot = at.isConnected && (at.querySelector('input[type="radio"], input[type="checkbox"]') || (at.closest('[role="option"]') || at).querySelector('input[type="radio"], input[type="checkbox"]'));
            if (sub) { said = (sub.textContent || "").trim(); press(sub); for (let t = 0; t < 1500 && !chosen(f); t += 250) await sleep(250); }
            if (!chosen(f) && dot) { dot.click(); await sleep(700); }
          }
        }
        const seenRows = chosen(f) ? "" : options().map((o) => (o.textContent || "").trim().slice(0, 40)).slice(0, 12).join(" / ");
        try { box.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); } catch (e) {}
        if (hit && chosen(f)) log("info", '"' + name.slice(0, 60) + '" set to "' + said.slice(0, 60) + '" (citizenship in your profile)');
        else log("warn", '"' + name.slice(0, 60) + '": ' + (hit ? 'pressed "' + said.slice(0, 40) + '" but Workday did not take it' : "no option names your citizenship (" + own + ")") + ": left for you | rows: " + seenRows);
      } catch (e) {} finally { busy = false; }
    }
  }

  // ---------------------------------------------------- skills list --
  // "Type to Add Skills" (State Street, 9 Dec: required, nothing filled, the
  // job left after 25 s). Up to 5 skills of the profile are searched, and an
  // option is picked only when it is that skill, word for word.
  const SKILL_LABEL = /^(type to add skills|skills|add skills|key skills|your skills|skills and expertise)$/;
  const skillKey = (s) => norm(s).replace(/\s+/g, " ").trim();
  function profileSkills() {
    const rd = (profile && profile.resume_data) || {};
    const list = Array.isArray(rd.skills) ? rd.skills : Array.isArray(profile && profile.skills) ? profile.skills : [];
    return list.map((x) => String((x && (x.skill || x.name)) || x || "").trim()).filter((x) => x && x.length < 40);
  }
  // The same skill under another usual name, tried when the list has no row of
  // the exact name (IQVIA, 29 Dec 2026: 10 jobs left with "none of your skills").
  const SKILL_ALSO = {
    "generative ai llms": ["Generative AI", "Large Language Models", "Artificial Intelligence"], "natural language processing": ["NLP"],
    "machine learning": ["Machine Learning Algorithms", "Artificial Intelligence"], "etl": ["Extract Transform Load (ETL)", "ETL Tools"], "data analysis": ["Data Analytics", "Data Analysis Tools"],
    "sql": ["Structured Query Language (SQL)", "SQL Programming"], "python": ["Python Programming", "Python Scripting"], "aws": ["Amazon Web Services", "Amazon Web Services (AWS)"], "gcp": ["Google Cloud Platform"],
    "azure": ["Microsoft Azure"], "kubernetes": ["Kubernetes Orchestration"], "ci cd": ["Continuous Integration", "Continuous Delivery"], "power bi": ["Microsoft Power BI"], "excel": ["Microsoft Excel"],
    "project management": ["Project Planning"], "apache airflow": ["Airflow"], "apache spark": ["Spark"], "scikit learn": ["Scikit-Learn"],
  };
  // A row that is this skill with its kind or level written behind it
  // ("Python (Programming Language)", "Python - Advanced", "SQL Programming"):
  // never another skill ("SQL Server", "Deep Learning Frameworks").
  const SKILL_TAIL = /^(programming|programming language|language|scripting|skills?|software|development|tools?|platform|expert|expertise|advanced|intermediate|proficient|experienced|basic|beginner)$/;
  function skillRow(rows, wants, wide) {
    const named = (o) => String(o.getAttribute("data-automation-label") || o.textContent || "").trim();
    const bare = (s) => skillKey(s.replace(/\s*[([][^()[\]]*[)\]]\s*$/, ""));
    for (const w of wants) {
      const k = skillKey(w);
      const hit = rows.find((o) => skillKey(named(o)) === k) || rows.find((o) => bare(named(o)) === k) || rows.find((o) => skillKey((/[([]([^()[\]]+)[)\]]\s*$/.exec(named(o)) || [])[1] || "") === k) ||
        (wide && rows.find((o) => { const n = bare(named(o)); return n.startsWith(k + " ") && SKILL_TAIL.test(n.slice(k.length + 1)); }));
      if (hit) return hit;
    }
    return null;
  }
  let skillCuts = 0;
  async function skills() {
    if (!left("skills", 2)) return claim("skills", false);
    const mine = profileSkills();
    if (!mine.length) return;
    // Named by an error, or marked required (*): not only after Workday has
    // refused the page.
    const names = new Set([...requiredErrors()].filter((n) => SKILL_LABEL.test(labKey(n))));
    for (const l of document.querySelectorAll('label, legend, [data-automation-id="formLabel"]')) if (/\*\s*$/.test(l.textContent || "") && SKILL_LABEL.test(labKey(l.textContent)) && visible(l)) names.add(String(l.textContent).replace(/\*\s*$/, "").trim());
    const open = [...names].filter((n) => { const l = labelsFor(n)[0], f = l && formFieldFor(l); return f && !chosen(f); });
    claim("skills", open.length > 0);
    // Workday shuts this search as soon as another box is filled. Each skill was
    // typed while the jobs and schools were being filled in, every search came
    // back empty and 12 jobs were left (IQVIA, Mimecast, Thomson Reuters, 30 Dec
    // 2026): it waits until the page has been still, and starts over when it is not.
    if (busy || mustWait("skills") || Date.now() - Math.max(otherTyping, otherPress) < 4000) return;
    for (const name of open) {
      const lab = labelsFor(name)[0];
      const f = lab && formFieldFor(lab);
      if (!f || chosen(f)) continue;
      const box = f.querySelector('[data-automation-id="searchBox"]') || f.querySelector('input[type="text"], input:not([type])');
      if (!box) continue;
      busy = true; count("skills");
      const got = [];
      let cutOff = false;
      const cap = Math.min(5, skillLimit(f.textContent) || skillLimit((f.parentElement || f).textContent) || 5);
      try {
        const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
        const from = Date.now();
        // Then the whole list, unfiltered, for a site that lists only a few of its own.
        const plan = mine.slice(0, 12).map((s) => [s, [s]]).concat(mine.slice(0, 40).flatMap((s) => (SKILL_ALSO[skillKey(s)] || []).slice(0, 2).map((x) => [x, [x, s]])).slice(0, 10), mine.slice(12, 20).map((s) => [s, [s]]), [["", mine]]);
        const wide = tried.get(stepKey() + "|skills|") > 1; // the exact names were tried first
        const saw = new Set();
        let kept = 0;
        for (const [sk, wants] of plan) {
          if (got.length >= cap || (got.length && Date.now() - from > 20000) || Date.now() - from > 75000) break;
          if (got.length && (wants.length > 1 || !sk)) continue; // other names, and the whole list, only while nothing was found
          if (Math.max(otherTyping, otherPress) > from) { cutOff = true; break; }
          // Searched the way the school is (that search is known to work live).
          const hit = await searchFor(box, sk, (l) => {
            const rows = rowsOfSearch(l);
            for (const o of rows) if (saw.size < 60) saw.add(String(o.getAttribute("data-automation-label") || o.textContent || "").trim().slice(0, 50));
            return skillRow(rows, wants, wide);
          });
          if (hit) {
            const text = (hit.textContent || sk).trim();
            selfTyping++;
            try { press(hit); } finally { selfTyping--; }
            await sleep(700);
            // A row holds its tick box: some lists answer only to that.
            let now = f.querySelectorAll('[data-automation-id="selectedItem"]').length;
            if (now <= kept && hit.isConnected) { const tick = hit.querySelector("input, [role=checkbox]") || (hit.closest('[role="option"]') || hit).querySelector("input, [role=checkbox]"); if (tick) { press(tick); await sleep(700); now = f.querySelectorAll('[data-automation-id="selectedItem"]').length; } }
            if (now > kept) { kept = now; got.push(text); }
          }
          escKey(box);
          await sleep(200);
        }
        selfTyping++;
        try { if (box.value) { d.set.call(box, ""); box.dispatchEvent(new Event("input", { bubbles: true })); } escKey(box); box.blur(); } finally { selfTyping--; }
        // Another script was filling the page meanwhile: this was no real try.
        if (cutOff && !got.length && skillCuts++ < 6) tried.set(stepKey() + "|skills|", Math.max(0, (tried.get(stepKey() + "|skills|") || 1) - 1));
        if (got.length) log("info", '"' + name.slice(0, 60) + '": added ' + got.length + " skills from your profile (" + got.join(", ").slice(0, 120) + ")");
        else if (cutOff) log("info", '"' + name.slice(0, 60) + '": the page was still being filled in; searched again once it is still');
        else log("warn", '"' + name.slice(0, 60) + '": none of your profile skills is in this list: left for you. ' + (saw.size ? "The list offered: " + [...saw].slice(0, 25).join(" / ") : "The list stayed empty for every search"));
      } catch (e) {} finally { busy = false; claim("skills", false); }
    }
  }

  // ----------------------------------------- Save and Continue again ----
  // A step Workday refused and that was put right afterwards (a list
  // answered, the work dates corrected, County picked): nobody pressed Save
  // and Continue again, and the job was skipped 45 s later as "no progress"
  // (9 Dec: 17 of 22, Citi, GE Vernova, GSK, JLL, Motorola, Thermo Fisher).
  // Once every flagged question holds an answer and the page has been still
  // for 6 s, Save and Continue is pressed again: twice a step at most, never
  // Submit, never with a flagged question still empty.
  function answered(f) {
    if (chosen(f)) return true;
    const btn = f.querySelector('button[aria-haspopup="listbox"]');
    if (btn) return !/^(select one|select|choose one)?$/i.test((btn.textContent || "").trim());
    const parts = Array.from(f.querySelectorAll('input[data-automation-id^="dateSection"]'));
    if (parts.length) return parts.every((x) => String(x.value || "").trim());
    const checks = Array.from(f.querySelectorAll('input[type="radio"], input[type="checkbox"]'));
    if (checks.length) return checks.some((c) => c.checked);
    if (f.querySelector('input[type="file"]')) return !!f.querySelector(HAS_FILE);
    if (Array.from(f.querySelectorAll("input")).some(isSearchInput)) return false; // a search box with no pick
    const boxes = Array.from(f.querySelectorAll('input:not([type="hidden"]), textarea')).filter(visible);
    return boxes.length > 0 && boxes.every((x) => String(x.value || "").trim());
  }
  const flaggedNow = () => Array.from(document.querySelectorAll('[data-automation-id^="formField"]')).filter((f) => visible(f) && Array.from(f.querySelectorAll('[data-automation-id="errorMessage"]')).some(visible));
  const refusals = () => Array.from(document.querySelectorAll('[data-automation-id="errorMessage"], [data-automation-id="errorBanner"], [role="alert"]')).filter(visible).map((e) => e.textContent || "").join(" ");
  let nudgeSig = "", nudgeSince = 0;
  function nudgeNext() {
    if (g.__lazyWdSaving && g.__lazyWdSaving()) return false; // Workday is still answering the last press
    if (busy || Date.now() - lastTyping < 6000 || Date.now() - otherTyping < 6000 || !left("nudge", 2)) return false;
    const banner = Array.from(document.querySelectorAll('[data-automation-id="errorBanner"]')).some(visible) || /\bErrors Found\b/.test((document.body && document.body.innerText) || "");
    const flagged = flaggedNow();
    if (!banner && !flagged.length) { nudgeSig = ""; return false; }
    if (!flagged.every(answered)) { nudgeSig = ""; return false; }
    // An error naming a question that still holds nothing, wherever it is drawn.
    for (const name of requiredErrors()) for (const l of labelsFor(name)) { const f = formFieldFor(l); if (f && !answered(f)) { nudgeSig = ""; return false; } }
    if (/duplicate (language|website)/i.test(refusals())) { nudgeSig = ""; return false; }
    if (unsaved().length) return false; // the text boxes are handed over first
    const sig = stepKey() + "|" + flagged.map((f) => f.getAttribute("data-automation-id") + "=" + (f.textContent || "").length).join(",");
    if (sig !== nudgeSig) { nudgeSig = sig; nudgeSince = Date.now(); return false; }
    if (Date.now() - nudgeSince < 6000) return false;
    const btn = nextButton();
    if (!btn || /submit/i.test(btn.textContent || "")) return false;
    count("nudge");
    nudgeSig = "";
    log("info", "every flagged question now holds an answer: pressed " + (btn.textContent || "Save and Continue").trim().slice(0, 30) + " again");
    btn.click();
    return true;
  }

  // ------------------------------------------------ big text boxes ----
  // Workday keeps what is put in a big text box (Role Description and the
  // like) to the box and saves it into the application only when the box
  // loses focus. The application script puts the text in and moves on, so
  // the box never lost focus: the page showed the text and saved nothing
  // (9 Dec: Visa, MSD and Trend Micro "Role Description is required" with the
  // text on screen; Flowserve's Review page "Role Description: No Response").
  // Each filled box is now handed over once, the way a person leaves a box:
  // typed again, then left.
  const handed = new WeakMap();
  const NEXT_SEL = '[data-automation-id="pageFooterNextButton"], [data-automation-id="bottom-navigation-next-button"]';
  function handOver(el) {
    const v = String(el.value || "");
    const td = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
    el.dispatchEvent(new FocusEvent("focus", { bubbles: false }));
    el.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    td.set.call(el, "");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    td.set.call(el, v);
    try { el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: v })); } catch (e) { el.dispatchEvent(new Event("input", { bubbles: true })); }
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new FocusEvent("blur", { bubbles: false }));
    el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    handed.set(el, v);
  }
  // The filled boxes not handed over yet (never the one a person is typing in).
  const unsaved = () => Array.from(document.querySelectorAll("textarea")).filter((el) => {
    const v = String(el.value || "");
    if (!v.trim() || handed.get(el) === v || el.disabled || el.readOnly || !visible(el)) return false;
    return !(document.activeElement === el && document.hasFocus());
  });
  let handedLog = 0;
  function textBoxes(force) {
    if (!force && (busy || Date.now() - lastTyping < 800)) return 0;
    const list = unsaved();
    for (const el of list) { try { handOver(el); } catch (e) {} }
    if (list.length && Date.now() - handedLog > 10000) {
      handedLog = Date.now();
      log("info", "text boxes saved into the application (" + list.length + "): Workday keeps a box's text only once the box is left");
    }
    return list.length;
  }
  g.__lazyWdSource = { eduDegreeWaiting, flaggedDropdowns, skills, profileSkills, fieldsOfStudy, fieldFits, profileField, addressLine2, homeCountry, fairPick, pickedText, pickMonth, typeDate, citizenship, namedBoxes, resumeFile, duplicateFiles, phoneExtension, check, best, QUESTION, schools, pickSchool, otherOption, schoolCountry, wantedSchool, isSearchInput, dropdowns, sameName, dates, languages, languageProblems, langKey, workDates, userDates, ym, requiredErrors, flaggedFields, staleErrors, isTrap, traps, textBoxes, handOver, isSignedDate, nudgeNext, answered, eeoBoxes, eeoFields, fieldPicks, fieldRowFits };
  if (!/(^|\.)(myworkdayjobs|myworkdaysite|myworkday)\.com$/i.test(location.hostname) || g.top !== g) return;
  // Workday's own failed requests (wdNetWatch.js, in the page): into the debug
  // log, so the next run's export shows why Workday answers with its
  // "Something went wrong" page.
  const wdFails = [];
  g.__lazyWdSource.wdFails = wdFails;
  window.addEventListener("message", (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__lazyWdNet !== 1) return;
    wdFails.push({ at: Date.now(), method: d.method, path: d.path, status: d.status, text: d.text });
    if (wdFails.length > 20) wdFails.shift();
    try { if (self.__lazyDbg) self.__lazyDbg.log("net", "warn", "Workday request failed: " + d.method + " " + d.status + " " + d.path + (d.text ? " | " + d.text : "")); } catch (x) {}
  });
  // Remember what the script typed into a school search box (Workday clears it on blur).
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (!e.isTrusted && !selfTyping && t && isSearchInput(t) && t.value && t.value.trim().length > 2) {
      const f = t.closest('[data-automation-id^="formField"]');
      const l = f && f.querySelector("label, legend");
      if (l && SCHOOL.test(l.textContent || "")) { typedSchool.set(t, t.value.trim()); typedAt.set(t, Date.now()); }
      else if (l && FIELD_LABEL.test(l.textContent || "")) { typedField.set(t, t.value.trim()); typedAt.set(t, Date.now()); }
    }
  }, true);
  document.addEventListener("click", (e) => { if (!e.isTrusted && !selfTyping && !busy) otherPress = Date.now(); else if (!e.isTrusted && !selfTyping && e.target && e.target.closest && e.target.closest('[data-automation-id="add-button"], button[aria-haspopup="listbox"], [data-automation-id="dateIcon"]')) otherPress = Date.now(); }, true);
  document.addEventListener("input", (e) => { if (!e.isTrusted) { lastTyping = Date.now(); if (!selfTyping) otherTyping = lastTyping; } }, true);
  // A box a person typed in or clicked: their choice there is kept.
  for (const ev of ["keydown", "mousedown"]) document.addEventListener(ev, (e) => {
    if (!e.isTrusted || !e.target || !e.target.closest) return;
    const f = e.target.closest('[data-automation-id^="formField"]');
    if (f) userFields.add(f);
  }, true);
  // The robot trap is emptied the moment anything types into it, before the page reads it.
  document.addEventListener("input", (e) => { if (isTrap(e.target)) clearTrap(e.target); }, true);
  // Save and Continue pressed while a filled box is not handed over yet: the
  // press waits, the boxes are handed over, then the press is made again.
  document.addEventListener("click", (e) => {
    const b = e.target && e.target.closest && e.target.closest(NEXT_SEL);
    if (!b || !unsaved().length) return;
    e.preventDefault(); e.stopImmediatePropagation();
    textBoxes(true);
    setTimeout(() => { try { if (b.isConnected) b.click(); } catch (x) {} }, 300);
  }, true);
  setInterval(textBoxes, 1500);
  setInterval(nudgeNext, 2000);
  setInterval(traps, 1500);
  setInterval(staleErrors, 4000);
  setInterval(citizenship, 4000);
  setInterval(skills, 4500);
  setInterval(resumeFile, 3500);
  setInterval(duplicateFiles, 2500);
  setInterval(phoneExtension, 2000);
  setInterval(addressLine2, 2500);
  setInterval(homeCountry, 4000);
  setInterval(workDates, 4000);
  setInterval(check, 3000);
  setInterval(schools, 4000);
  setInterval(dropdowns, 5000);
  setInterval(dates, 4000);
  setInterval(languages, 4000);
  setInterval(websites, 3000);
  setInterval(fieldsOfStudy, 4000);
  setInterval(eeoBoxes, 4500);
  setInterval(fieldPicks, 4000);
})();
