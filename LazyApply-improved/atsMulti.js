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
    { id: "smartrecruiters", host: /^jobs\.smartrecruiters\.com$/i, open: ["a.js-oneclick", "a#st-apply", 'a[href*="/oneclick-ui/"]'], form: ["oc-oneclick-form", "sr-screening-questions-form", "form", "spl-form"], next: ['[data-test="footer-next"]'], submit: ['[data-test="footer-submit"]'], done: ["oc-success-page-content"] },
    { id: "jobvite", host: /^jobs\.jobvite\.com$/i, open: ['a.jv-button-apply[href$="/apply"]'], form: ['form[name="scopeData.applyForm"]', 'form[name="consentForm"]'], next: ['form[name="consentForm"] button[type="submit"]'] },
    { id: "talemetry", host: /^apply\.(app\.jobvite|talemetry)\.com$/i, open: [], form: ["form"] },
    { id: "join", host: /(^|\.)join\.com$/i, open: ['[data-testid="ApplyButton"]'], form: ["form"] },
    { id: "pinpoint", host: /(^|\.)pinpointhq\.com$/i, open: ['a.external-button[href$="/applications/new"]', 'a[href$="/applications/new"]'], form: ["form#application-form"] },
    { id: "personio", host: /(^|\.)jobs\.personio\.(de|com)$/i, open: ['a.action-form-toggle[href*="/apply"]', 'a.action-btn-wrapper[href*="/apply"]', 'a[href$="/apply"]'], form: ['form[class*="DynamicForm_formContainer"]', 'form:has(input[name="first_name"])'] },
    { id: "softgarden", host: /(^|\.)softgarden\.(io|de)$/i, open: ['a[href*="applyonline/click?jp="]', "a#applynow", "a.bewerben-btn", 'a[href*="softgarden"][href*="/application/"]'], form: ['form:has(button.btn-submit)', "form"] },
    { id: "recruitee", host: /(^|\.)recruitee\.com$|^careers\.hostaway\.com$|^jobs\.synera\.ai$/i, open: ['button[data-testid="header-tab-apply-button"]', 'button[data-cy="apply-button"]'], form: ["form#offer-application-form"] },
    { id: "breezy", host: /(^|\.)breezy\.hr$/i, open: ['a.button.apply[href$="/apply"]', 'a.button[href$="/apply"]'], form: ['form:has(input[name="cName"])', 'form:has(input[name="cEmail"])'] },
    { id: "bamboohr", host: /(^|\.)bamboohr\.com$/i, open: ['[data-bi-id="careers-site-apply-button"]'], form: ["form#job-application-form"] },
    { id: "hibob", host: /(^|\.)careers\.hibob\.com$/i, open: ["a.mat-mdc-tab-link.application", 'button.primary[type="button"]:not([id])'], form: ["form.form-root"], multiForm: true },
    { id: "jobylon", host: /^emp\.jobylon\.com$/i, open: ['a[href^="/applications/jobs/"]'], form: ["form:has(#id_first_name)"] },
    { id: "comeet", host: /(^|\.)comeet\.(co|com)$/i, open: ['button#showApplyForm[data-qa="applyButton"]'], form: ['form#applyForm:has(input[name="firstName"])', "form#applyForm"], frames: ["comeet.co"], toggle: true },
    { id: "zohorecruit", host: /(^|\.)zohorecruit\.(com|eu|in|ca|com\.au|com\.cn|jp)$/i, open: ["#detail-page-applybtn", ".cw-aply-job-action"], form: ["rec-form-component", "form"] },
    { id: "paylocity", host: /(^|\.)paylocity\.com$/i, open: ['a.apply-link-marker[href*="/Recruiting/Jobs/Apply/"]', 'a[href*="/Recruiting/Jobs/Apply/"]'], form: ["form"], next: ['[data-automation-id="btnNext"]'], submit: ["#btn-submit"] },
    { id: "oracle", host: /(^|\.)(oraclecloud\.(com|eu)|careers\.oracle\.com)$/i, open: ['button.apply-now-button:not([type="submit"])'], form: [".apply-flow", "form", ".candidate-self-service"], submit: ["button.apply-flow-pagination__submit-button"], next: ["button.apply-flow-pagination__button--primary"] },
    { id: "dayforce", host: /^jobs\.dayforcehcm\.com$/i, open: ['button[type="button"][test-id="apply-button"]', 'button[test-id="apply-without-account"]'], form: ["#jobPostingApplication", "form#personalInfo"], next: ['button[test-id="application-next-step"]'], update: ['button[test-id$="-update-button"]'], stop: ['[test-id="logged-out-content-register"]', '[test-id="logged-out-content-signin-button"]'] },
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
    { id: "manatal", host: /(^|\.)careers-page\.com$/i, open: ['a[href$="/apply"]'], form: ["form"] },
    { id: "teamdash", host: /(^|\.)teamdash\.com$/i, open: [], form: ["form"] },
    { id: "traffit", host: /(^|\.)traffit\.com$/i, open: [], form: ["form"] },
    { id: "heyrecruit", host: /(^|\.)heyrecruit\.de$/i, open: [], form: ["form"] },
    { id: "hrmanager", host: /^candidate\.hr-manager\.net$/i, open: [], form: ["form"] },
    { id: "isolved", host: /(^|\.)isolvedhire\.com$/i, open: [], form: ['form:has(input[type="file"])', 'form:has(input[name*="first" i])'], stop: [".identity-choice__option"] },
    { id: "careerplug", host: /(^|\.)careerplug\.com$/i, open: ['a[href*="/apps/new"]'], form: ['form[action*="/apps"]', 'form:has(input[type="file"])'] },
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
  // The frame that holds the form, on screen. Comeet's "share this job" frame comes from the same
  // address: it was taken for the form, and Apply was never pressed (29 Dec 2026).
  const formFrame = () => deepAll(document, "iframe").find((f) => {
    try { const u = new URL(f.src, location.href); return !!frameSite(u.hostname) && !/\/social(\/|$)/i.test(u.pathname) && visible(f); } catch (e) { return false; }
  }) || null;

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
  // "Required" as sites write it beside a question, in the languages they use.
  const REQ_WORD = "required|requis|obligatoire|p(?:å|a)krevd|obligatorisk|pflichtfeld|erforderlich|verplicht|obligatorio|obbligatorio|obrigat(?:ó|o)rio|kr(?:ä|a)vs|pakollinen|wymagane";
  const REQ_HEAD = new RegExp("^[*\\s]*\\(?(?:" + REQ_WORD + ")\\)?[.:*\\s]+(?=\\S)", "i");
  const REQ_TAIL = new RegExp("\\s*(?:\\*\\s*\\(?(?:" + REQ_WORD + ")\\)?|\\((?:" + REQ_WORD + ")\\))\\s*$", "i");
  const clean = (s) => norm(s).replace(/[\u200b\u200c\ufeff]/g, "").trim().replace(/^\*\s*/, "").replace(REQ_HEAD, "").replace(REQ_TAIL, "").replace(/\s*\*\s*$/, "").replace(/\s*:\s*$/, "");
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
  // The parent of an element, out through the web component it is drawn in.
  const above = (n) => n.assignedSlot || n.parentElement || (n.getRootNode && n.getRootNode().host) || null;
  // LazyApply's own panel. Its "Pause" was the only button of type "submit" on
  // an Oracle page still loading: pressed as Submit 13 times on 30 Dec 2026,
  // each time pausing the whole run.
  const ours = (el) => { for (let n = el; n; n = above(n)) if (n.id === "autoFillTemplate" || n.id === "lazyapply-ats-status") return true; return false; };
  // The component a drawn control belongs to (SmartRecruiters' spl-*).
  const splHost = (el, re) => { for (let n = el, i = 0; n && i < 14; i++, n = above(n)) if (re.test(n.tagName || "")) return n; return null; };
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
    const now = work.find((w) => w.current || w.currentlyWorking || w.currentlyWorkHere || /present|current/i.test(String(w.endDate || ""))) || work[0] || {};
    const first = norm(pi.firstName || pi.first_name);
    const last = norm(pi.lastName || pi.last_name);
    const ph = phoneParts(pi.phoneNumber || pi.phone || "", pi.country);
    return {
      first, last, full: norm(first + " " + last), email: norm(pi.email), phone: ph.intl, phoneNational: ph.national, phoneCode: ph.code ? "+" + ph.code : "",
      get city() { return norm(g.__lazyAnswers && g.__lazyAnswers.cityBox ? g.__lazyAnswers.cityBox(pi) : pi.city); }, state: norm(pi.state || pi.region || pi.county), country: norm(pi.country), zip: norm(pi.zipCode || pi.zipcode || pi.postalCode),
      address: norm(pi.address || pi.streetAddress || ""), location: [g.__lazyAnswers && g.__lazyAnswers.homeCity ? g.__lazyAnswers.homeCity(pi) : pi.city, pi.country].map(norm).filter(Boolean).join(", "),
      linkedin: norm(mi.linkedinUrl || pi.linkedin || pi.linkedinUrl), github: norm(mi.githubUrl || pi.github), website: norm(mi.portfolioUrl || mi.websiteUrl || mi.otherUrl || pi.website), twitter: norm(mi.twitterUrl || ""),
      jobStart: norm(now.startDate), jobEnd: /present|current/i.test(String(now.endDate || "")) || now.currentlyWorkHere || now.currentlyWorking || now.current ? "present" : norm(now.endDate), working: !!(now.companyName || now.company) && !!(/present|current/i.test(String(now.endDate || "")) || now.currentlyWorkHere || now.currentlyWorking || now.current),
      title: norm(now.jobTitle || now.title || pi.title || pi.headline), company: norm(now.companyName || now.company || ""),
      today: new Date().toISOString().slice(0, 10),
    };
  }

  // ------------------------------------------------------------ labels --
  function rootOf(el) { const r = el.getRootNode && el.getRootNode(); return r && r.querySelector ? r : document; }
  const byId = (el, id) => { const r = rootOf(el); return (r.getElementById ? r.getElementById(id) : r.querySelector("#" + CSS.escape(id))) || document.getElementById(id); };
  function labelText(el) {
    let t = rawLabel(el);
    // BambooHR: "Country –Select–" is the name of the list and what it shows.
    if (el.tagName === "BUTTON") { const s = clean(el.textContent); if (s && t.length > s.length && t.endsWith(s)) t = clean(t.slice(0, -s.length)); }
    // A label wrapped round a drawn list holds what is chosen in it too ("CountryUnited States").
    if (el.tagName === "INPUT" && /list|both/.test(el.getAttribute("aria-autocomplete") || "")) {
      for (let n = el.parentElement, i = 0; n && i < 4; i++, n = n.parentElement) {
        const v = n.querySelector('[class*="single-value" i], [class*="singleValue" i], [class*="placeholder" i]');
        const s = v && clean(v.textContent);
        if (s) { if (t.length > s.length && t.endsWith(s)) t = clean(t.slice(0, -s.length)); break; }
      }
    }
    return t;
  }
  function rawLabel(el) {
    const ids = norm(el.getAttribute("aria-labelledby")).split(" ").filter(Boolean);
    const viaIds = ids.map((id) => { const l = byId(el, id); return l ? clean(l.textContent) : ""; }).filter(Boolean).join(" ");
    if (viaIds) return viaIds;
    // Zoho: the row's own label; the salutation beside "First Name" is not that name.
    const zr = SITE && SITE.id === "zohorecruit" && el.closest(".crc-form-row");
    if (zr) {
      const own = el.closest("lyte-dropdown, lyte-autocomplete") && /^[A-Z][a-z]+$/.test(el.getAttribute("aria-controls") || "") ? el.getAttribute("aria-controls") : "";
      const t = own || clean(textBefore(zr.querySelector(".crc-form-field") || el, zr));
      if (t) return t;
    }
    if (el.id) {
      try {
        const l = rootOf(el).querySelector('label[for="' + CSS.escape(el.id) + '"]');
        if (l && clean(l.textContent)) return clean(l.textContent);
      } catch (e) {}
    }
    // Breezy: the heading right over the box, not the text-message notice before it.
    if (SITE && SITE.id === "breezy") {
      if (el.name === "salaryCurrency") return "Salary currency";
      const over = el.previousElementSibling;
      if (over && over.tagName === "H3" && clean(over.textContent)) return clean(over.textContent);
    }
    const wrap = el.closest("label");
    if (wrap && clean(wrap.textContent) && !(el.type === "radio" || el.type === "checkbox")) return clean(wrap.textContent);
    if (el.getAttribute("aria-label") && !(el.type === "radio" || el.type === "checkbox")) return clean(el.getAttribute("aria-label"));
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
    if (/^(radiogroup|group)$/.test(el.getAttribute("role") || "") || el.tagName === "FIELDSET") {
      const first = el.querySelector('input, [role="radio"]');
      const t = first && clean(textBefore(first, el));
      if (t) return t;
    }
    const said = clean(el.getAttribute("data-for") || "");
    if (/\s|^[A-Z][a-z]+$/.test(said)) return said;
    for (let n = el, i = 0; i < 9 && n && !(n.matches && n.matches("form")); i++) {
      n = n.parentElement || (n.getRootNode && n.getRootNode().host) || null;
      if (!n || n === document.body) break;
      const t = clean(textBefore(el, n));
      if (t && /[a-z\u00c0-\u024f]{2}/i.test(t)) return t.length > 900 ? t.slice(-900) : t;
    }
    if (el.type === "checkbox") {
      // "[ ] I agree to the terms": the words after a lone box.
      for (let n = el.parentElement, i = 0; i < 3 && n; i++, n = n.parentElement) {
        if (n.querySelectorAll("input:not([type=hidden]), select, textarea").length > 1) break;
        if (clean(n.textContent)) return clean(n.textContent).slice(0, 400);
      }
    }
    return clean(el.placeholder || el.getAttribute("title") || el.getAttribute("aria-label") || el.name || "");
  }
  // The words of a component's own label, for a choice drawn inside it.
  function hostLabel(el) {
    for (let n = el, i = 0; n && i < 4; i++) {
      n = n.getRootNode && n.getRootNode().host;
      if (!n) break;
      const t = clean(n.getAttribute("label") || n.getAttribute("aria-label") || "") || (/RADIO|CHECKBOX/.test(n.tagName) ? clean(n.textContent) : "");
      if (t) return t;
    }
    return "";
  }
  // The words shown in box just before a field, after any other field in it:
  // the question of a field that no label names. Choices are not questions.
  let drawn = new Map(); // a hidden real list <-> the drawn one over it
  function textBefore(el, box) {
    let out = [];
    const twin = drawn.get(el);
    const same = (f) => f === el || f === twin || (el.name && f.name === el.name);
    const w = document.createTreeWalker(box, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (n.nodeType === 3) return n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        if (n === el || n.contains(el)) return NodeFilter.FILTER_ACCEPT;
        if (/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT|OPTION|BUTTON|SVG)$/i.test(n.tagName) || /^(option|listbox|alert|tooltip)$/.test(n.getAttribute("role") || "") || n.hasAttribute("aria-live") || /tooltip|__placeholder|single-?value|Select-value/i.test(n.getAttribute("class") || "")) return NodeFilter.FILTER_REJECT;
        if (n.tagName === "LABEL" && n.querySelector("input[type=radio], input[type=checkbox]")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    while (w.nextNode()) {
      const n = w.currentNode;
      if (n === el) break;
      if (n.nodeType === 3) { if (!n.parentElement || n.parentElement.getClientRects().length) out.push(n.nodeValue); }
      else if (n.matches('input:not([type=hidden]), select, textarea, [role="combobox"]') && !same(n) && !n.contains(el)) out = [];
    }
    return norm(out.join(" "));
  }
  const YES_NO = /^(yes|no|n\/?a|not applicable)$/i;
  // The words over a set of choices, when no label or legend names them.
  function groupQuestion(group) {
    for (let n = group[0].parentElement, i = 0; n && i < 9 && !n.matches("form, body"); i++, n = n.parentElement) {
      if (!group.every((x) => n.contains(x))) continue;
      const t = textBefore(group[0], n);
      if (t && /[a-z\u00c0-\u024f]{2}/i.test(t) && !group.some((x) => low(optionText(x)) === low(t))) return t;
    }
    return "";
  }
  function optionText(input) {
    const l = (input.id && rootOf(input).querySelector('label[for="' + CSS.escape(input.id) + '"]')) || input.closest("label");
    if (l && clean(l.textContent)) return clean(l.textContent);
    if (input.getAttribute("aria-label") || input.getAttribute("label")) return clean(input.getAttribute("aria-label") || input.getAttribute("label"));
    const next = input.nextElementSibling;
    if (next && clean(next.textContent)) return clean(next.textContent);
    const host = hostLabel(input);
    if (host) return host;
    return clean(input.value || input.textContent || "");
  }
  function required(el) {
    if (el.required || el.getAttribute("aria-required") === "true") return true;
    const raw = labelRaw(el);
    if (/\*\s*$|^\s*\*|\(required\)|\brequired\b/i.test(raw) || REQ_HEAD.test(norm(raw)) || REQ_TAIL.test(norm(raw))) return true;
    const box = el.closest(".required, [class*='required' i], [data-required='true']");
    return !!box && !box.matches("form");
  }
  function labelRaw(el) {
    try {
      const l = (el.id && rootOf(el).querySelector('label[for="' + CSS.escape(el.id) + '"]')) || el.closest("label") || (el.closest("fieldset") || {}).querySelector?.("legend");
      if (l && norm(l.textContent)) return l.textContent;
      const zr = SITE && SITE.id === "zohorecruit" && el.closest(".crc-form-row");
      if (zr) return el.closest("lyte-dropdown") && /^Salutation$/.test(el.getAttribute("aria-controls") || "") ? "" : textBefore(zr.querySelector(".crc-form-field") || el, zr);
      for (let n = el.parentElement, i = 0; n && i < 6 && !n.matches("form"); i++, n = n.parentElement) { const t = textBefore(el, n); if (t) return t; }
      return "";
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
    [/^(legal )?first name|^given name|^forename|^vorname|^pr[eé]nom|^nombre\b|^preferred (first )?name|^nick ?name|^voornaam|^fornavn|^fornamn|^etunimi|^imie\b|^primeiro nome|^nome$/, "first"],
    [/^(legal )?last name|^family name|^surname|^nachname|^nom de famille|^apellido|^nom$|^achternaam|^etternavn|^efternavn|^efternamn|^sukunimi|^nazwisko|^sobrenome|^apelido|^cognome/, "last"],
    [/^(your )?(full |legal )?name$|^(full|legal) name|^name and surname|^vor- und nachname|^nom complet|^nombre completo|^nom et prenom|^prenom et nom|^volledige naam|^naam$|^fullt navn|^fulde navn|^navn$|^fullstandigt namn|^namn$|^nome completo|^nome e cognome|^imie i nazwisko|^vollstandiger name|^^(electronic |digital |e-?)?signature$/, "full"],
    [/^e-?mail( address)?$|^your e-?mail|^e-?mail\b|^adresse (e-?mail|(de )?courriel|electronique)|^(re-?enter|confirm\w*|verify|repeat|retype|repeter|repetir|wiederhol\w*|bestatig\w*)\b.{0,25}(e-?mail|courriel)|^e-?mail.{0,12}(wiederholen|bestatigen)|^correo|^e-?post\b|^courriel|^indirizzo e-?mail|^endereco de e-?mail|^adres e-?mail|^sahkoposti/, "email"],
    [/^(mobile |cell |tele)?phone( number)?$|^(mobile|cell)( number)?$|^telephone|^telefon|^t[eé]l[eé]phone|^tel[eé]fono|^phone\b|^mobil(e|nummer|telefon|telefoonnummer)?( number| phone)?\b|^telefoon|^handynummer|^numero de (tel|port)|^telemovel|^puhelin|^(numer|nr) (telefonu|komorkow)|^numero di (telefono|cellulare)|^contact (phone )?number/, "phone"],
    [/^(current )?(location|address|residence) ?\( ?(city|town) ?\)$|^(current )?(city|town)\b|^stadt$|^wohnort|^ville$|^ciudad$|^woonplaats|^stad$|^by$|^locality$|^suburb$|^citta|^cidade$|^miasto$|^ort$/, "city"],
    [/^(state|province|region|county)\b|^bundesland|^administrative area$/, "state"],
    [/^(zip|postal|post) ?code|^(zip|postal|eircode)$|^zip ?\/ ?post|^kod pocztowy|^postcode|^plz$|^postleitzahl|^code postal|^c[oó]digo postal/, "zip"],
    [/^(country|land|pays|pa[ií]s)( of residence)?$|^country of residence|^current country|^(current )?(location|address|residence) ?\( ?country ?\)$/, "country"],
    [/^(street )?address( line)?( 1)?$|^street|^stra(ss|ß)e|^adresse$|^direcci[oó]n$|^adres$|^adress$|^indirizzo$|^endereco$/, "address"],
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
    if (codePicker(el)) return "phoneCode";
    if (el.type === "email") return "email";
    if (el.type === "tel") return "phone";
    for (const [re, k] of NAME_RULES) if (k === "full" && label && label !== lastName && !/\b(name|nom|nombre|naam|navn|namn|nome|nimi|imie|signature)\b/.test(label)) continue; else if (k === "full" && /\b(company|employer|firm|organi[sz]ation|school|product|project|team)\b/.test(label)) continue; else if (re.test(lastName) || re.test(lastName.replace(/^candidate[ _-]?/, ""))) return k;
    if (/\?/.test(labelText(el)) && !/^(what is|what's) your (first|last|full)? ?(name|e-?mail|phone)/i.test(labelText(el))) return "";
    for (const [re, k] of LABEL_RULES) if (re.test(label)) return k;
    if (/linkedin/.test(name)) return "linkedin";
    return "";
  }
  // The country-code picker beside a phone box, whatever it is built from.
  function codePicker(el) {
    if (!(el.tagName === "SELECT" || el.tagName === "BUTTON" || el.getAttribute("role") === "combobox" || el.getAttribute("aria-haspopup") === "listbox")) return false;
    const about = [el.name, el.id, el.className, el.getAttribute("aria-label"), el.getAttribute("autocomplete")].filter((x) => typeof x === "string").join(" ");
    if (el.tagName === "BUTTON" && splHost(el, /^SPL-PHONE-FIELD$/)) return true;
    if (/l[äa]nder(vor)?(code|wahl)|code (du )?pays|indicatif|c[óo]digo (de|del|do) pa[íi]s|prefisso|landcode|landskod|kod kraju/i.test(about)) return true;
    if (/calling code|dial(ling)?[ _-]?code|(phone|tel|mobile).{0,14}(country|code)|country[ _-]?code/i.test(about) && !/postal|zip/i.test(about)) return true;
    if (el.tagName === "SELECT") { const o = [...el.options].slice(1, 12).map((x) => x.textContent); return o.length > 3 && o.filter((x) => /\+\s?\d{1,4}\b/.test(x)).length > o.length / 2; }
    return /^\(?\+\s?\d{1,4}\)?/.test(norm(el.textContent).replace(/^\W*(?=[+(])/, ""));
  }
  const CV = /\b(resume|r[eé]sum[eé]|cv|curriculum|lebenslauf|curr[ií]culo|levensloop|zyciorys|życiorys)\b|\bcv(file|upload|_|-)|resume(file|upload|_|-)/i;
  // A box for some other paper: the CV is never put there.
  const OTHER_DOC = /profilbild|\b(photo|picture|avatar|headshot|image|ssn|social security|passport|identification|identity|id card|licen[cs]e|certificat\w*|transcript|diploma|zeugnis\w*|portfolio|work samples?|additional|supplement\w*|suppl[eé]mentaires?|other (files?|documents?|attachments?)|weitere|anlagen?|visa|permit|references?|bild|foto)\b/i;
  const COVER = /\b(cover[ _-]?letter|covering letter|motivation|anschreiben|lettre de motivation|carta de presentaci[oó]n)\b/i;
  const CONSENT = /\b(consent|agree|acknowledge|confirm|accept|i have read|understood|privacy|personal data|data protection|processing|gdpr|terms|datenschutz\w*|einwillig\w*|zustimm\w*|einverstanden|akzeptier\w*|confidentialit[eé]|donn[eé]es personnelles|j'accepte|personvern\w*|samtykk\w*|personoplysninger|privatlivspolitik|integritetspolicy|personuppgifter|godk[aä]nner|privacybeleid|persoonsgegevens|akkoord|privacidad|datos personales|acepto|dati personali|informativa|acconsento|privacidade|dados pessoais|danych osobowych|przetwarzanie|zgod[aeęy]|tietosuoja\w*)(?![a-z])/i;
  const NO_CONSENT = /\b(marketing|news about|commercial (information|communication|offers?)|informacj\w* handlow\w*|other entities|third part(y|ies) for|newsletter|future (roles|opportunit|positions|vacanc|recruitment|application|job)\w*|other (roles|opportunit|positions|recruitment|vacanc|job (offers|openings))\w*|(inn|przysz|kolejn)\w*( l\w*)? (proces\w* )?rekrutac\w*|talent (pool|community|network)|sms|text message|whatsapp|promotional|keep me (informed|updated)|job alerts?|nouvelles offres|offres futures|futures opportunit[eé]s|fremtidige|framtida|zuk[uü]nftige\w*|k[uü]nftige\w*|talentpool|werbung|toekomstige|futuras (ofertas|vacantes|oportunidades|vagas)|future posizioni|przysz[lł]ych|subscribe|notify me|new opportunities|futures? opportunities|text message updates|sms updates)\b/i;

  // ---------------------------------------------------------- setting --
  function setNative(el, value, stay) {
    if (!/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) {
      if (el.isContentEditable) { el.focus(); el.textContent = value; el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: String(value) })); }
      return;
    }
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    try { el.focus({ preventScroll: true }); } catch (e) {}
    setter.call(el, "");
    setter.call(el, value);
    try { el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: String(value) })); } catch (e) { el.dispatchEvent(new Event("input", { bubbles: true, composed: true })); }
    if (stay) return; // a list that filters as you type closes when it is left
    el.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true, composed: true }));
    el.dispatchEvent(new FocusEvent("focusout", { bubbles: true, composed: true }));
  }
  function press(el) {
    for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
      const C = t.startsWith("pointer") && typeof PointerEvent !== "undefined" ? PointerEvent : MouseEvent;
      el.dispatchEvent(new C(t, { bubbles: true, cancelable: true, composed: true, button: 0, detail: 1, view: window, pointerType: "mouse", isPrimary: true, pointerId: 1 }));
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
      // Whole words only: "No" is not "Norway", "Not yet" or "None".
      const starts = (x, y) => y.length > 0 && x.startsWith(y) && !/[a-z0-9]/.test(x.charAt(y.length));
      // "Dublin, Leinster" before "Dublin 2, Leinster".
      if (i < 0 && !/\d/.test(A)) i = options.findIndex((o) => starts(low(o), A) && !/^\s*\d/.test(low(o).slice(A.length)));
      if (i < 0) i = options.findIndex((o) => starts(low(o), A));
      if (i < 0) i = options.findIndex((o) => low(o).length > 1 && starts(A, low(o)));
      if (i < 0 && A.length > 4) i = options.findIndex((o) => low(o).startsWith(A));
      if (i < 0 && A.length > 3) {
        const words = A.split(/\W+/).filter((w) => w.length > 2);
        if (words.length) i = options.findIndex((o) => { const O = " " + low(o).split(/[^a-z0-9+]+/).join(" ") + " "; return words.every((w) => O.includes(" " + w)); });
      }
      if (i < 0 && A.length > 3 && g.__lazyAnswers && g.__lazyAnswers.closest) {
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
    const sz = el.closest && el.closest(".selectize-control");
    if (sz) {
      let l = deepAll(sz, ".selectize-dropdown .option, .selectize-dropdown [data-selectable]").filter(visible);
      if (!l.length) l = deepAll(document, "body > .selectize-dropdown .option").filter(visible);
      return l.filter((o) => clean(o.textContent));
    }
    const spl = splHost(el, /^SPL-(AUTOCOMPLETE|SELECT|DROPDOWN|MULTI-?SELECT|PHONE-FIELD|COMBOBOX)$/);
    if (spl) {
      const l = [...new Set([...(spl.shadowRoot ? deepAll(spl.shadowRoot, "spl-select-option") : []), ...deepAll(spl, "spl-select-option")])];
      const shown = (o) => visible(o) || [...o.children].some(visible) || !!o.shadowRoot && [...o.shadowRoot.children].some(visible);
      return l.filter((o) => shown(o) && o.getAttribute("value") !== "goToManualLocationMode" && !o.hasAttribute("disabled") && optText(o));
    }
    const id = el.getAttribute("aria-controls") || el.getAttribute("aria-owns");
    const own = id && byId(el, id);
    const OPT = '[role="option"], [class*="__option"], .Select-option, lyte-drop-item, [role="listitem"][id*="select-row"], .cdk-overlay-pane [role="treeitem"], li[class*="option" i]';
    // The named box can be the closed list itself (Zoho): then what the page shows.
    const pool = own && deepAll(own, OPT).some(visible) ? [own] : [document];
    const opts = [];
    for (const root of pool) opts.push(...deepAll(root, OPT).filter(visible));
    // A list still closing belongs to the question before this one (Dayforce).
    const foreign = (o) => {
      const l = o.closest('[role="listbox"][id]');
      if (!id || !l || l === own || l.contains(el)) return false;
      const e = CSS.escape(l.id);
      return !!rootOf(l).querySelector('[aria-controls="' + e + '"], [aria-owns="' + e + '"]');
    };
    if (id && pool[0] === document) for (let i = opts.length - 1; i >= 0; i--) if (foreign(opts[i])) opts.splice(i, 1);
    return opts.filter((o) => clean(o.textContent) && !/Select-value-label/.test(o.className || "") && !opts.some((x) => x !== o && x.contains(o)) && !/^(no options|no results|loading)/i.test(clean(o.textContent)));
  }
  const optText = (o) => clean(o.textContent) || clean(o.getAttribute("label") || o.getAttribute("aria-label") || "");
  // A component's option answers to a press on what is drawn in it.
  const optTarget = (o) => (/^SPL-/.test(o.tagName) && (o.querySelector('[class*="autocomplete"], [class*="container-code"], spl-typography-body') || o.querySelector("div") || o.firstElementChild)) || o;
  async function comboOpen(el) {
    const key = (k, n) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, code: k, keyCode: n, which: n, bubbles: true, cancelable: true, composed: true }));
    const isOpen = () => el.getAttribute("aria-expanded") === "true";
    if (isOpen()) { const o = listFor(el); if (o.length) return o; }
    try { el.focus(); } catch (e) {}
    press(el);
    for (let i = 0; i < 14; i++) {
      await sleep(120);
      const o = listFor(el);
      // Lists that open on a key, not on a click (BambooHR), or that show nothing yet.
      if (o.length && (isOpen() || el.getAttribute("aria-expanded") == null || i > 2)) return o;
      if (i === 2 && !isOpen()) key("ArrowDown", 40);
      if (i === 6 && !isOpen() && el.tagName !== "INPUT") key("Enter", 13);
    }
    return [];
  }
  const comboClose = (el) => {
    try {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true, cancelable: true, composed: true }));
      // Zoho's lists do not hear Escape: pressed again, or the next list is read wrong.
      if (el.tagName !== "INPUT" && el.getAttribute("aria-expanded") === "true") press(el);
      el.blur();
    } catch (e) {}
  };
  async function comboChoose(el, answer) {
    let opts = await comboOpen(el);
    let i = pickIndex(opts.map(optText), answer);
    const spl = !!splHost(el, /^SPL-(AUTOCOMPLETE|SELECT|DROPDOWN|PHONE-FIELD)$/);
    if (i < 0 && el.tagName === "INPUT" && answer) {
      // Type to filter (lists that only load what is typed).
      setNative(el, String(Array.isArray(answer) ? answer[0] : answer).slice(0, 40), true);
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true, composed: true }));
      // Selectize searches when the key goes up, and loads cities from its server.
      const sz = el.closest(".selectize-input");
      if (sz) el.dispatchEvent(new KeyboardEvent("keyup", { key: "a", bubbles: true, composed: true }));
      for (let t = 0; t < (sz || spl ? 30 : 15) && i < 0; t++) {
        await sleep(200);
        opts = listFor(el);
        i = pickIndex(opts.map(optText), answer);
      }
    }
    if (i < 0) { comboClose(el); return false; }
    opts[i].scrollIntoView({ block: "nearest" });
    if (spl) {
      const at = optTarget(opts[i]), typed = norm(el.value), sel = () => opts[i].hasAttribute("selected") || opts[i].getAttribute("aria-selected") === "true";
      log("info", "List: chose \"" + optText(opts[i]).slice(0, 80) + "\"");
      try { at.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, composed: true })); } catch (e) {}
      press(at);
      await sleep(500);
      if (opts[i].isConnected && visible(opts[i]) && !sel() && norm(el.value) === typed && at !== opts[i]) { press(opts[i]); await sleep(400); }
      return true;
    }
    press(opts[i]);
    await sleep(150);
    return true;
  }

  // ----------------------------------------------------------- collect --
  // The visible questions of the form (one step of it), in the shape
  // LazyApply's AI expects, with what to fill kept alongside.
  // SmartRecruiters draws its Yes / No choices as <spl-radio> inside
  // <spl-radio-group>, with nothing a page normally has for them: they were not
  // seen at all, Submit was refused without a word, and 21 forms were lost
  // (30 Dec 2026).
  const splWords = (x) => clean(x.getAttribute("label") || (x.shadowRoot && (x.shadowRoot.querySelector('[class*="label-wrapper"]') || x.shadowRoot.querySelector("label") || {}).textContent) || x.textContent || x.getAttribute("aria-label") || "");
  function splQuestion(grp, first) {
    const slot = grp.querySelector(':scope > [slot*="label"]');
    const own = [slot && slot.textContent, grp.getAttribute("label"), grp.shadowRoot && (grp.shadowRoot.querySelector('legend, [class*="label"]') || {}).textContent, grp.getAttribute("aria-label")].map((x) => norm(x)).find((x) => /[a-z\u00c0-\u024f]{2}/i.test(x));
    if (own) return own;
    for (let n = grp, i = 0; n && i < 5; i++) {
      n = above(n);
      const t = n && n.contains && n.contains(first) ? norm(textBefore(first, n)) : "";
      if (t && /[a-z\u00c0-\u024f]{2}/i.test(t)) return t;
    }
    return "";
  }
  function splRadios(root) {
    const out = [];
    for (const grp of deepAll(root, "spl-radio-group")) {
      const els = deepAll(grp, "spl-radio").filter((x) => !x.hasAttribute("disabled"));
      if (els.length < 2 || !els.some(visible)) continue;
      const raw = splQuestion(grp, els[0]);
      const must = grp.hasAttribute("required") && grp.getAttribute("required") !== "false" || grp.getAttribute("aria-required") === "true" || /\*\s*$/.test(raw) || !!(grp.shadowRoot && [...grp.shadowRoot.querySelectorAll('[aria-hidden="true"]')].some((x) => norm(x.textContent) === "*"));
      out.push({ grp, els, question: clean(raw), options: els.map(splWords), required: must });
    }
    return out;
  }
  function collect(root, b) {
    const qs = [];
    const done = new Set();
    let id = 0;
    for (const r of splRadios(root)) {
      for (const x of [r.grp, ...r.els]) { done.add(x); deepAll(x.shadowRoot || x, "input, [role=radio], [role=radiogroup]").forEach((y) => done.add(y)); }
      qs.push({ id: id++, type: "radio", question: r.question, options: r.options, els: r.els, required: r.required, single: false });
    }
    const els = deepAll(root, 'input, textarea, select, [role="combobox"], [role="radiogroup"], [role="listbox"]:not([id*="option" i]), button[aria-haspopup="listbox"]');
    // A real list hidden behind a drawn one (Pinpoint, softgarden): one question, not two.
    drawn = new Map();
    for (const s of els) if (s.tagName === "SELECT" && !visible(s)) {
      for (let n = s.parentElement, i = 0; n && i < 3; i++, n = n.parentElement) {
        if (n.querySelectorAll("select").length > 1) break;
        // Selectize.js (Traffit's country and city): a plain text box stands for the list.
        const c = [...n.querySelectorAll('[role="combobox"], button[aria-haspopup="listbox"], .selectize-input input')].find((x) => x !== s);
        if (c) { drawn.set(s, c); drawn.set(c, s); done.add(c); break; }
      }
    }
    // Dropzone (HiringThing): the file boxes hang at the end of the page, in the
    // order of the drop areas they belong to.
    if (!els.some((x) => x.type === "file")) {
      const areas = deepAll(document, ".dropzone.dz-clickable"), boxes = deepAll(document, "input.dz-hidden-input");
      if (areas.length && areas.length === boxes.length) areas.forEach((a, i) => {
        if (!root.contains(a)) return;
        const question = labelText(a);
        const cover = COVER.test(question) && !CV.test(question);
        qs.push({ id: id++, type: "file", cover, cv: CV.test(question) && !cover, other: !CV.test(question) && !cover && (OTHER_DOC.test(question) || boxes[i].multiple), question, els: [boxes[i]], required: false });
      });
    }
    for (const el of els) {
      if (done.has(el) || el.disabled || el.readOnly && el.getAttribute("role") !== "combobox") continue;
      const type = (el.type || "").toLowerCase();
      // "Mark all" ticks every consent under it, the recruiter's newsletter included (Traffit,
      // 29 Dec 2026): each consent is judged by itself.
      if (type === "checkbox" && (/^(mark|select|check|tick|un ?mark|agree to)_?all/i.test(el.id || "") || /^(mark|select|check|tick|zaznacz) (all|wszystk\w*)\b|^alle (ausw|markier)|^tout (cocher|s[eé]lectionner)/i.test(optionText(el)))) { done.add(el); continue; }
      // Zoho: a box you type in has a list part of its own; the box is the question.
      if (el.tagName !== "INPUT" && el.closest("lyte-autocomplete") && el.closest("lyte-autocomplete").querySelector("input")) { done.add(el); continue; }
      const isList = el.getAttribute("role") === "combobox" || el.getAttribute("aria-haspopup") === "listbox" || type === "text" && el.getAttribute("aria-autocomplete") === "list" && !!el.closest('[class*="select" i]');
      // Dayforce draws each of its lists on a box of type "search".
      if (!(isList && (el.tagName === "BUTTON" || type === "search")) && ["hidden", "submit", "button", "reset", "image", "search", "password"].includes(type)) continue;
      // The open part of a list, not a question of its own.
      if (el.getAttribute("role") === "listbox" && !isList) continue;
      if (ours(el)) continue;
      // The search box inside an open list ("Search by country/region or code") is not a question.
      if (/dropdown-search/i.test(el.className || "") || splHost(el, /^SPL-PHONE-FIELD$/) && el.tagName === "INPUT" && type !== "tel" && /search|suche|cherch|buscar|cerca|zoek|szukaj/i.test(labelText(el))) { done.add(el); continue; }
      // Oracle draws every long answer twice; the copy without a name rewrites the
      // real one ("60000 EUR" became a paragraph about you, 30 Dec 2026).
      if (el.tagName === "TEXTAREA" && !el.id && !el.name && !el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby")) {
        let twin = false;
        for (let n = el.parentElement, i = 0; n && i < 4 && !twin; i++, n = n.parentElement) { const l = n.querySelectorAll("textarea"); if (l.length > 2) break; twin = l.length === 2 && [...l].some((x) => x !== el && (x.id || x.name)); }
        if (twin) { done.add(el); continue; }
      }
      // Honeypots ("leave this empty", off-screen, name website with "for robots").
      if (/robot|honeypot|leave (this )?(field )?(blank|empty)/i.test(labelText(el) + " " + (el.className || "")) || el.getAttribute("tabindex") === "-1" && !visible(el) && type !== "file" && el.tagName !== "SELECT") continue;
      // Breezy's hidden spam traps: an answer there marks the application as spam.
      if (/^hp_/i.test(el.name || "") || el.closest(".apply-field-extra")) continue;
      // Breezy's work history / education rows are filled from the profile (breezyExtras), never by the AI.
      if (SITE && SITE.id === "breezy" && el.closest('li[ng-repeat*="work_history"], li[ng-repeat*="education"]')) continue;
      if (type === "file") {
        done.add(el);
        if (/forceResume/.test(el.id)) continue; // Paylocity's second copy of its resume box
        const what = labelText(el) + " " + (el.name || "") + " " + (el.id || "") + " " + (el.accept || "");
        if (/image\/|\.(png|jpe?g)/i.test(el.accept || "") && !/pdf|doc/i.test(el.accept || "")) { if (!required(el)) continue; }
        // "Import your profile from resume" reads the file and draws the whole form anew,
        // losing what was filled: the CV goes to the upload box only.
        const reads = SITE && SITE.id === "oracle" && /\b(import\w*|importier\w*)\b/i.test(labelText(el));
        if (reads) continue;
        const isCv = CV.test(what), cover = COVER.test(what) && !isCv;
        qs.push({ id: id++, type: "file", cover, cv: isCv && !(OTHER_DOC.test(labelText(el)) && !CV.test(labelText(el))), other: !cover && !isCv && OTHER_DOC.test(what), question: labelText(el), els: [el], required: required(el) });
        continue;
      }
      if (type === "radio" || type === "checkbox" || el.getAttribute("role") === "radiogroup") {
        let group;
        if (el.getAttribute("role") === "radiogroup") group = [...el.querySelectorAll('[role="radio"], input[type="radio"]')];
        // Rails forms put a hidden "0" of the same name before each box (Teamtailor, Pinpoint).
        else group = el.name ? deepAll(root, 'input[name="' + CSS.escape(el.name) + '"]').filter((x) => x.type === type) : [el];
        if (group.length === 1 && type === "checkbox") {
          const box = el.closest('fieldset, [role="group"]');
          const mates = box ? [...box.querySelectorAll('input[type="checkbox"]')].filter((c) => !done.has(c) && !c.disabled) : [];
          // Two different consents in one box stay two questions.
          if (mates.length > 1 && mates.length <= 15 && !mates.some((m) => CONSENT.test(optionText(m)) || NO_CONSENT.test(optionText(m)))) group = mates;
        }
        // JazzHR names every choice of one question apart ("...-2946445-1", "-2"),
        // and other forms draw Yes and No as two boxes: one question, not two.
        if (group.length === 1 && type === "checkbox") {
          const own = /^(resumator-checkbox-\d+)-\d+$/.exec(el.name || "");
          if (own) group = deepAll(root, 'input[name^="' + CSS.escape(own[1]) + '-"]').filter((x) => x.type === "checkbox");
          else if (YES_NO.test(optionText(el))) for (let n = el.parentElement, i = 0; n && i < 4 && n !== root; i++, n = n.parentElement) {
            const mates = [...n.querySelectorAll('input[type="checkbox"]')];
            if (mates.length < 2) continue;
            if (mates.length <= 3 && mates.every((m) => YES_NO.test(optionText(m)))) group = mates;
            break;
          }
        }
        group.forEach((x) => done.add(x));
        if (!group.some((x) => visible(x) || visible(x.closest("label") || x.parentElement))) continue;
        const options = group.map(optionText);
        let question = labelText(group[0].closest('[role="radiogroup"]') || el);
        const single = group.length === 1;
        if (single && (!question || question === el.name)) question = options[0] || question;
        if (!single && options[0]) { const at = question.indexOf(options[0]); if (at > 8) question = clean(question.slice(0, at)); }
        // The words of a choice are not the question (softgarden, JazzHR).
        let star = false;
        if (!single && (!question || question === el.name || options.some((o) => low(o) === low(question)))) {
          const raw = groupQuestion(group);
          if (raw) { question = clean(raw).slice(-900); star = /\*\s*$|\(required\)\s*$/i.test(raw); }
        }
        const pair = !single && options.every((o) => YES_NO.test(o));
        qs.push({ id: id++, type: type === "checkbox" && !pair ? "checkbox" : "radio", question, options: single ? ["Yes", "No"] : options, els: group, required: star || group.some(required) || !!el.closest('[aria-required="true"]'), single });
        continue;
      }
      // react-select's own input is see-through: its box is what shows.
      // (Dayforce's are too, and carry "select" in their own class: the box around them.)
      const shown = visible(el) || isList && visible(el.closest('[class*="control" i], [class*="select" i]') || el.parentElement) || isList && el.tagName === "INPUT" && !!el.parentElement && visible(el.parentElement.closest('[class*="select" i]')) || type === "range" && visible(el.parentElement);
      if (!shown && el.tagName !== "SELECT") continue;
      if (el.tagName === "SELECT" && !visible(el) && !visible(el.parentElement)) continue;
      done.add(el);
      const face = drawn.get(el);
      if (el.tagName === "SELECT" && !visible(el) && face && !visible(face) && !visible(face.closest('[class*="control" i], [class*="select" i]') || face.parentElement)) continue;
      let r = role(el);
      // Job title or employer as a list of choices is a question, not a box to type in.
      if ((r === "title" || r === "company") && (isList || el.tagName === "SELECT")) r = "";
      // "Start Date" / "End Date" / "Position" of the job last held, on a form that asks for work history.
      if (!r && !isList && type !== "date") {
        const l = low(labelText(el));
        if (/^(start date|end date|position)$/.test(l) && deepAll(root, 'input[type="checkbox"]').some((c) => /^(i )?(am )?currently (work|employ)/i.test(optionText(c)))) r = l === "position" ? "title" : l === "start date" ? "jobStart" : "jobEnd";
      }
      if (r && b[r] !== undefined && b[r] !== "") {
        qs.push({ id: id++, type: "basic", key: r, question: labelText(el), els: [el], required: required(el), select: el.tagName === "SELECT", combo: isList, face });
        continue;
      }
      if (el.tagName === "SELECT") {
        const options = [...el.options].map((o) => clean(o.textContent)).filter((t, i) => t && !(i === 0 && PLACEHOLDER.test(t)));
        qs.push({ id: id++, type: "select", question: labelText(el), options, els: [el], required: required(el), face, few: !!face && el.options.length < 3 });
        continue;
      }
      if (isList) {
        qs.push({ id: id++, type: "select", combo: true, question: labelText(el), options: [], els: [el], required: required(el) });
        continue;
      }
      qs.push({ id: id++, type: el.tagName === "TEXTAREA" ? "textarea" : type === "number" || type === "range" ? "number" : type === "date" ? "date" : "text", question: labelText(el), options: [], placeholder: el.placeholder || "", els: [el], required: required(el) });
    }
    // "Name" beside a "Surname" box is the first name (Traffit).
    if (b.first && qs.some((q) => q.key === "last")) for (const q of qs) if (q.key === "full" && !qs.some((x) => x.key === "first") && /^(name|nome|nombre|imie|naam)$/.test(low(q.question))) q.key = "first";
    // One plain "Attach a file" box and no box that says CV: that is the CV's.
    // The country first: lists of states and dialling codes follow from it.
    const ci = qs.findIndex((q) => q.key === "country"), si = qs.findIndex((q) => q.key === "state");
    if (si >= 0 && ci > si) qs.splice(si, 0, qs.splice(ci, 1)[0]);
    const files = qs.filter((q) => q.type === "file");
    // SmartRecruiters: the first box reads the CV into the form, the second sends it.
    if (SITE && SITE.id === "smartrecruiters") for (const q of files) if (!q.cover && !q.other && !/image\//i.test(q.els[0].accept || "")) q.cv = true;
    if (files.length && !files.some((q) => q.cv)) { const f = files.find((q) => !q.cover && !q.other); if (f) f.cv = true; }
    return qs;
  }

  // The words just over a part of a date ("Date of Birth" over Month, Day, Year).
  function aroundText(el) {
    let out = "";
    for (let n = above(el), i = 0; n && i < 7; i++, n = above(n)) { const t = norm(n.textContent); if (t.length > 160) break; out = t; }
    return out;
  }
  // Your country in the language of the page ("Irland", "Irlande"), beside its English name.
  let landNames = null;
  function countryNames(c) {
    if (!c) return [c];
    try {
      if (!landNames) { landNames = new Map(); const en = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" }); for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const k = String.fromCharCode(a, b); let n; try { n = en.of(k); } catch (e) {} if (n && !landNames.has(n.toLowerCase())) landNames.set(n.toLowerCase(), k); } }
      const code = landNames.get(c.toLowerCase()), lang = document.documentElement.lang || navigator.language || "en";
      const own = code && new Intl.DisplayNames([lang], { type: "region" }).of(code);
      return own && own.toLowerCase() !== c.toLowerCase() ? [c, own] : [c];
    } catch (e) { return [c]; }
  }

  // -------------------------------------------------------------- AI --
  async function aiAnswers(p, qs) {
    const b = basics(p);
    for (const q of qs) {
      if (q.type === "checkbox" && q.single && b.company && /^(i )?(am )?currently (work|employ)/i.test(q.question)) q.answer = b.working ? "Yes" : "No";
    }
    const ask = qs.filter((q) => q.type !== "basic" && q.type !== "file" && q.answer === undefined);
    if (!ask.length) return;
    for (const q of ask)
      if (q.combo && !q.options.length || q.few) {
        const at = q.few ? q.face : q.els[0];
        const opts = await comboOpen(at);
        q.options = opts.map(optText).slice(0, 200);
        comboClose(at);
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
    for (const q of ask) {
      const near = q.question + " " + (/^(month|day|year|monat|tag|jahr|mois|jour|ann[ée]e|mm|dd|yyyy)?$/i.test(norm(q.question)) ? aroundText(q.els[0]) : "");
      // A date of birth is never made up ("1 January 2026", 30 Dec 2026): from your Standard answers or left empty.
      if (/\b(date of birth|birth ?date|birthday|geburtsdatum|date de naissance|fecha de nacimiento)/i.test(near)) {
        const d = g.__lazyAnswers && g.__lazyAnswers.dobDate && g.__lazyAnswers.dobDate();
        const at = d && !isNaN(d) ? { y: d.getFullYear(), m: d.getMonth(), d: d.getDate() } : null;
        const last = low(q.question).split(" ").pop();
        if (!at) q.answer = null;
        else if (/^(year|jahr|annee)$/.test(last)) q.answer = String(at.y);
        else if (/^(day|tag|jour)$/.test(last)) q.answer = String(at.d);
        else if (/^(month|monat|mois)$/.test(last)) q.answer = ["January February March April May June July August September October November December".split(" ")[at.m], String(at.m + 1), String(at.m + 1).padStart(2, "0")];
      }
      // Race and ethnicity: declined, or left empty when the form has no such choice.
      if (/\b(race|races|racial|ethnicit(y|ies)|ethnic (origin|group|background)|hispanic|latin[oax])\b/i.test(q.question) && (q.options || []).length > 1) {
        const no = q.options.find((o) => /\b(prefer not|rather not|decline|do(n't| not) wish|not to (say|answer|disclose|specify)|choose not|undisclosed)\b/i.test(o) && !/\bveteran\b/i.test(o));
        q.answer = no || null;
      }
    }
    // SmartRecruiters refuses a text that holds a semicolon.
    if (SITE && SITE.id === "smartrecruiters") for (const q of ask) if (/^text/.test(q.type) && typeof q.answer === "string") q.answer = q.answer.replace(/\s*;\s*/g, ", ");
    // A second address line the form insists on (Dayforce), for an address of one line.
    for (const q of ask) if (q.type === "text" && q.required && (q.answer == null || q.answer === "") && /^address (line )?(2|two)$/i.test(q.question)) q.answer = "N/A";
    // Dayforce wants a line of detail beside "How did you hear about this job?".
    if (SITE && SITE.id === "dayforce") for (const q of ask) if (/^text/.test(q.type) && q.required && !q.answer && /^additional details$/i.test(q.question)) q.answer = "Online job board";
    // Text messages are never agreed to for the user, when there is a "No" to choose.
    for (const q of ask) {
      if ((q.type === "radio" || q.type === "select") && /\b(sms|text messages?|text you|texts)\b/i.test(q.question) && /\b(consent|permission|agree|opt|may we|can we|receive)\b/i.test(q.question)) { const no = (q.options || []).find((o) => /^no\b/i.test(o)); if (no) q.answer = no; }
    }
  }

  // -------------------------------------------------------------- fill --
  // Cut at a sentence, else at a word.
  function shorten(v, max) {
    const cut = v.slice(0, max), at = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "));
    return at > max * 0.5 ? cut.slice(0, at + 1).replace(/;$/, ".") : cut.replace(/\s+\S*$/, "").replace(/[,;:\s]+$/, "");
  }
  // JOB GENIE'S TAILORED CV STAYS (31 Dec 2026, 26 SmartRecruiters jobs). The
  // site empties its upload box once a file is in, which read as "no CV yet":
  // the general CV went in after the tailored one (AECOM, Tieto), into the box
  // for other documents. A file put in by another extension is noted here.
  let putting = false, theirs = "", mine = 0;
  const tailor = () => g.__lazyTailor;
  if (typeof document !== "undefined") document.addEventListener("change", (e) => {
    if (putting) return;
    const el = (e.composedPath && e.composedPath()[0]) || e.target;
    const f = el && el.type === "file" && el.files && el.files[0];
    if (f && !COVER.test(f.name.replace(/[_-]/g, " ")) && !/^image\//.test(f.type || "")) theirs = f.name;
  }, true);
  /** Waits while Job Genie makes or attaches this job's CV and letter. */
  async function tailored() {
    const T = tailor();
    try { if (T && T.pending()) { await T.wait(); await sleep(500); return true; } } catch (e) {}
    return false;
  }
  async function uploadFile(input, p) {
    if (!p.fileUrl) return false;
    // The form itself says the CV is missing: then it goes in again, whoever's it was.
    const asked = /resume|r[eé]sum[eé]|\bcv\b|lebenslauf|curriculum/i.test(flagged(formRoot() || document.body).join(" "));
    if (theirs && !asked) { log("info", "The CV already on this form stays: " + theirs); return true; }
    // SmartRecruiters has two boxes for the CV, filled once each.
    if (mine >= 2 && SITE && SITE.id === "smartrecruiters" && !asked) return true;
    const res = await send({ method: "getFile", fileURL: p.fileUrl, name: p.fileName || "resume.pdf" });
    if (!res || !res.arrayBuffer) throw new Error("Could not download the resume file");
    const file = new File([new Uint8Array(res.arrayBuffer).buffer], res.fileName || p.fileName || "resume.pdf", { type: res.type || "application/pdf" });
    // Attached while this one was being fetched.
    if (theirs && !asked) return true;
    const dt = new DataTransfer();
    dt.items.add(file);
    putting = true;
    try {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "files").set.call(input, dt.files);
      input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    } finally { putting = false; }
    mine++;
    log("info", "Resume attached: " + file.name);
    return true;
  }
  const files = (root) => deepAll(root || document, 'input[type="file"]').some((x) => !ours(x));
  const isChecked = (x) => x.checked === true || x.getAttribute("aria-checked") === "true" || x.tagName === "SPL-RADIO" && !!(x.shadowRoot && x.shadowRoot.querySelector("input:checked, [aria-checked='true']"));
  async function tick(x, on) {
    if (isChecked(x) === on) return true;
    if (x.tagName === "SPL-RADIO") {
      const r = x.shadowRoot;
      for (const t of [r && r.querySelector('[class*="label-wrapper"]'), r && r.querySelector("input"), r && r.querySelector("label"), x].filter(Boolean)) {
        try { if (t.focus) t.focus(); } catch (e) {}
        t.click();
        await sleep(150);
        if (isChecked(x) === on) return true;
      }
      return false;
    }
    const lab = x.closest("label") || (x.id && rootOf(x).querySelector('label[for="' + CSS.escape(x.id) + '"]'));
    x.click();
    await sleep(60);
    if (isChecked(x) !== on && lab) { lab.click(); await sleep(60); }
    if (isChecked(x) !== on) press(x);
    return isChecked(x) === on;
  }
  // answerFix.js writes dates as month/day/year; a date box takes only year-month-day.
  function isoDate(s) {
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(norm(s));
    // "30 January 2027" (Recruitee, 30 Dec 2026: left empty twice).
    if (!m) { const w = asDate(s, "yyyy-mm-dd"); return /^\d{4}-\d\d-\d\d$/.test(w) ? w : ""; }
    const dayFirst = Number(m[1]) > 12 || /\./.test(s), mo = dayFirst ? m[2] : m[1], d = dayFirst ? m[1] : m[2];
    return Number(mo) > 12 ? "" : m[3] + "-" + mo.padStart(2, "0") + "-" + d.padStart(2, "0");
  }
  // A date written the way the box shows it ("MM/DD/YYYY", "TT.MM.JJJJ", "MM/YYYY").
  function asDate(s, shape) {
    const S = low(shape || "").replace(/t/g, "d").replace(/[ja]/g, "y").replace(/\s+/g, "");
    if (!/^(mm|dd|yyyy)([\/.-](mm|dd|yyyy)){1,2}$/.test(S)) return s;
    const t = norm(s);
    const MON = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
    let y, m, d, x;
    if ((x = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?/.exec(t))) [y, m, d] = [x[1], x[2], x[3]];
    else if (/^\d{1,2}[\/.]\d{1,2}[\/.]\d{4}$/.test(t)) [y, m, d] = isoDate(t).split("-");
    else if ((x = /^(\d{1,2})[\/.](\d{4})$/.exec(t))) [y, m] = [x[2], x[1]];
    else if ((x = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3})[a-z]*,? (\d{4})$/i.exec(t))) [y, m, d] = [x[3], MON.indexOf(low(x[2])) + 1, x[1]];
    else if ((x = /^([a-z]{3})[a-z]*(?: (\d{1,2}),?)? (\d{4})$/i.exec(t))) [y, m, d] = [x[3], MON.indexOf(low(x[1])) + 1, x[2]];
    if (!y || !Number(m) || /dd/.test(S) && !d) return s;
    return S.replace("yyyy", y).replace("mm", String(m).padStart(2, "0")).replace("dd", String(d || "").padStart(2, "0"));
  }
  // Already filled? A phone box that starts with "+1" or "+353" is still empty.
  const hasValue = (q) => { const s = norm(q.els[0].value); return !!s && !(/^phone/.test(q.key || "") && q.key !== "phoneCode" && s.replace(/\D/g, "").length < 6); };
  // A phone box with a country of its own can keep only part of the number
  // (HiringThing kept "+353"): read back, and the other way of writing it tried.
  async function putPhone(q, el, b, national) {
    const digits = (s) => String(s || "").replace(/\D/g, "");
    const want = digits(b.phoneNational || b.phone).replace(/^0+/, "");
    const ways = national !== !!q.again ? [b.phoneNational, b.phone] : [b.phone, b.phoneNational];
    for (const w of ways.filter(Boolean)) {
      setNative(el, w);
      await sleep(250);
      if (!want || digits(el.value).endsWith(want.slice(-6))) return true;
    }
    // Typed a digit at a time, the way such a box expects it.
    setNative(el, "", true);
    for (const c of b.phone) { setNative(el, el.value + c, true); await sleep(25); }
    el.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    if (digits(el.value).endsWith(want.slice(-6))) return true;
    return digits(el.value).length > 6;
  }
  // Paylocity's date boxes become real date fields once they are clicked.
  async function putDate(el, v, shape) {
    const text = asDate(v, el.placeholder || shape);
    try { el.focus(); } catch (e) {}
    await sleep(150);
    const iso = asDate(v, "yyyy-mm-dd"), ym = asDate(v, "yyyy-mm");
    if (el.type === "date") { if (!/^\d{4}-\d\d-\d\d$/.test(iso)) return false; setNative(el, iso); }
    else if (el.type === "month") { if (!/^\d{4}-\d\d$/.test(ym)) return false; setNative(el, ym); }
    else setNative(el, text);
    return !!norm(el.value);
  }
  // The user's own dialling code already shown beside the phone box.
  function phoneCodeShown(el, b) {
    if (!b.phoneCode) return false;
    for (let n = el.parentElement, i = 0; n && i < 5; i++, n = n.parentElement) {
      const p = [...n.querySelectorAll('button, [role="combobox"], [class*="flag" i], [class*="dial" i]')].find((x) => x !== el && /\+\d/.test(x.textContent));
      if (p) return norm(p.textContent).includes(b.phoneCode) && !new RegExp("\\" + b.phoneCode + "\\d").test(p.textContent);
      if (n.querySelectorAll("input:not([type=hidden])").length > 2) break;
    }
    return false;
  }
  // A drawn list over a hidden real one must show the choice too.
  async function faceShows(q, text) {
    if (!q.face) return true;
    await sleep(150);
    const box = q.face.closest('[class*="control" i], [class*="select" i]') || q.face.parentElement || q.face;
    if (low(box.textContent).includes(low(text)) || !visible(box)) return true;
    await comboChoose(q.face, text);
    return true;
  }
  async function fillOne(q, b, p) {
    const el = q.els[0];
    await spotlight(el);
    if (q.type === "file") {
      // A cover letter the form insists on: Job Genie's, else one written here (letterFile.js).
      if (q.cover && q.required && !(el.files && el.files.length) && g.__lazyLetter) return g.__lazyLetter.fill(el);
      if (!q.cv || el.files && el.files.length) return !!(el.files && el.files.length) || !q.required;
      return uploadFile(el, p);
    }
    if (el.id === "addSkills") {
      // Zoho's skills box: each skill typed, then Enter.
      const list = [].concat((p.resume_data || {}).skills || []).map((s) => norm(s && typeof s === "object" ? s.name || s.skill || s.label : s)).filter((s) => s && s.length < 40).slice(0, 10);
      for (const s of list) {
        setNative(el, s, true);
        el.dispatchEvent(new KeyboardEvent("keyup", { key: "a", bubbles: true, composed: true }));
        await sleep(450);
        for (const t of ["keydown", "keypress", "keyup"]) el.dispatchEvent(new KeyboardEvent(t, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true }));
        await sleep(200);
      }
      return list.length > 0;
    }
    if (q.type === "basic") {
      const v = b[q.key];
      // "County Dublin" is "Dublin" or "Co. Dublin" in other lists; a list of another country has its own way out.
      if (q.key === "jobStart" || q.key === "jobEnd") {
        if (v === "present") return true; // "Currently working here" says it
        return putDate(el, v, "mm/yyyy");
      }
      const bare = q.key === "state" ? v.replace(/^(county|co\.?|state of|province of)\s+/i, "") : v;
      const names = q.key === "state" ? [v, bare, "Co. " + bare, "Co " + bare] : q.key === "country" ? countryNames(v) : [v];
      const NONE = ["Not applicable", "N/A", "Other", "Outside", "International", "None"];
      if (q.key === "phoneCode" && !q.select) {
        // Already on the user's country, or its box takes the full +353 number.
        if (norm(el.textContent).includes(v) || norm(el.value) === v || norm(el.getAttribute("aria-label")).includes(b.country)) return true;
        await comboChoose(el, [...countryNames(b.country), v]);
        return true;
      }
      if (q.face && visible(q.face) && el.options.length < 3) return (await comboChoose(q.face, names)) || (q.key === "state" && comboChoose(q.face, NONE));
      if (q.select) {
        const texts = [...el.options].map((o) => clean(o.textContent));
        const want = q.key === "phoneCode" ? [b.country, b.phoneCode, b.phoneCode.replace("+", "")] : names;
        let i = pickIndex(texts, want);
        if (i < 0 && q.key === "country") i = texts.findIndex((t) => low(t).includes(low(v)));
        // A list of another country's states: its own way out, when it has one.
        if (i < 0 && q.key === "state") i = texts.findIndex((t) => /^(not applicable|n\/?a|none|other|outside|non[- ]?us|international)\b/i.test(t));
        if (i < 0) return !!el.value && !PLACEHOLDER.test(texts[el.selectedIndex] || "");
        setNative(el, el.options[i].value);
        return faceShows(q, texts[i]);
      }
      if (q.combo) {
        // The list already holds your answer (read from your CV by the site).
        const now = norm(el.value);
        const city = q.key === "city" && !!splHost(el, /^SPL-AUTOCOMPLETE$/);
        if (now && !city && names.some((n) => same(n, now))) return true;
        if (city) {
          // SmartRecruiters' place search: only a row in your own country will do.
          const lands = countryNames(b.country);
          if (lands.some((l) => low(now).includes(low(l)))) return true;
          for (const l of lands) if (await comboChoose(el, v + ", " + l)) return true;
        }
        else if (await comboChoose(el, q.key === "phone" ? b.phoneCode : names)) return true;
        if (q.key === "state" && await comboChoose(el, NONE)) return true;
        // An address box with suggestions takes what is typed when none fits.
        if (el.tagName !== "INPUT" || !/^(address|city|location|zip|state|company|title)$/.test(q.key) || el.closest('[class*="select__control"]')) return false;
        setNative(el, v);
        return !!norm(el.value);
      }
      if (hasValue(q) && !q.again) return true;
      // A phone box beside its own country-code picker takes the national number.
      const near = q.key === "phone" && phoneCodeShown(el, b);
      const picker = q.key === "phone" && el.closest("div, li") && el.closest("div, li").parentElement && el.closest("div, li").parentElement.querySelector('select[name*="code" i], select[name*="country" i], .iti__selected-flag, [class*="country-code" i]');
      if (q.key === "phone") return putPhone(q, el, b, !!((picker || near) && b.phoneNational));
      const nat = !!((picker || near) && b.phoneNational) !== !!q.again;
      setNative(el, q.key === "phone" && nat ? b.phoneNational : q.key === "today" && el.type !== "date" && /mm\/dd/i.test(el.placeholder) ? v.replace(/^(\d+)-(\d+)-(\d+)$/, "$2/$3/$1") : q.key === "today" && el.type !== "date" && /dd[./]mm/i.test(el.placeholder) ? v.replace(/^(\d+)-(\d+)-(\d+)$/, "$3/$2/$1") : v);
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
      if (q.face && visible(q.face) && el.options.length < 3) return comboChoose(q.face, ans);
      const i = pickIndex(texts, ans);
      if (i < 0) return false;
      setNative(el, el.options[i].value);
      return faceShows(q, texts[i]);
    }
    if (ans == null || ans === "") return false;
    if (norm(el.value) && el.type !== "range") return true;
    let v = String(Array.isArray(ans) ? ans.join(", ") : ans);
    if (el.tagName === "INPUT" && q.type === "text" && asDate("2027-01-02", el.placeholder) !== "2027-01-02") return putDate(el, v);
    if (q.type === "number") v = (v.match(/-?\d+(\.\d+)?/) || [""])[0];
    if (q.type === "date") { v = isoDate(v); if (!v) return false; }
    if (el.type === "range") v = String(Math.min(Number(el.max || 100), Math.max(Number(el.min || 0), Number(v) || 0)));
    if (el.maxLength > 0 && v.length > el.maxLength) v = v.slice(0, el.maxLength);
    setNative(el, v);
    // "Enter a maximum of 150 characters." comes only once the text is in (Oracle, 30 Dec 2026).
    if (v.length > 60) {
      await sleep(150);
      let max = 0;
      for (let n = el, i = 0; n && i < 5 && !max; i++, n = above(n)) { const m = /(?:maximum of|no more than|at most|up to|höchstens|maximal|maximum de) (\d{2,4}) (?:characters|zeichen|caract[eè]res)/i.exec(n.textContent || ""); if (m) max = Number(m[1]); }
      if (max >= 20 && v.length > max) { setNative(el, shorten(v, max)); log("info", "Shortened to the site's " + max + " characters: " + q.question); }
    }
    return true;
  }

  // ------------------------------------------------------------- pages --
  const T = {
    success: /thank(s| you) for (applying|your (job )?application|your interest|submitting)|application (has been |was )?(successfully )?(submitted|received|sent|complete)|we('|’)ve received your application|successfully (applied|submitted)|you (have )?applied|vielen dank f(ü|ue)r (ihre|deine) bewerbung|bewerbung (wurde )?(erfolgreich )?(versendet|(ü|ue)bermittelt|eingegangen|abgeschickt|gesendet)|merci (pour|de) votre candidature|candidature (a (bien )?(é|e)t(é|e) )?(envoy(é|e)e|re(ç|c)ue|transmise)|gracias por (tu|su) (solicitud|candidatura|postulaci(ó|o)n)|grazie per (la tua|la sua) candidatura|bedankt voor (je|uw) sollicitatie|takk for (din )?s(ø|o)knad|tack f(ö|o)r (din )?ans(ö|o)kan|tak for din ans(ø|o)gning|kiitos hakemuksesta|obrigad[oa] (por|pela)|dzi(ę|e)kujemy za (aplikacj(ę|e)|zg(ł|l)oszenie)/i,
    closed: /(job|position|role|vacancy|posting) (is )?no longer (available|accepting|open|active)|this (job|position|posting) (has )?(expired|closed|been filled)|not accepting (new )?applications|stelle (ist )?(nicht mehr|bereits) (verf(ü|ue)gbar|besetzt)|offre (n'est plus|expir)|page (you are looking for )?(was |could not be )?not found|\b404\b.{0,40}not found/i,
    already: /you(['’]ve| have) already applied|already (submitted|applied)|bereits beworben|d(é|e)j(à|a) postul/i,
    verify: /verify your e-?mail|check your (e-?mail|inbox)|confirmation (link|code) (has been )?sent|enter the (verification|confirmation) code|we('ve| have) sent (you )?(a|an) (code|e-?mail|link)|best(ä|ae)tigungs(link|code|e-?mail)/i,
    submit: /^(submit|submit (my |your )?application|send( my)?( application)?|apply|apply now|complete( my)? application|finish|bewerbung (absenden|abschicken|senden)|absenden|abschicken|jetzt bewerben|senden|envoyer( ma candidature)?|envoyer|send (din |inn )?(s(ø|o)knad(en)?|ans(ø|o)gning)|skicka( in)?( din)?( ans(ö|o)kan)?|l(ä|a)het(ä|a)( hakemus)?|solicitar|enviar minha candidatura|sollicitatie versturen|verstuur( sollicitatie)?|postuler|soumettre|enviar( candidatura| solicitud)?|invia( candidatura)?|verzenden|solliciteren|versturen|wy(ś|s)lij|aplikuj)$/i,
    next: /^(next|continue|next step|save (and|&) continue|save (and|&) next|proceed|weiter|n(ä|ae)chster schritt|fortfahren|suivant|continuer|siguiente|continuar|avanti|prosegui|volgende|doorgaan|dalej|neste|n(ä|a)sta|n(æ|ae)ste|forts(æ|ae|ä|a)tt?|seuraava|pr(ó|o)ximo|seguinte|avan(ç|c)ar)(?![a-z])/i,
    apply: /^(apply (for|to) (this |the )?(job|position|role|vacancy)( now)?|auf (diese|die) stelle bewerben|(zur )?online-?bewerbung|postuler (à|a) (cette|l').{0,20}|s(ø|o)k (på |pa )?(denne )?(jobb(en)?|stilling(en)?)|ans(ö|o)k( nu| h(ä|a)r)?|s(ö|o)k (tj(ä|a)nsten|jobbet)|hae (paikkaa|nyt)|inscribirme|inscribirse|inviar candidatura|solliciteer (nu|direct)|apply|apply now|apply for this (job|position|role)|apply online|start (your |my )?application|i'?m interested|bewerben|jetzt bewerben|online bewerben|postuler|candidater|solliciteer|aplicar|candidatar(se)?|candidati|aplikuj)$/i,
  };
  // What the site says; what LazyApply's own panel says is left out.
  const pageText = () => {
    let t = (document.body && document.body.innerText) || "";
    const p = document.getElementById("autoFillTemplate"), own = p && p.innerText;
    if (own && own.trim().length > 3) t = t.split(own).join("\n").split(own.trim()).join("\n");
    return t;
  };
  const buttons = (root) => deepAll(root || document, 'button, input[type="submit"], input[type="button"], a[role="button"], [role="button"]').filter((x) => visible(x) && !ours(x));
  // SmartRecruiters writes "Next" outside the button, into its component: read
  // from there (100 of 100 jobs failed on 30 Dec 2026, Next was never seen).
  const textOf = (x) => {
    const own = clean(x.value && x.tagName === "INPUT" ? x.value : clean(x.textContent) || x.getAttribute("aria-label") || "");
    if (own) return own;
    const h = x.querySelector && x.querySelector("slot") && x.getRootNode().host;
    return h ? clean(h.textContent || h.getAttribute("label") || h.getAttribute("aria-label") || "") : "";
  };
  // A site's own Next / Submit as a component: the real button inside it.
  const realButton = (x) => (x && !/^(BUTTON|INPUT|A)$/.test(x.tagName) && deepAll(x.shadowRoot || x, 'button, input[type="submit"]').find(visible)) || x;
  const usable = (x) => !x.disabled && !x.hasAttribute("disabled") && x.getAttribute("aria-disabled") !== "true";

  let opened = false; // the site's Apply button was pressed on this page
  function formRoot() {
    const fromSite = SITE && firstOf(document, SITE.form);
    if (fromSite && deepAll(fromSite, "input, textarea, select").some((e) => e.type !== "hidden")) return fromSite;
    // Apply not pressed yet: an e-mail box on the page is a job alert, not the form.
    if (SITE && !opened && firstOf(document, SITE.open)) return null;
    // The form that asks for the user's email or name.
    const forms = deepAll(document, "form").filter((f) => visible(f) && !(deepAll(f, "input:not([type=hidden]), select, textarea").length < 3 && /subscribe|newsletter|job alerts?|notify me|share (this )?job/i.test(f.textContent)) && deepAll(f, 'input[type="email"], input[name*="email" i], input[autocomplete="given-name"], input[name*="first" i]').some(visible));
    if (forms.length) return forms.sort((a, b) => deepAll(b, "input, textarea, select").length - deepAll(a, "input, textarea, select").length)[0];
    const loose = deepAll(document, 'input[type="email"], input[name*="email" i], input[id*="email" i], input[autocomplete="email"]').filter(visible);
    return loose.length ? document.body : null;
  }
  function opener() {
    const fromSite = SITE && firstOf(document, SITE.open);
    if (fromSite) return fromSite;
    if (SITE && SITE.stop && firstOf(document, SITE.stop)) return null;
    return deepAll(document, 'a, button, [role="button"]').filter((x) => visible(x) && !ours(x)).find((x) => T.apply.test(textOf(x))) || null;
  }
  function captcha() {
    return deepAll(document, 'iframe[src*="hcaptcha"], iframe[src*="recaptcha"], iframe[title*="challenge" i], iframe[src*="challenges.cloudflare.com"], iframe[src*="captcha-delivery.com"], img[src*="captcha" i], input[name*="captcha" i]').some((f) => visible(f) && (f.tagName !== "IFRAME" || f.getBoundingClientRect().height > 70));
  }
  // A sign-in or create-account page: a password box and no question beyond email.
  function accountWall(root) {
    const pw = deepAll(root || document, 'input[type="password"]').filter(visible);
    if (!pw.length) return false;
    const other = deepAll(root || document, "input, textarea, select").filter((e) => visible(e) && !["password", "email", "hidden", "submit", "checkbox", "button"].includes((e.type || "").toLowerCase()) && !/user ?name|login|e-?mail/i.test(labelText(e)));
    return other.length < 2;
  }
  const WORKING = /^(uploading|loading|processing|saving|submitting|sending|please wait|attaching|chargement|envoi|wird (geladen|hochgeladen)|cargando|caricamento|laden)\b[^!?]{0,40}(\.{2,3}|\u2026|%)?$/i;
  // A file still going up: "Uploading..." or a progress bar inside the form.
  const uploading = (root) => deepAll(root || document, '[role="alert"], [role="status"], [role="progressbar"], [aria-live], [class*="upload" i], [class*="progress" i]').some((e) => { const t = clean(e.textContent); return t.length < 90 && /^(uploading|chargement|wird hochgeladen|cargando|caricamento|subiendo)\b/i.test(t) && visible(e) && !ours(e); });
  async function uploadsDone(root) {
    if (!uploading(root)) return;
    log("info", "A file is still uploading; waiting for it");
    await say("Waiting for your CV to finish uploading...", "");
    await waitFor(() => !uploading(formRoot() || document.body), 60000, 500);
    await sleep(600);
  }
  function flagged(root) {
    const out = [];
    for (const el of deepAll(root, '[aria-invalid="true"]')) if (visible(el) && !ours(el)) out.push(labelText(el));
    for (const e of deepAll(root, '[role="alert"], .error, .invalid-feedback, [class*="error-message" i], [class*="field-error" i], [class*="errorMessage" i]')) {
      const t = clean(e.textContent);
      // "Uploading..." is the site at work, never a refusal (Oracle, 30 Dec 2026).
      // "The form Address form loaded" is Oracle talking to screen readers.
      if (t && t.length < 160 && !WORKING.test(t) && !/^the form\b.{0,80}\bloaded$|^apply-flow\.|successfully (imported|uploaded)/i.test(t) && visible(e) && !ours(e)) out.push(t);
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
    if (SITE && SITE.submit) { const s = firstOf(document, SITE.submit); if (s && !T.next.test(textOf(s))) return realButton(s); }
    // A button that says nothing of its type counts as "submit" to the browser:
    // only one that says so, or that belongs to a form, can be the form's Submit
    // (never a list's own button: "Country code").
    const sends = (x) => x.type === "submit" && (x.getAttribute("type") === "submit" || !!x.form) && !x.getAttribute("aria-haspopup") && !x.hasAttribute("aria-expanded");
    const inForm = buttons(root).filter((x) => T.submit.test(textOf(x)) || (sends(x) && textOf(x) && !T.next.test(textOf(x)) && !/search|filter|subscribe|sign ?in|log ?in|cookie|preferences/i.test(textOf(x))));
    // A button of type "submit" with other words ("Update", "Save section") is not
    // the end of the form while the page still offers Next.
    return inForm.find((x) => T.submit.test(textOf(x))) || (nextButton(root) ? null : inForm.find((x) => !/^(update|save|cancel|upload|add|edit|delete|remove|mettre (à|a) jour|enregistrer|aktualisieren|speichern|abbrechen|hinzuf(ü|u)gen|actualizar|guardar|opslaan)\b/i.test(textOf(x)))) || buttons(document).find((x) => /^(submit|submit application|send application|bewerbung absenden|absenden|envoyer|enviar)$/i.test(textOf(x))) || null;
  }
  function nextButton(root) {
    if (SITE && SITE.next) { const s = firstOf(document, SITE.next); if (s) return realButton(s); }
    // Oracle's short form writes "Next" on the button that sends elsewhere.
    if (SITE && SITE.submit) { const s = firstOf(document, SITE.submit); if (s && T.next.test(textOf(s))) return realButton(s); }
    return buttons(root).find((x) => T.next.test(textOf(x))) || buttons(document).find((x) => T.next.test(textOf(x)) && x.closest("form, main, [role=main], [class*='apply' i]")) ||
      // Oracle's "What's your email?" page keeps Next outside its form (4 jobs, 30 Dec 2026).
      (SITE && SITE.id === "oracle" && buttons(document).find((x) => /^(next|continue)$/i.test(textOf(x)))) || null;
  }
  // Oracle's "Continue" can lead back to the ad, on another of the company's job
  // sites: "Apply now" there opens the form, it is not Submit (Fortinet,
  // Heathrow, 30 Dec 2026).
  const backOnAd = () => !!(SITE && SITE.id === "oracle" && /\/job\/[^/]+\/?$/.test(location.pathname) && firstOf(document, SITE.open) && !deepAll(document, 'input[type="email"], input[type="file"], .apply-flow').some(visible));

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
      try {
        if (!q.els[0].isConnected) continue; // drawn anew by the box before it; read again below
        if (await fillOne(q, b, p)) await sleep(2000);
        // The site fills the form in from the CV: what it writes comes first.
        if (q.cv && SITE && SITE.id === "smartrecruiters" && stepNo === 1) await waitFor(() => { const m = deepAll(document, "#email-input").map((x) => (x.shadowRoot && x.shadowRoot.querySelector("input")) || x).find((x) => "value" in x); return m && norm(m.value); }, 7000, 300);
      } catch (e) { log("warn", "Resume upload: " + e.message); }
    }
    if (ask.length) {
      await say("Answering questions...", ask.length + " questions");
      await aiAnswers(p, qs);
    }
    // Read again where the site drew the form anew: nothing is typed into boxes that are gone.
    if (qs.some((q) => !q.els[0].isConnected)) {
      const now = formRoot(), fresh = now ? collect(now, b).filter((q) => !q.els.every((e) => e.dataset && e.dataset.lazyFilled === "1")) : [];
      const said = new Map(qs.filter((q) => q.answer !== undefined).map((q) => [q.type + "|" + q.question, q.answer]));
      for (const q of fresh) if (said.has(q.type + "|" + q.question)) q.answer = said.get(q.type + "|" + q.question);
      if (fresh.length) {
        log("info", "The site drew the form anew after reading the CV: " + fresh.length + " fields");
        for (const q of fresh.filter((x) => x.type === "file" && x.cv && !(x.els[0].files && x.els[0].files.length))) { try { await fillOne(q, b, p); await sleep(1500); } catch (e) {} }
        if (fresh.some((q) => q.type !== "basic" && q.type !== "file" && q.answer === undefined)) await aiAnswers(p, fresh);
        qs.splice(0, qs.length, ...fresh);
      }
    }
    let missing = [];
    let n = 0;
    let round = qs;
    const tried = new Set();
    for (let turn = 0; turn < 3; turn++) {
    for (const q of round) {
      q.els.forEach((e) => tried.add(e));
      if (q.type === "file" && !q.cover) continue;
      n++;
      show("Filling the form...", "Step " + stepNo + " · field " + n + " of " + qs.length + (q.question ? ": " + q.question.slice(0, 60) : ""));
      let ok = false;
      try { ok = await fillOne(q, b, p); } catch (e) { log("warn", "Field \"" + q.question + "\": " + e.message); }
      if (ok) q.els.forEach((e) => { try { e.dataset.lazyFilled = "1"; } catch (x) {} });
      q.ok = ok;
      if (!ok && q.required) missing.push({ name: q.question || q.key || "a field", el: q.els[0] });
      await sleep(110);
    }
    // An answer can bring up new questions, or swap a field for another (the list
    // of US states becomes a text box once the country is Ireland).
    await sleep(500);
    const now = formRoot();
    round = !now ? [] : collect(now, b).filter((q) => q.type !== "file" && !q.els.some((e) => tried.has(e) || e.dataset.lazyFilled === "1") && (q.type === "radio" || q.type === "checkbox" ? !q.els.some(isChecked) : q.select || q.combo || !hasValue(q)));
    if (!round.length || round.length > 40) break;
    log("info", "The page showed " + round.length + " more: " + round.map((q) => q.question).join(" | ").slice(0, 300));
    if (round.some((q) => q.type !== "basic")) await aiAnswers(p, round);
    qs.push(...round);
    }
    missing = missing.filter((m) => m.el.isConnected).map((m) => m.name);
    // A site that reads the CV late can empty or redraw a box: look once more.
    await sleep(400);
    for (const q of qs.filter((x) => x.ok && x.type !== "file" && !x.select && !x.combo && /^(basic|text|textarea|number|date)$/.test(x.type))) {
      const e = q.els[0];
      if (!e.isConnected || e.disabled || hasValue(q)) continue;
      try { log("info", "Filled again, the page had emptied it: " + q.question); await fillOne(q, b, p); } catch (x) {}
    }
    return missing;
  }

  // ---------------------------------------------------------------- run --
  // "/thank-you", "?success=1", "/applied"; not a job called "Applied Scientist"
  // or "Customer Success Manager", whose link holds the same words.
  function urlSaysSent(at) {
    return /thank[-_]?(you|s)|(^|[\/?&=_-])(confirmation|danke|merci)(?=$|[\/?&=_.-])|[\/?&=](application[-_])?(success|successful|submitted|applied|complete)(?=$|[\/?&=.])/i.test(at || location.pathname + location.search);
  }
  const boxes = () => { const f = formRoot(); return f ? deepAll(f, 'input:not([type="hidden"]), textarea, select, [role="combobox"]').filter((e) => !ours(e) && (visible(e) || e.type === "file" || e.type === "radio" || e.type === "checkbox")).length : 0; };
  // The step is on the page and has stopped changing. Oracle draws a step up to
  // 8 s after Next: read before that, it had "0 fields".
  async function drawn2(ms) {
    let last = -1, since = Date.now();
    await waitFor(() => {
      const n = boxes() + (submitButton(formRoot() || document.body) ? 1000 : 0);
      if (n !== last) { last = n; since = Date.now(); }
      return codeWall() || captcha() || T.success.test(pageText()) || n > 0 && Date.now() - since > 1200;
    }, ms, 200);
  }
  // Boxes for a code the site has e-mailed: nothing here can know it.
  const CODE_Q = /\b(verification|security|confirmation|access|one[- ]time) (code|pin)\b|code de (v[ée]rification|confirmation|s[ée]curit[ée])|(best[äa]tigungs|verifizierungs|sicherheits)code|c[óo]digo de (verificaci[óo]n|seguridad|verifica[çc][ãa]o)|codice di verifica|verificatiecode|kod weryfikacyjny/i;
  const codeWall = () => { const f = formRoot() || document.body; const l = deepAll(f, 'input:not([type="hidden"])').filter((e) => visible(e) && !ours(e)); const c = l.filter((e) => CODE_Q.test(labelText(e))); return c.length > 0 && c.length >= l.length - 2; };
  // Oracle e-mails a 6-digit code to an address it knows. It is read in your own Gmail
  // (oracleCode.js, background) and typed in; twice at most, then the job is left to you.
  let nextAt = 0; // when Next was last pressed: only an e-mail sent after it counts
  let codesTried = 0;
  const codeBoxes = () => deepAll(formRoot() || document.body, 'input:not([type="hidden"])').filter((e) => visible(e) && !ours(e) && CODE_Q.test(labelText(e)));
  const codeRefused = () => { const m = /(maximum (number of )?attempts[^.\n]{0,60}|(code|pin)[^.\n]{0,40}(invalid|incorrect|not valid|wrong|expired|doesn.t match)[^.\n]{0,30}|(invalid|incorrect|wrong|expired)[^.\n]{0,20}(code|pin))/i.exec(pageText()); return m ? m[0].trim() : ""; };
  function typeCode(boxes, code) {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    const parts = boxes.length === 1 ? [code] : code.split("");
    boxes.forEach((e, i) => {
      const v = parts[i] || "";
      e.focus();
      for (const k of ["keydown", "keypress"]) e.dispatchEvent(new KeyboardEvent(k, { key: v.slice(-1), bubbles: true }));
      set.call(e, v);
      e.dispatchEvent(new InputEvent("input", { bubbles: true, data: v, inputType: "insertText" }));
      e.dispatchEvent(new KeyboardEvent("keyup", { key: v.slice(-1), bubbles: true }));
      e.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
  async function passCode(email) {
    if (!SITE || SITE.id !== "oracle") { await codeSent(); return false; }
    const st = await getState();
    const link = (st && st.links && st.links[st.currentIndex]) || {};
    let why = "";
    for (; codesTried < 2 && codeWall(); ) {
      codesTried++;
      const since = nextAt || Date.now() - 9 * 60000;
      await setJobTimeout(360000);
      await say("Reading the code Oracle e-mailed you...", "In your Gmail, up to 2 min");
      log("info", "It e-mailed a code: looking for it in Gmail");
      const r = await send({ type: "LAZY_ORACLE_CODE", tenant: location.hostname.split(".")[0], company: link.companyName || "", email: email || "", since });
      if (!r || !r.ok || !/^\d{4,8}$/.test(String(r.code || ""))) { why = (r && r.why) || "Gmail could not be read"; break; }
      const boxes = codeBoxes();
      if (!boxes.length) break;
      if (boxes.length > 1 && boxes.length !== String(r.code).length) { why = "the code has " + String(r.code).length + " digits for " + boxes.length + " boxes"; break; }
      typeCode(boxes, String(r.code));
      await sleep(1200);
      if (codeWall()) { const v = buttons(document).find((x) => /^(verify|v(é|e)rifier|best(ä|ae)tigen|verificar|verifica|submit|confirm|continue|next)$/i.test(textOf(x)) && usable(x)); if (v) v.click(); }
      const got = await waitFor(() => (!codeWall() ? "in" : codeRefused() ? "no" : null), 25000, 400);
      if (got === "in") { log("info", "Oracle accepted the e-mailed code"); await sleep(600); await drawn2(25000); return true; }
      why = got === "no" ? "Oracle refused the code: " + codeRefused().slice(0, 100) : "Oracle did not react to the code";
      log("warn", why);
      if (/maximum/i.test(why)) break;
      const more = codesTried < 2 && buttons(document).find((x) => /^(send|request|get) (a )?new code$|^resend( code)?$/i.test(textOf(x)) && usable(x));
      if (!more) break;
      nextAt = Date.now();
      more.click();
      await sleep(1500);
    }
    if (!codeWall()) return true;
    await leave("skipped", "oracle e-mailed you a code to type in before the form, and it could not be entered (" + (why || "no code") + "). Nothing was sent; apply to this one by hand", "verify");
    return false;
  }
  // Oracle's "Terms and Conditions" page before the form: its one button is AGREE (Co-op, 31 Dec 2026).
  const termsGate = () => SITE && SITE.id === "oracle" && /terms (and|&) conditions|privacy (notice|policy|statement)/i.test(pageText()) && buttons(document).find((x) => /^(i )?(agree|accept)$/i.test(textOf(x)) && !x.closest('[class*="cookie" i], [id*="cookie" i]') && x.closest('[class*="apply-flow" i], [class*="app-dialog" i], [role="dialog"], main, form')) || null;
  const codeSent = () => leave("skipped", SITE.id + " e-mailed you a code to type in before the form (it knows your address already). Nothing was sent; apply to this one by hand", "verify");
  // "Choose how you'd like to fill out your application form ... manually".
  const byHand = () => { if (boxes()) return null; const l = deepAll(document, 'a, button, [role="button"], [role="link"], [tabindex="0"]').filter((x) => visible(x) && !ours(x) && /\b(manually|manuell|manuellement|manualmente|handmatig|r[ęe]cznie)\b/i.test(x.textContent) && clean(x.textContent).length < 90); return l.sort((a, b) => a.textContent.length - b.textContent.length)[0] || null; };
  // A form that still holds empty required boxes has not been sent, whatever the page says.
  const stillAsking = () => { const f = formRoot(); return !!f && deepAll(f, "input, textarea").filter((e) => /^(text|email|tel|textarea|)$/.test(e.type || "") && visible(e) && !ours(e) && !norm(e.value) && required(e)).length > 1; };
  let running = false;
  let ranHere = false; // this page load already ran on its job page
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
      const sent = link.currentState === "submit_clicked" || link.status === "submit_clicked";
      if (inFrame && !sent) {
        const f = await waitFor(formRoot, 15000);
        if (!f) return;
      }
      // Submit was pressed and the site opened a new page: this is its answer,
      // not a job page to start again on.
      if (sent) {
        if (sessionStorage.getItem("lazyAtsMultiAnswer") === String(a.currentIndex)) return;
        sessionStorage.setItem("lazyAtsMultiAnswer", String(a.currentIndex));
        const said = await waitFor(() => {
          const now = pageText();
          if (T.success.test(now) || T.already.test(now)) return "ok";
          if (urlSaysSent() && document.readyState === "complete" && !formRoot()) return "ok";
          if (T.verify.test(now)) return "verify";
          if (captcha()) return "captcha";
          const f = formRoot();
          return f && flagged(f).length ? "errors" : null;
        }, 15000, 500);
        if (said === "ok") {
          let pr = {};
          try { pr = await loadProfile(); } catch (e) {}
          await markCompleted(pr);
          log("info", "Applied (the page after Submit says so)");
          await say("Application submitted", "Moving to the next job...", false);
          await sleep(1200);
          return nextJob();
        }
        if (said === "verify") return leave("skipped", SITE.id + " holds the application until you click the link or code it emailed you", "verify");
        if (said === "captcha") return leave("failed", SITE.id + " showed a captcha after Submit (not solved by the automation)", "captcha");
        if (said === "errors") return leave("failed", SITE.id + " did not accept the form: " + flagged(formRoot()).join(" | ").slice(0, 300), "validation");
        if (inFrame) return; // some other frame of the page
        if (formRoot()) return leave("failed", "No confirmation after Submit: the site shows the form again", "confirm");
        log("warn", "A new page opened after Submit, with no confirmation text");
        await say("Submitted (no confirmation shown)", "Moving to the next job...", false);
        await sleep(1200);
        return nextJob();
      }
      const onceKey = "lazyAtsMulti:" + a.currentIndex + ":" + link.url + ":" + location.pathname + (inFrame ? ":frame" : "");
      // Twice at most: a site can reload its own form (after reading the CV).
      const times = Number(sessionStorage.getItem(onceKey) || 0);
      if (times >= 2 || times && ranHere) return;
      ranHere = true;
      sessionStorage.setItem(onceKey, String(times + 1));

      theirs = ""; mine = 0;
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
        if (!inFrame && formFrame()) {
          log("info", "The application form is in a frame of this page");
          return;
        }
        const btn = opener();
        if (!btn && SITE.stop && firstOf(document, SITE.stop)) return leave("skipped", SITE.id + " asks you to sign in or confirm your e-mail or phone before the form (not done by the automation)");
        if (!btn && captcha()) return leave("failed", SITE.id + " shows a robot check instead of the form (not solved by the automation)", "captcha");
        if (!btn) return leave("failed", "No Apply button or application form on the page", "open");
        // Comeet's button toggles the form: never press it over an open form.
        const before = location.href;
        await say("Opening the application...", textOf(btn).slice(0, 40));
        await spotlight(btn);
        // Opened in this tab: the run follows only its own tab.
        { const a1 = btn.closest("a[target]"); if (a1 && a1.target && a1.target !== "_self") a1.target = "_self"; }
        opened = true;
        btn.click();
        const there = () => formRoot() || (!inFrame && formFrame() ? "frame" : null) || (location.href !== before ? "moved" : null);
        let f = await waitFor(there, SITE.toggle ? 20000 : 3000, 400);
        // Recruitee's Apply is a tab that opens on the button going down, not on a click.
        if (!f && !SITE.toggle) {
          if (btn.isConnected && btn.getAttribute("role") === "tab" && btn.getAttribute("aria-selected") !== "true") press(btn);
          f = await waitFor(there, 17000, 400);
        }
        if (!f) {
          if (SITE.stop && firstOf(document, SITE.stop)) return leave("skipped", SITE.id + " asks for an account sign-in before the form (not created by the automation)");
          return leave("failed", "The application form did not open", "open");
        }
        if (f === "frame") {
          log("info", "The application form opened in a frame of this page");
          return;
        }
        if (f === "moved" && !formRoot()) {
          // A new page: this script starts again there (a new page key).
          sessionStorage.removeItem(onceKey);
          ranHere = false;
          setTimeout(run, 1200); // the same page load, when the site only changed its address
          return;
        }
      }
      if (accountWall(formRoot())) return leave("skipped", SITE.id + " needs an account on its own site (sign-in or password); not created by the automation");
      if (T.verify.test(pageText()) && !(SITE.id === "oracle" && codeWall()) && !deepAll(formRoot() || document, 'input[type="email"]').some(visible)) return leave("skipped", SITE.id + " sent a verification code or link to your email; it is needed before applying");

      await sleep(700);
      const p = await loadProfile();
      const b = basics(p);
      // Cookie banners take the clicks meant for the form: decline the optional ones.
      try {
        const no = buttons(document).find((x) => /^(decline|reject)( all| optional| non-essential)?( cookies)?$|^only (necessary|essential)|^nur (notwendige|erforderliche)|^tout refuser|^rechazar|^(alle )?ablehnen|^refuser( tout)?$|^avvis( alle)?$|^avb(ö|o)j|^neka|^afvis|^(alles )?(weigeren|afwijzen)|^rifiuta|^rejeitar|^odrzu(ć|c)/i.test(textOf(x)));
        if (no) { no.click(); await sleep(400); }
      } catch (e) {}

      const beforeText = pageText();
      await breezyExtras(p);
      let missing = [];
      for (let step = 1; step <= 10; step++) {
        if (step > 1 || SITE.id === "oracle") await drawn2(25000);
        if (codeWall() && !(await passCode(b.email))) return;
        { const t = termsGate(); if (t) { log("info", "Accepting the application's Terms and Conditions page"); t.click(); await sleep(900); await drawn2(25000); } }
        if (step > 1 && backOnAd()) {
          const k = "lazyOracleBack:" + a.currentIndex;
          if (sessionStorage.getItem(k)) return leave("failed", "The site went back to the job ad twice", "open");
          sessionStorage.setItem(k, "1");
          log("info", "The site went back to the job ad: opening the form again");
          sessionStorage.removeItem("lazyAtsMulti:" + a.currentIndex + ":" + link.url + ":" + location.pathname + (inFrame ? ":frame" : ""));
          opened = false; ranHere = false;
          setTimeout(run, 1200);
          return;
        }
        { const hand = byHand(); if (hand) { log("info", "Filling the form in by hand: " + clean(hand.textContent).slice(0, 80)); hand.click(); await sleep(800); await drawn2(25000); } }
        const root = formRoot() || document.body;
        if (accountWall(root)) return leave("skipped", SITE.id + " asks for an account (sign-in / password) partway through; not created by the automation");
        missing = await fillStep(root, p, b, step);
        if (SITE.multiForm) for (const other of deepAll(document, SITE.form[0]).filter((f) => f !== root && visible(f))) missing = missing.concat(await fillStep(other, p, b, step));
        const sub = submitButton(root);
        const nxt = nextButton(root);
        await uploadsDone(root);
        if (sub && (!nxt || T.submit.test(textOf(sub)))) break;
        if (!nxt) break;
        // The upload box is on this page: Job Genie's CV and letter go in before it is left.
        if (mine || theirs || files(root)) await tailored();
        // Next step: required fields first, or the form will not move.
        if (missing.length) log("warn", "Step " + step + ": required without an answer: " + missing.join(" | "));
        await say("Next step...", textOf(nxt));
        await waitFor(() => usable(nxt) || !nxt.isConnected, 8000, 300);
        const sig = pageText().length + ":" + deepAll(document, "input, select, textarea").length;
        // Dayforce: each part has its own "Update", which keeps what was typed.
        if (SITE.update) for (const u of deepAll(document, SITE.update.join(", ")).filter((x) => visible(x) && !x.disabled)) { u.click(); await sleep(1500); }
        await spotlight(nxt);
        nextAt = Date.now();
        nxt.click();
        const moved = await waitFor(() => (pageText().length + ":" + deepAll(document, "input, select, textarea").length) !== sig || T.success.test(pageText()), 12000, 400);
        await sleep(900);
        const errs = flagged(formRoot() || document.body);
        if (codeWall()) { if (!(await passCode(b.email))) return; continue; }
        if (!moved && captcha()) return leave("failed", SITE.id + " shows a robot check (not solved by the automation)", "captcha");
        if (!moved && errs.length) return leave("failed", "The form did not accept step " + step + ": " + errs.join(" | ").slice(0, 300), "validation");
        if (T.success.test(pageText()) && !T.success.test(beforeText)) break;
      }

      if (T.success.test(pageText()) && !T.success.test(beforeText) && !stillAsking()) {
        await markCompleted(p);
        await say("Application submitted", "Moving to the next job...", false);
        await sleep(1500);
        return nextJob();
      }
      if (missing.length) log("warn", "No answer for required: " + missing.join(" | "));
      if (captcha()) return leave("failed", SITE.id + " shows a captcha before Submit (not solved by the automation)", "captcha");
      if (codeWall()) return codeSent();
      // NOTHING IS SENT WHILE THE CV IS STILL BEING MADE. Greenhouse, Ashby and
      // Workable waited; the sites filled here never did (31 Dec 2026).
      if (await tailored()) await uploadsDone(formRoot() || document.body);
      const root = formRoot() || document.body;
      const submit = submitButton(root);
      if (submit) await waitFor(() => usable(submit) || !submit.isConnected, 8000, 300);
      if (!submit) return leave("failed", "No Submit button on the " + SITE.id + " form", "submit");
      await say("Submitting...", "");
      await spotlight(submit);
      const formBefore = formRoot();
      // Noted before the click: a site that loads a new page leaves no time after it.
      {
        const s = await getState();
        if (s && s.links && s.links[s.currentIndex]) { s.links[s.currentIndex].status = "submit_clicked"; s.links[s.currentIndex].currentState = "submit_clicked"; await saveState(s); }
      }
      submit.click();
      // Refused with named errors and the form still there: those fields once more.
      {
        const bad = await waitFor(() => { const now = pageText(); if ((T.success.test(now) && !stillAsking()) || !formRoot() || captcha()) return "no"; return flagged(formRoot()).length ? "yes" : null; }, 5000, 400);
        if (bad === "yes") {
          const fr = formRoot();
          log("info", "The form named errors: " + flagged(fr).join(" | ") + "; filling those fields once more");
          const errs = flagged(fr).join(" | ").toLowerCase();
          let n = 0;
          for (const q of collect(fr, b)) {
            const e = q.els[0];
            const empty = q.type === "radio" || q.type === "checkbox" ? !q.els.some(isChecked) : q.type === "file" ? !(e.files && e.files.length) : !norm(e.value);
            const wrong = q.els.some((x) => x.getAttribute("aria-invalid") === "true") || (q.key === "phone" && /phone|telephone|telefon|mobile/.test(errs));
            if (!(wrong || empty && q.required)) continue;
            n++;
            q.els.forEach((x) => { delete x.dataset.lazyFilled; });
            if (q.type === "file" && q.cv || q.type === "basic") { q.again = wrong && !empty && q.key === "phone"; if (wrong && !empty && !q.again) continue; try { if (await fillOne(q, b, p)) q.els.forEach((x) => { x.dataset.lazyFilled = "1"; }); } catch (x) {} }
          }
          if (n) {
            missing = await fillStep(fr, p, b, "again");
            const again = submitButton(formRoot() || document.body);
            if (again && !captcha() && !T.success.test(pageText())) { await sleep(500); again.click(); await sleep(2500); }
          }
        }
      }
      const outcome = await waitFor(() => {
        const now = pageText();
        if (SITE.done && firstOf(document, SITE.done)) return "ok";
        if (T.success.test(now) && (!T.success.test(beforeText) || !formRoot()) && !stillAsking()) return "ok";
        if (T.already.test(now) && !T.already.test(beforeText)) return "already";
        if (codeWall()) return "verify";
        if (urlSaysSent() && !formRoot()) return "ok";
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
        if ((T.success.test(now) && (!T.success.test(beforeText) || !formRoot())) || (urlSaysSent() && !formRoot())) late = "ok";
      }
      if (outcome === "ok" || late === "ok") {
        await markCompleted(p);
        log("info", "Applied");
        await say("Application submitted", "Moving to the next job...", false);
        await sleep(1500);
        return nextJob();
      }
      // Breezy: "It looks like maybe you've already applied to this job?" (30 Dec 2026).
      if (outcome === "already") return leave("skipped", "Already applied to this job");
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
  const api = { termsGate, passCode, ours, textOf, countryNames, codeWall, byHand, stillAsking, pageText, listFor, uploading, SITES, siteFor, frameSite, role, labelText, collect, basics, phoneParts, pickIndex, fillOne, comboOpen, comboClose, codePicker, formRoot, opener, submitButton, nextButton, accountWall, flagged, urlSaysSent, asDate, isoDate, aiAnswers, fillStep, setSite: (s) => { SITE = s; }, T };
  g.__lazyMultiAtsApi = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
