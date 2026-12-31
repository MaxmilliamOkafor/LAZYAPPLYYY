/*
 * Workable auto-apply (jobs.workable.com/view/... and apply.workable.com/...).
 *
 * LazyApply's form engine (atsAutomation.bundle.js) only starts filling once
 * the page address looks like a form ("/apply", "step=application"), and
 * Workable opens its form on the job page without changing the address, so
 * this script drives Workable jobs itself, with the same pieces the engine
 * uses for every other ATS:
 *  - the resume and profile chosen on the dashboard (lazyapplyV2/resume/{id}),
 *  - LazyApply's AI answers for the form's questions (saveQuestionsV2), then
 *    answerFix.js for work-permit / sponsorship / option wording,
 *  - the resume file uploaded the same way ("getFile" in background.js),
 *  - the same job status, failedLinks / skippedLinks, analytics call (so the
 *    application counts like any other) and move to the next job.
 * Basic fields (name, email, phone, links, location) follow the user's own
 * Workable filler (OptimHire patch, workableAutofill) with LazyApply's profile.
 *
 * Never guesses a required answer the profile and AI do not give: the job is
 * then marked failed with the fields Workable flagged. A captcha is never
 * solved; the job is left with the reason. Runs only in the automation tab
 * while a LazyApply run is active.
 */
(function () {
  "use strict";
  if (window.__lazyWorkable || window.top !== window) return;
  window.__lazyWorkable = true;
  if (!/(^|\.)workable\.com$/i.test(location.hostname)) return;

  const TAG = "[LazyApply Workable]";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const store = {
    get: (k) => new Promise((r) => chrome.storage.local.get(k, (v) => r(v || {}))),
    set: (o) => new Promise((r) => chrome.storage.local.set(o, () => r())),
    remove: (k) => new Promise((r) => chrome.storage.local.remove(k, () => r())),
  };
  const send = (msg) =>
    new Promise((r) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          void chrome.runtime.lastError;
          r(res);
        });
      } catch (e) {
        r(null);
      }
    });
  function log(level, text, data) {
    try {
      console[level === "error" ? "error" : level === "warn" ? "warn" : "log"](TAG + " " + text);
      if (self.__lazyDbg && self.__lazyDbg.log) self.__lazyDbg.log("job", level, "Workable: " + text, data);
    } catch (e) {}
  }

  const norm = (s) => String(s == null ? "" : s).replace(/SVGs not supported by this browser\.?/gi, " ").replace(/\s+/g, " ").trim();
  const clean = (s) => norm(s).replace(/^\*\s*/, "").replace(/\s*\*$/, "");
  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return (r.width > 0 || r.height > 0) && cs.visibility !== "hidden" && cs.display !== "none";
  };

  // ------------------------------------------------------------- panel --
  async function say(main, sub, bar) {
    try {
      const st = await store.get(["automationTabId", "applicationState"]);
      const a = st.applicationState;
      if (!st.automationTabId || !a || !Array.isArray(a.links)) return;
      await send({
        type: "AUTOMATION_CONTROL_TAB",
        tabId: st.automationTabId,
        message: { automationControlMessageMain: main, automationControlMessage: sub || "", automationControlProgressBar: bar !== false, automationControlJobDetails: a.links[a.currentIndex], atsForm: true },
      });
    } catch (e) {}
  }

  // ------------------------------------------------------- run control --
  async function getState() {
    return (await store.get("applicationState")).applicationState || null;
  }
  async function saveState(a) {
    await store.set({ applicationState: Object.assign({}, a, { isAutomationActive: true }) });
  }
  async function setJobTimeout(ms) {
    const a = await getState();
    if (!a) return;
    await store.set({ jobTimeoutSet: { time: Date.now(), jobIndex: a.currentIndex, timeoutMs: ms } });
  }
  const clearJobTimeout = () => store.remove("jobTimeoutSet");

  async function nextJob() {
    await clearJobTimeout();
    const a = await getState();
    if (!a || !Array.isArray(a.links)) return;
    if (a.currentIndex + 1 < a.links.length) {
      a.currentIndex += 1;
      const n = a.links[a.currentIndex];
      await saveState(a);
      if (n && n.url) send({ type: "OPEN_NEXT_LINK", url: n.url });
    } else {
      send({ type: "AUTOMATION_COMPLETE" });
    }
  }

  async function leave(kind, reason, stage) {
    const a = await getState();
    if (!a || !Array.isArray(a.links)) return;
    const link = a.links[a.currentIndex];
    if (link) {
      if (kind === "failed") {
        link.status = "failed";
        link.error = reason;
        (a.failedLinks = Array.isArray(a.failedLinks) ? a.failedLinks : []).push({ url: link.url || "", error: reason, stage: stage || "workable" });
      } else {
        link.status = "skipped";
        link.error = reason;
        (a.skippedLinks = Array.isArray(a.skippedLinks) ? a.skippedLinks : []).push({ url: link.url || "", reason, timestamp: new Date().toISOString() });
      }
      await saveState(a);
    }
    log(kind === "failed" ? "error" : "warn", (kind === "failed" ? "Failed: " : "Skipped: ") + reason);
    await say(kind === "failed" ? "Could not apply: " + reason : reason, "Moving to the next job...", false);
    await sleep(1500);
    await nextJob();
  }

  // ----------------------------------------------------------- profile --
  async function loadProfile() {
    const st = await store.get(["token", "resumeMeta", "applicationSessionId", "v2Id", "user"]);
    const token = st.token || null;
    const meta = st.resumeMeta || null;
    if (!token || !meta || !meta.resumeId) throw new Error("No resume chosen for this run");
    const r = await (globalThis.__lazyResumeFetch || fetch)("https://backend.lazyapply.com/lazyapplyV2/resume/" + encodeURIComponent(meta.resumeId), {
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    });
    if (!r.ok) throw new Error("Could not load the resume (" + r.status + ")");
    const data = ((await r.json()) || {}).data || {};
    // The server sends the sections either inside resume_data or (newer) at
    // the top level of the record, with the file under mainFileDetails.
    const SECTIONS = ["personalInformation", "workExperience", "education", "skills", "languages", "achievements", "certifications", "miscellaneous", "additionalContext"];
    let rd = data.resume_data && typeof data.resume_data === "object" ? data.resume_data : null;
    if (!rd || !rd.personalInformation) {
      const top = {};
      for (const k of SECTIONS) if (data[k] != null) top[k] = data[k];
      if (top.personalInformation) rd = Object.assign({}, rd || {}, top);
    }
    if (!rd || !rd.personalInformation) throw new Error("The resume has no details");
    const file = data.mainFileDetails || {};
    return { token, sessionId: st.applicationSessionId, v2Id: st.v2Id || (st.user && st.user.v2Id) || null, resumeId: data.resumeId || meta.resumeId, resumeName: data.resumeName, fileUrl: data.location || file.location, fileName: data.originalname || file.originalname, resume_data: rd };
  }

  // Workable's phone field picks the country from a leading "+code"; a number
  // without one keeps whatever country is selected. Add the code from the
  // profile's country (leading 0 dropped), as the user would type it.
  const DIAL = { ireland: "353", "united kingdom": "44", uk: "44", "great britain": "44", england: "44", "united states": "1", usa: "1", us: "1", canada: "1", india: "91", germany: "49", france: "33", spain: "34", italy: "39", netherlands: "31", belgium: "32", portugal: "351", poland: "48", sweden: "46", norway: "47", denmark: "45", finland: "358", switzerland: "41", austria: "43", australia: "61", "new zealand": "64", singapore: "65", "united arab emirates": "971", uae: "971", nigeria: "234", "south africa": "27", kenya: "254", ghana: "233", brazil: "55", mexico: "52", philippines: "63", pakistan: "92", greece: "30", romania: "40", "czech republic": "420", czechia: "420", hungary: "36", israel: "972", japan: "81", china: "86" };
  function intlPhone(phone, country) {
    const raw = norm(phone);
    if (!raw || /^\+/.test(raw)) return raw;
    if (/^00\d/.test(raw)) return "+" + raw.slice(2);
    const code = DIAL[norm(country).toLowerCase()];
    return code ? "+" + code + " " + raw.replace(/^0+/, "") : raw;
  }

  function basics(p) {
    const rd = p.resume_data || {};
    const pi = rd.personalInformation || {};
    const mi = rd.miscellaneous || {};
    const phone = intlPhone(pi.phoneNumber || pi.phone || "", pi.country);
    return {
      first: norm(pi.firstName || pi.first_name),
      last: norm(pi.lastName || pi.last_name),
      email: norm(pi.email),
      phone,
      get city() { const A = globalThis.__lazyAnswers; return norm(A && A.cityBox ? A.cityBox(pi) : pi.city); },
      country: norm(pi.country),
      address: [pi.address, pi.city, pi.state, pi.country].map(norm).filter(Boolean).join(", "),
      zip: norm(pi.zipCode || pi.zipcode || pi.postalCode),
      linkedin: norm(mi.linkedinUrl || pi.linkedin),
      github: norm(mi.githubUrl),
      website: norm(mi.portfolioUrl || mi.otherUrl),
      // No headline in the profile: the most recent job title from it.
      headline: norm(pi.title || pi.headline || (() => {
        // No headline in the profile: the current (else latest) job, "Title at Company".
        const list = Array.isArray(rd.workExperience) ? rd.workExperience.filter((w) => w && w.jobTitle) : [];
        const w = list.find((x) => x.currentlyWorkHere === true || /^(present|current|now)$/i.test(String(x.endDate || "").trim())) || list[0];
        if (!w) return "";
        const c = w.company && typeof w.company === "object" ? w.company.name || w.company.title : w.company;
        return w.jobTitle + (c && w.currentlyWorkHere ? " at " + c : "");
      })()),
      // Additional Context is notes for the AI ("Career goals: … Employment
      // history: no gaps"), not text for a recruiter: it never goes in Summary.
      summary: norm(pi.summary || rd.summary || mi.summary || mi.professionalSummary || pi.about || ""),
    };
  }

  // ------------------------------------------------------------ fields --
  function setValue(el, value) {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    el.focus();
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  }
  // Workable puts the question's label id on the option wrapper
  // (div[role=radio]) and the fieldset[role=radiogroup], not on the hidden input.
  const holders = (el) => [el, el.closest('[role="radio"], [role="checkbox"]'), el.closest('[role="radiogroup"], [role="group"], fieldset')].filter(Boolean);
  function labelText(el) {
    for (const h of holders(el)) {
      const ids = norm(h.getAttribute("aria-labelledby")).split(" ").filter(Boolean);
      for (const id of ids) {
        const l = document.getElementById(id);
        if (l && clean(l.textContent) && !/^(radio|checkbox)_label_/.test(id)) return clean(l.textContent);
      }
    }
    if (el.id) {
      const l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (l && clean(l.textContent)) return clean(l.textContent);
    }
    if (el.name) {
      const l = document.getElementById(el.name + "_label");
      if (l && clean(l.textContent)) return clean(l.textContent);
    }
    const fs = el.closest("fieldset");
    const lg = fs && fs.querySelector("legend");
    if (lg && clean(lg.textContent)) return clean(lg.textContent);
    return clean(el.getAttribute("aria-label") || el.placeholder || el.name || "");
  }
  function optionText(input) {
    const ids = holders(input).slice(0, 2).flatMap((h) => norm(h.getAttribute("aria-labelledby")).split(" ")).filter((id) => /^radio_label_|^checkbox_label_/.test(id));
    for (const id of ids) {
      const l = document.getElementById(id);
      if (l && clean(l.textContent)) return clean(l.textContent);
    }
    const l = (input.id && document.querySelector('label[for="' + CSS.escape(input.id) + '"]')) || input.closest("label");
    return clean((l && l.textContent) || input.value || "");
  }
  function rawLabel(el) {
    const h = holders(el).find((x) => x.getAttribute("aria-labelledby"));
    const id = h && norm(h.getAttribute("aria-labelledby")).split(" ").filter(Boolean)[0];
    const l = (id && document.getElementById(id)) || (el.name && document.getElementById(el.name + "_label")) || (el.id && document.querySelector('label[for="' + CSS.escape(el.id) + '"]'));
    return (l && l.textContent) || "";
  }
  // Workable marks required with a "*" beside the label, or on the hidden
  // input that holds a dropdown's value (same data-ui box).
  const required = (el) => {
    if (el.required || el.getAttribute("aria-required") === "true" || /^\s*\*/.test(rawLabel(el))) return true;
    const box = el.closest('[data-ui^="QA_"], [data-ui^="CA_"], [data-input-type]');
    return !!(box && box.querySelector('[required], [aria-required="true"]'));
  };

  const BASIC = [
    [/^first ?name$|^firstname$/i, "first"],
    [/^last ?name$|^lastname$|^surname$/i, "last"],
    [/^e-?mail/i, "email"],
    [/^phone|mobile|telephone/i, "phone"],
    [/^(city|town)$/i, "city"],
    [/^country$/i, "country"],
    [/^address/i, "address"],
    [/zip|postal|post ?code/i, "zip"],
    [/linkedin/i, "linkedin"],
    [/github/i, "github"],
    [/^(website|portfolio|personal (site|website))/i, "website"],
    [/^headline$/i, "headline"],
    [/^(professional )?summary$|^about (you|yourself)$/i, "summary"],
    [/^summary$/i, "summary"],
  ];
  function basicKey(el) {
    const name = (el.name || el.id || "").toLowerCase();
    if (name === "firstname") return "first";
    if (name === "lastname") return "last";
    if (name === "email" || el.type === "email") return "email";
    if (name === "phone" || el.type === "tel") return "phone";
    if (name === "cover_letter") return "cover";
    const l = labelText(el);
    for (const [re, k] of BASIC) if (re.test(l) || re.test(name)) return k;
    return "";
  }

  // The form's questions in the shape LazyApply's AI expects, with the
  // element(s) to fill kept alongside.
  function collect(form, b, all) {
    const qs = [];
    const done = new Set();
    let id = 0;
    for (const el of form.querySelectorAll("input, textarea, select")) {
      if (done.has(el) || el.disabled || el.type === "hidden" || el.type === "file" || el.type === "submit" || el.type === "button") continue;
      if (el.closest('[data-ui="phone"]') && el.type !== "tel") continue; // the phone's country search box
      // The hidden input that holds a Workable dropdown's value: the visible picker is the question.
      if (el.getAttribute("aria-hidden") === "true" && el.type !== "radio" && el.type !== "checkbox") continue;
      if (el.closest(".iti__country-selector, [role=dialog][id*=country]")) continue;
      if (el.type === "radio" || el.type === "checkbox") {
        let group = el.name ? [...form.querySelectorAll('input[name="' + CSS.escape(el.name) + '"]')] : [el];
        // Workable sometimes gives each choice of one question ("Yes" / "No")
        // its own checkbox name. Treated one by one, a required "No" could
        // never be ticked ("Have you ever been employed with X before?").
        // The choices of one question share its fieldset / group box.
        if (group.length === 1 && el.type === "checkbox") {
          const box = el.closest('fieldset, [role="group"], [data-ui="checkboxes"], [data-ui*="question"]');
          const mates = box ? [...box.querySelectorAll('input[type="checkbox"]')].filter((c) => !done.has(c) && !c.disabled) : [];
          if (mates.length > 1 && mates.length <= 12) group = mates;
        }
        group.forEach((g) => done.add(g));
        const options = group.map(optionText);
        let question = labelText(el);
        if (group.length === 1 && el.type === "checkbox" && (!question || question === el.name)) question = options[0] || question;
        qs.push({ id: id++, type: el.type, question, options: el.type === "checkbox" && group.length === 1 ? ["Yes", "No"] : options, placeholder: "", els: group, required: group.some(required), single: group.length === 1 });
        continue;
      }
      done.add(el);
      const key = basicKey(el);
      if (key && key !== "cover" && b[key] !== undefined && (key !== "summary" || b.summary)) {
        qs.push({ id: id++, type: "basic", key, question: labelText(el), options: [], els: [el], required: required(el) });
        continue;
      }
      if (key === "cover" && !required(el) && !all) continue; // optional cover letter: left empty
      // Optional Summary with no summary in the profile: left empty. The AI
      // filled it with the private Additional Context notes on a live
      // TetraScience form (9 Dec 2026).
      if (key === "summary" && !required(el) && !all) continue;
      if (el.getAttribute("role") === "combobox" && el.tagName === "INPUT") {
        qs.push({ id: id++, type: "select", combo: true, question: labelText(el), options: [], els: [el], required: required(el) });
        continue;
      }
      if (el.tagName === "SELECT") {
        const options = [...el.options].map((o) => clean(o.textContent)).filter((t, i) => t && !(i === 0 && /^(select|choose|please)/i.test(t)));
        qs.push({ id: id++, type: "select", question: labelText(el), options, placeholder: "", els: [el], required: required(el) });
        continue;
      }
      qs.push({ id: id++, type: el.tagName === "TEXTAREA" ? "textarea" : el.type === "number" ? "number" : "text", question: labelText(el), options: [], placeholder: el.placeholder || "", els: [el], required: required(el) });
    }
    return qs;
  }

  async function comboOptions(el) {
    el.click();
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    for (let i = 0; i < 10; i++) {
      await sleep(150);
      const lb = el.getAttribute("aria-controls") && document.getElementById(el.getAttribute("aria-controls"));
      const opts = [...(lb || document).querySelectorAll('[role="option"]')].filter(visible);
      if (opts.length) return opts;
    }
    return [];
  }

  async function aiAnswers(p, qs) {
    const ask = qs.filter((q) => q.type !== "basic");
    if (!ask.length) return;
    for (const q of ask)
      if (q.combo) {
        const opts = await comboOptions(q.els[0]);
        q.options = opts.map((o) => clean(o.textContent));
        document.body.click();
      }
    const keep = ["personalInformation", "workExperience", "education", "skills", "languages", "achievements", "certifications", "miscellaneous"];
    const resumeData = Object.fromEntries(Object.entries(p.resume_data || {}).filter(([k]) => keep.includes(k)));
    const body = { questions: ask.map((q) => ({ id: q.id, type: q.type === "select" ? "select" : q.type, question: q.question, options: q.options, placeholder: q.placeholder || "" })), platformname: "workable", resumeId: p.resumeId, resumeData, url: location.href };
    // Up to 3 tries: when the server did not answer once, every question of
    // the job went unanswered and the job failed.
    let lastErr = "";
    for (const wait of [0, 2000, 5000]) {
      if (wait) await sleep(wait);
      try {
        const r = await fetch("https://backend.lazyapply.com/lazyapplyV2/saveQuestionsV2", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + p.token }, body: JSON.stringify(body) });
        if (!r.ok) { lastErr = "HTTP " + r.status; if (r.status >= 400 && r.status < 500) break; continue; }
        const j = await r.json();
        // The AI sometimes gives an id back as text ("12" for 12; Flooid,
        // Workable, 14 Dec run): its answer was dropped and the job failed.
        const by = new Map(((j && j.answers) || []).filter((a) => a && a.id != null).map((a) => [String(a.id), a.answer]));
        for (const q of ask) q.answer = by.has(String(q.id)) ? by.get(String(q.id)) : null;
        lastErr = "";
        break;
      } catch (e) {
        lastErr = (e && e.message) || "network error";
      }
    }
    if (lastErr) log("warn", "AI answers unavailable: " + lastErr);
    try {
      if (self.__lazyAnswers) self.__lazyAnswers.fix(ask, { resume_data: p.resume_data });
    } catch (e) {}
    // Additional Context is private notes for the AI. A text answer that
    // copies it word for word is dropped (left for the profile or for Max).
    const notes = privateNotes(p);
    for (const q of ask)
      if (typeof q.answer === "string" && copiesNotes(q.answer, notes)) {
        log("warn", "AI answer for \"" + clean(q.question).slice(0, 60) + "\" copied the private Additional Context; left empty");
        q.answer = null;
      }
  }

  function privateNotes(p) {
    const ac = p && p.resume_data && p.resume_data.additionalContext;
    if (!ac) return "";
    if (typeof ac === "string") return ac;
    try { return Object.values(ac).filter((v) => typeof v === "string").join(" \n "); } catch (e) { return ""; }
  }
  // True when the answer shares a run of 8+ words with the notes, or carries
  // their labels ("Career goals:", "Employment history:").
  function copiesNotes(answer, notes) {
    const a = clean(answer).toLowerCase();
    if (!a) return false;
    if (/\b(career goals|employment history|additional context)\s*:/.test(a)) return true;
    const n = clean(notes).toLowerCase();
    if (!n) return false;
    const w = a.split(/\s+/);
    for (let i = 0; i + 8 <= w.length; i++) if (n.includes(w.slice(i, i + 8).join(" "))) return true;
    return false;
  }

  const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();
  function pickIndex(options, answer) {
    if (answer == null || answer === "") return -1;
    const list = Array.isArray(answer) ? answer : [answer];
    for (const a of list) {
      let i = options.findIndex((o) => same(o, a));
      if (i < 0) i = options.findIndex((o) => clean(o).toLowerCase().startsWith(clean(a).toLowerCase()) || clean(a).toLowerCase().startsWith(clean(o).toLowerCase()));
      if (i >= 0) return i;
    }
    return -1;
  }

  const PROFILE_WINS = /^(first|last|email|address|city|country|zip)$/;
  async function fillOne(q, b) {
    const el = q.els[0];
    if (q.type === "basic") {
      const v = b[q.key];
      // Name, e-mail and location come from the profile even when the box
      // already holds something: Workable fills Address from the visitor's
      // IP ("Roubaix, France" on a live TetraScience form, 9 Dec) and its
      // CV reader can guess wrong. Other boxes keep what is there.
      if (v && PROFILE_WINS.test(q.key) && norm(el.value) !== norm(v)) { setValue(el, v); return true; }
      if (!v || norm(el.value)) return !!norm(el.value);
      setValue(el, v);
      return true;
    }
    const ans = q.answer;
    if (q.type === "radio") {
      const i = pickIndex(q.options, ans);
      if (i < 0) return false;
      const r = q.els[i];
      const wrap = r.closest('[role="radio"]');
      const on = () => r.checked || !!(wrap && wrap.getAttribute("aria-checked") === "true");
      r.click();
      await sleep(60);
      if (!r.checked && wrap) wrap.click();
      if (!on()) await waitFor(on, 600, 60);
      if (!on()) { const l = (r.id && document.querySelector('label[for="' + CSS.escape(r.id) + '"]')) || r.closest("label"); if (l) { l.click(); await waitFor(on, 600, 60); } }
      return on();
    }
    if (q.type === "checkbox") {
      if (q.single) {
        const yes = /^(yes|true|i agree|agree|acknowledge|confirm)/i.test(String(ans || ""));
        const c = q.els[0], wrap = c.closest('[role="checkbox"]');
        const on = () => c.checked || !!(wrap && wrap.getAttribute("aria-checked") === "true");
        if (yes !== on()) c.click();
        if (yes && !(await waitFor(on, 600, 60)) && wrap) { wrap.click(); await waitFor(on, 600, 60); }
        return yes ? on() : !q.required;
      }
      const want = Array.isArray(ans) ? ans : String(ans || "").split(/\s*[,;]\s*/);
      let any = false;
      q.els.forEach((c, i) => {
        if (pickIndex([q.options[i]], want) === 0 && !c.checked) { c.click(); any = true; }
      });
      return any;
    }
    if (q.type === "select" && q.combo) {
      const opts = await comboOptions(el);
      const i = pickIndex(opts.map((o) => clean(o.textContent)), ans);
      if (i < 0) { document.body.click(); return false; }
      opts[i].click();
      return true;
    }
    if (q.type === "select") {
      const texts = [...el.options].map((o) => clean(o.textContent));
      const i = pickIndex(texts, ans);
      if (i < 0) return false;
      setValue(el, el.options[i].value);
      return true;
    }
    if (ans == null || ans === "") return false;
    if (norm(el.value)) return true;
    setValue(el, String(Array.isArray(ans) ? ans.join(", ") : ans));
    return true;
  }

  async function uploadResume(form, p) {
    const input = [...form.querySelectorAll('input[type="file"]')].find((f) => /resume|cv/i.test((f.closest('[data-ui="resume"]') ? "resume " : "") + labelText(f) + " " + (f.id || "") + " " + (f.closest("[data-ui]") || {}).getAttribute?.("data-ui"))) || form.querySelector('input[type="file"]');
    if (!input || input.files.length || !p.fileUrl) return !!(input && input.files.length);
    const res = await send({ method: "getFile", fileURL: p.fileUrl, name: p.fileName || "resume.pdf" });
    if (!res || !res.arrayBuffer) throw new Error("Could not download the resume file");
    const bytes = new Uint8Array(res.arrayBuffer);
    const file = new File([bytes.buffer], res.fileName || p.fileName || "resume.pdf", { type: res.type || "application/pdf" });
    const dt = new DataTransfer();
    dt.items.add(file);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "files").set.call(input, dt.files);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    log("info", "Resume uploaded: " + file.name);
    return true;
  }

  // ---------------------------------------------- experience / education --
  // Workable's form has Experience and Education sections filled one entry
  // at a time ("Add Experience", fields, "Save"). Sections Workable already
  // filled from the CV are left alone; up to 3 entries each from the profile.
  // Dates are typed as MMYYYY into Workable's masked month/year boxes.
  const scope = () => {
    const d = [...document.querySelectorAll('[role="dialog"]')];
    return d.find((x) => [...x.querySelectorAll("button")].some((b) => /^submit application$/i.test((b.textContent || "").trim()))) || formEl() || d[0] || document;
  };
  const mmyyyy = (d) => { const m = String(d || "").match(/^(\d{4})-(\d{2})/); return m ? m[2] + m[1] : ""; };
  function putText(el, v) {
    if (!el || !v) return;
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    el.focus();
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.blur();
  }
  async function typeKeys(el, v) {
    if (!el || !v) return;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    el.focus();
    set.call(el, "");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    for (const ch of v) {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: ch, bubbles: true }));
      set.call(el, el.value + ch);
      el.dispatchEvent(new InputEvent("input", { data: ch, inputType: "insertText", bubbles: true }));
      el.dispatchEvent(new KeyboardEvent("keyup", { key: ch, bubbles: true }));
      await sleep(40);
    }
    el.blur();
  }
  function sectionFilled(label) {
    const add = scope().querySelector('button[aria-label="' + label + '"]');
    if (!add) return true; // no such section on this form
    let box = add;
    while (box.parentElement && box.parentElement.querySelectorAll('[data-ui="add-section"]').length === 1) box = box.parentElement;
    return !!box.querySelector('[data-ui="edit-section"]');
  }
  async function addEntries(label, firstName, items, fill) {
    if (!items.length || sectionFilled(label)) return 0;
    let n = 0;
    for (const it of items.slice(0, 3)) {
      const add = scope().querySelector('button[aria-label="' + label + '"]');
      if (!add) break;
      add.click();
      if (!(await waitFor(() => scope().querySelector('input[name="' + firstName + '"]'), 3000, 200))) break;
      await fill((k) => scope().querySelector('[name="' + k + '"]'), it);
      await sleep(300);
      const save = scope().querySelector('button[data-ui="save-section"]');
      if (save) save.click();
      if (!(await waitFor(() => !scope().querySelector('input[name="' + firstName + '"]'), 3000, 200))) {
        const cancel = scope().querySelector('button[data-ui="cancel-section"]');
        if (cancel) cancel.click();
        await sleep(300);
        break;
      }
      n++;
      await sleep(300);
    }
    return n;
  }
  async function addSections(rd) {
    try {
      const jobs = ((rd && rd.workExperience) || []).filter((w) => w && w.jobTitle);
      const n1 = await addEntries("Add Experience", "title", jobs, async (f, w) => {
        putText(f("title"), w.jobTitle); putText(f("company"), w.company); putText(f("summary"), w.description);
        await typeKeys(f("start_date"), mmyyyy(w.startDate));
        if (w.currentlyWorkHere) {
          const cur = scope().querySelector('[role="checkbox"]#current');
          if (cur && cur.getAttribute("aria-checked") !== "true") cur.click();
        } else await typeKeys(f("end_date"), mmyyyy(w.endDate));
      });
      const eds = ((rd && rd.education) || []).filter((e) => e && e.institution && e.institution.name);
      const n2 = await addEntries("Add Education", "school", eds, async (f, e) => {
        const dg = e.degree || {};
        putText(f("school"), e.institution.name); putText(f("degree"), dg.degreeName);
        putText(f("field_of_study"), Array.isArray(dg.specialization) ? dg.specialization.join(", ") : dg.specialization);
        await typeKeys(f("start_date"), mmyyyy(e.startDate));
        await typeKeys(f("end_date"), mmyyyy(e.endDate));
      });
      if (n1 || n2) log("info", "Added " + n1 + " experience and " + n2 + " education entries from the profile");
    } catch (e) {
      log("warn", "Experience / education: " + (e && e.message));
    }
  }

  // ------------------------------------------------------------- pages --
  const formEl = () => document.querySelector('form[data-ui="application-form"]') || [...document.querySelectorAll("form")].find((f) => f.querySelector('input[name="firstname"], input[name="email"]'));
  const SUCCESS_RE = /thank(s| you) for (applying|your application|your interest)|application (has been |was )?(submitted|received|sent)|we('|’)ve received your application|successfully applied/i;
  // The page Workable itself opens once an application is in: ".../apply?success"
  // (21 Dec run: such a job was written down as "No Submit button").
  const sentPage = () => /[?&]success(=|&|$)/i.test(location.search) || !!document.querySelector('[data-ui="application-submitted"], [data-ui="success"]') || (!formEl() && SUCCESS_RE.test(document.body.innerText || ""));
  const CLOSED_RE = /(job|position|role) (is )?no longer (available|accepting|open)|this job (has )?(expired|closed)|page (you are looking for )?(was )?not found|not accepting applications/i;
  const ALREADY_RE = /already applied/i;
  // Workable's own refusal after Submit. It comes after many applications in
  // a short time and then answers every job the same way for a while.
  const REFUSED_RE = /something went wrong\.?\s*we are working on (this|it)|please try again later/i;
  // The job board (jobs.workable.com) and the companies' own pages
  // (apply.workable.com) refuse separately: a refusal on the board pauses
  // only board jobs.
  const HOLD_KEY = /^jobs\./i.test(location.hostname) ? "lazyWorkableHoldBoard" : "lazyWorkableHold";
  // The pause starts at 15 min and grows (30, then 45) only when Workable
  // refuses again within an hour of the last pause ending.
  const HOLD_STEPS = [15, 30, 45].map((m) => m * 60 * 1000);
  // A held job goes back in the list; after this many times it is skipped.
  const MAX_HELD = 4;
  async function holdUntil() {
    const h = (await store.get(HOLD_KEY))[HOLD_KEY];
    return h && Number(h.until) > Date.now() ? Number(h.until) : 0;
  }
  async function startHold() {
    const h = (await store.get(HOLD_KEY))[HOLD_KEY] || {};
    const recent = h.until && Date.now() - Number(h.until) < 60 * 60 * 1000;
    const n = recent ? Math.min((Number(h.n) || 0) + 1, HOLD_STEPS.length - 1) : 0;
    const until = Date.now() + HOLD_STEPS[n];
    await store.set({ [HOLD_KEY]: { until, at: Date.now(), n } });
    return until;
  }
  const isWorkableUrl = (u) => /(^|\/\/|\.)(jobs|apply)\.workable\.com\//i.test(String(u || ""));
  const inParallel = async () => { const r = await send({ type: "PARALLEL_WHOAMI" }); return !!(r && r.worker); };
  // Workable is paused: the job is NOT dropped. In a multi-tab run it goes
  // back in the shared list and is handed out again when the pause ends. In a
  // one-tab run it moves behind the other jobs; when only Workable jobs are
  // left, the tab waits for the pause to end and then applies.
  // Every "already handled" mark of this job on this site, whatever try it was.
  const forget = (i, link) => { try { for (const k of Object.keys(sessionStorage)) if (k.startsWith("lazyWorkable:" + i + ":" + link.url)) sessionStorage.removeItem(k); } catch (e) {} };
  async function deferHeld(until, why) {
    const a = await getState();
    if (!a || !Array.isArray(a.links)) return;
    const link = a.links[a.currentIndex];
    if (!link) return nextJob();
    link.heldCount = (Number(link.heldCount) || 0) + 1;
    if (link.heldCount > MAX_HELD) return leave("skipped", why + " It was put back " + MAX_HELD + " times, so it is left for a later run.");
    // This tab may be handed the same job again later: let it act then.
    forget(a.currentIndex, link);
    const back = "Workable is refusing applications for now (its own \"please try again later\"). This job was not sent and will be applied to after " + clock(until) + ".";
    log("warn", back);
    if (await inParallel()) {
      link.status = "held";
      link.currentState = "held";
      link.error = "";
      await saveState(a);
      await say("Workable asked to wait until " + clock(until), "This job goes back in the list and is applied to after the pause", false);
      await sleep(1500);
      return nextJob();
    }
    const rest = a.links.slice(a.currentIndex + 1);
    const pendingStatus = (l) => !l.status || l.status === "pending";
    const other = rest.some((l) => pendingStatus(l) && !isWorkableUrl(l.url));
    if (other) {
      a.links.splice(a.currentIndex, 1);
      link.status = "pending";
      a.links.push(link);
      await saveState(a);
      await say("Workable asked to wait until " + clock(until), "This job moves to the end of the list", false);
      await sleep(1500);
      await clearJobTimeout();
      const n = a.links[a.currentIndex];
      if (n && n.url) return send({ type: "OPEN_NEXT_LINK", url: n.url });
      return send({ type: "AUTOMATION_COMPLETE" });
    }
    // Only Workable jobs left: wait here, then try this one.
    await setJobTimeout(until - Date.now() + 5 * 60 * 1000);
    while (Date.now() < until) {
      const st = await getState();
      if (!st || st.isAutomationActive === false) return;
      const mins = Math.max(1, Math.ceil((until - Date.now()) / 60000));
      await say("Workable asked to wait until " + clock(until), "Only Workable jobs are left, so this tab waits: applying again in " + mins + " min", false);
      await sleep(Math.min(30000, Math.max(1000, until - Date.now())));
      const later = await holdUntil();
      if (later > until) until = later;
    }
    const b = await getState();
    if (b && b.links && b.links[b.currentIndex]) { b.links[b.currentIndex].status = "pending"; await saveState(b); }
    forget(a.currentIndex, link);
    location.reload();
  }
  const clock = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  function applyButton() {
    return [...document.querySelectorAll('button, a[role="button"], a')].find((e) => visible(e) && (/^(overview|sticky)-apply-now$|^apply-button$/.test(e.getAttribute("data-ui") || "") || /^\s*apply(\s+(now|for this job))?\s*$/i.test(e.textContent || "")));
  }
  function captcha() {
    return [...document.querySelectorAll('iframe[src*="hcaptcha"], iframe[src*="recaptcha"], iframe[title*="challenge" i]')].some((f) => visible(f) && f.getBoundingClientRect().height > 100);
  }
  // Cloudflare's "Verify you are human" box (Turnstile). Workable keeps it in a
  // hidden turnstile-container under the form and opens it only when Cloudflare
  // wants a person to tick it. Its frame sits in a closed shadow root, so the
  // box itself is what is measured. The automation never ticks it.
  function humanCheck() {
    for (const e of document.querySelectorAll('[id^="turnstile-container"], .cf-turnstile, iframe[src*="challenges.cloudflare.com"]')) {
      if (e.hidden || (e.parentElement && e.parentElement.closest("[hidden]"))) continue;
      const r = e.getBoundingClientRect();
      if (r.height >= 40 && r.width >= 120 && visible(e)) return true;
    }
    return false;
  }
  function flagged(form) {
    const out = [];
    for (const el of form.querySelectorAll('[aria-invalid="true"]')) out.push(labelText(el));
    for (const e of form.querySelectorAll('[data-ui="error"], [role="alert"], [class*="error" i]')) {
      const t = clean(e.textContent);
      if (t && t.length < 160 && /\p{L}{3}/u.test(t) && visible(e)) {
        const box = e.closest("[data-ui]");
        const l = box && box.querySelector("label, legend");
        out.push(((l && clean(l.textContent)) || "") + (l ? ": " : "") + t);
      }
    }
    return [...new Set(out.filter(Boolean))].slice(0, 8);
  }

  // The questions Workable's error messages stand at. An error belongs to the
  // nearest box around it that holds a field.
  const FIELDS = "input:not([type=hidden]):not([type=file]), textarea, select";
  function refusedQuestions(form, qs) {
    const bad = new Set(form.querySelectorAll('[aria-invalid="true"]'));
    for (const el of [...bad]) el.querySelectorAll(FIELDS).forEach((x) => bad.add(x));
    for (const e of form.querySelectorAll('[data-ui="error"], [role="alert"], [class*="error" i]')) {
      const t = clean(e.textContent);
      if (!t || t.length >= 160 || !/\p{L}{3}/u.test(t) || !visible(e) || e.querySelector(FIELDS)) continue;
      for (let p = e.parentElement, n = 0; p && p !== form && n < 6; p = p.parentElement, n++) {
        const f = p.querySelectorAll(FIELDS);
        if (f.length) { if (f.length <= 14) f.forEach((x) => bad.add(x)); break; }
      }
    }
    return qs.filter((q) => q.els.some((x) => bad.has(x)));
  }
  // Workable named questions it did not take: only those are answered again,
  // so the page sees each answer as new. How many could be.
  async function repair(form, p, b, was) {
    const again = refusedQuestions(form, collect(form, b, true));
    if (!again.length) return 0;
    const old = new Map(was.map((q) => [q.els[0], q]));
    const ask = again.filter((q) => { const o = old.get(q.els[0]); if (o && o.answer != null && o.answer !== "") { q.answer = o.answer; return false; } return q.type !== "basic"; });
    for (const q of ask) q.required = true;
    if (ask.length) await aiAnswers(p, ask);
    let n = 0;
    for (const q of again) {
      try {
        const el = q.els[0];
        if (q.type === "radio") {
          const i = pickIndex(q.options, q.answer), other = q.els.find((x, k) => k !== i);
          if (i >= 0 && other && q.els[i].checked) { other.click(); await sleep(120); }
        } else if (q.type === "checkbox") {
          if (q.single && el.checked && /^(yes|true|i agree|agree|acknowledge|confirm)/i.test(String(q.answer || ""))) { el.click(); await sleep(120); }
        } else if (/^(basic|text|textarea|number)$/.test(q.type) && norm(el.value)) {
          const v = el.value;
          setValue(el, ""); await sleep(60);
          setValue(el, v); n++;
          continue;
        }
        if (await fillOne(q, b)) n++;
      } catch (e) {}
      await sleep(100);
    }
    log("info", "Workable did not take " + again.length + " answer(s): " + again.map((q) => clean(q.question).slice(0, 50)).join(" | ").slice(0, 300) + "; answered again: " + n);
    return n;
  }

  const HUMAN_WAIT_MS = 90 * 1000;
  async function waitForPerson(beforeText) {
    const text = () => document.body.innerText || "";
    log("warn", "Workable showed Cloudflare's \"Verify you are human\" box after Submit; waiting 90 s for you to tick it");
    try { send({ type: "LAZY_SHOW_TAB" }); } catch (e) {}
    try { const box = document.querySelector('[id^="turnstile-container"], .cf-turnstile'); if (box) box.scrollIntoView({ block: "center" }); } catch (e) {}
    const end = Date.now() + HUMAN_WAIT_MS;
    let told = 0;
    while (Date.now() < end) {
      if (Date.now() - told > 30000) {
        told = Date.now();
        await say("Workable asks you to confirm you are human", "Tick \"Verify you are human\" below the form to send it. Moving on in " + Math.ceil((end - Date.now()) / 1000) + " s if not.", true);
      }
      if (document.querySelector('[data-ui="application-submitted"], [data-ui="success"]')) return "ok";
      if (SUCCESS_RE.test(text()) && (!SUCCESS_RE.test(beforeText) || !formEl())) return "ok";
      await sleep(500);
    }
    // Ticked late: give the send a moment to finish.
    if (!humanCheck()) {
      const t = await waitFor(() => (document.querySelector('[data-ui="application-submitted"], [data-ui="success"]') || (SUCCESS_RE.test(text()) && (!SUCCESS_RE.test(beforeText) || !formEl())) ? "ok" : null), 15000, 500);
      if (t) return t;
    }
    log("warn", "Nobody ticked \"Verify you are human\" in 90 s");
    return null;
  }

  async function waitFor(fn, ms, step) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(step || 300);
    }
    return null;
  }

  async function markCompleted(p) {
    const a = await getState();
    if (!a || !Array.isArray(a.links)) return;
    const i = a.currentIndex;
    const link = a.links[i];
    if (!link) return;
    link.status = "completed";
    link.currentState = "completed";
    await saveState(a);
    await clearJobTimeout();
    if (link.analyticCall || !p.token || !p.sessionId) return;
    const data = {
      sessionId: p.sessionId,
      resumeName: p.resumeName,
      resumeId: p.resumeId,
      atsName: link.jobBoard || "workable",
      jobLink: link.url || "",
      jobId: link.jobId || "no_jobid",
      jobTitle: link.title || "",
      companyName: link.companyName || "",
      applicationStatus: "completed",
      emailApply: a.emailApplyOption,
      emailStatus: null,
    };
    await store.set({ pendingAnalytics: { v2Id: p.v2Id, token: p.token, data, timestamp: Date.now(), linkIndex: i } });
    const res = await send({ type: "MAKE_ANALYTICS_CALL", v2Id: p.v2Id, token: p.token, analyticsData: data });
    if (res && res.success) {
      const b = await getState();
      if (b && b.links && b.links[i]) {
        b.links[i].analyticCall = true;
        await saveState(b);
      }
      await store.remove("pendingAnalytics");
    }
  }

  let running = false;
  async function run() {
    if (running) return;
    running = true;
    try {
      const st = await store.get(["applicationState", "automationTabId"]);
      const a = st.applicationState;
      if (!a || !a.isAutomationActive || !Array.isArray(a.links)) return;
      const me = await send({ type: "GET_CURRENT_TAB" });
      if (!me || !me.tabId || me.tabId !== st.automationTabId) return;
      const link = a.links[a.currentIndex];
      if (!link || !/workable\.com/i.test(String(link.url || ""))) return;
      if (["completed", "failed", "skipped", "timeout"].includes(link.status)) return;
      // Only on this job's own page: a page left over from the previous job
      // (it can load twice while the tab moves on) must not act for this one.
      const jobKey = (u) => {
        const m = /jobs\.workable\.com\/view\/([A-Za-z0-9]+)/.exec(u) || /apply\.workable\.com\/([^/?#]+)\/j\/([A-Za-z0-9]+)/.exec(u);
        return m ? m.slice(1).join("/").toLowerCase() : "";
      };
      const want = jobKey(String(link.url)), here = jobKey(location.href);
      if (want && here && want !== here && /^(jobs|apply)\./.test(location.hostname) && new URL(link.url).hostname === location.hostname) return;
      // heldCount: a job put back by a pause and handed out again is a new try. The
      // mark left on the job board stayed there (the pause clears only the company
      // page's), so the tab did nothing for 5 minutes and the job was dropped (31 Dec 2026, twice).
      const onceKey = "lazyWorkable:" + a.currentIndex + ":" + link.url + (link.heldCount ? ":" + link.heldCount : "");
      if (sessionStorage.getItem(onceKey)) return;
      sessionStorage.setItem(onceKey, "1");

      // A job-board link goes to the company's own Workable form when it
      // has one: the board refuses most applications with "please try again
      // later" (8 Dec run: 0 of 77), the company page takes them.
      if (/^jobs\.workable\.com$/i.test(location.hostname) && /^https:\/\/apply\.workable\.com\//i.test(String(link.wkResolved || ""))) {
        location.replace(link.wkResolved); // its own form was found the first time
        return;
      }
      const boardId = /^jobs\.workable\.com$/i.test(location.hostname) ? (/\/view\/([A-Za-z0-9]{8,40})/.exec(location.pathname) || [])[1] : "";
      if (boardId && !link.wkResolved) {
        await say("Applying Now...", "Finding the company's own Workable form");
        const r = await send({ type: "LAZY_WORKABLE_RESOLVE", id: boardId });
        link.wkResolved = (r && r.url) || "none";
        await saveState(a);
        if (r && r.url) {
          log("info", "Job board link: applying on the company's own Workable form " + r.url, { from: location.href, to: r.url });
          location.replace(r.url);
          return;
        }
        log("info", "No company Workable form for this job (" + ((r && r.why) || "no answer") + "); applying on the job board");
      }

      const held = await holdUntil();
      if (held) return deferHeld(held, "Workable kept refusing applications (its own \"please try again later\").");

      link.status = "inProgress";
      await saveState(a);
      await setJobTimeout(300000);
      log("info", "Applying: " + (link.title || "") + " at " + (link.companyName || "") + " (" + location.pathname.slice(0, 80) + ")", { url: location.href });
      await say("Applying Now...", "Workable");

      await waitFor(() => document.readyState === "complete" && (formEl() || applyButton() || CLOSED_RE.test(document.body.innerText || "")), 20000);
      const text = () => document.body.innerText || "";
      if (!formEl() && !applyButton()) {
        if (CLOSED_RE.test(text())) { log("info", "Page says: " + (text().match(CLOSED_RE) || [""])[0]); return leave("skipped", "Job closed or gone (Workable says it is no longer available)"); }
        return leave("failed", "No Apply button or form on the Workable page", "open");
      }
      if (ALREADY_RE.test(text()) && !formEl()) return leave("skipped", "Already applied to this job");

      let form = formEl();
      if (!form) {
        const btn = applyButton();
        const before = location.href;
        btn.click();
        form = await waitFor(formEl, 15000);
        if (!form) {
          if (location.href !== before && !/workable\.com/i.test(location.hostname)) return leave("skipped", "Applies on the company's own site, not on Workable");
          return leave("skipped", "The job applies on the company's own site (no Workable form opened)");
        }
      }
      await sleep(800);

      const p = await loadProfile();
      const b = basics(p);
      await say("Filling Form Now...", "Uploading resume");
      try {
        await uploadResume(form, p);
        await sleep(2500); // Workable reads the CV and may prefill fields
      } catch (e) {
        log("warn", "Resume upload: " + e.message);
      }
      form = formEl() || form;

      // Workable's cookie banner takes the clicks meant for the form: decline
      // the optional cookies (from AIHawk's Workable notes).
      try {
        const banner = document.querySelector('div[aria-label="Cookie Consent"], [data-ui="cookie-consent"]');
        const no = banner && [...banner.querySelectorAll("button")].find((x) => /^\s*decline all\s*$/i.test(x.textContent || ""));
        if (no) { no.click(); await sleep(400); }
      } catch (e) {}
      await say("Filling Form Now...", "Experience and education");
      await addSections(p.resume_data);
      form = formEl() || form;
      const qs = collect(form, b);
      log("info", "Form has " + qs.length + " fields (" + qs.filter((q) => q.type !== "basic").length + " questions)", { questions: qs.map((q) => ({ q: q.question, type: q.type, required: q.required, options: q.options && q.options.slice(0, 8) })) });
      await say("Answering Questions...", qs.filter((q) => q.type !== "basic").length + " questions");
      await aiAnswers(p, qs);

      const missing = [];
      for (const q of qs) {
        let ok = false;
        try {
          ok = await fillOne(q, b);
        } catch (e) {}
        if (!ok && q.required) missing.push(q.question || q.key || "a field");
        await sleep(80);
      }
      if (missing.length) log("warn", "No answer for required: " + missing.join(" | "));

      if (captcha()) return leave("failed", "Workable showed a captcha (not solved by the automation)", "captcha");
      const applied = async () => {
        await markCompleted(p);
        log("info", "Applied");
        await say("Application submitted", "Moving to the next job...", false);
        await sleep(1500);
        return nextJob();
      };
      // Submit by its name, else the form's own submit button (other languages).
      const findSubmit = () => [...document.querySelectorAll("button")].find((x) => visible(x) && (x.getAttribute("data-ui") === "application-form-submit" || /^\s*submit( (your|my))?( application)?\s*$/i.test(x.textContent || ""))) || [...((formEl() || document.createElement("form")).querySelectorAll('button[type="submit"]'))].filter(visible).pop();
      const submit = await waitFor(() => (sentPage() ? "sent" : findSubmit()), 12000, 500);
      if (submit === "sent") { log("info", "Workable already shows this application as sent"); return applied(); }
      if (!submit) return leave("failed", "No Submit button on the Workable form", "submit");
      await say("Submitting...", "");
      const T = globalThis.__lazyTailor;
      if (T && T.pending()) { await say("Waiting for Job Genie", "Your tailored CV is being made"); await T.wait(); }
      const beforeText = text();
      const submitBtn = () => (submit.isConnected ? submit : [...document.querySelectorAll("button")].find((x) => visible(x) && /^\s*submit( (your|my))?( application)?\s*$/i.test(x.textContent || "")) || submit);
      const refusedNow = () => REFUSED_RE.test(text()) && !REFUSED_RE.test(beforeText);
      let pressed = Date.now();
      submitBtn().click();
      {
        const s = await getState();
        if (s && s.links && s.links[s.currentIndex]) {
          s.links[s.currentIndex].status = "submit_clicked";
          s.links[s.currentIndex].currentState = "submit_clicked";
          await saveState(s);
        }
      }
      const look = () => waitFor(() => {
        const now = text();
        if (sentPage()) return "ok";
        // Job descriptions often say "thank you for your interest": only text that appears after Submit counts.
        if (SUCCESS_RE.test(now) && (!SUCCESS_RE.test(beforeText) || !formEl())) return "ok";
        if (captcha()) return "captcha";
        if (humanCheck()) return "human";
        if (refusedNow()) return "refused";
        // An error from before Submit can still be on the page for a moment
        // (Brainlake, 22 Dec: two filled forms were left the instant Submit was
        // pressed): only one still there after 3 s counts.
        const f = formEl();
        if (f && Date.now() - pressed > 3000 && flagged(f).length) return "errors";
        return null;
      }, 25000, 500);
      let outcome = await look();
      // Nothing was sent: the questions Workable names are answered again and
      // Submit is pressed again, twice at most.
      for (let k = 0; k < 2 && outcome === "errors"; k++) {
        await say("Workable asks for more", "Answering the questions it named again");
        if (!(await repair(formEl(), p, b, qs))) break;
        if (sentPage()) { outcome = "ok"; break; }
        missing.length = 0;
        await sleep(400);
        pressed = Date.now();
        submitBtn().click();
        outcome = await look();
      }
      // Still "Submitting…": the send can take longer, or a Cloudflare check
      // above the button holds it. Wait a little more, then say which.
      const stuckBtn = () => [...document.querySelectorAll("button")].find((x) => visible(x) && /submitting/i.test(x.textContent || ""));
      const cloudflare = () => humanCheck() || [...document.querySelectorAll('iframe[src*="challenges.cloudflare.com"], iframe[title*="Cloudflare" i], .cf-turnstile')].some((f) => visible(f));
      let late = null;
      if (!outcome && stuckBtn()) {
        late = await waitFor(() => {
          if (sentPage()) return "ok";
          if (SUCCESS_RE.test(text()) && (!SUCCESS_RE.test(beforeText) || !formEl())) return "ok";
          if (humanCheck()) return "human";
          return stuckBtn() ? null : "moved";
        }, 20000, 500);
      }
      // Cloudflare asked for a person ("Verify you are human"): bring the tab
      // forward and wait 90 s for a tick. Untouched, nothing was sent, so the
      // job is left open for a later run instead of counted as failed.
      if (outcome === "human" || late === "human" || (!outcome && late !== "ok" && humanCheck())) {
        const r = await waitForPerson(beforeText);
        if (r !== "ok") return leave("skipped", "Workable asked for Cloudflare's \"Verify you are human\" tick and it was not ticked within 90 seconds. Nothing was sent, so the job stays open for a later run or to apply by hand.");
        late = "ok";
      }
      if (late !== "ok" && !outcome && stuckBtn() && cloudflare()) return leave("failed", "Workable's Cloudflare check held the Submit (\"Submitting…\"); the automation does not pass it", "captcha");
      // Refused by Workable, or no answer at all with the form still open and
      // no error on it: nothing was accepted, so Submit is pressed once more
      // after a pause (Workable itself turns away a second copy of the same
      // application). A second refusal holds every Workable job for a while.
      let again = null;
      const silent = !outcome && late !== "ok" && !humanCheck() && formEl() && !flagged(formEl()).length && !missing.length && !stuckBtn();
      if (outcome === "refused" || silent) {
        log("warn", outcome === "refused" ? "Workable answered \"Something went wrong, please try again later\"; trying Submit once more in 20 s" : "No answer from Workable after Submit; trying Submit once more in 20 s");
        await say("Workable did not answer", "Trying Submit once more in 20 seconds", true);
        await sleep(20000);
        const before2 = text();
        const btn = submitBtn();
        // The answer can come during the pause: never send it a second time.
        if (sentPage()) again = "ok";
        else if (btn && btn.isConnected && visible(btn) && !btn.disabled) {
          btn.click();
          const t2 = Date.now();
          again = await waitFor(() => {
            if (sentPage()) return "ok";
            if (SUCCESS_RE.test(text()) && (!SUCCESS_RE.test(beforeText) || !formEl())) return "ok";
            if (ALREADY_RE.test(text()) && !ALREADY_RE.test(before2)) return "ok";
            if (captcha()) return "captcha";
            // The first refusal can still be on the page: only one still
            // there after a few seconds, or a new one, counts.
            if (REFUSED_RE.test(text()) && (Date.now() - t2 > 5000 || !REFUSED_RE.test(before2))) return "refused";
            const f = formEl();
            if (f && flagged(f).length) return "errors";
            return null;
          }, 30000, 500);
        }
        if (again === "refused" || (outcome === "refused" && again !== "ok")) {
          // Nothing was accepted: the job is kept and tried again after the pause.
          const until = await startHold();
          log("warn", "Workable refused twice: Workable jobs wait until " + clock(until));
          return deferHeld(until, "Workable refused the application with its own error (\"please try again later\").");
        }
        if (again === "captcha") return leave("failed", "Workable showed a captcha after Submit (not solved by the automation)", "captcha");
      }
      if (outcome === "ok" || late === "ok" || again === "ok") {
        await markCompleted(p);
        log("info", "Applied");
        await say("Application submitted", "Moving to the next job...", false);
        await sleep(1500);
        return nextJob();
      }
      if (outcome === "captcha") return leave("failed", "Workable showed a captcha after Submit (not solved by the automation)", "captcha");
      const f = formEl();
      const errs = f ? flagged(f) : [];
      if (errs.length) return leave("failed", "Workable did not accept the form: " + errs.join(" | ").slice(0, 300), "validation");
      if (missing.length) return leave("failed", "Required questions without an answer: " + missing.join(" | ").slice(0, 300), "answers");
      if (!f) {
        // The form went away without a message: submitted, not confirmed.
        log("warn", "Form closed after Submit, no confirmation text");
        await clearJobTimeout();
        await say("Submitted (no confirmation shown)", "Moving to the next job...", false);
        await sleep(1500);
        return nextJob();
      }
      try { if (self.__lazyDbg) { self.__lazyDbg.snapshot("Workable: no answer after Submit"); self.__lazyDbg.flush(); } } catch (e) {}
      return leave("failed", "No confirmation after Submit: Workable showed neither a thank-you nor an error", "confirm");
    } catch (e) {
      log("error", "Error: " + (e && e.message));
      try {
        await leave("failed", (e && e.message) || "Error on the Workable page", "error");
      } catch (x) {}
    } finally {
      running = false;
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(run, 600));
  else setTimeout(run, 600);
  // The test harness and the Debugger can call it.
  window.__lazyWorkableRun = run;
  if (typeof module !== "undefined" && module.exports) module.exports = { collect, basics, pickIndex, intlPhone, comboOptions };
})();
