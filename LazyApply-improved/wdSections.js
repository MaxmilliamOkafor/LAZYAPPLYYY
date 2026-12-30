/*
 * Workday "My Experience": Work Experience, Education and Websites entries.
 *
 * The answers for this page come back from an AI service one field at a time,
 * without knowing which entry a field belongs to, so every Work Experience
 * entry got the same job and invented dates, and the same website was added
 * twice. Here each entry is filled from the matching profile entry instead
 * (entry 1 from the first job, entry 2 from the second, ...):
 *  - job title, company, location, from / to, description: from the profile;
 *  - school, degree, field of study, GPA, years: from the profile;
 *  - websites: each profile link once.
 * A field the profile has no value for is left empty (never guessed), and
 * extra entries (more than the profile has, or duplicate websites) are
 * deleted. Nothing is made up: dates come only from the profile, and an entry
 * whose end date is before its start date gets no dates at all.
 *
 * Copied into atsAutomation.bundle.js (between the LAZY_WD_SECTIONS markers)
 * and loaded on its own by the tests.
 */
(function (g) {
  "use strict";
  if (g.__lazyWdSections) return;

  const str = (v) => (v == null ? "" : String(v)).replace(/\s+/g, " ").trim();
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

  // "2023-01", "2023-01-15", "01/2023", "1/2023", "Jan 2023", "January 2023", "2023" -> {m, y} or null.
  function parseDate(v) {
    const s = str(v).toLowerCase();
    if (!s || /^(present|current|now|today)$/.test(s)) return null;
    let m;
    if ((m = /^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?/.exec(s))) return ok(+m[2], +m[1]);
    if ((m = /^(\d{1,2})[-/.](\d{4})$/.exec(s))) return ok(+m[1], +m[2]);
    if ((m = /^(\d{1,2})[-/.]\d{1,2}[-/.](\d{4})$/.exec(s))) return ok(+m[1], +m[2]);
    if ((m = /^([a-z]{3,9})\.?,? (\d{4})$/.exec(s)) && MONTHS[m[1].slice(0, m[1] === "sept" ? 4 : 3)]) return ok(MONTHS[m[1].slice(0, 3)], +m[2]);
    if ((m = /^(\d{4})$/.exec(s))) return { m: 0, y: +m[1] };
    const t = Date.parse(s);
    if (!isNaN(t)) {
      const d = new Date(t);
      return ok(d.getUTCMonth() + 1, d.getUTCFullYear());
    }
    return null;
    function ok(mo, y) {
      return mo >= 1 && mo <= 12 && y >= 1900 && y <= 2100 ? { m: mo, y } : null;
    }
  }
  const mmYYYY = (d) => (d && d.m ? String(d.m).padStart(2, "0") + "/" + d.y : "");
  const isCurrent = (w) => w.currentlyWorkHere === true || /^(present|current|now)$/i.test(str(w.endDate));
  const nameOf = (v) => (v && typeof v === "object" ? str(v.name || v.title || "") : str(v));

  function jobs(profile) {
    const list = (profile && profile.resume_data && profile.resume_data.workExperience) || [];
    // Jobs that fill every required box first: a job without a company or
    // dates cannot get past the page, and nothing is made up for it.
    const all = list.filter((w) => w && (str(w.jobTitle) || nameOf(w.company)));
    return all.filter(complete).concat(all.filter((w) => !complete(w)));
  }
  function complete(w) {
    return !!(str(w.jobTitle) && nameOf(w.company) && workValue(w, "start") && (isCurrent(w) || workValue(w, "end")));
  }
  // Languages in the profile, each once: [{language, level}].
  function languages(profile) {
    const list = (profile && profile.resume_data && profile.resume_data.languages) || [];
    const seen = new Set();
    const out = [];
    for (const x of Array.isArray(list) ? list : []) {
      const name = str(x && typeof x === "object" ? x.language || x.name : x);
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      out.push({ language: name, level: str(x && x.level) });
    }
    return out;
  }
  function schools(profile) {
    const list = (profile && profile.resume_data && profile.resume_data.education) || [];
    return list.filter((e) => e && nameOf(e.institution));
  }
  // Every link in the profile, each once (LinkedIn first).
  function links(profile) {
    const rd = (profile && profile.resume_data) || {};
    // Links live in "miscellaneous" (linkedinUrl, portfolioUrl, githubUrl...);
    // older profiles kept some in personal information.
    const p = Object.assign({}, rd.personalInformation || {}, rd.miscellaneous || {});
    const out = [];
    const seen = new Set();
    const add = (u) => {
      u = str(u);
      if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(u)) return;
      const k = u.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "");
      if (seen.has(k)) return;
      seen.add(k);
      out.push(u);
    };
    const keys = Object.keys(p).sort((a, b) => (/linkedin/i.test(b) ? 1 : 0) - (/linkedin/i.test(a) ? 1 : 0));
    for (const k of keys) {
      const v = p[k];
      if (Array.isArray(v)) v.forEach(add);
      else if (typeof v === "string" && /linkedin|github|portfolio|website|url|link|site|blog|twitter/i.test(k)) add(v);
    }
    return out;
  }

  // Degree text for the Degree list: "Master of Science" / "BSc ..." / degree type.
  function degreeText(e) {
    const d = e.degree;
    if (d && typeof d === "object") return str(d.degreeName) || str(d.degreeType);
    return str(d);
  }
  // Field of study: the profile's specialisation, else what follows the degree
  // in its name ("BSc Exercise and Sport Sciences" -> "Exercise and Sport Sciences").
  function fieldOfStudy(e) {
    const d = e.degree && typeof e.degree === "object" ? e.degree : {};
    const sp = Array.isArray(d.specialization) ? d.specialization.map(str).filter(Boolean) : str(d.specialization) ? [str(d.specialization)] : [];
    if (sp.length) return sp[0];
    const name = str(d.degreeName || e.degree);
    const m = /^(?:b\.?\s?sc|bsc|b\.?\s?a|ba|b\.?\s?eng|beng|m\.?\s?sc|msc|m\.?\s?a|ma|mba|meng|m\.?\s?eng|phd|ph\.?d\.?|llb|llm|bachelor(?:'s)?(?: of [a-z]+)?|master(?:'s)?(?: of [a-z]+)?|doctor(?:ate)?(?: of [a-z]+)?|postgraduate (?:diploma|certificate)|graduate diploma|diploma|certificate(?: [ivx]+)?)\.?\s+(?:in\s+|of\s+)?(.{3,})$/i.exec(name);
    return m ? str(m[1]) : "";
  }

  // Which entry an element belongs to: {kind, index, group, section} or null.
  // Workday labels each entry panel "Work-Experience-2-...", "Education-1-...",
  // "Websites-3-..." (aria-labelledby) inside a "...-section" group.
  const KIND_RE = [
    ["work", /^(work-?(experience|history)|professional-?(experience|history)|employment(-?history)?|previous-?employment|career-?history|experience)/i],
    ["edu", /^education/i],
    ["web", /^web-?sites?|^web-?address/i],
    ["lang", /^languages?\b/i],
  ];
  const kindOf = (label) => {
    for (const [k, re] of KIND_RE) if (re.test(label)) return k;
    return "";
  };
  // Workday's own ids name the entry: "workExperience-6--startDate".
  const ID_KIND = { workexperience: "work", education: "edu", webaddress: "web", language: "lang", languages: "lang" };
  function entryById(el) {
    const own = el.id ? el : el.closest && el.closest('[id*="--"]');
    const m = own && /^([A-Za-z]+)-(\d+)--/.exec(own.id || "");
    const kind = m && ID_KIND[m[1].toLowerCase()];
    if (!kind) return null;
    const doc = el.ownerDocument || document;
    const pre = m[1] + "-" + m[2];
    const pres = [];
    for (const x of doc.querySelectorAll('[id^="' + m[1] + '-"]')) {
      const k = /^([A-Za-z]+-\d+)--/.exec(x.id);
      if (k && pres.indexOf(k[1]) < 0) pres.push(k[1]);
    }
    const index = pres.indexOf(pre);
    if (index < 0) return null;
    // The entry's own panel: the largest part of the page holding no other entry.
    let group = own;
    for (let p = own.parentElement; p && p !== doc.body; p = p.parentElement) {
      if (pres.some((q) => q !== pre && p.querySelector('[id^="' + q + '--"]'))) break;
      group = p;
    }
    return { kind, index, group, section: null, byId: true };
  }
  function entryOf(el) {
    if (!el || !el.closest) return null;
    for (let n = el.closest('[role="group"][aria-labelledby]'); n; n = n.parentElement && n.parentElement.closest('[role="group"][aria-labelledby]')) {
      const label = n.getAttribute("aria-labelledby") || "";
      if (/-section$/i.test(label)) return entryById(el); // in a section but not in an entry the labels tell
      const kind = kindOf(label);
      if (!kind) continue;
      // A group inside the entry (its dates, say) can carry the same kind:
      // the entry is the outermost one.
      for (let up = n.parentElement && n.parentElement.closest('[role="group"][aria-labelledby]'); up; up = up.parentElement && up.parentElement.closest('[role="group"][aria-labelledby]')) {
        const l = up.getAttribute("aria-labelledby") || "";
        if (/-section$/i.test(l)) break;
        if (kindOf(l) === kind) n = up;
      }
      const section = n.parentElement && n.parentElement.closest('[role="group"][aria-labelledby$="-section"]');
      // Entries of this kind in page order. Some Workday sites have no
      // "...-section" group (or wrap entries in extra groups); then every
      // entry used to count as entry 1 and got the first job's details.
      let all = section ? groupsIn(section, kind) : [];
      if (all.indexOf(n) < 0) all = groupsIn(el.ownerDocument || document, kind);
      let index = all.indexOf(n);
      if (index < 0) {
        const d = /-(\d+)(?:-|$)/.exec(n.getAttribute("aria-labelledby") || "");
        index = d ? +d[1] - 1 : 0;
      }
      return { kind, index, group: n, section };
    }
    return entryById(el);
  }
  function groupsIn(section, kind) {
    return Array.from(section.querySelectorAll('[role="group"][aria-labelledby]')).filter((x) => {
      const l = x.getAttribute("aria-labelledby") || "";
      if (x === section || /-section$/i.test(l) || kindOf(l) !== kind) return false;
      // Only entries themselves, not groups nested inside an entry of the
      // same kind (a date group inside a job, say).
      for (let up = x.parentElement && x.parentElement.closest('[role="group"][aria-labelledby]'); up && up !== section; up = up.parentElement && up.parentElement.closest('[role="group"][aria-labelledby]')) {
        if (kindOf(up.getAttribute("aria-labelledby") || "") === kind) return false;
      }
      return true;
    });
  }

  // Should this Work Experience entry have "I currently work here" ticked?
  function isCurrentGroup(profile, group) {
    const at = entryOf(group.querySelector("input, textarea, button") || group);
    const W = jobs(profile);
    if (!at || at.kind !== "work" || !W.length) return true; // no profile to go by: as before
    return at.index < W.length && isCurrent(W[at.index]);
  }

  // The profile field an element stands for, from its id / automation id / label.
  function fieldOf(el, question) {
    const id = [el.id, el.getAttribute && el.getAttribute("data-automation-id"), el.getAttribute && el.getAttribute("name"), el.getAttribute && el.getAttribute("data-fkit-id")]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    // The element's own id decides. The question comes second: for a box that
    // already holds text it is that text, and a description with "from" or "to"
    // in it was read as a date box and overwritten with "04/2021" (21 Dec run).
    const byId = fieldName(id);
    if (byId) return byId;
    const q = str(question).toLowerCase();
    const byText = q.length <= 80 ? fieldName(q) : "";
    // A big text box is never a date, title or company, whatever its text says.
    return /^textarea$/i.test(el.tagName || "") && byText !== "description" ? "" : byText;
  }
  function fieldName(t) {
    if (/jobtitle|job title/.test(t)) return "title";
    if (/companyname|\bcompany\b/.test(t)) return "company";
    if (/currentlyworkhere|currently work/.test(t)) return "current";
    if (/startdate|start date|\bfrom\b/.test(t)) return "start";
    if (/enddate|end date|\bto\b/.test(t)) return "end";
    if (/roledescription|role description|description/.test(t)) return "description";
    if (/schoolname|school|university|college|institution/.test(t)) return "school";
    if (/fieldofstudy|field of study|major/.test(t)) return "field";
    if (/degree/.test(t)) return "degree";
    if (/gradeaverage|gpa|overall result|grade/.test(t)) return "gpa";
    if (/firstyearattended|first year|from year/.test(t)) return "firstYear";
    if (/lastyearattended|last year|to year|graduat/.test(t)) return "lastYear";
    if (/\burl\b|webaddress|website/.test(t)) return "url";
    if (/location|city/.test(t)) return "location";
    return "";
  }

  function workValue(w, field) {
    if (!w) return null;
    const s = parseDate(w.startDate);
    const e = isCurrent(w) ? null : parseDate(w.endDate);
    const datesOk = !(s && e && (e.y < s.y || (e.y === s.y && e.m && s.m && e.m < s.m)));
    switch (field) {
      case "title":
        return str(w.jobTitle);
      case "company":
        return nameOf(w.company);
      case "location":
        return str(w.workLocation || w.location);
      case "start":
        return mmYYYY(s);
      case "end":
        return datesOk && !isCurrent(w) ? mmYYYY(e) : "";
      case "description":
        return Array.isArray(w.description) ? w.description.map(str).filter(Boolean).join("\n") : str(w.description);
      default:
        return null; // not a field this entry decides
    }
  }
  function eduValue(e, field, opts) {
    if (!e) return null;
    const s = parseDate(e.startDate);
    const en = parseDate(e.endDate);
    switch (field) {
      case "school":
        return nameOf(e.institution);
      case "degree": {
        // A list: the option that is this school's degree ("Bachelor's
        // (B.A., B.S., B.B.A.)" for "Bachelor of Science in ..."), never the
        // raw text, which no option matches.
        const d = degreeText(e);
        const o = opts && opts.length ? opts : null;
        if (o && d) {
          const A = g.__lazyAnswers;
          const hit = (A && A.degreePick && A.degreePick(d, o, "")) || o.find((x) => String(x).trim().toLowerCase() === d.toLowerCase());
          return hit || "";
        }
        return d;
      }
      case "field":
        return fieldOfStudy(e);
      case "gpa":
        return str(e.gpa);
      case "firstYear":
        return s ? String(s.y) : "";
      case "lastYear":
        return en ? String(en.y) : "";
      default:
        return null;
    }
  }

  function clickDelete(group) {
    const b =
      group.querySelector('button[data-automation-id="panel-set-delete-button"]') ||
      Array.from(group.querySelectorAll("button")).find((x) => /^delete$/i.test(str(x.textContent)) || /delete/i.test(x.getAttribute("aria-label") || ""));
    if (b) {
      b.click();
      return true;
    }
    return false;
  }

  /**
   * @param {object} profile  LazyApply profile ({resume_data: {...}})
   * @param {Array}  questions the page's fields with the AI's answers
   *                 ({type, question, element, answer, checkboxOptions, ...})
   * @returns {Array} the questions to fill, with entry fields answered from the profile
   */
  function fix(profile, questions) {
    if (!Array.isArray(questions) || !questions.length) return questions;
    const W = jobs(profile);
    const E = schools(profile);
    const L = links(profile);
    const G = languages(profile);
    const keep = [];
    const extra = new Set(); // groups to delete
    // Language names whose entry could not be found (sites without entry
    // groups): given the profile's languages in page order, so none repeats.
    let looseLang = 0;
    for (const q of questions) {
      const el0 = q && q.element;
      if (!el0 || !G.length || entryOf(el0)) continue;
      const id0 = [el0.id, el0.getAttribute && el0.getAttribute("name")].filter(Boolean).join(" ").toLowerCase();
      if (!(/--language\b/.test(id0) || /^languages?\*?$/i.test(str(q.question)))) continue;
      if (looseLang < G.length) { q.answer = G[looseLang].language; q.__lazyFromProfile = true; }
      else q.__lazySkip = true;
      looseLang++;
    }
    for (const q of questions) {
      if (q && q.__lazySkip) continue;
      const el = q && (q.element || (q.checkboxOptions && q.checkboxOptions[0]) || (q.radioOptions && q.radioOptions[0]));
      const at = entryOf(el);
      if (!at) {
        keep.push(q);
        continue;
      }
      const field = fieldOf(el, q.question);
      let value = null;
      if (at.kind === "work") {
        if (at.index >= W.length) {
          if (W.length) extra.add(at.group);
          if (!W.length) keep.push(q); // no jobs in the profile: leave the page as it was
          continue;
        }
        if (field === "current") {
          // Ticked only for a job that is current in the profile (set here,
          // not left to the AI answer).
          const box = q.checkboxOptions && q.checkboxOptions[0];
          if (box && !!box.checked !== isCurrent(W[at.index])) {
            try {
              box.click();
            } catch (e) {}
          }
          continue;
        }
        value = workValue(W[at.index], field);
      } else if (at.kind === "edu") {
        if (at.index >= E.length) {
          if (E.length) extra.add(at.group);
          if (!E.length) keep.push(q);
          continue;
        }
        const opts = Array.isArray(q.options) ? q.options.map((o) => (typeof o === "object" && o ? o.label || o.text || o.value : o)).filter((o) => o != null && String(o).trim()) : null;
        value = eduValue(E[at.index], field, opts);
      } else if (at.kind === "lang") {
        // Each entry gets the next language of the profile, so none repeats
        // (Workday refuses duplicate languages). Proficiency stays as answered.
        const id = [el.id, el.getAttribute && el.getAttribute("name")].filter(Boolean).join(" ").toLowerCase();
        const isName = /--language\b|^language$/.test(id) || /^language\*?$/i.test(str(q.question));
        if (at.index >= G.length) {
          if (G.length) extra.add(at.group);
          else keep.push(q);
          continue;
        }
        if (isName) value = G[at.index].language;
      } else if (at.kind === "web") {
        if (field === "url" || !field) {
          if (at.index >= L.length) {
            extra.add(at.group);
            continue;
          }
          value = L[at.index];
        }
      }
      if (value === null) {
        keep.push(q); // a field this module does not decide
        continue;
      }
      if (!value) continue; // the profile has nothing for it: left empty, never guessed
      q.answer = value;
      q.__lazyFromProfile = true;
      keep.push(q);
    }
    try {
      if (self.__lazyDbg) self.__lazyDbg.log("field", "info", "Workday My Experience: " + questions.filter((q) => q && q.__lazyFromProfile).length + " fields set from your profile (" + W.length + " jobs, " + E.length + " schools, " + G.length + " languages, " + L.length + " links), " + extra.size + " extra entries removed, " + (questions.length - keep.length) + " fields left empty");
    } catch (e) {}
    // Extra entries are removed, last first so the others keep their place.
    Array.from(extra)
      .reverse()
      .forEach((grp) => {
        try {
          clickDelete(grp);
        } catch (e) {}
      });
    return keep;
  }

  // ------------------------------------------------- adding the entries --
  // With "Apply Manually" the sections start empty: one entry is added for each
  // job and school of the profile. Languages and skills are not added (they
  // are optional, and what they ask for is not always in the profile).
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shown = (el) => !!(el && el.getClientRects().length && !el.disabled);
  const HEAD = { work: /^(work|professional|employment) (experience|history)|^experience$/i, edu: /^education/i };
  const addIn = (box) => {
    const b = Array.from(box.querySelectorAll("button")).filter(shown);
    return b.find((x) => x.getAttribute("data-automation-id") === "add-button" && /^add( another)?$/i.test(str(x.textContent))) ||
      b.find((x) => /^add( another)?$/i.test(str(x.textContent))) || null;
  };
  function sectionOf(kind) {
    for (const x of document.querySelectorAll('[role="group"][aria-labelledby$="-section"]')) if (kindOf(x.getAttribute("aria-labelledby")) === kind) return x;
    const heads = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,[role="heading"]'));
    const h = heads.find((x) => HEAD[kind].test(str(x.textContent)));
    // The smallest part of the page with this heading and an Add button, never
    // one that takes in another section as well.
    for (let box = h && h.parentElement, k = 0; box && box !== document.body && k < 6; box = box.parentElement, k++) {
      if (heads.some((x) => x !== h && box.contains(x) && !/\d\s*$/.test(str(x.textContent)) && !h.contains(x))) return null;
      if (addIn(box)) return box;
    }
    return null;
  }
  function countIn(box, kind) {
    const n = groupsIn(box, kind).length;
    if (n) return n;
    const id = kind === "work" ? /jobtitle/i : /schoolname|--school/i;
    return Array.from(box.querySelectorAll("input")).filter((x) => id.test(x.id + " " + (x.name || "") + " " + (x.getAttribute("data-automation-id") || ""))).length;
  }
  async function addEntries(profile) {
    const W = jobs(profile);
    const want = { work: W.filter(complete).length, edu: schools(profile).length };
    const said = [];
    for (const kind of ["work", "edu"]) {
      try {
        let added = 0;
        for (let i = 0; i < 15; i++) {
          const box = sectionOf(kind);
          if (!box) break;
          const n = countIn(box, kind);
          if (n >= want[kind]) break;
          const b = addIn(box);
          if (!b) break;
          b.click();
          let grew = false;
          for (let t = 0; t < 5000 && !grew; t += 150) {
            await sleep(150);
            const now = sectionOf(kind);
            grew = !!now && countIn(now, kind) > n;
          }
          if (!grew) break; // never more clicks than entries seen
          added++;
          await sleep(200);
        }
        if (added) said.push(added + (kind === "work" ? " jobs" : " schools"));
      } catch (e) {}
    }
    try {
      const left = W.length - want.work;
      if (self.__lazyDbg && (said.length || left)) self.__lazyDbg.log("field", left ? "warn" : "info", "Workday My Experience: " + (said.length ? "added " + said.join(" and ") : "nothing added") + (left ? "; " + left + " job(s) without a title, company, month or year in your profile not added" : ""));
    } catch (e) {}
    return true;
  }

  // The name of Workday's current step. In a narrow window it writes only
  // "current step 2 of 6", without "My Experience" (three windows side by side,
  // 30 Dec 2026: 20 jobs, and on every one the jobs and schools were never
  // filled): the page itself then says which step it is.
  const PAGE_IDS = [
    ["create account/sign in", "signInPage,createAccountPage"],
    ["autofill with resume", "applyFlowAutoFillPage,quickApplyPage"],
    ["my information", "applyFlowMyInfoPage,contactInformationPage"],
    ["my experience", "applyFlowMyExpPage,myExperiencePage"],
    ["application questions", "applyFlowPrimaryQuestionsPage,applyFlowSecondaryQuestionsPage,applyFlowSupplementaryQuestionsPage,primaryQuestionnairePage,secondaryQuestionnairePage"],
    ["voluntary disclosures", "applyFlowVoluntaryDisclosuresPage,voluntaryDisclosuresPage"],
    ["self identify", "applyFlowSelfIdentifyPage,selfIdentificationPage"],
    ["review", "applyFlowReviewPage,reviewJobApplicationPage"],
  ];
  const STEP_NAME = /^(create account(\/sign in)?|autofill with resume|my information|my experience|application questions( \d+ of \d+)?|voluntary disclosures|self identify|review)$/i;
  function stepName(doc) {
    const d = doc || document;
    const li = d.querySelector('[data-automation-id="progressBarActiveStep"]');
    const t = str(li && li.textContent);
    if (!t || t.replace(/^\D*\d+\s*(of|von|sur|de|di|van|z|av|\/)\s*\d+/i, "").trim()) return t;
    for (const [name, ids] of PAGE_IDS) if (d.querySelector(ids.split(",").map((x) => '[data-automation-id="' + x + '"]').join(","))) return t + " " + name;
    const h = Array.from(d.querySelectorAll('h1,h2,h3,[role="heading"]')).map((x) => str(x.textContent)).find((x) => STEP_NAME.test(x));
    if (h) return t + " " + h;
    return d.querySelector('[id^="workExperience-"], [aria-labelledby="Work-Experience-section"], [aria-labelledby="Education-section"]') ? t + " my experience" : t;
  }

  g.__lazyWdSections = { stepName, addEntries, fix, isCurrentGroup, parseDate, links, languages, fieldOfStudy, entryOf, fieldOf, mmYYYY };
  if (typeof module !== "undefined" && module.exports) module.exports = g.__lazyWdSections;
})(typeof self !== "undefined" ? self : globalThis);
