/*
 * Auto-apply on the job sites LazyApply's own form engine does not know:
 * Teamtailor, SmartRecruiters, Jobvite, JOIN, Pinpoint, Personio, softgarden,
 * Recruitee, Breezy, BambooHR, HiBob, Jobylon, Comeet, Zoho Recruit,
 * Paylocity, Oracle, Dayforce, Trakstar, Freshteam, JobScore, HiringThing,
 * Gusto, CATS, RippleHire, Kula, JazzHR, GoHire, Polymer, Manatal, Teamdash,
 * Traffit, heyrecruit, HR Manager, isolved, Gem, ADP, Avature, SuccessFactors,
 * Revolut People, Talemetry, Taleo, BrassRing, ClearCompany.
 *
 * Which button opens each site's form, whether that loads a new page, and
 * which form then appears come from a study of the LikeRemote extension's
 * notes on these sites (measured on real postings). The filling itself is
 * LazyApply's own, as in workableAts.js:
 *  - the resume and profile chosen on the dashboard,
 *  - LazyApply's AI answers (saveQuestionsV2), then answerFix.js,
 *  - the resume file through the background ("getFile"),
 *  - the same job status, analytics call and move to the next job.
 *
 * What a field is: its autocomplete attribute first, then its name, then its
 * label. Look-alike fields are never given the user's own details: a
 * referrer's or referee's name, an emergency contact, a previous name, a
 * second phone or email. Every field is scrolled to and outlined as it is
 * filled, and a small panel says what is happening, so the run can be followed.
 *
 * Never guesses a required answer, never solves a captcha, never creates an
 * account: those jobs are left with the reason. Runs only in the automation
 * tab while a LazyApply run is active.
 */
(function () {
  "use strict";
  const g = typeof window !== "undefined" ? window : globalThis;
  if (g.__lazyMultiAts) return;
  g.__lazyMultiAts = true;

  // ------------------------------------------------------------- sites --
  // open: what opens the form (in the page, or a link to the form's page).
  // form: the application form once open. stop: a wall the run cannot pass.
  const SITES = [
    { id: "teamtailor", host: /(^|\.)teamtailor\.com$|^careers\.aqemia\.com$/i, open: ['[data-action*="form-overlay#showFormOverlay"]', 'a[href*="/applications/new"]', 'a[href$="/apply"]'], form: ['form[action*="/applications"]', "form#new_candidate", 'form:has(input[name^="candidate["])'] },
    { id: "smartrecruiters", host: /^jobs\.smartrecruiters\.com$/i, open: ["a.js-oneclick", "a#st-apply", 'a[href*="/oneclick-ui/"]'], form: ["oc-oneclick-form", "form", "spl-form"] },
    { id: "jobvite", host: /^jobs\.jobvite\.com$/i, open: ['a.jv-button-apply[href$="/apply"]'], form: ['form[name="scopeData.applyForm"]', 'form[name="consentForm"]'] },
    { id: "talemetry", host: /^apply\.(app\.jobvite|talemetry)\.com$/i, open: [], form: ["form"] },
    { id: "join", host: /(^|\.)join\.com$/i, open: ['button[data-testid="ApplyButton"]'], form: ["form"] },
    { id: "pinpoint", host: /(^|\.)pinpointhq\.com$/i, open: ['a.external-button[href$="/applications/new"]', 'a[href$="/applications/new"]'], form: ["form#application-form"] },
    { id: "personio", host: /(^|\.)jobs\.personio\.(de|com)$/i, open: ['a.action-form-toggle[href*="/apply"]', 'a.action-btn-wrapper[href*="/apply"]', 'a[href$="/apply"]'], form: ['form[class*="DynamicForm_formContainer"]', 'form:has(input[name="first_name"])'] },
    { id: "softgarden", host: /(^|\.)softgarden\.(io|de)$/i, open: ['a[href*="applyonline/click?jp="]', "a#applynow", "a.bewerben-btn"], form: ['form:has(button.btn-submit)', "form"] },
    { id: "recruitee", host: /(^|\.)recruitee\.com$|^careers\.hostaway\.com$|^jobs\.synera\.ai$/i, open: ['button[data-testid="header-tab-apply-button"]', 'button[data-cy="apply-button"]'], form: ["form#offer-application-form"] },
    { id: "breezy", host: /(^|\.)breezy\.hr$/i, open: ['a.button.apply[href$="/apply"]', 'a.button[href$="/apply"]'], form: ['form:has(input[name="cName"])', 'form:has(input[name="cEmail"])'] },
    { id: "bamboohr", host: /(^|\.)bamboohr\.com$/i, open: ['[data-bi-id="careers-site-apply-button"]'], form: ["form#job-application-form"] },
    { id: "hibob", host: /(^|\.)careers\.hibob\.com$/i, open: ["a.mat-mdc-tab-link.application", 'button.primary[type="button"]:not([id])'], form: ["form.form-root"], multiForm: true },
    { id: "jobylon", host: /^emp\.jobylon\.com$/i, open: ['a[href^="/applications/jobs/"]'], form: ["form:has(#id_first_name)"] },
    { id: "comeet", host: /(^|\.)comeet\.(co|com)$/i, open: ['button#showApplyForm[data-qa="applyButton"]'], form: ['form#applyForm:has(input[name="firstName"])', "form#applyForm"], frames: ["comeet.co"], toggle: true },
    { id: "zohorecruit", host: /(^|\.)zohorecruit\.(com|eu|in|ca|com\.au|com\.cn|jp)$/i, open: ["#detail-page-applybtn"], form: ["rec-form-component", "form"] },
    { id: "paylocity", host: /(^|\.)paylocity\.com$/i, open: ['a.apply-link-marker[href*="/Recruiting/Jobs/Apply/"]', 'a[href*="/Recruiting/Jobs/Apply/"]'], form: ["form"], next: ['[data-automation-id="btnNext"]'], submit: ["#btn-submit"] },
    { id: "oracle", host: /(^|\.)(oraclecloud\.(com|eu)|careers\.oracle\.com)$/i, open: ['button.apply-now-button:not([type="submit"])'], form: [".apply-flow", "form", ".candidate-self-service"], submit: ["button.apply-flow-pagination__submit-button"], next: ["button.apply-flow-pagination__button--primary"] },
    { id: "dayforce", host: /^jobs\.dayforcehcm\.com$/i, open: ['button[type="button"][test-id="apply-button"]'], form: ["#jobPostingApplication", "form#personalInfo"], stop: ['[test-id="logged-out-content-register"]', '[test-id="logged-out-content-signin-button"]'] },
    { id: "trakstar", host: /(^|\.)hire\.trakstar\.com$/i, open: ["a.js-apply-for-job"], form: ["form#job_application_form"] },
    { id: "freshteam", host: /(^|\.)freshteam\.com$/i, open: ['a[onclick*="showApplicantForm"]'], form: ['form[name="applicant_form"]'] },
    { id: "jobscore", host: /(^|\.)jobscore\.com$/i, open: ['a.js-btn-apply[href*="/apply_flow/applications/go"]'], form: ["form#newApplication"] },
    { id: "hiringthing", host: /(^|\.)hiringthing\.com$/i, open: ['button.job-apply-button[type="button"]'], form: ["form#job-application-form"] },
    { id: "gusto", host: /^jobs\.gusto\.com$/i, open: ['a[href$="/applicants/new"]'], form: ['form[action$="/applicants"]'] },
    { id: "catsone", host: /(^|\.)catsone\.com$/i, open: ['a[href$="/apply"]'], form: ["form#application"] },
    { id: "ripplehire", host: /(^|\.)ripplehire\.com$/i, open: ["#btn-apply"], form: ["form#savecandidate"] },
    { id: "kula", host: /^careers\.kula\.ai$/i, open: ['[role="tab"][aria-controls$="tabpanel-1"]', '[role="tablist"] > [role="tab"]:nth-child(2)'], form: ['form[data-testid="job-form"]'] },
    { id: "jazzhr", host: /(^|\.)applytojob\.com$/i, open: ['a[href*="/apply/"][class*="apply"]'], form: ["form#form_submit_new_resume"] },
    { id: "gohire", host: /^(jobs|app)\.gohire\.io$/i, open: [".jp-sidebar-primary-btn", ".jp-footer-primary-btn"], form: ["form:has(input#email)", "form"], frames: ["app.gohire.io"] },
    { id: "polymer", host: /(^|\.)polymer\.co$/i, open: [], form: ['#apply[data-testid="apply-app-container"] form', "form"] },
    { id: "manatal", host: /(^|\.)careers-page\.com$/i, open: [], form: ["form"] },
    { id: "teamdash", host: /(^|\.)teamdash\.com$/i, open: [], form: ["form"] },
    { id: "traffit", host: /(^|\.)traffit\.com$/i, open: [], form: ["form"] },
    { id: "heyrecruit", host: /(^|\.)heyrecruit\.de$/i, open: [], form: ["form"] },
    { id: "hrmanager", host: /^candidate\.hr-manager\.net$/i, open: [], form: ["form"] },
    { id: "isolved", host: /(^|\.)isolvedhire\.com$/i, open: [], form: ["form"] },
    { id: "gem", host: /^jobs\.gem\.com$/i, open: [], form: ["form"] },
    { id: "revolutpeople", host: /(^|\.)(revolutpeople|people-jobs)\.com$/i, open: [], form: ["form"] },
    { id: "adp", host: /^(myjobs|workforcenow)\.adp\.com$/i, open: [], form: ["form"] },
    { id: "avature", host: /(^|\.)avature\.net$/i, open: [], form: ["form"] },
    { id: "successfactors", host: /(^|\.)(sapsf|successfactors)\.(com|eu)$/i, open: [], form: ["form"] },
    { id: "taleo", host: /(^|\.)taleo\.net$/i, open: [], form: ["form#TBE_theForm", "form#ftlform", 'form[action*="/careersection/"]'] },
    { id: "brassring", host: /(^|\.)brassring\.com$/i, open: ['button#startapply[type="button"]', 'button#applyFromDetailBtn'], form: ["form#applyForm"] },
    { id: "clearcompany", host: /(^|\.)(clearcompany|hrmdirect)\.com$/i, open: ["a.applyOnline"], form: ['form[action$="/blank/page"]', "form"] },
  ];
  const siteFor = (host) => SITES.find((s) => s.host.test(String(host || "").replace(/^www\./i, ""))) || null;
  // A form can live in another site's frame (Comeet's apply form is a comeet.co frame in the ad).
  const frameSite = (host) => SITES.find((s) => (s.frames || []).some((h) => host === h || host.endsWith("." + h))) || null;

  // ----------------------------------------------------------- helpers --
  const TAG = "[LazyApply ATS]";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const hasChrome = typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
  const store = {
    get: (k) => new Promise((r) => (hasChrome ? chrome.storage.local.get(k, (v) => r(v || {})) : r({}))),
    set: (o) => new Promise((r) => (hasChrome ? chrome.storage.local.set(o, () => r()) : r())),
    remove: (k) => new Promise((r) => (hasChrome ? chrome.storage.local.remove(k, () => r()) : r())),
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
  let SITE = null;
  function log(level, text, data) {
    try {
      const name = (SITE && SITE.id) || "ATS";
      console[level === "error" ? "error" : level === "warn" ? "warn" : "log"](TAG + " " + name + ": " + text);
      if (g.__lazyDbg && g.__lazyDbg.log) g.__lazyDbg.log("job", level, name + ": " + text, data);
    } catch (e) {}
  }
  const norm = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const clean = (s) => norm(s).replace(/^\*\s*/, "").replace(/\s*\*\s*$/, "").replace(/\s*\(required\)\s*$/i, "");
  const low = (s) => clean(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 || r.height > 0)) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0";
  };

  // Every element under root, through open shadow roots (SmartRecruiters,
  // Zoho and others draw their forms inside web components).
  function deepAll(root, sel) {
    const out = [];
    const visit = (r) => {
      try { out.push(...r.querySelectorAll(sel)); } catch (e) { return; }
      for (const el of r.querySelectorAll("*")) if (el.shadowRoot) visit(el.shadowRoot);
    };
    visit(root);
    return out;
  }
  const deepOne = (root, sel) => deepAll(root, sel)[0] || null;
  const firstOf = (root, list) => {
    for (const s of list || []) {
      try {
        const hit = deepAll(root, s).find(visible) || null;
        if (hit) return hit;
      } catch (e) {}
    }
    return null;
  };

  // ------------------------------------------------------------- panel --
  // A small panel in the page (in its own shadow root, so the site's styles
  // do not touch it) saying what the automation is doing.
  let panel = null;
  function show(main, sub) {
    try {
      if (typeof document === "undefined" || !document.body) return;
      if (!panel || !panel.host.isConnected) {
        const host = document.createElement("div");
        host.id = "lazyapply-ats-status";
        host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647;pointer-events:none";
        const root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
        root.innerHTML =
          '<style>.b{font:13px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#111827;color:#f9fafb;border-radius:10px;padding:10px 14px;box-shadow:0 6px 24px rgba(0,0,0,.25);max-width:320px}.t{font-weight:600}.s{opacity:.8;margin-top:2px}.d{display:inline-block;width:8px;height:8px;border-radius:50%;background:#22c55e;margin-right:7px;vertical-align:1px}</style><div class="b"><div class="t"><span class="d"></span><span id="m"></span></div><div class="s" id="u"></div></div>';
        document.body.appendChild(host);
        panel = { host, m: root.getElementById ? root.getElementById("m") : root.querySelector("#m"), u: root.getElementById ? root.getElementById("u") : root.querySelector("#u") };
      }
      panel.m.textContent = "LazyApply · " + main;
      panel.u.textContent = sub || "";
    } catch (e) {}
  }
  // The field being filled: brought into view and outlined for a moment.
  async function spotlight(el) {
    try {
      const box = (el.type === "radio" || el.type === "checkbox" || el.type === "file") && el.closest("label, fieldset, [role=radiogroup], [role=group]") ? el.closest("label, fieldset, [role=radiogroup], [role=group]") : el;
      box.scrollIntoView({ block: "center", behavior: "smooth" });
      const old = [box.style.outline, box.style.outlineOffset, box.style.transition];
      box.style.transition = "outline-color .3s";
      box.style.outline = "2px solid #22c55e";
      box.style.outlineOffset = "2px";
      await sleep(160);
      setTimeout(() => { try { box.style.outline = old[0]; box.style.outlineOffset = old[1]; box.style.transition = old[2]; } catch (e) {} }, 1100);
    } catch (e) {}
  }
  async function say(main, sub, bar) {
    show(main, sub);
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
  const getState = async () => (await store.get("applicationState")).applicationState || null;
  const saveState = (a) => store.set({ applicationState: Object.assign({}, a, { isAutomationActive: true }) });
  async function setJobTimeout(ms) {
    const a = await getState();
    if (a) await store.set({ jobTimeoutSet: { time: Date.now(), jobIndex: a.currentIndex, timeoutMs: ms } });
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
    } else send({ type: "AUTOMATION_COMPLETE" });
  }
  async function leave(kind, reason, stage) {
    const a = await getState();
    if (!a || !Array.isArray(a.links)) return;
    const link = a.links[a.currentIndex];
    if (link) {
      link.status = kind === "failed" ? "failed" : "skipped";
      link.error = reason;
      if (kind === "failed") (a.failedLinks = Array.isArray(a.failedLinks) ? a.failedLinks : []).push({ url: link.url || "", error: reason, stage: stage || (SITE && SITE.id) || "ats" });
      else (a.skippedLinks = Array.isArray(a.skippedLinks) ? a.skippedLinks : []).push({ url: link.url || "", reason, timestamp: new Date().toISOString() });
      await saveState(a);
    }
    log(kind === "failed" ? "error" : "warn", (kind === "failed" ? "Failed: " : "Skipped: ") + reason);
    await say(kind === "failed" ? "Could not apply: " + reason : reason, "Moving to the next job...", false);
    await sleep(1500);
    await nextJob();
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
    const data = { sessionId: p.sessionId, resumeName: p.resumeName, resumeId: p.resumeId, atsName: link.jobBoard || (SITE && SITE.id) || "ats", jobLink: link.url || "", jobId: link.jobId || "no_jobid", jobTitle: link.title || "", companyName: link.companyName || "", applicationStatus: "completed", emailApply: a.emailApplyOption, emailStatus: null };
    await store.set({ pendingAnalytics: { v2Id: p.v2Id, token: p.token, data, timestamp: Date.now(), linkIndex: i } });
    const res = await send({ type: "MAKE_ANALYTICS_CALL", v2Id: p.v2Id, token: p.token, analyticsData: data });
    if (res && res.success) {
      const b = await getState();
      if (b && b.links && b.links[i]) { b.links[i].analyticCall = true; await saveState(b); }
      await store.remove("pendingAnalytics");
    }
  }

  // ----------------------------------------------------------- profile --
  async function loadProfile() {
    const st = await store.get(["token", "resumeMeta", "applicationSessionId", "v2Id", "user"]);
    const token = st.token || null;
    const meta = st.resumeMeta || null;
    if (!token || !meta || !meta.resumeId) throw new Error("No resume chosen for this run");
    const r = await (g.__lazyResumeFetch || fetch)("https://backend.lazyapply.com/lazyapplyV2/resume/" + encodeURIComponent(meta.resumeId), { headers: { "Content-Type": "application/json", Authorization: "Bearer " + token } });
    if (!r.ok) throw new Error("Could not load the resume (" + r.status + ")");
    const data = ((await r.json()) || {}).data || {};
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

  const DIAL = { ireland: "353", "united kingdom": "44", uk: "44", "great britain": "44", england: "44", "united states": "1", usa: "1", us: "1", canada: "1", india: "91", germany: "49", france: "33", spain: "34", italy: "39", netherlands: "31", belgium: "32", portugal: "351", poland: "48", sweden: "46", norway: "47", denmark: "45", finland: "358", switzerland: "41", austria: "43", australia: "61", "new zealand": "64", singapore: "65", "united arab emirates": "971", uae: "971", nigeria: "234", "south africa": "27", kenya: "254", ghana: "233", brazil: "55", mexico: "52", philippines: "63", pakistan: "92", greece: "30", romania: "40", czechia: "420", "czech republic": "420", hungary: "36", israel: "972", japan: "81", china: "86", luxembourg: "352", malta: "356", cyprus: "357", estonia: "372", latvia: "371", lithuania: "370", croatia: "385", slovakia: "421", slovenia: "386", bulgaria: "359" };
  function phoneParts(phone, country) {
    let raw = norm(phone).replace(/[^\d+ ]/g, "");
    const code = DIAL[low(country)] || "";
    if (/^00\d/.test(raw)) raw = "+" + raw.slice(2);
    if (/^\+/.test(raw)) {
      const digits = raw.replace(/\D/g, "");
      const c = code && digits.startsWith(code) ? code : "";
      return { intl: raw, code: c || code, national: c ? "0" + digits.slice(c.length) : raw };
    }
    return { intl: code ? "+" + code + " " + raw.replace(/^0+/, "") : raw, code, national: raw };
  }
  function basics(p) {
    const rd = p.resume_data || {};
    const pi = rd.personalInformation || {};
    const mi = rd.miscellaneous || {};
    const work = (Array.isArray(rd.workExperience) ? rd.workExperience : []).filter(Boolean);
    const now = work.find((w) => w.current || w.currentlyWorking || /present|current/i.test(String(w.endDate || ""))) || work[0] || {};
    const first = norm(pi.firstName || pi.first_name);
    const last = norm(pi.lastName || pi.last_name);
    const ph = phoneParts(pi.phoneNumber || pi.phone || "", pi.country);
    return {
      first, last, full: norm(first + " " + last), email: norm(pi.email), phone: ph.intl, phoneNational: ph.national, phoneCode: ph.code ? "+" + ph.code : "",
      city: norm(pi.city), state: norm(pi.state || pi.region || pi.county), country: norm(pi.country), zip: norm(pi.zipCode || pi.zipcode || pi.postalCode),
      address: norm(pi.address || pi.streetAddress || ""), location: [pi.city, pi.state, pi.country].map(norm).filter(Boolean).join(", "),
      linkedin: norm(mi.linkedinUrl || pi.linkedin || pi.linkedinUrl), github: norm(mi.githubUrl || pi.github), website: norm(mi.portfolioUrl || mi.websiteUrl || mi.otherUrl || pi.website), twitter: norm(mi.twitterUrl || ""),
      title: norm(now.jobTitle || now.title || pi.title || pi.headline), company: norm(now.companyName || now.company || ""),
      today: new Date().toISOString().slice(0, 10),
    };
  }

  // ------------------------------------------------------------ labels --
  function rootOf(el) { const r = el.getRootNode && el.getRootNode(); return r && r.querySelector ? r : document; }
  const byId = (el, id) => { const r = rootOf(el); return (r.getElementById ? r.getElementById(id) : r.querySelector("#" + CSS.escape(id))) || document.getElementById(id); };
  function labelText(el) {
    const ids = norm(el.getAttribute("aria-labelledby")).split(" ").filter(Boolean);
    const viaIds = ids.map((id) => { const l = byId(el, id); return l ? clean(l.textContent) : ""; }).filter(Boolean).join(" ");
    if (viaIds) return viaIds;
    if (el.id) {
      try {
        const l = rootOf(el).querySelector('label[for="' + CSS.escape(el.id) + '"]');
        if (l && clean(l.textContent)) return clean(l.textContent);
      } catch (e) {}
    }
    const wrap = el.closest("label");
    if (wrap && clean(wrap.textContent) && !(el.type === "radio" || el.type === "checkbox")) return clean(wrap.textContent);
    if (el.getAttribute("aria-label")) return clean(el.getAttribute("aria-label"));
    if (el.type === "radio" || el.type === "checkbox" || el.getAttribute("role") === "radio") {
      const fs = el.closest('fieldset, [role="radiogroup"], [role="group"]');
      const lg = fs && (fs.querySelector("legend") || (fs.getAttribute("aria-labelledby") && byId(fs, fs.getAttribute("aria-labelledby").split(" ")[0])));
      if (lg && clean(lg.textContent)) return clean(lg.textContent);
      if (fs && fs.getAttribute("aria-label")) return clean(fs.getAttribute("aria-label"));
    }
    // The nearest box that holds only this question: its label-like text.
    // A lone checkbox inside its label: the label's own text is the question.
    if (el.type === "checkbox" && wrap && clean(wrap.textContent)) return clean(wrap.textContent);
    let box = el.parentElement;
    for (let i = 0; i < 5 && box; i++, box = box.parentElement) {
      // Stop at the first box holding another question (a radio group's own choices do not count).
      const others = [...box.querySelectorAll("input:not([type=hidden]), select, textarea, [role=combobox]")].filter((f) => f !== el && !(el.name && f.name === el.name));
      if (others.length) break;
      const l = box.querySelector("label, legend, [class*='label' i], [class*='question' i], h3, h4, p");
      if (l && l !== el && !l.contains(el) && clean(l.textContent) && clean(l.textContent).length < 300) return clean(l.textContent);
    }
    return clean(el.placeholder || el.getAttribute("title") || el.name || "");
  }
  function optionText(input) {
    const l = (input.id && rootOf(input).querySelector('label[for="' + CSS.escape(input.id) + '"]')) || input.closest("label");
    if (l && clean(l.textContent)) return clean(l.textContent);
    if (input.getAttribute("aria-label")) return clean(input.getAttribute("aria-label"));
    const next = input.nextElementSibling;
    if (next && clean(next.textContent)) return clean(next.textContent);
    return clean(input.value || input.textContent || "");
  }
  function required(el) {
    if (el.required || el.getAttribute("aria-required") === "true") return true;
    const raw = labelRaw(el);
    if (/\*\s*$|^\s*\*|\(required\)|\brequired\b/i.test(raw)) return true;
    const box = el.closest(".required, [class*='required' i], [data-required='true']");
    return !!box && !box.matches("form");
  }
  function labelRaw(el) {
    try {
      const l = (el.id && rootOf(el).querySelector('label[for="' + CSS.escape(el.id) + '"]')) || el.closest("label") || (el.closest("fieldset") || {}).querySelector?.("legend");
      return (l && l.textContent) || "";
    } catch (e) { return ""; }
  }

  // ------------------------------------------------- what a field is --
  const AUTOCOMPLETE = { "given-name": "first", "family-name": "last", name: "full", email: "email", tel: "phone", "tel-national": "phoneNational", "tel-country-code": "phoneCode", "address-level1": "state", "address-level2": "city", "postal-code": "zip", country: "country", "country-name": "country", "street-address": "address", "address-line1": "address", organization: "company", "organization-title": "title", url: "website" };
  // Someone else's details, or a second set of the user's: never filled from the profile.
  const NOT_MINE = /\b(referr\w*|referee|reference|recommend\w*|emergency|supervisor|manager'?s|spouse|partner|relative|guarantor|previous|former|maiden|alias|other names?|secondary|alternate|alternative|additional|second|2nd)\b|\bschool|universit|college|institution\b/;
  const NAME_RULES = [
    [/^(first|given|fore)[ _-]?name$|^fname$|^firstname$|^vorname$|^prenom$|^nombre$/, "first"],
    [/^(last|family|sur)[ _-]?name$|^lname$|^lastname$|^surname$|^nachname$|^nom$|^apellidos?$/, "last"],
    [/^(full[ _-]?)?name$|^your[ _-]?name$|^candidate[ _-]?name$|^cname$/, "full"],
    [/^e[ _-]?mail(address)?$|^cemail$|^email[ _-]?address$/, "email"],
    [/^(phone|mobile|telephone|tel|cell)([ _-]?(number|no))?$|^cphone$/, "phone"],
    [/^city$|^town$|^ort$|^ville$/, "city"],
    [/^(zip|postal|post)[ _-]?(code)?$|^plz$/, "zip"],
    [/^country$|^land$|^pays$/, "country"],
    [/^linkedin([ _-]?(url|profile))?$/, "linkedin"],
    [/^github([ _-]?url)?$/, "github"],
  ];
  const LABEL_RULES = [
    [/^(legal )?first name|^given name|^forename|^vorname|^pr[eé]nom|^nombre\b|^preferred (first )?name|^nick ?name/, "first"],
    [/^(legal )?last name|^family name|^surname|^nachname|^nom de famille|^apellido/, "last"],
    [/^(your )?(full |legal )?name$|^(full|legal) name|^name and surname|^vor- und nachname|^nom complet|^nombre completo|^(electronic |digital |e-?)?signature$/, "full"],
    [/^e-?mail( address)?$|^your e-?mail|^e-?mail\b|^adresse e-?mail|^correo/, "email"],
    [/^(mobile |cell |tele)?phone( number)?$|^(mobile|cell)( number)?$|^telephone|^telefon|^t[eé]l[eé]phone|^tel[eé]fono|^phone\b/, "phone"],
    [/^(current )?(city|town)\b|^stadt$|^wohnort|^ville$|^ciudad$/, "city"],
    [/^(state|province|region|county)\b|^bundesland/, "state"],
    [/^(zip|postal|post) ?code|^postcode|^plz$|^postleitzahl|^code postal|^c[oó]digo postal/, "zip"],
    [/^(country|land|pays|pa[ií]s)( of residence)?$|^country of residence|^current country/, "country"],
    [/^(street )?address( line)?( 1)?$|^street|^stra(ss|ß)e|^adresse$|^direcci[oó]n$/, "address"],
    [/^(current )?location$|^where (are you|do you) (currently )?(based|live|located)|^(current )?place of residence/, "location"],
    [/linkedin/, "linkedin"],
    [/github/, "github"],
    [/twitter|^x (profile|handle|url)/, "twitter"],
    [/portfolio|personal (web)?site|^website|web site|^homepage|^personal url/, "website"],
    [/^(current|most recent|present) (job )?title|^job title$|^headline$/, "title"],
    [/^(current|most recent|present) (company|employer)|^company( name)?$|^employer$/, "company"],
    [/^(today'?s )?date$|^signature date|^date signed/, "today"],
  ];
  function role(el) {
    const label = low(labelText(el));
    const name = low((el.name || "") + " " + (el.id || "")).replace(/[\[\]]+/g, " ");
    const lastName = low(el.name || el.id || "").split(/[\[\].]+/).filter(Boolean).pop() || "";
    // Someone else's name / phone / email ("Referrer name", "Emergency contact phone").
    if (NOT_MINE.test(label) || /referr|reference|emergency|supervisor/.test(name)) return "";
    const ac = low(el.getAttribute("autocomplete") || "").split(" ").pop();
    if (AUTOCOMPLETE[ac]) return AUTOCOMPLETE[ac];
    if (el.type === "email") return "email";
    if (el.type === "tel") return "phone";
    for (const [re, k] of NAME_RULES) if (re.test(lastName) || re.test(lastName.replace(/^candidate[ _-]?/, ""))) return k;
    if (/\?/.test(labelText(el)) && !/^(what is|what's) your (first|last|full)? ?(name|e-?mail|phone)/i.test(labelText(el))) return "";
    for (const [re, k] of LABEL_RULES) if (re.test(label)) return k;
    if (/linkedin/.test(name)) return "linkedin";
    return "";
  }
  const CV = /\b(resume|r[eé]sum[eé]|cv|curriculum|lebenslauf|curr[ií]culo)\b/i;
  const COVER = /\b(cover ?letter|covering letter|motivation|anschreiben|lettre de motivation|carta de presentaci[oó]n)\b/i;
  const CONSENT = /\b(consent|agree|acknowledge|confirm|accept|i have read|understood|privacy|personal data|data protection|processing|gdpr|terms|datenschutz|einwillig|zustimm)\b/i;
  const NO_CONSENT = /\b(marketing|newsletter|future (roles|opportunit|positions|vacanc)|other (roles|opportunit|positions)|talent (pool|community|network)|sms|text message|whatsapp|promotional|keep me (informed|updated)|job alerts?)\b/i;

  // ---------------------------------------------------------- setting --
  function setNative(el, value) {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    try { el.focus({ preventScroll: true }); } catch (e) {}
    setter.call(el, "");
    setter.call(el, value);
    try { el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: String(value) })); } catch (e) { el.dispatchEvent(new Event("input", { bubbles: true, composed: true })); }
    el.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true, composed: true }));
    el.dispatchEvent(new FocusEvent("focusout", { bubbles: true, composed: true }));
  }
  function press(el) {
    for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
      const C = t.startsWith("pointer") && typeof PointerEvent !== "undefined" ? PointerEvent : MouseEvent;
      el.dispatchEvent(new C(t, { bubbles: true, cancelable: true, composed: true, button: 0, view: window }));
    }
  }
  const same = (a, b) => low(a) === low(b);
  // The option for an answer: exact, then starts-with, then all of its words; never a far guess.
  function pickIndex(options, answer) {
    if (answer == null || answer === "") return -1;
    const list = (Array.isArray(answer) ? answer : [answer]).map(String);
    for (const a of list) {
      const A = low(a);
      if (!A) continue;
      let i = options.findIndex((o) => low(o) === A);
      if (i < 0) i = options.findIndex((o) => low(o).startsWith(A + " ") || A.startsWith(low(o) + " ") || low(o).startsWith(A));
      if (i < 0 && A.length > 3) {
        const words = A.split(/\W+/).filter((w) => w.length > 2);
        if (words.length) i = options.findIndex((o) => words.every((w) => low(o).includes(w)));
      }
      if (i < 0 && g.__lazyAnswers && g.__lazyAnswers.closest) {
        const c = g.__lazyAnswers.closest(options, a);
        if (c) i = options.indexOf(c);
      }
      if (i >= 0) return i;
    }
    return -1;
  }
  const PLACEHOLDER = /^(select|select one|select an option|choose|choose one|please select|please choose|--+|bitte w[aä]hlen|s[eé]lectionner|seleccionar?)\b/i;

  // A custom dropdown (role=combobox, React-select, Angular Material, ...): open,
  // type to filter, choose the option. Its list can sit anywhere in the page.
  function listFor(el) {
    const id = el.getAttribute("aria-controls") || el.getAttribute("aria-owns");
    const own = id && byId(el, id);
    const pool = own ? [own] : [document];
    const opts = [];
    for (const root of pool) opts.push(...deepAll(root, '[role="option"], [class*="__option"], .cdk-overlay-pane [role="treeitem"], li[class*="option" i]').filter(visible));
    return opts.filter((o) => clean(o.textContent) && !/^(no options|no results|loading)/i.test(clean(o.textContent)));
  }
  async function comboOpen(el) {
    try { el.focus(); } catch (e) {}
    press(el);
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", bubbles: true, composed: true }));
    for (let i = 0; i < 12; i++) {
      await sleep(120);
      const o = listFor(el);
      if (o.length) return o;
    }
    return [];
  }
  const comboClose = (el) => { try { el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, composed: true })); el.blur(); } catch (e) {} };
  async function comboChoose(el, answer) {
    let opts = await comboOpen(el);
    let i = pickIndex(opts.map((o) => clean(o.textContent)), answer);
    if (i < 0 && el.tagName === "INPUT" && answer) {
      // Type to filter (lists that only load what is typed).
      setNative(el, String(Array.isArray(answer) ? answer[0] : answer).slice(0, 40));
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true, composed: true }));
      for (let t = 0; t < 15 && i < 0; t++) {
        await sleep(200);
        opts = listFor(el);
        i = pickIndex(opts.map((o) => clean(o.textContent)), answer);
      }
    }
    if (i < 0) { comboClose(el); return false; }
    opts[i].scrollIntoView({ block: "nearest" });
    press(opts[i]);
    await sleep(150);
    return true;
  }

  // ----------------------------------------------------------- collect --
  // The visible questions of the form (one step of it), in the shape
  // LazyApply's AI expects, with what to fill kept alongside.
  function collect(root, b) {
    const qs = [];
    const done = new Set();
    let id = 0;
    const els = deepAll(root, 'input, textarea, select, [role="combobox"], [role="radiogroup"], [role="listbox"]:not([id*="option" i])');
    for (const el of els) {
      if (done.has(el) || el.disabled || el.readOnly && el.getAttribute("role") !== "combobox") continue;
      const type = (el.type || "").toLowerCase();
      if (["hidden", "submit", "button", "reset", "image", "search", "password"].includes(type)) continue;
      if (el.id === "lazyapply-ats-status" || el.closest("#lazyapply-ats-status")) continue;
      // Honeypots ("leave this empty", off-screen, name website with "for robots").
      if (/robot|honeypot|leave (this )?(field )?(blank|empty)/i.test(labelText(el) + " " + (el.className || "")) || el.getAttribute("tabindex") === "-1" && !visible(el)) continue;
      // Breezy's hidden spam traps: an answer there marks the application as spam.
      if (/^hp_/i.test(el.name || "") || el.closest(".apply-field-extra")) continue;
      // Breezy's work history / education rows are filled from the profile (breezyExtras), never by the AI.
      if (SITE && SITE.id === "breezy" && el.closest('li[ng-repeat*="work_history"], li[ng-repeat*="education"]')) continue;
      if (type === "file") {
        done.add(el);
        const what = labelText(el) + " " + (el.name || "") + " " + (el.id || "") + " " + (el.accept || "");
        qs.push({ id: id++, type: "file", cover: COVER.test(what) && !CV.test(what), question: labelText(el), els: [el], required: required(el) });
        continue;
      }
      if (type === "radio" || type === "checkbox" || el.getAttribute("role") === "radiogroup") {
        let group;
        if (el.getAttribute("role") === "radiogroup") group = [...el.querySelectorAll('[role="radio"], input[type="radio"]')];
        else group = el.name ? deepAll(root, 'input[name="' + CSS.escape(el.name) + '"]') : [el];
        if (group.length === 1 && type === "checkbox") {
          const box = el.closest('fieldset, [role="group"]');
          const mates = box ? [...box.querySelectorAll('input[type="checkbox"]')].filter((c) => !done.has(c) && !c.disabled) : [];
          if (mates.length > 1 && mates.length <= 15) group = mates;
        }
        group.forEach((x) => done.add(x));
        if (!group.some((x) => visible(x) || visible(x.closest("label") || x.parentElement))) continue;
        const options = group.map(optionText);
        let question = labelText(group[0].closest('[role="radiogroup"]') || el);
        const single = group.length === 1;
        if (single && (!question || question === el.name)) question = options[0] || question;
        qs.push({ id: id++, type: type === "checkbox" ? "checkbox" : "radio", question, options: single ? ["Yes", "No"] : options, els: group, required: group.some(required) || !!el.closest('[aria-required="true"]'), single });
        continue;
      }
      if (!visible(el) && el.tagName !== "SELECT") continue;
      if (el.tagName === "SELECT" && !visible(el) && !visible(el.parentElement)) continue;
      done.add(el);
      const r = role(el);
      if (r && b[r] !== undefined && b[r] !== "") {
        qs.push({ id: id++, type: "basic", key: r, question: labelText(el), els: [el], required: required(el), select: el.tagName === "SELECT", combo: el.getAttribute("role") === "combobox" });
        continue;
      }
      if (el.tagName === "SELECT") {
        const options = [...el.options].map((o) => clean(o.textContent)).filter((t, i) => t && !(i === 0 && PLACEHOLDER.test(t)));
        qs.push({ id: id++, type: "select", question: labelText(el), options, els: [el], required: required(el) });
        continue;
      }
      if (el.getAttribute("role") === "combobox" || el.getAttribute("aria-haspopup") === "listbox") {
        qs.push({ id: id++, type: "select", combo: true, question: labelText(el), options: [], els: [el], required: required(el) });
        continue;
      }
      qs.push({ id: id++, type: el.tagName === "TEXTAREA" ? "textarea" : type === "number" ? "number" : type === "date" ? "date" : "text", question: labelText(el), options: [], placeholder: el.placeholder || "", els: [el], required: required(el) });
    }
    return qs;
  }

  // -------------------------------------------------------------- AI --
  async function aiAnswers(p, qs) {
    const ask = qs.filter((q) => q.type !== "basic" && q.type !== "file" && q.answer === undefined);
    if (!ask.length) return;
    for (const q of ask)
      if (q.combo && !q.options.length) {
        const opts = await comboOpen(q.els[0]);
        q.options = opts.map((o) => clean(o.textContent)).slice(0, 200);
        comboClose(q.els[0]);
        await sleep(80);
      }
    const keep = ["personalInformation", "workExperience", "education", "skills", "languages", "achievements", "certifications", "miscellaneous"];
    const resumeData = Object.fromEntries(Object.entries(p.resume_data || {}).filter(([k]) => keep.includes(k)));
    const body = { questions: ask.map((q) => ({ id: q.id, type: q.type === "select" ? "select" : q.type, question: q.question, options: q.options, placeholder: q.placeholder || "" })), platformname: (SITE && SITE.id) || "ats", resumeId: p.resumeId, resumeData, url: location.href };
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
      } catch (e) { lastErr = (e && e.message) || "network error"; }
    }
    if (lastErr) log("warn", "AI answers unavailable: " + lastErr);
    try { if (g.__lazyAnswers) g.__lazyAnswers.fix(ask, { resume_data: p.resume_data }); } catch (e) {}
  }

  // -------------------------------------------------------------- fill --
  async function uploadFile(input, p) {
    if (!p.fileUrl) return false;
    const res = await send({ method: "getFile", fileURL: p.fileUrl, name: p.fileName || "resume.pdf" });
    if (!res || !res.arrayBuffer) throw new Error("Could not download the resume file");
    const file = new File([new Uint8Array(res.arrayBuffer).buffer], res.fileName || p.fileName || "resume.pdf", { type: res.type || "application/pdf" });
    const dt = new DataTransfer();
    dt.items.add(file);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "files").set.call(input, dt.files);
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    log("info", "Resume attached: " + file.name);
    return true;
  }
  const isChecked = (x) => x.checked === true || x.getAttribute("aria-checked") === "true";
  async function tick(x, on) {
    if (isChecked(x) === on) return true;
    const lab = x.closest("label") || (x.id && rootOf(x).querySelector('label[for="' + CSS.escape(x.id) + '"]'));
    x.click();
    await sleep(60);
    if (isChecked(x) !== on && lab) { lab.click(); await sleep(60); }
    if (isChecked(x) !== on) press(x);
    return isChecked(x) === on;
  }
  async function fillOne(q, b, p) {
    const el = q.els[0];
    await spotlight(el);
    if (q.type === "file") {
      if (q.cover || el.files && el.files.length) return !!(el.files && el.files.length) || !q.required;
      return uploadFile(el, p);
    }
    if (q.type === "basic") {
      const v = b[q.key];
      if (q.select) {
        const texts = [...el.options].map((o) => clean(o.textContent));
        const want = q.key === "phoneCode" ? [b.phoneCode, b.country] : q.key === "country" ? [v] : [v];
        let i = pickIndex(texts, want);
        if (i < 0 && q.key === "country") i = texts.findIndex((t) => low(t).includes(low(v)));
        if (i < 0) return !!el.value;
        setNative(el, el.options[i].value);
        return true;
      }
      if (q.combo) return comboChoose(el, v);
      if (norm(el.value)) return true;
      // A phone box beside its own country-code picker takes the national number.
      const codePicker = q.key === "phone" && el.closest("div, li") && el.closest("div, li").parentElement && el.closest("div, li").parentElement.querySelector('select[name*="code" i], select[name*="country" i], .iti__selected-flag, [class*="country-code" i]');
      setNative(el, codePicker && b.phoneNational ? b.phoneNational : v);
      return true;
    }
    const ans = q.answer;
    if (q.type === "radio") {
      const i = pickIndex(q.options, ans);
      if (i < 0) return false;
      return tick(q.els[i], true);
    }
    if (q.type === "checkbox") {
      if (q.single) {
        let yes = /^(yes|true|i agree|agree|acknowledge|confirm|accept)/i.test(String(ans || ""));
        // A required privacy / terms consent is ticked; marketing never is.
        if (CONSENT.test(q.question) && !NO_CONSENT.test(q.question) && (q.required || ans == null)) yes = true;
        if (NO_CONSENT.test(q.question) && !q.required) yes = false;
        await tick(el, yes);
        return yes || !q.required;
      }
      const want = Array.isArray(ans) ? ans : String(ans || "").split(/\s*[,;|]\s*/);
      let any = false;
      for (let i = 0; i < q.els.length; i++) if (pickIndex([q.options[i]], want) === 0) any = (await tick(q.els[i], true)) || any;
      return any;
    }
    if (q.type === "select" && q.combo) return comboChoose(el, ans);
    if (q.type === "select") {
      const texts = [...el.options].map((o) => clean(o.textContent));
      const i = pickIndex(texts, ans);
      if (i < 0) return false;
      setNative(el, el.options[i].value);
      return true;
    }
    if (ans == null || ans === "") return false;
    if (norm(el.value)) return true;
    let v = String(Array.isArray(ans) ? ans.join(", ") : ans);
    if (q.type === "number") v = (v.match(/-?\d+(\.\d+)?/) || [""])[0];
    if (q.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    if (el.maxLength > 0 && v.length > el.maxLength) v = v.slice(0, el.maxLength);
    setNative(el, v);
    return true;
  }

  // ------------------------------------------------------------- pages --
  const T = {
    success: /thank(s| you) for (applying|your (job )?application|your interest|submitting)|application (has been |was )?(successfully )?(submitted|received|sent|complete)|we('|’)ve received your application|successfully (applied|submitted)|you (have )?applied|vielen dank f(ü|ue)r (ihre|deine) bewerbung|bewerbung (wurde )?(erfolgreich )?(versendet|(ü|ue)bermittelt|eingegangen|abgeschickt|gesendet)|merci (pour|de) votre candidature|candidature (a (bien )?(é|e)t(é|e) )?(envoy(é|e)e|re(ç|c)ue|transmise)|gracias por (tu|su) (solicitud|candidatura|postulaci(ó|o)n)|grazie per (la tua|la sua) candidatura|bedankt voor (je|uw) sollicitatie|dzi(ę|e)kujemy za (aplikacj(ę|e)|zg(ł|l)oszenie)/i,
    closed: /(job|position|role|vacancy|posting) (is )?no longer (available|accepting|open|active)|this (job|position|posting) (has )?(expired|closed|been filled)|not accepting (new )?applications|stelle (ist )?(nicht mehr|bereits) (verf(ü|ue)gbar|besetzt)|offre (n'est plus|expir)|page (you are looking for )?(was |could not be )?not found|\b404\b.{0,40}not found/i,
    already: /you('ve| have) already applied|already (submitted|applied)|bereits beworben|d(é|e)j(à|a) postul/i,
    verify: /verify your e-?mail|check your (e-?mail|inbox)|confirmation (link|code) (has been )?sent|enter the (verification|confirmation) code|we('ve| have) sent (you )?(a|an) (code|e-?mail|link)|best(ä|ae)tigungs(link|code|e-?mail)/i,
    submit: /^(submit|submit (my |your )?application|send( my)?( application)?|apply|apply now|complete( my)? application|finish|bewerbung (absenden|abschicken|senden)|absenden|abschicken|jetzt bewerben|senden|envoyer( ma candidature)?|postuler|soumettre|enviar( candidatura| solicitud)?|invia( candidatura)?|verzenden|solliciteren|versturen|wy(ś|s)lij|aplikuj)$/i,
    next: /^(next|continue|next step|save (and|&) continue|save (and|&) next|proceed|weiter|n(ä|ae)chster schritt|fortfahren|suivant|continuer|siguiente|continuar|avanti|prosegui|volgende|doorgaan|dalej)\b/i,
    apply: /^(apply|apply now|apply for this (job|position|role)|apply online|start (your |my )?application|i'?m interested|bewerben|jetzt bewerben|online bewerben|postuler|candidater|solliciteer|aplicar|candidatar(se)?|candidati|aplikuj)$/i,
  };
  const pageText = () => (document.body && document.body.innerText) || "";
  const buttons = (root) => deepAll(root || document, 'button, input[type="submit"], input[type="button"], a[role="button"], [role="button"]').filter(visible);
  const textOf = (x) => clean(x.value && x.tagName === "INPUT" ? x.value : x.textContent || x.getAttribute("aria-label") || "");

  function formRoot() {
    const fromSite = SITE && firstOf(document, SITE.form);
    if (fromSite && deepAll(fromSite, "input, textarea, select").some((e) => e.type !== "hidden")) return fromSite;
    // The form that asks for the user's email or name.
    const forms = deepAll(document, "form").filter((f) => visible(f) && deepAll(f, 'input[type="email"], input[name*="email" i], input[autocomplete="given-name"], input[name*="first" i]').some(visible));
    if (forms.length) return forms.sort((a, b) => deepAll(b, "input, textarea, select").length - deepAll(a, "input, textarea, select").length)[0];
    const loose = deepAll(document, 'input[type="email"], input[name*="email" i]').filter(visible);
    return loose.length ? document.body : null;
  }
  function opener() {
    const fromSite = SITE && firstOf(document, SITE.open);
    if (fromSite) return fromSite;
    return deepAll(document, 'a, button, [role="button"]').filter(visible).find((x) => T.apply.test(textOf(x))) || null;
  }
  function captcha() {
    return deepAll(document, 'iframe[src*="hcaptcha"], iframe[src*="recaptcha"], iframe[title*="challenge" i], iframe[src*="challenges.cloudflare.com"], img[src*="captcha" i], input[name*="captcha" i]').some((f) => visible(f) && (f.tagName !== "IFRAME" || f.getBoundingClientRect().height > 70));
  }
  // A sign-in or create-account page: a password box and no question beyond email.
  function accountWall(root) {
    const pw = deepAll(root || document, 'input[type="password"]').filter(visible);
    if (!pw.length) return false;
    const other = deepAll(root || document, "input, textarea, select").filter((e) => visible(e) && !["password", "email", "hidden", "submit", "checkbox", "button"].includes((e.type || "").toLowerCase()) && !/user ?name|login|e-?mail/i.test(labelText(e)));
    return other.length < 2;
  }
  function flagged(root) {
    const out = [];
    for (const el of deepAll(root, '[aria-invalid="true"]')) if (visible(el)) out.push(labelText(el));
    for (const e of deepAll(root, '[role="alert"], .error, .invalid-feedback, [class*="error-message" i], [class*="field-error" i], [class*="errorMessage" i]')) {
      const t = clean(e.textContent);
      if (t && t.length < 160 && visible(e)) out.push(t);
    }
    return [...new Set(out.filter(Boolean))].slice(0, 8);
  }
  async function waitFor(fn, ms, step) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      let v = null;
      try { v = fn(); } catch (e) {}
      if (v) return v;
      await sleep(step || 300);
    }
    return null;
  }
  // A Submit button that still says "Submitting..." / "Sending...": the send is not finished.
  const submitBusy = () => deepAll(document, "button, input[type='submit']").some((e) => visible(e) && /^(submitting|sending|processing|please wait|uploading)/i.test(norm(e.innerText || e.value || "")));
  function submitButton(root) {
    if (SITE && SITE.submit) { const s = firstOf(document, SITE.submit); if (s) return s; }
    const inForm = buttons(root).filter((x) => T.submit.test(textOf(x)) || (x.type === "submit" && !T.next.test(textOf(x)) && !/search|filter|subscribe|sign ?in|log ?in/i.test(textOf(x))));
    return inForm.find((x) => T.submit.test(textOf(x))) || inForm[0] || buttons(document).find((x) => /^(submit|submit application|send application|bewerbung absenden|absenden|envoyer|enviar)$/i.test(textOf(x))) || null;
  }
  function nextButton(root) {
    if (SITE && SITE.next) { const s = firstOf(document, SITE.next); if (s) return s; }
    return buttons(root).find((x) => T.next.test(textOf(x))) || buttons(document).find((x) => T.next.test(textOf(x)) && x.closest("form, main, [role=main], [class*='apply' i]")) || null;
  }

  // ------------------------------------------------------------ Breezy --
  // Work history and education are rows added with "add position" / "add
  // education" (up to 3 each, from the profile), and the salary is asked per
  // year. Rows Breezy already filled from the CV are left as they are.
  const ymd = (d) => { const m = String(d || "").match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/); return m ? m[1] + "-" + m[2] + "-" + (m[3] || "01") : ""; };
  async function breezyRows(button, rowSel, items, fill) {
    let done = 0;
    for (const it of items.slice(0, 3)) {
      let rows = document.querySelectorAll(rowSel);
      if (rows.length <= done) {
        const add = [...document.querySelectorAll("a, button")].find((x) => visible(x) && norm(x.textContent).toLowerCase() === button);
        if (!add) break;
        const n = rows.length;
        add.click();
        await waitFor(() => document.querySelectorAll(rowSel).length > n, 2000, 200);
        rows = document.querySelectorAll(rowSel);
        if (rows.length <= n) break;
      }
      const row = rows[done];
      const box = (k) => row.querySelector('[ng-model$=".' + k + '"]');
      const put = (k, v) => { const e = box(k); if (e && v && !norm(e.value)) setNative(e, String(v)); };
      fill(put, it);
      done++;
      await sleep(300);
    }
    return done;
  }
  async function breezyExtras(p) {
    if (!SITE || SITE.id !== "breezy") return;
    const rd = (p && p.resume_data) || {};
    try {
      const per = document.querySelector('select[ng-model="candidate.salary.period"]');
      const yearly = per && [...per.options].find((o) => /yearly$/i.test(String(o.value)));
      if (yearly && per.value !== yearly.value) setNative(per, yearly.value);
      const jobs = (rd.workExperience || []).filter((w) => w && (w.company || w.jobTitle));
      const n1 = await breezyRows("add position", 'li[ng-repeat*="work_history"]', jobs, (put, w) => {
        put("company_name", w.company); put("title", w.jobTitle); put("summary", w.description);
        put("date_start", ymd(w.startDate)); if (!w.currentlyWorkHere) put("date_end", ymd(w.endDate));
      });
      const eds = (rd.education || []).filter((e) => e && e.institution && e.institution.name);
      const n2 = await breezyRows("add education", 'li[ng-repeat*="education"]', eds, (put, e) => {
        const dg = e.degree || {};
        const spec = Array.isArray(dg.specialization) ? dg.specialization.join(", ") : dg.specialization;
        put("school_name", e.institution.name); put("field_of_study", spec || dg.degreeName); put("summary", dg.degreeName);
        put("date_start", ymd(e.startDate)); put("date_end", ymd(e.endDate));
      });
      if (n1 || n2) log("info", "Breezy: " + n1 + " work history and " + n2 + " education rows filled from the profile");
    } catch (e) { log("warn", "Breezy rows: " + e.message); }
  }

  // Fill every visible question of one step. Returns the required ones left empty.
  async function fillStep(root, p, b, stepNo) {
    const qs = collect(root, b).filter((q) => !q.els.every((e) => e.dataset && e.dataset.lazyFilled === "1"));
    const ask = qs.filter((q) => q.type !== "basic" && q.type !== "file");
    log("info", "Step " + stepNo + ": " + qs.length + " fields (" + ask.length + " questions)", { questions: qs.map((q) => ({ q: q.question, type: q.type, key: q.key, required: q.required, options: q.options && q.options.slice(0, 8) })) });
    await say("Filling the form...", "Step " + stepNo + ": " + qs.length + " fields", true);
    // Resume first: many forms read it and fill the rest themselves.
    for (const q of qs.filter((x) => x.type === "file" && !x.cover)) {
      try { if (await fillOne(q, b, p)) await sleep(2000); } catch (e) { log("warn", "Resume upload: " + e.message); }
    }
    if (ask.length) {
      await say("Answering questions...", ask.length + " questions");
      await aiAnswers(p, qs);
    }
    const missing = [];
    let n = 0;
    for (const q of qs) {
      if (q.type === "file" && !q.cover) continue;
      n++;
      show("Filling the form...", "Step " + stepNo + " · field " + n + " of " + qs.length + (q.question ? ": " + q.question.slice(0, 60) : ""));
      let ok = false;
      try { ok = await fillOne(q, b, p); } catch (e) { log("warn", "Field \"" + q.question + "\": " + e.message); }
      if (ok) q.els.forEach((e) => { try { e.dataset.lazyFilled = "1"; } catch (x) {} });
      if (!ok && q.required) missing.push(q.question || q.key || "a field");
      await sleep(110);
    }
    return missing;
  }

  // ---------------------------------------------------------------- run --
  let running = false;
  async function run() {
    if (running) return;
    running = true;
    try {
      const host = location.hostname.replace(/^www\./i, "");
      const inFrame = window.top !== window;
      SITE = siteFor(host) || (inFrame ? frameSite(host) : null);
      if (!SITE) return;
      const st = await store.get(["applicationState", "automationTabId"]);
      const a = st.applicationState;
      if (!a || !a.isAutomationActive || !Array.isArray(a.links)) return;
      const me = await send({ type: "GET_CURRENT_TAB" });
      if (!me || !me.tabId || me.tabId !== st.automationTabId) return;
      const link = a.links[a.currentIndex];
      if (!link || ["completed", "failed", "skipped", "timeout"].includes(link.status)) return;
      // A frame runs only when it holds the form; the page around it then waits.
      if (inFrame) {
        const f = await waitFor(formRoot, 15000);
        if (!f) return;
      }
      const onceKey = "lazyAtsMulti:" + a.currentIndex + ":" + link.url + ":" + location.pathname + (inFrame ? ":frame" : "");
      if (sessionStorage.getItem(onceKey)) return;
      sessionStorage.setItem(onceKey, "1");

      link.status = "inProgress";
      await saveState(a);
      await setJobTimeout(360000);
      log("info", "Applying: " + (link.title || "") + " at " + (link.companyName || "") + " (" + location.hostname + location.pathname.slice(0, 80) + ")", { url: location.href });
      await say("Applying now...", SITE.id);

      await waitFor(() => document.readyState === "complete" && (formRoot() || opener() || T.closed.test(pageText())), 20000);
      if (!formRoot()) {
        if (T.already.test(pageText())) return leave("skipped", "Already applied to this job");
        if (T.closed.test(pageText()) && !opener()) return leave("skipped", "Job closed or gone (the page says it is no longer available)");
        // The form is in a frame of this page (Comeet, GoHire): that frame applies.
        if (!inFrame && deepAll(document, "iframe").some((f) => { try { const h = new URL(f.src, location.href).hostname; return !!frameSite(h); } catch (e) { return false; } })) {
          log("info", "The application form is in a frame of this page");
          return;
        }
        const btn = opener();
        if (!btn) return leave("failed", "No Apply button or application form on the page", "open");
        // Comeet's button toggles the form: never press it over an open form.
        const before = location.href;
        await say("Opening the application...", textOf(btn).slice(0, 40));
        await spotlight(btn);
        btn.click();
        const f = await waitFor(() => formRoot() || (location.href !== before ? "moved" : null), 20000, 400);
        if (!f) {
          if (SITE.stop && firstOf(document, SITE.stop)) return leave("skipped", SITE.id + " asks for an account sign-in before the form (not created by the automation)");
          return leave("failed", "The application form did not open", "open");
        }
        if (f === "moved" && !formRoot()) {
          // A new page: this script starts again there (a new page key).
          sessionStorage.removeItem(onceKey);
          return;
        }
      }
      if (SITE.stop && firstOf(document, SITE.stop)) return leave("skipped", SITE.id + " asks for an account sign-in before the form (not created by the automation)");
      if (accountWall(formRoot())) return leave("skipped", SITE.id + " needs an account on its own site (sign-in or password); not created by the automation");
      if (T.verify.test(pageText()) && !deepAll(formRoot() || document, 'input[type="email"]').some(visible)) return leave("skipped", SITE.id + " sent a verification code or link to your email; it is needed before applying");

      await sleep(700);
      const p = await loadProfile();
      const b = basics(p);
      // Cookie banners take the clicks meant for the form: decline the optional ones.
      try {
        const no = buttons(document).find((x) => /^(decline|reject)( all| optional| non-essential)?( cookies)?$|^only (necessary|essential)|^nur (notwendige|erforderliche)|^tout refuser|^rechazar/i.test(textOf(x)));
        if (no) { no.click(); await sleep(400); }
      } catch (e) {}

      const beforeText = pageText();
      await breezyExtras(p);
      let missing = [];
      for (let step = 1; step <= 10; step++) {
        const root = formRoot() || document.body;
        if (accountWall(root)) return leave("skipped", SITE.id + " asks for an account (sign-in / password) partway through; not created by the automation");
        missing = await fillStep(root, p, b, step);
        if (SITE.multiForm) for (const other of deepAll(document, SITE.form[0]).filter((f) => f !== root && visible(f))) missing = missing.concat(await fillStep(other, p, b, step));
        const sub = submitButton(root);
        const nxt = nextButton(root);
        if (sub && (!nxt || T.submit.test(textOf(sub)))) break;
        if (!nxt) break;
        // Next step: required fields first, or the form will not move.
        if (missing.length) log("warn", "Step " + step + ": required without an answer: " + missing.join(" | "));
        await say("Next step...", textOf(nxt));
        const sig = pageText().length + ":" + deepAll(document, "input, select, textarea").length;
        await spotlight(nxt);
        nxt.click();
        const moved = await waitFor(() => (pageText().length + ":" + deepAll(document, "input, select, textarea").length) !== sig || T.success.test(pageText()), 12000, 400);
        await sleep(900);
        const errs = flagged(formRoot() || document.body);
        if (!moved && errs.length) return leave("failed", "The form did not accept step " + step + ": " + errs.join(" | ").slice(0, 300), "validation");
        if (T.success.test(pageText()) && !T.success.test(beforeText)) break;
      }

      if (T.success.test(pageText()) && !T.success.test(beforeText)) {
        await markCompleted(p);
        await say("Application submitted", "Moving to the next job...", false);
        await sleep(1500);
        return nextJob();
      }
      if (missing.length) log("warn", "No answer for required: " + missing.join(" | "));
      if (captcha()) return leave("failed", SITE.id + " shows a captcha before Submit (not solved by the automation)", "captcha");
      const root = formRoot() || document.body;
      const submit = submitButton(root);
      if (!submit) return leave("failed", "No Submit button on the " + SITE.id + " form", "submit");
      await say("Submitting...", "");
      await spotlight(submit);
      const formBefore = formRoot();
      submit.click();
      {
        const s = await getState();
        if (s && s.links && s.links[s.currentIndex]) { s.links[s.currentIndex].status = "submit_clicked"; s.links[s.currentIndex].currentState = "submit_clicked"; await saveState(s); }
      }
      const outcome = await waitFor(() => {
        const now = pageText();
        if (T.success.test(now) && (!T.success.test(beforeText) || !formRoot())) return "ok";
        if (/thank|confirmation|success|submitted|applied|danke|merci/i.test(location.pathname + location.search) && !formRoot()) return "ok";
        if (T.verify.test(now) && !T.verify.test(beforeText)) return "verify";
        if (captcha()) return "captcha";
        const f = formRoot();
        if (f && flagged(f).length) return "errors";
        return null;
      }, 30000, 500);
      // Still "Submitting..." after 30 s: the send is slow, not failed. Wait
      // up to 20 s more for the button to change, then read the page again.
      let late = null;
      if (!outcome && submitBusy()) {
        log("info", "Submit button still busy after 30 s; waiting up to 20 s more");
        await say("Waiting for the application to finish submitting...", "");
        await waitFor(() => !submitBusy(), 20000, 500);
        await sleep(1500);
        const now = pageText();
        if ((T.success.test(now) && (!T.success.test(beforeText) || !formRoot())) || (/thank|confirmation|success|submitted|applied|danke|merci/i.test(location.pathname + location.search) && !formRoot())) late = "ok";
      }
      if (outcome === "ok" || late === "ok") {
        await markCompleted(p);
        log("info", "Applied");
        await say("Application submitted", "Moving to the next job...", false);
        await sleep(1500);
        return nextJob();
      }
      if (outcome === "verify") return leave("skipped", SITE.id + " holds the application until you click the link or code it emailed you", "verify");
      if (outcome === "captcha") return leave("failed", SITE.id + " showed a captcha after Submit (not solved by the automation)", "captcha");
      const f = formRoot();
      const errs = f ? flagged(f) : [];
      if (errs.length) return leave("failed", SITE.id + " did not accept the form: " + errs.join(" | ").slice(0, 300), "validation");
      if (missing.length) return leave("failed", "Required questions without an answer: " + missing.join(" | ").slice(0, 300), "answers");
      if (formBefore && !formBefore.isConnected && !f) {
        log("warn", "Form closed after Submit, no confirmation text");
        await clearJobTimeout();
        await say("Submitted (no confirmation shown)", "Moving to the next job...", false);
        await sleep(1500);
        return nextJob();
      }
      return leave("failed", "No confirmation after Submit", "confirm");
    } catch (e) {
      log("error", "Error: " + (e && e.message));
      try { await leave("failed", (e && e.message) || "Error on the application page", "error"); } catch (x) {}
    } finally {
      running = false;
    }
  }

  if (typeof document !== "undefined" && typeof location !== "undefined" && hasChrome) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(run, 700));
    else setTimeout(run, 700);
    // Single-page sites change the address without a page load: try again then.
    let last = location.href;
    setInterval(() => { if (location.href !== last) { last = location.href; setTimeout(run, 900); } }, 1000);
  }
  g.__lazyMultiAtsRun = run;
  const api = { SITES, siteFor, frameSite, role, labelText, collect, basics, phoneParts, pickIndex, fillOne, formRoot, opener, submitButton, nextButton, accountWall, flagged, T };
  g.__lazyMultiAtsApi = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
