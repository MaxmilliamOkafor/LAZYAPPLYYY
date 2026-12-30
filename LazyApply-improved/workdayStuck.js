/*
 * Workday only: leave an application that is stuck, so no time is wasted on it.
 *
 * Runs on every Workday page (job, apply steps, sign-in, create account) and
 * checks it every 3 s. The background only acts when the message comes from
 * the tab of a running, unpaused automation, so it does nothing otherwise.
 *
 * Progress = the address, the step, the heading, the fields shown, or anything
 * typed into them changing. The job is left:
 *  - after 8 s on a dead end (error page, job closed, "verify your email",
 *    locked account);
 *  - on a sign-in / create-account screen: after 30 s with the screen not
 *    changing and the automation not typing or clicking there, 2 min there in
 *    total, or 10 s with a sign-in error still shown after its last try;
 *  - after 25 s with the same error message on screen and nothing changing;
 *  - after 45 s with no progress at all.
 * While the automation is still busy filling the page (it keeps typing,
 * clicking and choosing), that is progress too: long pages such as
 * My Experience take 1-2 minutes. Then the limits are 60 s for the same
 * error, and 4 minutes on the same step in total, so a loop still ends.
 * Pressing keys or clicking in the page yourself holds it off for 60 s.
 * A company whose Workday sign-in failed (wrong email / password, locked,
 * email to verify) is remembered: the password it refused is not tried there
 * again (the next job tries the other one LazyApply knows, see atsControls.js),
 * the company is listed on the Credentials page with a link to its sign-in
 * page, and once every known password failed in this run (or the account is
 * locked / needs its email verified) its other jobs are skipped at once.
 *
 * Greenhouse, Lever, Ashby, iCIMS, Rippling, SmartRecruiters: only one rule.
 * When a required question is still empty after the form was filled ("This
 * field is required" shown) and nothing changes for 30 s after the automation
 * last typed or clicked there, the job is left
 * instead of waiting for the run's long timeout. Anything else on those sites
 * keeps the normal timeout.
 */
(function () {
  "use strict";
  const g = typeof globalThis !== "undefined" ? globalThis : window;
  if (g.__lazyStuck) return;

  const STUCK = { tick: 3000, stall: 45000, error: 25000, busyError: 60000, busy: 12000, sameStep: 240000, aiMax: 150000, dead: 8000, auth: 30000, authMax: 120000, authError: 10000, hands: 60000, required: 30000, blank: 12000, jobMax: 20 * 60000 };
  const WD_HOST = /(^|\.)(myworkdayjobs|myworkdaysite|myworkday)\.com$/i;
  const OTHER_HOST = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|icims\.com|rippling\.com|smartrecruiters\.com)$/i;
  const SITE_NAME = [[/greenhouse/i, "Greenhouse"], [/lever/i, "Lever"], [/ashby/i, "Ashby"], [/icims/i, "iCIMS"], [/rippling/i, "Rippling"], [/smartrecruiters/i, "SmartRecruiters"], [/workday/i, "Workday"]];
  const REQUIRED_RE = /\b(this field is required|field is required|is required|required field|please (fill|complete|select|answer|choose|enter)|can['’]?t be blank|cannot be blank|must be (selected|answered|filled))\b/i;
  // Workday's own full-page failure: "Something went wrong. Please refresh
  // the page and then try again. Error Code: VPS|<id>". It is read on the
  // whole page. Any other error wording only counts in a heading or an error
  // box: a privacy notice saying "if an error occurred" ended 3 jobs.
  const FULL_ERROR = /something went wrong[\s\S]{0,160}?(refresh the page|error code)|error code:\s*[a-z]{1,8}\|[0-9a-f]{6}/i;
  const SHORT_ERROR = /something went wrong|an (unexpected )?error (has )?occurred|we('re| are) (sorry|unable)[^.|]{0,40}(error|problem)|service (is )?(temporarily )?unavailable/i;
  const DEAD_END = [
    [/the page you are looking for doesn['’]t exist|this job (posting )?is no longer available|job (is )?(closed|no longer accepting)/i, "job no longer open"],
    [/verify your (email|account)|(we('ve)?|has been) sent (you )?an? (verification|confirmation) (email|link|code)|check your (email|inbox) (to|for) (verify|activate|confirm)/i, "email verification needed"],
    [/account (is |has been )?locked|too many (failed |unsuccessful )?(sign[- ]?in |login )?attempts|session (has )?(expired|timed out)/i, "sign-in blocked"],
  ];
  // Workday's sign-in refusals. They often show as a short-lived message that
  // is not in an error box, so the page text is read too and the last one seen
  // is kept: without it the job ended as "stuck on sign-in for 30 s", the
  // company was not remembered, and the other password was never tried.
  const AUTH_REFUSED = /(you may have entered the wrong email address or password[^.]*|your account might be locked|verify your account before you sign in[^.]*|an email has been sent to you\. please verify your account|account (is |has been )?locked)/i;
  // The same refusals on a Workday site drawn in another language. Read from
  // the error boxes only: "Passwort" and "ungültig" also stand in plain help text.
  const WRONG_LOGIN_X = /(?:e-?mail|passwort|kennwort|mot de passe|contrase[ñn]a|senha|password|wachtwoord|has[łl]o)[^.\n]{0,60}(?:falsch|ung[üu]ltig|incorrecte?s?\b|invalides?\b|incorrect[oa]s?|no (?:es |son )?v[aá]lid[oa]s?|inv[aá]lid[oa]s?|errat[aoi]|non valid[aoi]|onjuist|ongeldig|nieprawid[łl]ow)|(?:ung[üu]ltige|falsche|onjuiste?|ongeldige?|nieprawid[łl]ow\w*)[^.\n]{0,40}(?:e-?mail|passwort|kennwort|wachtwoord|has[łl]o)/i;
  // "Your password has expired" / "You must reset your password".
  const PW_EXPIRED = /password (?:has |is )?expired|(?:must|need to|required to|have to) (?:change|reset|update) your password|password (?:change|reset) (?:is )?required|passwort (?:ist )?abgelaufen|mot de passe a expir[ée]|contrase[ñn]a ha (?:caducado|expirado)/i;
  function otherRefusal(body, errors, boxes) {
    if (PW_EXPIRED.test(errors) || PW_EXPIRED.test(body)) return "wrong email address or password (this company's password has expired)";
    // Two password boxes are Create Account: there the words are about its rules.
    if (boxes < 2 && WRONG_LOGIN_X.test(errors)) return "wrong email address or password (\"" + errors.slice(0, 60) + "\")";
    return "";
  }
  // The job was applied to in an earlier run: Workday says so instead of
  // showing a form or an Apply button (22 Dec 2026: 14 jobs waited 45 s to
  // 4 min on this and were counted as failed).
  const ALREADY = /\byou['’]ve already applied for this job\b|\byou have already applied (for|to) this (job|position)\b|\byou applied for this job on\b/i;
  function alreadyApplied(doc) {
    doc = doc || document;
    const vis = (el) => !!(el && el.getClientRects && el.getClientRects().length);
    if (!ALREADY.test(((doc.body && doc.body.innerText) || "").slice(0, 8000))) return false;
    if (Array.from(doc.querySelectorAll('a[data-automation-id="adventureButton"], [data-automation-id="applyManually"]')).some((b) => vis(b) && /^\s*apply/i.test(b.textContent || ""))) return false;
    const own = "#lazy-panel,[id^=lazy],[class*=lazyapply]";
    return !Array.from(doc.querySelectorAll('input:not([type=hidden]), textarea, [data-automation-id^="formField"]')).some((f) => vis(f) && !f.closest(own));
  }
  // The required questions Workday names in its errors.
  function requiredNames(text) {
    const out = new Set();
    for (const m of String(text || "").matchAll(/The field (.+?) is required and must have a value/gi)) out.add(m[1].replace(/\s+/g, " ").trim());
    return Array.from(out).sort();
  }
  const DOB_NAME = /^((please )?(provide|enter|give|state) )?(your )?(date of birth|birth ?date|dob|geburtsdatum|date de naissance|fecha de nacimiento)( ?\([^()]*\))?$/i;
  // The same question still empty each time Next was pressed: nothing here can
  // answer it. The job is left naming it, not after 4 minutes of pressing.
  // Counted for each question by itself: when one box takes its answer and loses
  // it again, the list of empty questions changes at every press, and a job
  // that also wanted a proof of enrolment (28 Dec 2026) was pressed for 4 minutes.
  function hopeless(s, names, now, dobKnown) {
    const key = names.join(" | ");
    const by = (s.reqBy = s.reqBy || {}), n0 = s.presses || 0;
    if (s.reqStep !== s.step) { s.reqStep = s.step; for (const k in by) delete by[k]; }
    for (const x of names) { const b = by[x] || (by[x] = { n: 0, last: -1, at: now }); if (b.last !== n0 && now - (s.pressedAt || 0) >= 1500) { b.last = n0; b.n++; } }
    if (now - s.hands >= STUCK.hands && now - (s.pressedAt || 0) >= 1500) {
      const never = names.filter((x) => by[x].n >= 5 && now - by[x].at >= 60000);
      if (never.length) return "required question left unanswered: " + never.join(" | ").slice(0, 120);
    }
    if (!key) return "";
    if (key !== s.reqKey) { s.reqKey = key; s.reqFrom = s.presses || 0; s.reqSince = now; return ""; }
    if (now - s.hands < STUCK.hands) return "";
    const n = (s.presses || 0) - s.reqFrom;
    const dob = names.find((x) => DOB_NAME.test(x));
    if (dob && !dobKnown && now - s.reqSince >= 8000) return "asks for your date of birth, which is not saved: add it under Standard answers on the Credentials page";
    if (n >= 3 && now - s.reqSince >= 40000 && now - (s.pressedAt || 0) >= 6000) return "required question left unanswered: " + key.slice(0, 120);
    return "";
  }
  const SUBMITTED = /application (has been |was )?(successfully )?submitted|thank you for (applying|your application)|you('ve| have) (already )?applied/i;
  const AUTH_IDS = '[data-automation-id="signInContent"],[data-automation-id="createAccountContent"],[data-automation-id="signInSubmitButton"],[data-automation-id="createAccountSubmitButton"],[data-automation-id="signInLink"],[data-automation-id="createAccountLink"]';

  function probe(doc) {
    doc = doc || document;
    const loc = (doc.defaultView && doc.defaultView.location) || location;
    const vis = (el) => !!(el && (el.offsetParent || (el.getClientRects && el.getClientRects().length)));
    const q = (s) => Array.prototype.filter.call(doc.querySelectorAll(s), vis);
    const text = (s) => q(s).map((e) => (e.innerText || e.textContent || "").trim()).join(" | ").slice(0, 300);
    const fields = q("input:not([type=hidden]),textarea,select,[role=combobox],[data-automation-id*=selectedItem]");
    let filled = 0, len = 0;
    for (const f of fields) {
      const v = f.value != null ? String(f.value) : (f.textContent || "");
      if (v.trim() || f.checked) filled++;
      len += Math.min(v.length, 200);
    }
    // Workday's drop-downs are buttons showing the choice: choosing one is
    // progress too (Santander, 22 Dec: left while a long page was being filled).
    for (const b of q('button[aria-haspopup="listbox"]')) len += Math.min((b.textContent || "").trim().length, 200);
    const body = ((doc.body && doc.body.innerText) || "").slice(0, 6000);
    const heads = text("h1,h2,h3").slice(0, 160);
    const auth = q(AUTH_IDS).length > 0 || q('input[type="password"]').length > 0 || /^(sign in|create account|sign up|log in)\b/im.test(heads);
    // Workday also announces "<job title> page is loaded", "<file> successfully
    // uploaded" and "Please wait" in a [role=alert] box for screen readers;
    // those are not errors (jobs were left as "same error for 25 s: ... page
    // is loaded").
    const NOT_ERROR = /(page is loaded|successfully uploaded|\bloading|please wait[^|]*|password (has been|was) (successfully )?(reset|changed|updated)\.?)\s*$/i;
    const errors = q('[data-automation-id="errorBanner"],[data-automation-id="errorMessage"],[data-automation-id*="inputAlert"],[role="alert"]')
      .map((e) => (e.innerText || e.textContent || "").trim())
      .filter((t) => t && !NOT_ERROR.test(t))
      .join(" | ")
      .slice(0, 300);
    // Required questions still empty: the field's label for each error shown.
    const required = [];
    for (const el of q('[aria-invalid="true"],.helper-text--error,[class*="error"],[id$="-error"],[role="alert"]')) {
      const t = (el.innerText || el.textContent || "").trim();
      if (el.getAttribute("aria-invalid") !== "true" && !(t.length < 140 && REQUIRED_RE.test(t))) continue;
      const box = el.closest(".field-wrapper, .select, .application-question, .input-wrapper, fieldset, li, [class*='question'], [class*='field']") || el.parentElement;
      const lab = box && box.querySelector("label, legend");
      required.push(((lab && (lab.innerText || lab.textContent)) || t).trim().slice(0, 60));
    }
    const refused = auth ? ((AUTH_REFUSED.exec(body) || [])[0] || otherRefusal(body, errors, q('input[type="password"]').length)) : "";
    let dead = "";
    // "full": the page is Workday's error page (refreshed, see watch()).
    // "banner": "Errors Found: Something went wrong" above a form that is still
    // there, after Next failed to save. Not a dead end: Next is pressed again.
    let pageError = "";
    const formLeft = fields.filter((f) => !/^(checkbox|radio|hidden)$/i.test(f.type || "")).length;
    if (FULL_ERROR.test(body)) pageError = "full";
    else if (SHORT_ERROR.test(heads + " | " + errors)) pageError = formLeft >= 2 ? "banner" : "full";
    if (pageError === "full") dead = "Workday error page";
    else for (const [re, why] of DEAD_END) if (re.test(body)) { dead = why; break; }
    const base = [loc.pathname, loc.hash, text('[data-automation-id="progressBarActiveStep"],[aria-current="step"]'), heads, fields.length];
    return {
      step: base.slice(0, 4).join("¦"),
      // On sign-in screens retyping the same details is not progress.
      key: (auth ? base : base.concat([filled, len])).join("¦"),
      auth,
      refused,
      errors,
      dead,
      pageError,
      required: Array.from(new Set(required)).join(" | ").slice(0, 200),
      submitted: SUBMITTED.test(body),
    };
  }

  // One check: returns why to skip, or "". `s` carries the timers between checks.
  function step(s, p, now) {
    if (p.key !== s.key) { s.key = p.key; s.moved = now; s.errSince = null; s.deadSince = null; }
    if (p.step !== s.step) { s.step = p.step; s.stepSince = now; s.seen = new Set(); s.newAt = now; }
    // A state of the page not seen before on this step is real progress; one
    // that comes back (the same answers typed again and again) is a loop.
    if (!s.seen) s.seen = new Set();
    if (!s.seen.has(p.key)) { s.seen.add(p.key); s.newAt = now; }
    if (p.submitted) { s.moved = now; s.authSince = null; return ""; }
    // The automation still working on this page counts as progress.
    const busy = !p.auth && now - (s.busy || -Infinity) < STUCK.busy;
    // Sign-in screens: the 30 s limit restarts when the screen itself changes
    // (Sign In -> Create Account), up to 2 min in total there.
    if (p.auth) {
      if (s.authFirst == null) s.authFirst = now;
      if (s.authSince == null || p.key !== s.authKey) { s.authSince = now; s.authKey = p.key; }
    } else { s.authSince = null; s.authFirst = null; s.authKey = ""; }
    // Only a refusal still on screen counts. It used to be kept after it was
    // gone, so a message Workday showed on arrival (before LazyApply had typed
    // anything) ended the job 10 s later even while it was creating the
    // account or signing in again.
    if (p.refused) { if (p.refused !== s.refused) s.refusedSince = now; s.refused = p.refused; s.lastRefused = p.refused; }
    else { s.refused = ""; s.refusedSince = null; }
    // A refusal on the sign-in screen: leave 10 s after it showed, or after the
    // automation last typed / clicked there, whichever is later, saying why.
    if (p.auth && s.refused && now - Math.max(s.refusedSince, s.busy) >= STUCK.authError && now - s.hands >= STUCK.hands) return "sign-in / sign-up error: " + s.refused.slice(0, 100);
    if (now - s.hands < STUCK.hands) return "";
    // An AI answer on its way (or just in, about to be typed) is progress.
    const ai = !p.auth && s.ai ? s.ai : -Infinity;
    if (p.dead) { if (s.deadSince == null) s.deadSince = now; if (now - s.deadSince >= STUCK.dead) return p.dead; } else s.deadSince = null;
    if (p.errors) {
      if (p.errors !== s.errText) { s.errText = p.errors; s.errSince = now; }
      // "Please enter a valid email" can stand there before anything was typed
      // (DXC, 22 Dec: left 6 s after Create Account opened). It counts 10 s
      // after the screen changed and the automation last typed there.
      if (p.auth && now - Math.max(s.errSince, s.busy, s.authSince || 0) >= STUCK.authError) return "sign-in / sign-up error: " + p.errors.slice(0, 80);
      if (now - Math.max(s.errSince, s.moved, ai) >= (busy ? STUCK.busyError : STUCK.error)) return "same error for " + (busy ? 60 : 25) + " s: " + p.errors.slice(0, 80);
    } else { s.errText = ""; s.errSince = null; }
    // 30 s with neither the screen changing nor the automation typing / clicking
    // there, or 2 min on sign-in screens in total (a create-account loop).
    if (p.auth) {
      const idle = now - Math.max(s.authSince, s.busy) >= STUCK.auth;
      if (idle || now - s.authFirst >= STUCK.authMax)
        return "stuck on sign-in / create account for " + (idle ? 30 : 120) + " s" + (s.lastRefused ? ": " + s.lastRefused.slice(0, 100) : "");
    }
    // Only the automation's own activity kept it going: cap it per step.
    if (!p.auth && p.step != null && now - Math.max(s.newAt || 0, p.errors ? 0 : s.moved) >= STUCK.stall && now - s.stepSince >= STUCK.sameStep) return "same step for 4 min";
    if (now - Math.max(s.moved, ai, p.auth ? -Infinity : s.busy) >= STUCK.stall) return "no progress for 45 s";
    return "";
  }

  // Greenhouse, Lever, ... : leave a job whose required question stays empty.
  function stepOther(s, p, now) {
    if (p.key !== s.key) { s.key = p.key; s.moved = now; s.errSince = null; }
    if (p.submitted) { s.moved = now; return ""; }
    if (now - s.hands < STUCK.hands) return "";
    if (!p.required) { s.errText = ""; s.errSince = null; return ""; }
    if (p.required !== s.errText) { s.errText = p.required; s.errSince = now; }
    // Counted from when the automation last typed / clicked on the page: Ashby
    // and Greenhouse show "required" errors as soon as the form opens, and
    // jobs were left ~35 s in while LazyApply was still filling them.
    if (now - Math.max(s.errSince, s.moved, s.busy, s.ai || -Infinity) >= STUCK.required) return "required question left unanswered: " + p.required.slice(0, 100);
    return "";
  }

  // When the AI was last at work for this page: now while a request is open
  // (for up to 150 s), else when the last one ended.
  function aiSeen(now) {
    const a = g.__lazyAi;
    if (!a) return -Infinity;
    if (a.open > 0) return Math.min(now, a.since + STUCK.aiMax);
    return a.last || -Infinity;
  }

  function fresh(now) {
    return { key: "", step: "", stepSince: now, moved: now, busy: -Infinity, errText: "", errSince: null, deadSince: null, authSince: null, authFirst: null, authKey: "", hands: -Infinity, sent: false, refused: "", lastRefused: "", refusedSince: null };
  }

  // Companies whose Workday sign-in failed in this run: {session, hosts:{host: why}}.
  const BAD_KEY = "lazyWdBadSignin";
  const BAD_RE = /wrong email|password|locked|sign-in blocked|verif/i;
  function badSignin(cb) {
    try {
      chrome.storage.local.get([BAD_KEY, "applicationSessionId"], (r) => {
        const b = (r && r[BAD_KEY]) || {};
        const sid = (r && r.applicationSessionId) || "";
        cb(b.session === sid ? b.hosts || {} : {}, sid);
      });
    } catch (e) { cb({}, ""); }
  }
  // The company's Workday sign-in page (where "Forgot your password?" is).
  function loginUrl() {
    const m = /^\/([a-z]{2}-[A-Z]{2})\/([^/]+)/.exec(location.pathname);
    return m ? location.origin + "/" + m[1] + "/" + m[2] + "/login" : location.origin;
  }
  function rememberBad(why) {
    if (!BAD_RE.test(why)) return;
    const tenant = location.hostname.split(".")[0].toLowerCase();
    const password = /wrong email|password/i.test(why);
    try {
      chrome.storage.local.get(["lazyWdSignin", "lazyWdLastTry"], (r) => {
        const all = Object.assign({}, (r && r.lazyWdSignin) || {});
        const it = Object.assign({ failed: [] }, all[tenant] || {});
        const kind = ((r && r.lazyWdLastTry) || {})[tenant] || "server";
        if (password && !it.failed.includes(kind)) it.failed = it.failed.concat(kind);
        Object.assign(it, { login: loginUrl(), why: why.slice(0, 140), at: Date.now(), retry: false });
        all[tenant] = it;
        chrome.storage.local.set({ lazyWdSignin: all });
      });
    } catch (e) {}
    badSignin((hosts, sid) => {
      const was = hosts[location.hostname] && typeof hosts[location.hostname] === "object" ? hosts[location.hostname] : { n: 0 };
      const n = (was.n || 0) + 1;
      // Skip the company's other jobs once a second password failed too, or
      // straight away when the account is locked / needs its email verified.
      hosts[location.hostname] = { n, why: why.slice(0, 120), stop: !password || n >= 2 };
      try { chrome.storage.local.set({ [BAD_KEY]: { session: sid, hosts } }); } catch (e) {}
    });
  }

  function watch() {
    const wd = WD_HOST.test(location.hostname);
    const other = !wd && OTHER_HOST.test(location.hostname);
    if (!(wd && g.top === g) && !other) return; // Greenhouse forms may sit in a frame
    const site = (SITE_NAME.find(([re]) => re.test(location.hostname)) || [0, "The job site"])[1];
    const s = fresh(Date.now());
    const touch = (e) => { if (e.isTrusted) s.hands = Date.now(); };
    // Tells the run this tab is at work (parallelApply.js): it only saw
    // storage writes, and left 14 jobs after "5 minutes" of steady typing on
    // a long page (22 Dec 2026).
    let beat = 0;
    const alive = () => {
      const now = Date.now();
      if (now - beat < 25000 || (Math.max(s.busy, aiSeen(now)) < now - 25000 && s.moved < now - 25000)) return;
      beat = now;
      try { chrome.runtime.sendMessage({ type: "LAZY_ALIVE" }, () => void chrome.runtime.lastError); } catch (e) {}
    };
    document.addEventListener("click", (e) => {
      const b = !e.isTrusted && e.target && e.target.closest && e.target.closest('button,[role="button"]');
      if (b && (/^(pageFooterNextButton|bottom-navigation-next-button)$/.test(b.getAttribute("data-automation-id") || "") || /^\s*(save and continue|next|continue)\s*$/i.test(b.textContent || ""))) { s.presses = (s.presses || 0) + 1; s.pressedAt = Date.now(); }
    }, true);
    ["keydown", "mousedown", "touchstart"].forEach((t) => document.addEventListener(t, touch, true));
    // Events the automation fires (not the user's) on the form: it is busy.
    const work = (e) => { if (!e.isTrusted && e.target && e.target.nodeType === 1 && !(e.target.closest && e.target.closest("#lazy-panel,[id^=lazy],[class*=lazyapply]"))) s.busy = Date.now(); };
    ["input", "change", "click", "mouseup", "keydown", "focus"].forEach((t) => document.addEventListener(t, work, true));
    // Sign-in already failed on this company's Workday in this run.
    if (wd) badSignin((hosts) => {
      const was = hosts[location.hostname];
      const stop = was && (typeof was === "string" || was.stop);
      if (stop && !s.sent) s.early = "sign-in failed on this company's Workday earlier in this run (" + String(was.why || was).slice(0, 70) + "); see Workday sign-in problems on the Credentials page";
    });
    // Workday kept showing its error page at this company even after
    // refreshing: its other jobs wait for a later run (errorHold).
    if (wd) errorHold.check(location.hostname, (till) => {
      if (till && !s.sent && !s.early) s.early = "Workday keeps showing its error page at this company (\"Something went wrong\", even after refreshing). Not tried, so it stays open for a later run; its jobs resume after " + clock(till);
    });
    if (wd && resetState()) driveReset();
    // The run gives each job 5 minutes in all, too short for a Workday
    // application (sign-in, My Information, a long My Experience, questions):
    // on 14 Dec Regeneron and Coca-Cola ended "Application took too long" while
    // still moving on. Each new Workday step gives the job its 5 minutes again,
    // up to 20 minutes for the whole job; a step that stops moving is still
    // left by the rules above.
    let lastBar = "";
    const moreTime = () => {
      try {
        chrome.storage.local.get("jobTimeoutSet", (t) => {
          const j = t && t.jobTimeoutSet;
          if (!j || j.pausedAt) return;
          const first = j.firstAt || j.time || Date.now();
          if (Date.now() - first > STUCK.jobMax) return;
          chrome.storage.local.set({ jobTimeoutSet: Object.assign({}, j, { firstAt: first, time: Date.now() }) });
        });
      } catch (e) {}
    };
    let doneBefore = 0;
    const timer = setInterval(() => {
      alive();
      if (wd && !s.sent && /\/job\//.test(location.pathname) && alreadyApplied(document)) {
        if (++doneBefore >= 2) {
          s.sent = true;
          doneBefore = -20; // asked again a minute later when the run did not take it
          leave("you already applied to this job (Workday says so)", "already");
        }
        return;
      } else if (doneBefore > 0) doneBefore = 0;
      if (wd) {
        const bar = ((document.querySelector('[data-automation-id="progressBarActiveStep"]') || {}).textContent || "").replace(/\s+/g, " ").trim();
        if (bar && bar !== lastBar) { if (lastBar) moreTime(); lastBar = bar; }
      }
      if (wd && resetState()) { s.moved = s.busy = Date.now(); return; }
      if (wd) {
        const out = takeResetOutcome();
        if (out) {
          s.sent = true;
          leave((s.resetWhy || "sign-in / sign-up error: the saved password was refused") + " (password reset: " + out + ")");
          return;
        }
      }
      if (s.sent) return;
      if (wd && !s.early && blankAuth(Date.now())) return;
      let why = s.early || "";
      let p = null;
      if (!why)
      try { p = probe(document); s.ai = aiSeen(Date.now()); why = (wd ? step : stepOther)(s, p, Date.now()); } catch (e) { return; }
      if (wd && !why && p && !p.auth && !p.submitted) {
        const A = g.__lazyAnswers;
        why = hopeless(s, requiredNames(((document.body && document.body.innerText) || "").slice(0, 60000)), Date.now(), !!(A && A.dobDate && A.dobDate()));
        if (why) { s.sent = true; leave(why, "answer"); return; }
      }
      if (wd && p && p.submitted && !s.heldCleared) { s.heldCleared = true; errorHold.clear(location.hostname); }
      if (wd && p && !why && p.pageError === "banner") retryNext(p);
      if (!why) return;
      if (wd && why === "no progress for 45 s" && restartOnce()) return;
      if (wd && why === "Workday error page" && !s.early) {
        if (refreshForError()) return;
        why = "Workday error page (\"Something went wrong\", still there after refreshing " + ERR_RELOADS + " times)";
        errorHold.add(location.hostname);
      }
      s.sent = true;
      // The password was refused: reset it with "Forgot your password?" first.
      if (wd && !s.early && PW_REFUSED.test(why) && !s.resetTried) {
        s.resetTried = true;
        s.resetWhy = why;
        startReset().then((ok) => {
          if (!ok) leave(why);
        }, () => leave(why));
        return;
      }
      // "Verify your email": Workday's message is looked for in Gmail first
      // (wdVerify.js); the job is left only when none comes.
      if (wd && !s.early && /verif/i.test(why) && !s.verifyDone) {
        s.verifyDone = true;
        verifyEmail((r) => {
          if (r && r.ok) {
            Object.assign(s, fresh(Date.now()), { hands: s.hands, busy: Date.now(), early: "", verifyDone: true });
            return;
          }
          leave(why + (r && r.why ? " (" + r.why + ")" : ""));
        });
        return;
      }
      leave(why);
    }, STUCK.tick);
    // The filler sometimes never starts, or stops half-way (its page was
    // covered, a message went unanswered). The page is opened again once per
    // job so it can carry on from Workday's saved draft. Never on the review
    // step, on sign-in pages, or when an error is shown.
    function restartOnce() {
      try {
        const p = probe(document);
        const where = (self.__lazyWdSections && self.__lazyWdSections.stepName ? self.__lazyWdSections.stepName(document) : (document.querySelector('[data-automation-id="progressBarActiveStep"]') || {}).textContent) || "";
        if (p.auth || p.errors || p.dead || p.submitted || /review|submit/i.test(where)) return false;
        if (Array.from(document.querySelectorAll("button")).some((b) => /^submit\b/i.test((b.textContent || "").trim()))) return false;
        const key = "lazyRestarted:" + location.pathname.replace(/\/apply.*$/, "");
        if (sessionStorage.getItem(key)) return false;
        sessionStorage.setItem(key, "1");
        s.moved = Date.now(); // not opened again: the next 45 s decide
        // Only the tab of the run, and never once Submit was pressed: the background knows.
        chrome.runtime.sendMessage({ type: "LAZY_STUCK_RESTART" }, (r) => {
          if (chrome.runtime.lastError || !r || !r.ok) return;
          try { if (self.__lazyDbg) { self.__lazyDbg.log("stuck", "info", "Filling stopped: opening this page again once before leaving the job"); self.__lazyDbg.flush(); } } catch (e) {}
          setTimeout(() => location.reload(), 200);
        });
        return true;
      } catch (e) {
        return false;
      }
    }
    // "Errors Found: Something went wrong" over a form that is still there:
    // Workday failed to save the step. Next is pressed once more per step,
    // 5 s after the banner showed and the automation stopped working there.
    function retryNext(p) {
      const now = Date.now();
      s.retried = s.retried || {};
      if (s.retried[p.step] || now - Math.max(s.errSince || now, s.busy) < 5000 || now - s.hands < STUCK.hands) return;
      // Some tenants draw "Save and Continue" without either id (16 Dec live
      // run): the step's own button is then found by its words.
      const usable = (b) => b.getClientRects().length && !b.disabled && b.getAttribute("aria-disabled") !== "true" && !(b.closest && b.closest("#lazy-panel,[id^=lazy],[class*=lazyapply],[id^=jg-],[id^=ua-]"));
      const next = Array.from(document.querySelectorAll('[data-automation-id="pageFooterNextButton"],[data-automation-id="bottom-navigation-next-button"]')).find(usable)
        || Array.from(document.querySelectorAll('button,[role="button"]')).filter(usable)
          .find((b) => /^\s*(save and continue|next|continue)\s*$/i.test(b.textContent || ""));
      if (!next) return;
      s.retried[p.step] = true;
      s.moved = now;
      try { if (self.__lazyDbg) self.__lazyDbg.log("stuck", "info", "Workday said \"Something went wrong\" when saving this step; pressing \"" + (next.textContent || "Next").trim().slice(0, 30) + "\" once more"); } catch (e) {}
      ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach((t) => next.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window })));
    }
    // The "Create Account/Sign In" step with no box on it: Workday's account
    // settings did not load (it answered 429 when this computer had sent many
    // requests; 10 Dec live run, Johnson Controls). A reload draws the form,
    // so the page is loaded again once per job before the job is given up.
    function blankAuth(now) {
      try {
        if (!/\/apply/.test(location.pathname)) { s.blankSince = 0; return false; }
        const act = document.querySelector('[data-automation-id="progressBarActiveStep"]');
        const auth = act && /create account|sign in/i.test(act.textContent || "");
        const boxes = Array.from(document.querySelectorAll("input, textarea, select")).filter((e) => e.type !== "hidden" && e.getClientRects().length && !(e.closest && e.closest("#lazy-panel,[id^=lazy],[class*=lazyapply]")));
        if (!auth || boxes.length) { s.blankSince = 0; return false; }
        if (!s.blankSince) s.blankSince = now;
        if (now - s.blankSince < STUCK.blank) return false;
        const key = "lazyWdBlankReload:" + location.pathname.replace(/\/apply.*$/, "");
        if (sessionStorage.getItem(key)) return false;
        sessionStorage.setItem(key, "1");
        Object.assign(s, fresh(now), { hands: s.hands, busy: s.busy, early: "", sent: true });
        chrome.runtime.sendMessage({ type: "LAZY_STUCK_RESTART" }, (r) => {
          if (chrome.runtime.lastError || !r || !r.ok) { s.sent = false; return; }
          try { if (self.__lazyDbg) { self.__lazyDbg.log("stuck", "info", "Workday's sign-in step drew no form (its account settings did not load): loading the page again"); self.__lazyDbg.flush(); } } catch (e) {}
          setTimeout(() => location.reload(), 1000);
        });
        return true;
      } catch (e) {
        return false;
      }
    }
    // Workday's error page says "Please refresh the page and then try again":
    // it is refreshed up to ERR_RELOADS times per job (the second time after a
    // longer pause) before the job is left. Only the run's own tab, never
    // once Submit was pressed: the background says.
    function refreshForError() {
      try {
        const key = "lazyWdErrReload:" + location.pathname.replace(/\/apply.*$/, "");
        const n = Number(sessionStorage.getItem(key) || 0);
        if (n >= ERR_RELOADS) return false;
        sessionStorage.setItem(key, String(n + 1));
        Object.assign(s, fresh(Date.now()), { hands: s.hands, busy: s.busy, early: "", sent: true });
        chrome.runtime.sendMessage({ type: "LAZY_STUCK_RESTART" }, (r) => {
          if (chrome.runtime.lastError || !r || !r.ok) { s.sent = false; return; }
          const wait = n === 0 ? 1500 : 12000;
          try { if (self.__lazyDbg) { self.__lazyDbg.log("stuck", "info", "Workday error page (\"Something went wrong, please refresh\"): refreshing the page (" + (n + 1) + " of " + ERR_RELOADS + ") in " + Math.round(wait / 1000) + " s"); self.__lazyDbg.flush(); } } catch (e) {}
          setTimeout(() => location.reload(), wait);
        });
        return true;
      } catch (e) {
        return false;
      }
    }
    function leave(why, kind) {
      if (wd && !s.early && !kind) rememberBad(why);
      try { if (self.__lazyDbg) { self.__lazyDbg.log("stuck", "warn", site + " stuck, asking to skip: " + why); self.__lazyDbg.snapshot("Stuck: " + why); self.__lazyDbg.flush(); } } catch (e) {}
      try {
        chrome.runtime.sendMessage({ type: "LAZY_STUCK_SKIP", reason: why, kind: kind || undefined, site, url: location.href.slice(0, 300) }, (r) => {
          void chrome.runtime.lastError;
          // The run is over, or this tab is not one of its tabs: asked three
          // times, then no more (Danaher, 22 Dec: 54 times after its job was done).
          const over = r && !r.skipped && !r.paused && (/not the automation tab/.test(r.why || "") || r.over);
          s.refusals = over ? (s.refusals || 0) + 1 : 0;
          if ((r && r.skipped) || s.refusals >= 3) {
            clearInterval(timer);
          } else {
            // Paused, or not a run's tab: start counting again.
            Object.assign(s, fresh(Date.now()), { hands: s.hands, busy: s.busy, early: "" });
          }
        });
      } catch (e) {
        clearInterval(timer); // the extension was reloaded
      }
    }
  }

  // ------------------------------------------- company error hold --
  // {host: {n, at, till}}: jobs left on Workday's error page after refreshing.
  // Two within 30 min at one company hold its other jobs for 30 min.
  const ERR_RELOADS = 2;
  const HOLD_KEY = "lazyWdErrorHold", HOLD_MS = 30 * 60000;
  const clock = (t) => { const d = new Date(t); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
  const errorHold = {
    check(host, cb) {
      try { chrome.storage.local.get(HOLD_KEY, (r) => { const it = ((r && r[HOLD_KEY]) || {})[host]; cb(it && it.till > Date.now() ? it.till : 0); }); } catch (e) { cb(0); }
    },
    add(host) {
      try {
        chrome.storage.local.get(HOLD_KEY, (r) => {
          const all = Object.assign({}, (r && r[HOLD_KEY]) || {});
          const now = Date.now();
          const was = all[host] && now - all[host].at < HOLD_MS ? all[host] : { n: 0 };
          const it = { n: was.n + 1, at: now, till: 0 };
          if (it.n >= 2) it.till = now + HOLD_MS;
          all[host] = it;
          chrome.storage.local.set({ [HOLD_KEY]: all });
        });
      } catch (e) {}
    },
    clear(host) {
      try { chrome.storage.local.get(HOLD_KEY, (r) => { const all = Object.assign({}, (r && r[HOLD_KEY]) || {}); if (all[host]) { delete all[host]; chrome.storage.local.set({ [HOLD_KEY]: all }); } }); } catch (e) {}
    },
  };

  // ------------------------------------------------ verify by email --
  const VERIFY_KEY = "lazyWdVerifyTried"; // {tenant: when}: one try per company per 30 min
  const dbg = (lvl, msg) => { try { if (self.__lazyDbg) self.__lazyDbg.log("job", lvl, "Workday: " + msg); } catch (e) {} };
  const isVisible = (el) => !!(el && (el.offsetParent || (el.getClientRects && el.getClientRects().length)));
  // The box Workday asks a code in, and the button that sends it.
  function codeBox() {
    for (const el of document.querySelectorAll("input:not([type=hidden]):not([type=password]):not([type=checkbox])")) {
      if (!isVisible(el) || el.getAttribute("data-automation-id") === "beecatcher" || el.getAttribute("data-automation-id") === "email") continue;
      const f = el.closest('[data-automation-id^="formField"]') || el.parentElement;
      const said = [el.getAttribute("aria-label"), el.getAttribute("placeholder"), el.getAttribute("data-automation-id"), el.name, f && f.textContent].join(" ");
      if (/\b(verification|security|one[- ]time|access)?\s*(code|passcode|pin)\b/i.test(said)) return el;
    }
    return null;
  }
  function typeCode(code) {
    const box = codeBox();
    if (!box) return false;
    const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    box.focus();
    d.set.call(box, code);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.dispatchEvent(new Event("change", { bubbles: true }));
    box.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    const btn = Array.from(document.querySelectorAll('button, [role="button"]')).filter(isVisible)
      .find((b) => /^(verify|submit|continue|confirm|sign in|next)\b/i.test((b.textContent || b.getAttribute("aria-label") || "").trim()));
    if (btn) setTimeout(() => btn.click(), 400);
    return true;
  }
  function forgetBad() {
    const tenant = location.hostname.split(".")[0].toLowerCase();
    try {
      chrome.storage.local.get(["lazyWdSignin", BAD_KEY], (r) => {
        const all = Object.assign({}, (r && r.lazyWdSignin) || {});
        if (all[tenant] && /verif/i.test(all[tenant].why || "")) delete all[tenant];
        const bad = (r && r[BAD_KEY]) || {};
        if (bad.hosts && bad.hosts[location.hostname] && /verif/i.test(String(bad.hosts[location.hostname].why || bad.hosts[location.hostname]))) delete bad.hosts[location.hostname];
        chrome.storage.local.set({ lazyWdSignin: all, [BAD_KEY]: bad });
      });
    } catch (e) {}
  }
  const RESEND_RE = /request a (new )?verification (e-?mail|link)|resend (the )?(account )?(verification|activation)( e-?mail| link)?|send (the |a )?(verification|activation) (e-?mail|link) again|send (verification|activation) (e-?mail|link)/i;
  function resendVerification() {
    try {
      const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const els = [...document.querySelectorAll('button, a, [role="button"], [role="link"], [data-automation-id*="esend" i], [data-automation-id*="verification" i]')].filter(shown);
      const hit = els.find((el) => /resend|verification/i.test(el.getAttribute("data-automation-id") || "") && !/^(email|password|verifyPassword)$/i.test(el.getAttribute("data-automation-id") || ""))
        || els.find((el) => RESEND_RE.test((el.textContent || "").replace(/\s+/g, " ").trim()) && (el.textContent || "").length < 120);
      if (!hit) return "";
      ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach((t) => hit.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window })));
      return (hit.textContent || hit.getAttribute("data-automation-id") || "").replace(/\s+/g, " ").trim().slice(0, 60);
    } catch (e) {
      return "";
    }
  }
  function verifyEmail(done) {
    const tenant = location.hostname.split(".")[0].toLowerCase();
    let once = false;
    const finish = (r) => { if (!once) { once = true; done(r); } };
    try {
      chrome.storage.local.get(VERIFY_KEY, (r) => {
        const tried = Object.assign({}, (r && r[VERIFY_KEY]) || {});
        if (tried[tenant] && Date.now() - tried[tenant] < 30 * 60000) return finish({ ok: false, why: "its email was already looked for in Gmail" });
        tried[tenant] = Date.now();
        chrome.storage.local.set({ [VERIFY_KEY]: tried });
        const box = document.querySelector('input[data-automation-id="email"]');
        const email = (box && box.value) || "";
        // "Verify your account before you sign in or request a verification
        // email": Workday sends nothing until that request is made, so the
        // inbox stayed empty for 2 minutes. Ask for the email first.
        const asked = resendVerification();
        dbg("info", (asked ? "asked Workday to send the verification email again (\"" + asked + "\"); " : "") + "asked to verify the email: looking for its message in Gmail (up to 2 min)");
        // The run's per-job timer would end the job while the email is awaited.
        const keep = setInterval(() => {
          try {
            chrome.storage.local.get("jobTimeoutSet", (t) => {
              if (t && t.jobTimeoutSet) chrome.storage.local.set({ jobTimeoutSet: Object.assign({}, t.jobTimeoutSet, { time: Date.now() }) });
            });
          } catch (e) {}
        }, 20000);
        chrome.runtime.sendMessage({ type: "LAZY_WD_VERIFY", tenant, email, since: Date.now() }, (res) => {
          void chrome.runtime.lastError;
          clearInterval(keep);
          res = res || { ok: false, why: "no answer from the background" };
          if (!res.ok) return finish(res);
          forgetBad();
          if (res.code) {
            if (typeCode(res.code)) { dbg("info", "typed the code from Workday's email"); return finish({ ok: true }); }
            return finish({ ok: false, why: "a code came by email but no box to type it was found" });
          }
          dbg("info", "opened the verification link from Workday's email; signing in again");
          finish({ ok: true });
          setTimeout(() => location.reload(), 1200);
        });
      });
    } catch (e) {
      finish({ ok: false, why: "extension reloaded" });
    }
  }


  // ------------------------------------------------ password reset --
  // An account made at this company before (by AI Apply, by hand, by an older
  // run) has another password, so Workday refuses LazyApply's, and its "Create
  // Account" answers with the same "wrong email address or password". On 7 Dec
  // that ended 164 jobs at 63 companies. Workday's own "Forgot your password?"
  // fixes it: the reset email is read in Gmail (wdVerify.js), the password
  // LazyApply uses for new accounts is set on Workday's page, that account is
  // saved for the company, and the job goes on. Once per company per day, only
  // in the run's own tab, never after Submit.
  const RESET_KEY = "lazyWdResetTried"; // {tenant: when}
  const RESET_SS = "lazyWdReset"; // this tab: {stage, tenant, email, back, at}
  const RESET_OUT = "lazyWdResetOut"; // this tab: why a reset ended without success
  const RESET_DAY = 24 * 3600000, RESET_TRIES = 4, RESET_MAX = 6 * 60000;
  const PW_REFUSED = /wrong email address or password|account might be locked|account (is |has been )?locked/i;
  const tenantOf = () => location.hostname.split(".")[0].toLowerCase();
  const sget = (keys) => new Promise((res) => { try { chrome.storage.local.get(keys, (r) => res((!chrome.runtime.lastError && r) || {})); } catch (e) { res({}); } });
  const sset = (o) => { try { chrome.storage.local.set(o); } catch (e) {} };
  function resetState() {
    try {
      const r = JSON.parse(sessionStorage.getItem(RESET_SS) || "null");
      return r && Date.now() - r.at < RESET_MAX && r.tenant === tenantOf() ? r : null;
    } catch (e) { return null; }
  }
  const saveReset = (r) => { try { r ? sessionStorage.setItem(RESET_SS, JSON.stringify(r)) : sessionStorage.removeItem(RESET_SS); } catch (e) {} };
  function takeResetOutcome() {
    try { const o = sessionStorage.getItem(RESET_OUT); if (o) sessionStorage.removeItem(RESET_OUT); return o || ""; } catch (e) { return ""; }
  }
  function endReset(why) {
    saveReset(null);
    try { sessionStorage.setItem(RESET_OUT, why); } catch (e) {}
    dbg("warn", "password reset did not finish: " + why);
  }
  function setValue(el, v) {
    const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    try { el.focus(); } catch (e) {}
    d.set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  }
  // Workday's buttons are often covered by a click_filter overlay that takes the click.
  function press(el) {
    const cover = el.parentElement && el.parentElement.querySelector('[data-automation-id="click_filter"]');
    const t = cover && isVisible(cover) ? cover : el;
    ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach((k) => t.dispatchEvent(new MouseEvent(k, { bubbles: true, cancelable: true, view: window })));
  }
  const shownAll = (sel) => Array.from(document.querySelectorAll(sel)).filter(isVisible);
  const btnText = (b) => (b.textContent || b.getAttribute("aria-label") || b.value || "").replace(/\s+/g, " ").trim();
  function findButton(ids, re) {
    for (const id of ids) { const b = shownAll('[data-automation-id="' + id + '"]')[0]; if (b) return b; }
    // Never the site's own menu: S&P Global has "Submit A General Application"
    // up there, which was pressed for the reset form's Submit and left the page
    // (28 and 29 Dec 2026).
    const all = shownAll('button, [role="button"], input[type="submit"]').filter((b) => btnText(b).length < 40 && re.test(btnText(b)) && !b.closest('nav, header, footer, [role="navigation"], [role="banner"], [data-automation-id^="navigationItem"], [data-automation-id="header"], #lazy-panel') && !/application|job|profile|\bcv\b|resume/i.test(btnText(b)));
    const box = emailBox() || passwordBoxes()[0];
    for (let n = box && box.parentElement; n && n !== document.body; n = n.parentElement) { const b = all.find((x) => n.contains(x)); if (b) return b; }
    return all[0] || null;
  }
  const emailBox = () => shownAll('input[data-automation-id="email"], input[type="email"]')[0] || null;
  const passwordBoxes = () => shownAll('input[type="password"]');
  function newPassword() {
    const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#$%*?"];
    const all = sets.join(""), rnd = new Uint32Array(16);
    crypto.getRandomValues(rnd);
    const out = sets.map((set, i) => set[rnd[i] % set.length]);
    for (let i = 4; i < 16; i++) out.push(all[rnd[i] % all.length]);
    return out.sort(() => (crypto.getRandomValues(new Uint8Array(1))[0] & 1) - 0.5).join("");
  }
  // The password set by the reset: the sign-in on the Credentials page, or the
  // one this browser makes for new job-site accounts (atsControls.js).
  async function resetPasswordToUse() {
    const r = await sget(["lazyUserAtsCredentials", "lazyAtsPassword"]);
    const c = r.lazyUserAtsCredentials;
    if (c && typeof c.password === "string" && c.password) return c.password;
    if (typeof r.lazyAtsPassword === "string" && r.lazyAtsPassword) return r.lazyAtsPassword;
    const pw = newPassword();
    sset({ lazyAtsPassword: pw });
    return pw;
  }
  async function resetEmail() {
    const box = emailBox();
    if (box && /@/.test(box.value || "")) return box.value.trim();
    const r = await sget(["workdayEmail", "lazyUserAtsCredentials"]);
    const own = String(r.workdayEmail || "").trim();
    if (own && !/@lazyapply[.]/i.test(own)) return own;
    const c = r.lazyUserAtsCredentials;
    return (c && typeof c.email === "string" && c.email.trim()) || "";
  }
  // Where to come back to: the job (Workday's sign-in page carries it in ?redirect=).
  function backUrl() {
    try {
      const red = new URL(location.href).searchParams.get("redirect");
      if (red && red.charAt(0) === "/") return location.origin + red;
    } catch (e) {}
    return location.href;
  }
  const runTab = () => new Promise((res) => {
    try { chrome.runtime.sendMessage({ type: "LAZY_STUCK_RESTART" }, (r) => { void chrome.runtime.lastError; res(!!(r && r.ok)); }); } catch (e) { res(false); }
  });
  // Starts the reset on a sign-in page that refused the password. False when it cannot start.
  async function startReset() {
    const tenant = tenantOf();
    const tried = (await sget(RESET_KEY))[RESET_KEY] || {};
    if (tried[tenant] && Date.now() - tried[tenant] < RESET_DAY) return false;
    const link = findButton(["forgotPasswordLink"], /^(forgot(ten)? (your )?password|reset (your )?password|passwort vergessen|mot de passe oubli|¿?has olvidado|¿?olvid|esqueceu|password dimenticata|wachtwoord vergeten|nie pami[ęe]tasz)/i);
    if (!link) return false;
    const email = await resetEmail();
    if (!email) return false;
    if (!(await runTab())) return false;
    sset({ [RESET_KEY]: Object.assign({}, tried, { [tenant]: Date.now() }) });
    saveReset({ stage: "forgot", tenant, email, back: backUrl(), at: Date.now(), since: Date.now() });
    dbg("info", "the saved password was refused here (an account made before has another one): resetting it with Workday's \"Forgot your password?\"");
    press(link);
    driveReset();
    return true;
  }
  const RESET_OK = /password (has been|was|is) (successfully )?(reset|changed|updated)|password (reset|change|update) (was )?successful/i;
  let driving = 0;
  function driveReset() {
    if (driving) return;
    let asked = false, linkSince = 0, doneSince = 0, keepAt = 0, nudged = 0, typedAt = 0, typings = 0;
    const saveButton = () => findButton(["resetPasswordButton", "resetPasswordSave", "resetPasswordSubmit", "changePasswordSubmitButton", "resetPasswordSubmitButton", "createAccountSubmitButton", "signInSubmitButton"], /^(reset( my)? password|change password|set password|save|submit|continue|confirm|update)\b/i);
    driving = setInterval(async () => {
      const r = resetState();
      if (!r) { clearInterval(driving); driving = 0; return; }
      const now = Date.now();
      // The run's per-job timer would end the job while the email is awaited.
      if (now - keepAt > 20000) {
        keepAt = now;
        try { chrome.storage.local.get("jobTimeoutSet", (t) => { if (t && t.jobTimeoutSet) chrome.storage.local.set({ jobTimeoutSet: Object.assign({}, t.jobTimeoutSet, { time: Date.now() }) }); }); } catch (e) {}
      }
      if (r.stage === "forgot") {
        const box = emailBox();
        if (box && !passwordBoxes().length) {
          if ((box.value || "").trim().toLowerCase() !== r.email.toLowerCase()) setValue(box, r.email);
          const send = findButton(["resetPasswordSubmit", "resetPasswordSubmitButton", "forgotPasswordSubmitButton", "passwordResetSubmitButton"], /^(reset( my)? password|submit|send( reset)?( link| email)?|continue|request)\b/i);
          if (!send) { if (now - r.at > 20000) endReset("the reset form had no button to send it"); return; }
          press(send);
          Object.assign(r, { stage: "mail", since: now });
          saveReset(r);
          dbg("info", "asked Workday to email a password reset to " + r.email.replace(/^(.).*(@.*)$/, "$1…$2") + "; looking for it in Gmail (up to 2 min)");
        } else if (now - r.at > 20000) endReset("Workday's \"Forgot your password?\" form did not open");
        return;
      }
      if (r.stage === "mail") {
        // CrowdStrike, 22 Dec: no email will come, so none is waited for.
        const no = /failed to initiate (the )?password reset[^.]*|password reset (is )?(not available|disabled)[^.]*|unable to (reset|send)[^.]{0,60}password[^.]*/i.exec(((document.body && document.body.innerText) || "").slice(0, 8000));
        if (no) return endReset("Workday would not send a reset email here (\"" + no[0].trim().slice(0, 100) + "\")");
        if (asked) return;
        asked = true;
        chrome.runtime.sendMessage({ type: "LAZY_WD_VERIFY", tenant: r.tenant, email: r.email, since: r.since, purpose: "reset" }, async (res) => {
          void chrome.runtime.lastError;
          const cur = resetState();
          if (!cur || cur.stage !== "mail") return;
          if (!res || !res.ok || !res.url) return endReset((res && res.why) || "no reset email came");
          // Saved before the link opens, so whatever signs in next uses the new password.
          const pw = await resetPasswordToUse();
          const st = await sget(["lazyAtsAccounts", "lazyWdSignin", BAD_KEY]);
          const accounts = Object.assign({}, st.lazyAtsAccounts || {}, { ["workday:" + cur.tenant]: { email: cur.email, password: pw, at: Date.now(), reset: true } });
          const issues = Object.assign({}, st.lazyWdSignin || {});
          delete issues[cur.tenant];
          const bad = st[BAD_KEY] || {};
          if (bad.hosts) delete bad.hosts[location.hostname];
          sset({ lazyAtsAccounts: accounts, lazyWdSignin: issues, [BAD_KEY]: bad });
          Object.assign(cur, { stage: "link", at: Date.now() });
          saveReset(cur);
          dbg("info", "opening the password reset link from Gmail on this tab");
          setTimeout(() => { location.href = res.url; }, 300);
        });
        return;
      }
      if (r.stage === "link") {
        if (!linkSince) linkSince = now;
        const boxes = passwordBoxes();
        const onReset = /\/passwordreset\//i.test(location.pathname);
        // The new password counts only once Workday says so: it leaves the
        // reset page ("Password has been reset" on its Sign In page). Seen live
        // (10 Dec): the page had loaded without its account settings (Workday
        // answered 429), its Submit did nothing, and the old code went back to
        // sign in with a password Workday never took. The link stays valid
        // until used, so the page is loaded again and the password sent again.
        if (r.pressedAt) {
          const said = ((document.body && document.body.innerText) || "").replace(/\s+/g, " ");
          if (!onReset || /password has been (reset|changed|updated)|password (was|is) (reset|changed|updated)/i.test(said)) {
            Object.assign(r, { stage: "done", at: now });
            delete r.pressedAt;
            saveReset(r);
            dbg("info", "Workday confirmed the new password");
            return;
          }
          const err = shownAll('[data-automation-id="errorMessage"],[role="alert"]').map((e) => (e.innerText || "").trim()).filter(Boolean).join(" | ");
          if (err && /password|expired|invalid|used/i.test(err)) return endReset("Workday refused the new password (\"" + err.slice(0, 120) + "\")");
          // No answer yet: the button itself, then Enter, on the page as it is.
          const waited = now - r.pressedAt;
          if (waited > 4000 && nudged < 1) { nudged = 1; const b = saveButton(); if (b) { try { b.click(); } catch (e) {} } }
          if (waited > 8000 && nudged < 2) {
            nudged = 2;
            const last = boxes[boxes.length - 1];
            if (last) { try { last.focus(); } catch (e) {} for (const t of ["keydown", "keypress", "keyup"]) last.dispatchEvent(new KeyboardEvent(t, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true })); }
          }
          if (waited < 14000) return;
          r.tries = (r.tries || 0) + 1;
          delete r.pressedAt;
          const b = saveButton();
          dbg("info", "reset page after no answer: " + boxes.length + " password box(es), " + boxes.filter((x) => x.value).length + " filled, button " + (b ? "\"" + btnText(b).slice(0, 30) + "\"" + (b.disabled || b.getAttribute("aria-disabled") === "true" ? " (greyed out)" : "") : "missing") + (err ? ", message: " + err.slice(0, 120) : ", no message"));
          if (r.tries >= RESET_TRIES) return endReset("Workday's reset page did not take the new password after " + RESET_TRIES + " tries");
          r.at = now;
          saveReset(r);
          // Each wait is longer: Workday answers too many quick loads with nothing.
          const rest = r.tries * 4000;
          dbg("warn", "Workday's reset page did not answer; loading it again in " + rest / 1000 + " s (try " + (r.tries + 1) + " of " + RESET_TRIES + ")");
          clearInterval(driving);
          setTimeout(() => location.reload(), rest);
          return;
        }
        if (boxes.length) {
          const pw = await resetPasswordToUse();
          const box = emailBox();
          if (box && !(box.value || "").trim()) setValue(box, r.email);
          // Typed, then sent a second later, once the page has taken it in: sent
          // at once, the page still thought the boxes were empty and did nothing.
          if (!typedAt || boxes.some((b) => b.value !== pw)) {
            if (++typings > 6) return endReset("Workday's reset page kept emptying the password boxes");
            for (const b of boxes) setValue(b, pw);
            typedAt = now;
            return;
          }
          const save = saveButton();
          if (!save) { if (now - linkSince > 20000) endReset("the reset page had no button to save the new password"); return; }
          press(save);
          // From the second try on, the button itself is pressed too.
          if (r.tries) { try { save.click(); } catch (e) {} }
          Object.assign(r, { pressedAt: now, at: now });
          saveReset(r);
          dbg("info", "new password typed on Workday's reset page; waiting for Workday to confirm it");
          return;
        }
        // The reset page drew no form (its settings did not load): load it again, once.
        if (onReset && now - linkSince > 15000 && !r.blankReload) {
          Object.assign(r, { blankReload: true, at: now });
          saveReset(r);
          dbg("warn", "Workday's reset page drew no form; loading it again");
          location.reload();
          return;
        }
        // An activation-only link ("confirm your email"): nothing to type.
        if (!onReset && now - linkSince > 15000) { Object.assign(r, { stage: "done", at: now }); saveReset(r); }
        else if (now - linkSince > 30000) endReset("Workday's reset page drew no form");
        return;
      }
      if (r.stage === "done") {
        if (!doneSince) doneSince = now;
        if (now - doneSince < 5000) return;
        // Workday's own confirmation ("Password has been reset") shows in an
        // alert box on its Sign In page: that is success, not a refusal. It
        // ended Genesys and Regeneron jobs on 14 Dec right after a good reset.
        const said = shownAll('[data-automation-id="errorMessage"],[role="alert"]').map((e) => (e.innerText || "").trim()).filter((t) => t && !RESET_OK.test(t)).join(" | ");
        if (/password/i.test(said) && passwordBoxes().length) return endReset("Workday did not take the new password (\"" + said.slice(0, 120) + "\")");
        saveReset(null);
        dbg("info", "password reset done; back to the job to sign in with the new password");
        if (r.back && r.back !== location.href) location.href = r.back;
        else location.reload();
      }
    }, 1000);
  }

  g.__lazyStuck = { hopeless, probe, aiSeen, step, stepOther, fresh, STUCK, codeBox, resendVerification, errorHold, ERR_RELOADS, startReset, resetState, PW_REFUSED };
  try { watch(); } catch (e) {}
})();
