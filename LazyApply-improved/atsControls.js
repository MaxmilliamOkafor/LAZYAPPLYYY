/*
 * Safer Workday form controls for the application script.
 *
 * The application script fills Workday dropdowns, search lists and date
 * boxes. This file runs before it and gives it a few careful helpers, using
 * methods from the user's own Workday engine:
 *
 *  - Dropdowns: pick the option that really matches the answer, and if none
 *    does, close the list and pick nothing. (Before, it clicked the FIRST
 *    option when nothing matched, which could answer "Yes" to a sponsorship
 *    or veteran question that was never answered.)
 *  - "Yes"/"No" answers only match options that start with yes/no, so "No"
 *    can no longer pick "Not applicable" or "None of the above".
 *  - Search lists (school, field of study): if no result shares a word with
 *    the answer, nothing is picked, instead of the first unrelated school.
 *  - Date boxes: typed in a way Workday's React fields accept (native value
 *    setter + input events + arrow-key nudge), and checked afterwards.
 *
 * Nothing here sends data anywhere; it only works on the page in front of it.
 */
(function () {
  "use strict";
  const g = typeof globalThis !== "undefined" ? globalThis : window;
  if (g.__lazyAts) return;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const SYNONYMS = [
    [/\bu\.?s\.?a?\.?\b|\bunited states of america\b/g, "united states"],
    [/\bu\.?k\.?\b|\bgreat britain\b/g, "united kingdom"],
    [/\bdon'?t\b/g, "do not"],
    [/\bwon'?t\b/g, "will not"],
    [/\bi'?m\b/g, "i am"],
  ];
  function norm(s) {
    let t = String(s == null ? "" : s).toLowerCase().normalize("NFKC").replace(/[’']/g, "'").trim();
    for (const [rx, rep] of SYNONYMS) t = t.replace(rx, rep);
    t = t.normalize("NFD").replace(/[̀-ͯ]+/g, "");
    return t.replace(/[^a-z0-9+ ]+/g, " ").replace(/\s+/g, " ").trim();
  }

  // Ported from the Workday engine (dom.ts similarity).
  function similarity(a, b) {
    const x = norm(a);
    const y = norm(b);
    if (!x || !y) return 0;
    if (x === y) return 1;
    if (y.startsWith(x + " ") || x.startsWith(y + " ")) return 0.92;
    if ((" " + y + " ").includes(" " + x + " ") || (" " + x + " ").includes(" " + y + " ")) return 0.85;
    const tx = new Set(x.split(" "));
    const ty = new Set(y.split(" "));
    let inter = 0;
    tx.forEach((t) => ty.has(t) && inter++);
    return inter / Math.max(tx.size, ty.size);
  }

  const PLACEHOLDER = /^(select one|select|select an option|choose one|please select|make a selection|-+ ?make a selection ?-+|none selected)$/;
  const DECLINE = /(decline|do not wish|prefer not|not wish to|choose not|rather not|do not want to (answer|disclose|identify)|not to (answer|disclose|say|identify)|self identify|no answer)/;
  const yesNo = (s) => {
    const w = norm(s).split(" ")[0];
    return w === "yes" ? "yes" : w === "no" ? "no" : "";
  };

  /** Index of the option that matches `answer`, or -1 when none really does. */
  function matchIndex(options, answer, min) {
    min = min == null ? 0.6 : min;
    const want = norm(answer);
    if (!want || !Array.isArray(options)) return -1;
    const texts = options.map((o) => norm(o));
    const ok = (i) => texts[i] && !PLACEHOLDER.test(texts[i]);
    let i = texts.findIndex((t, k) => ok(k) && t === want);
    if (i !== -1) return i;
    // A plain yes/no answer only fits options that begin with yes/no.
    const yn = /^(yes|no)\b/.test(want) && want.split(" ").length <= 2 ? yesNo(want) : "";
    if (yn) {
      const hits = texts.map((t, k) => (ok(k) && yesNo(t) === yn ? k : -1)).filter((k) => k !== -1);
      if (!hits.length) return -1;
      return hits.sort((a, b) => texts[a].length - texts[b].length)[0];
    }
    // A decline answer picks the decline option.
    if (DECLINE.test(want)) {
      const d = texts.findIndex((t, k) => ok(k) && DECLINE.test(t));
      if (d !== -1) return d;
    }
    let best = -1;
    let score = 0;
    texts.forEach((t, k) => {
      if (!ok(k)) return;
      // Answers for a yes/no style option set must agree on yes/no.
      if (yesNo(want) && yesNo(t) && yesNo(want) !== yesNo(t)) return;
      const s = similarity(want, t);
      if (s > score || (s === score && best !== -1 && s > 0 && t.length < texts[best].length)) {
        score = s;
        best = k;
      }
    });
    return score >= min ? best : -1;
  }

  const textOf = (el) => (el ? (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim() : "");

  /** The best option element for `answer`, or null. */
  function bestNode(nodes, answer, min) {
    const list = Array.from(nodes || []);
    const i = matchIndex(list.map(textOf), answer, min);
    return i === -1 ? null : list[i];
  }

  /** Does any word (4+ letters) of the answer appear in the option? */
  function sharesWord(option, answer) {
    const o = new Set(norm(option).split(" "));
    return norm(answer)
      .split(" ")
      .some((w) => w.length >= 4 && o.has(w));
  }

  function escapeKey(el) {
    for (const t of ["keydown", "keyup"]) {
      const ev = new KeyboardEvent(t, { key: "Escape", code: "Escape", bubbles: true, cancelable: true });
      try {
        Object.defineProperty(ev, "keyCode", { get: () => 27 });
      } catch (e) {}
      (el || document.body).dispatchEvent(ev);
    }
  }

  function listOpen(btn) {
    const id = btn && btn.getAttribute && btn.getAttribute("aria-controls");
    const byId = id && document.getElementById(id);
    if (byId && byId.offsetParent !== null) return true;
    return btn && btn.getAttribute && btn.getAttribute("aria-expanded") === "true";
  }

  /** Close a dropdown's list without choosing anything. */
  async function closeList(btn) {
    try {
      escapeKey(btn);
      escapeKey(document.activeElement);
      await sleep(120);
      if (listOpen(btn)) {
        btn.click();
        await sleep(120);
      }
    } catch (e) {}
  }

  const nativeSet = (el, v) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const d = Object.getOwnPropertyDescriptor(proto, "value");
    if (d && d.set) d.set.call(el, v);
    else el.value = v;
  };

  /** Set a Workday date part (month/day/year spin box) so React keeps it. */
  async function setSpin(seg, value, force) {
    if (!seg) return false;
    const v = String(value == null ? "" : value).trim();
    if (!v) return false;
    const clean = () => String(seg.value || seg.getAttribute("aria-valuenow") || "").replace(/^0+/, "");
    const want = v.replace(/^0+/, "");
    if (clean() === want && !force) return true;
    try {
      seg.focus();
      seg.dispatchEvent(new FocusEvent("focus", { bubbles: true }));
      // Typed the way a keyboard does: the page hears that for certain
      // (a value only set in the box was shown but never taken).
      try {
        if (seg.select) seg.select();
        if (document.execCommand("insertText", false, v) && clean() === want) {
          seg.dispatchEvent(new FocusEvent("blur", { bubbles: false }));
          seg.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
          await sleep(60);
          return true;
        }
      } catch (e) {}
      // Digits as key presses first: Workday's boxes listen for them.
      for (const ch of v) {
        seg.dispatchEvent(new KeyboardEvent("keydown", { key: ch, code: "Digit" + ch, bubbles: true, cancelable: true }));
        seg.dispatchEvent(new KeyboardEvent("keyup", { key: ch, code: "Digit" + ch, bubbles: true }));
        await sleep(25);
      }
      if (clean() !== want) {
        nativeSet(seg, v);
        seg.dispatchEvent(new Event("input", { bubbles: true }));
        seg.dispatchEvent(new Event("change", { bubbles: true }));
        await sleep(40);
      }
      // Some boxes revert a set value but honour arrow keys: step to it.
      const target = Number(want);
      if (clean() !== want && Number.isFinite(target) && target > 0 && target < 3000) {
        const arrow = (up) => {
          const k = up ? "ArrowUp" : "ArrowDown";
          const kc = up ? 38 : 40;
          for (const t of ["keydown", "keyup"]) {
            const e = new KeyboardEvent(t, { key: k, code: k, bubbles: true, cancelable: true });
            try {
              Object.defineProperty(e, "keyCode", { get: () => kc });
            } catch (x) {}
            seg.dispatchEvent(e);
          }
        };
        const start = clean();
        arrow(true);
        await sleep(15);
        if (clean() !== start) {
          for (let i = 0; i < 120 && clean() !== want; i++) {
            arrow(Number(clean() || 0) < target);
            await sleep(10);
          }
        }
      }
      seg.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
      seg.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); // the one React listens to
    } catch (e) {}
    return clean() === want;
  }

  /** [[box, value], ...] one after another (month, day, year). */
  async function setDateParts(parts, force) {
    for (const [el, v] of parts || []) if (el) await setSpin(el, v, force);
    await sleep(300);
  }

  /**
   * The ATS's own "application submitted" marker on the page (from the
   * Jobright driver). Only markers that appear after a submission count.
   */
  function submittedMark() {
    try {
      const host = location.hostname;
      const seen = (doc, sel) => {
        const el = doc && doc.querySelector(sel);
        return el && textOf(el) ? el : null;
      };
      if (/myworkdayjobs\.com$|myworkday\.com$/.test(host)) {
        return !!seen(document, '[data-automation-id="congratulationsMessage"],[data-automation-id="applicationSubmittedPage"]');
      }
      if (/icims\.com$/.test(host)) {
        const frame = document.querySelector("iframe#icims_content_iframe");
        let inner = null;
        try {
          inner = frame && frame.contentDocument;
        } catch (e) {}
        for (const doc of [inner, document]) {
          if (!doc) continue;
          if (seen(doc, ".iCIMS_ConfirmMessage")) return true;
          const ok = seen(doc, ".iCIMS_SuccessMessage");
          if (ok && /submitted|thank you for applying|application (has been )?received|successfully applied/i.test(textOf(ok))) return true;
        }
      }
    } catch (e) {}
    return false;
  }

  /* ---------- job-site accounts (Workday, iCIMS) ----------
   * The application script used one built-in password for every Workday
   * account it created, and sent each new account's password to LazyApply's
   * server. Now: the password is the one saved on the "Applications Account"
   * page, or (if none is saved) a random one made on this computer; and new
   * accounts are remembered only in this browser.
   */
  const CREDS = "lazyUserAtsCredentials";
  const PW = "lazyAtsPassword";
  const ACCOUNTS = "lazyAtsAccounts";
  // Workday sign-ins that failed, per company (tenant): {tenant: {failed:[kind], login, why, at}},
  // and which password the last sign-in at each company used: {tenant: kind}.
  const WD_ISSUES = "lazyWdSignin";
  const WD_LAST = "lazyWdLastTry";
  const acct = { loaded: false, creds: null, workdayEmail: "", pw: "", accounts: {}, issues: {} };
  const takeCreds = (v) =>
    v && typeof v.email === "string" && v.email.trim() && typeof v.password === "string" && v.password
      ? { email: v.email.trim(), password: v.password }
      : null;
  try {
    chrome.storage.local.get([CREDS, PW, ACCOUNTS, "workdayEmail", WD_ISSUES], (r) => {
      if (chrome.runtime.lastError || !r) return;
      acct.creds = takeCreds(r[CREDS]);
      acct.pw = typeof r[PW] === "string" ? r[PW] : "";
      acct.accounts = r[ACCOUNTS] && typeof r[ACCOUNTS] === "object" ? r[ACCOUNTS] : {};
      acct.workdayEmail = typeof r.workdayEmail === "string" ? r.workdayEmail.trim() : "";
      acct.issues = r[WD_ISSUES] && typeof r[WD_ISSUES] === "object" ? r[WD_ISSUES] : {};
      acct.loaded = true;
    });
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== "local") return;
      if (ch[CREDS]) acct.creds = takeCreds(ch[CREDS].newValue);
      if (ch[PW]) acct.pw = typeof ch[PW].newValue === "string" ? ch[PW].newValue : "";
      if (ch[ACCOUNTS]) acct.accounts = ch[ACCOUNTS].newValue && typeof ch[ACCOUNTS].newValue === "object" ? ch[ACCOUNTS].newValue : {};
      if (ch[WD_ISSUES]) acct.issues = ch[WD_ISSUES].newValue && typeof ch[WD_ISSUES].newValue === "object" ? ch[WD_ISSUES].newValue : {};
      if (ch.workdayEmail) acct.workdayEmail = typeof ch.workdayEmail.newValue === "string" ? ch.workdayEmail.newValue.trim() : "";
    });
  } catch (e) {}

  /** The user's own e-mail for Workday accounts; waits until there is one. */
  async function workdayEmailReady() {
    for (;;) {
      const r = await new Promise((res) => { try { chrome.storage.local.get("workdayEmail", (x) => res((!chrome.runtime.lastError && x) || {})); } catch (e) { res({}); } });
      const own = String(r.workdayEmail || "").trim();
      if (own && !/@lazyapply[.]/i.test(own)) return { workdayEmail: own };
      if (acct.creds) return { workdayEmail: acct.creds.email };
      await new Promise((res) => setTimeout(res, 500));
    }
  }

  /** A random password that meets the usual rules (upper, lower, digit, symbol). */
  function randomPassword() {
    const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#$%*?"];
    const all = sets.join("");
    const rnd = new Uint32Array(18);
    crypto.getRandomValues(rnd);
    const out = sets.map((set, i) => set[rnd[i] % set.length]);
    for (let i = sets.length; i < 16; i++) out.push(all[rnd[i] % all.length]);
    for (let i = out.length - 1; i > 0; i--) {
      const j = rnd[16 + (i % 2)] % (i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out.join("");
  }

  /** The password for new job-site accounts ("" if storage has not answered yet). */
  function accountPassword() {
    if (acct.creds) return acct.creds.password;
    if (!acct.loaded) return "";
    if (!acct.pw) {
      acct.pw = randomPassword();
      try {
        chrome.storage.local.set({ [PW]: acct.pw });
      } catch (e) {}
    }
    return acct.pw;
  }

  const accountKey = (site, company) => site + ":" + String(company || "").toLowerCase();
  function rememberAccount(site, company, email, password) {
    if (!company || !email || !password) return false;
    acct.accounts = Object.assign({}, acct.accounts, { [accountKey(site, company)]: { email, password, at: Date.now() } });
    try {
      chrome.storage.local.set({ [ACCOUNTS]: acct.accounts });
    } catch (e) {}
    return true;
  }

  /**
   * Workday: the sign-in to use at this company. In order: this browser's saved
   * account for it, LazyApply's record of the account it created there, and
   * (only after one of those was refused here) the sign-in on the Credentials
   * page. A password this company already refused is not tried again, so a
   * reset to the Credentials password is picked up on the next job.
   */
  async function workdayAccount(company, serverLookup) {
    const tenant = String(company || "").toLowerCase();
    const failed = new Set(((acct.issues[tenant] || {}).failed) || []);
    const tried = new Set();
    const use = (kind, r) => {
      try { chrome.storage.local.get(WD_LAST, (x) => chrome.storage.local.set({ [WD_LAST]: Object.assign({}, (x && x[WD_LAST]) || {}, { [tenant]: kind }) })); } catch (e) {}
      return { found: true, email: r.email, password: r.password };
    };
    const ok = (kind, r) => r && r.email && r.password && !failed.has(kind) && !tried.has(r.password);
    const a = acct.accounts[accountKey("workday", company)];
    if (a && a.email && a.password) {
      if (ok("saved", a)) return use("saved", a);
      tried.add(a.password);
    }
    let server = null;
    try {
      server = await serverLookup();
    } catch (e) {}
    if (server && typeof server === "object" && server.found) {
      if (ok("server", server)) return use("server", server);
      if (server.password) tried.add(server.password);
    }
    if (failed.size && acct.creds && ok("creds", acct.creds)) return use("creds", acct.creds);
    if (server && typeof server === "object" && !server.found) return server;
    return { found: false, email: null, password: null };
  }
  // A new account is being made with this password: what was refused before
  // was another one. Without this the Sign In page that follows found no usable
  // password, pressed Create Account again, and so on until the job was left.
  const saveWorkdayAccount = async (company, email, password) => {
    const done = rememberAccount("workday", company, email, password);
    const tenant = String(company || "").toLowerCase();
    const it = acct.issues[tenant];
    if (done && it && Array.isArray(it.failed) && it.failed.includes("saved")) {
      acct.issues = Object.assign({}, acct.issues, { [tenant]: Object.assign({}, it, { failed: it.failed.filter((k) => k !== "saved") }) });
      try { chrome.storage.local.set({ [WD_ISSUES]: acct.issues }); } catch (e) {}
    }
    return done;
  };

  /** iCIMS with no saved sign-in anywhere: the user's own email + local password, never a shared login. */
  function icimsFallback(company) {
    const a = acct.accounts[accountKey("icims", company)];
    if (a && a.email && a.password) return { email: a.email, password: a.password };
    const email = acct.workdayEmail;
    const password = accountPassword();
    if (!email || !password) return null;
    rememberAccount("icims", company, email, password);
    return { email, password };
  }

  /**
   * Stands in for the bundle's call to LazyApply's people finder. When the
   * LeadOcean finder is on and returns people, those are used; otherwise the
   * original request goes ahead unchanged.
   */
  async function findPeopleFetch(url, options) {
    try {
      const body = JSON.parse((options && options.body) || "{}");
      const st = await new Promise((res) => chrome.storage.local.get("applicationState", (r) => res((r && r.applicationState) || {})));
      const link = (st.links && st.links[st.currentIndex]) || {};
      const job = { company: body.companyName || link.companyName || "", title: link.title || "", location: link.location || link.jobLocation || "" };
      const reply = await new Promise((res) => {
        const timer = setTimeout(() => res(null), 90000);
        try {
          chrome.runtime.sendMessage({ type: "LAZY_LEADOCEAN_FIND", job }, (r) => {
            clearTimeout(timer);
            res(chrome.runtime.lastError ? null : r);
          });
        } catch (e) { clearTimeout(timer); res(null); }
      });
      if (reply && reply.ok && Array.isArray(reply.people) && reply.people.length) {
        finder = "LeadOcean";
        const data = { success: true, data: { success: true, data: reply.people } };
        return { ok: true, status: 200, json: async () => data };
      }
    } catch (e) {}
    return fetch(url, options);
  }

  // ---- Job ID shown on the job page -------------------------------------
  // Referral emails quote the employer's own job ID. It is read here, while
  // the application page is open, and kept for the email step. Only a value
  // the page labels as an ID is taken; nothing is guessed.
  const looksLikeId = (v) => {
    v = String(v == null ? "" : v).trim().replace(/[.,;:)\]]+$/, "");
    if (v.length < 2 || v.length > 24 || !/\d/.test(v)) return "";
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(v)) return ""; // internal posting code, no use to a referrer
    if (/^\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}$/.test(v) || /^(19|20)\d{2}$/.test(v)) return ""; // a date or a year
    return v;
  };
  function jobIdFromLd(items) {
    const stack = [].concat(items || []);
    while (stack.length) {
      const o = stack.shift();
      if (!o || typeof o !== "object") continue;
      if (Array.isArray(o)) { stack.push(...o); continue; }
      if (o["@graph"]) stack.push(o["@graph"]);
      const type = [].concat(o["@type"] || []).join(" ");
      if (!/JobPosting/i.test(type)) continue;
      const ident = o.identifier;
      const id = looksLikeId(ident && typeof ident === "object" ? ident.value : ident);
      if (id) return id;
    }
    return "";
  }
  const ID_LABEL = /(?:^|[\s(|·•,;>])(?:job|req|requisition|reference|ref|posting|position|vacancy|opening|role)\.?[ \t]*(?:id|no|num|number|code|#)\.?[ \t]*[:#–-]?[ \t]*#?[ \t]*([A-Za-z]{0,6}[-_]?\d[A-Za-z0-9_\/-]{0,22})/i;
  const ID_SHORT = /(?:^|[\s(|·•,;>])(?:req|requisition|job)[ \t]*(?:#|:)[ \t]*([A-Za-z]{0,6}[-_]?\d[A-Za-z0-9_\/-]{0,22})/i;
  function jobIdFromText(text) {
    text = String(text || "").slice(0, 80000);
    for (const re of [ID_LABEL, ID_SHORT]) {
      const m = text.match(re);
      const id = m && looksLikeId(m[1]);
      if (id) return id;
    }
    return "";
  }
  function pageJobId(doc) {
    try {
      const wd = doc.querySelector('[data-automation-id="requisitionId"]');
      if (wd) {
        const id = looksLikeId((wd.textContent || "").replace(/^.*?(?:id|req\w*)\s*[:#]?\s*/i, "")) || jobIdFromText("job id: " + wd.textContent);
        if (id) return id;
      }
      const ld = [];
      doc.querySelectorAll('script[type="application/ld+json"]').forEach((el) => { try { ld.push(JSON.parse(el.textContent)); } catch (e) {} });
      const fromLd = jobIdFromLd(ld);
      if (fromLd) return fromLd;
      let text = (doc.body && (doc.body.innerText || doc.body.textContent)) || "";
      doc.querySelectorAll("iframe").forEach((f) => { try { text += "\n" + (f.contentDocument.body.innerText || ""); } catch (e) {} });
      return jobIdFromText(text);
    } catch (e) {
      return "";
    }
  }
  // Where the job is and which team it sits in. Used in the referral email
  // when the employer publishes no job ID (Lever and Ashby rarely do), so the
  // reader can still tell which posting is meant.
  const tidy = (v) => {
    v = String(v == null ? "" : v).replace(/\s+/g, " ").replace(/^[\s:\-\u2013|/]+|[\s:\-\u2013|/]+$/g, "").trim();
    if (v.length < 2 || v.length > 60 || v.split(" ").length > 7) return "";
    if (/[*?]|\b(resume|cv|upload|attach|select|required|enter|search|type here|apply|submit|cover letter|first name|last name|email|phone)\b/i.test(v)) return ""; // a form label, not a value
    return v;
  };
  function jobMetaFromLd(items) {
    const out = { location: "", team: "" };
    const stack = [].concat(items || []);
    while (stack.length) {
      const o = stack.shift();
      if (!o || typeof o !== "object") continue;
      if (Array.isArray(o)) { stack.push(...o); continue; }
      if (o["@graph"]) stack.push(o["@graph"]);
      if (!/JobPosting/i.test([].concat(o["@type"] || []).join(" "))) continue;
      const places = [].concat(o.jobLocation || []).map((l) => {
        const a = (l && l.address) || {};
        return tidy(typeof a === "string" ? a : [a.addressLocality, a.addressRegion || a.addressCountry && (a.addressCountry.name || a.addressCountry)].filter((x) => typeof x === "string" && x).join(", ")) || tidy(l && l.name);
      }).filter(Boolean);
      out.location = places[0] || (/TELECOMMUTE/i.test(String(o.jobLocationType || "")) ? "Remote" : "");
      return out;
    }
    return out;
  }
  function jobMetaFromText(text) {
    text = String(text || "").slice(0, 60000);
    const grab = (label) => {
      const m = text.match(new RegExp("(?:^|\\n)[ \\t]*" + label + "[ \\t]*(?::[ \\t]*|\\n[ \\t]*)([^\\n]{2,80})", "i"));
      return m ? tidy(m[1]) : "";
    };
    return { location: grab("(?:job )?locations?"), team: grab("(?:department|team)") };
  }
  function pageJobMeta(doc) {
    const out = { location: "", team: "" };
    try {
      const first = (sels) => {
        for (const sel of sels) { const el = doc.querySelector(sel); const v = el && tidy(el.textContent); if (v) return v; }
        return "";
      };
      const ld = [];
      doc.querySelectorAll('script[type="application/ld+json"]').forEach((el) => { try { ld.push(JSON.parse(el.textContent)); } catch (e) {} });
      const fromLd = jobMetaFromLd(ld);
      const text = jobMetaFromText((doc.body && (doc.body.innerText || doc.body.textContent)) || "");
      out.location = first(['.posting-categories .location', '[data-automation-id="locations"] dd', '.job__location', '.app-title + .location', '#header .location']) || fromLd.location || text.location;
      out.team = first(['.posting-categories .department', '.posting-categories .team']) || fromLd.team || text.team;
    } catch (e) {}
    return out;
  }

  function captureJobId() {
    try {
      if (g.top !== g.self) return;
      const pageId = pageJobId(document);
      const meta = pageJobMeta(document);
      chrome.storage.local.get(["applicationState", "lazyJobId"], (r) => {
        const st = (r && r.applicationState) || {};
        const index = typeof st.currentIndex === "number" ? st.currentIndex : -1;
        const prev = r && r.lazyJobId && r.lazyJobId.index === index && Date.now() - r.lazyJobId.at < 3 * 3600e3 ? r.lazyJobId : null;
        if (prev && prev.pageId === (pageId || prev.pageId) && prev.url === location.href &&
          (prev.location || "") === (meta.location || prev.location || "") && (prev.team || "") === (meta.team || prev.team || "")) return;
        chrome.storage.local.set({ lazyJobId: {
          index,
          pageId: pageId || (prev && prev.pageId) || "",
          location: meta.location || (prev && prev.location) || "",
          team: meta.team || (prev && prev.team) || "",
          firstUrl: (prev && prev.firstUrl) || location.href, // the job page, before any confirmation page
          url: location.href,
          at: Date.now(),
        } });
      });
    } catch (e) {}
  }
  try {
    if (typeof document !== "undefined" && /^https?:$/.test(location.protocol) && !/lazyapply\.com$/.test(location.hostname)) {
      [300, 2500, 7000].forEach((ms) => setTimeout(captureJobId, ms));
    }
  } catch (e) {}

  // ---- Referral email log -----------------------------------------------
  // The referral step used to pass without a trace when it did nothing. Each
  // job now leaves a line saying what happened, shown on the options page.
  function emailLog(entry) {
    try {
      chrome.runtime.sendMessage({ type: "LAZY_EMAIL_LOG", entry }, () => void chrome.runtime.lastError);
    } catch (e) {}
  }
  let gateWhy = "", finder = "LazyApply";
  /** Same test the bundle makes before the referral step, plus a check that its settings are complete. */
  function emailGate(state) {
    const d = (state && state.emailApplyDetails) || {};
    const all = d.allData || {};
    if (!state || !state.emailApplyOption) gateWhy = "Not sent: this run was started as a Direct Application, without referral emails.";
    else if (!(Number(d.creditsRemaining) > 0)) gateWhy = "Not sent: no LazyApply email credits left.";
    else if (!Array.isArray(all.positions) || !Array.isArray(all.emails) || !Array.isArray(all.templates) || !d.selectedTemplate)
      gateWhy = "Not sent: the referral settings (sender email, recipients or template) did not reach this run.";
    else gateWhy = "";
    finder = "LazyApply";
    return !gateWhy;
  }
  // Referral emails from the user's own Gmail (ownMail.js). When that is
  // switched on it takes the place of LazyApply's referral step, which needs
  // email credits; when it is off the original step runs unchanged.
  let ownHandled = false;
  // Shows a line in the "Automation In Progress" panel, the same way the bundle does.
  const panelNote = (text, link) => {
    try {
      chrome.storage.local.get("automationTabId", (r) => {
        if (!r || !r.automationTabId) return;
        chrome.runtime.sendMessage({ type: "AUTOMATION_CONTROL_TAB", tabId: r.automationTabId, message: {
          automationControlMessageMain: text, automationControlMessage: "", automationControlProgressBar: true, automationControlJobDetails: link, atsForm: true,
        } }, () => void chrome.runtime.lastError);
      });
    } catch (e) {}
  };
  // What LazyApply's "Configure Referral Options" chose for this run: the
  // template, sender and whether this is an "Application with Referral" run.
  function referralInfo(state) {
    const app = (state && state.applicationState) || {};
    const det = app.emailApplyDetails || {};
    const all = det.allData || {};
    const sel = det.selectedTemplate || null;
    const full = sel ? (Array.isArray(all.templates) && all.templates.find((t) => t && t.id === sel.id)) || sel : null;
    const template = full ? { id: full.id, name: full.name || full.label || "", subject: full.subject || "", content: full.content || full.body || "", attachResume: full.attachResume } : null;
    const selEmail = det.selectedEmail || null;
    let from = (selEmail && (selEmail.email || selEmail.label || selEmail.name)) || "";
    if (!from && selEmail && Array.isArray(all.emails)) { const e = all.emails.find((x) => x && x.id === selEmail.id); from = (e && (e.email || e.label || e.name)) || ""; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(from)) from = "";
    return { referralRun: app.emailApplyOption === true, template, from };
  }
  const getCfg = () => new Promise((res) => { try { chrome.storage.local.get("lazyOwnMail", (r) => res((r && r.lazyOwnMail) || {})); } catch (e) { res({}); } });
  // Hands the job to ownMail.js, which sends in the background (once per job:
  // a second hand-over of the same job is ignored there).
  function queueOwnMail(state, link, resume, info) {
    const st = (state && state.applicationState) || {};
    link = link || (st.links && st.links[st.currentIndex]) || {};
    return new Promise((res) => {
      const timer = setTimeout(() => res(null), 20000);
      try {
        chrome.runtime.sendMessage({
          type: "LAZY_OWNMAIL_RUN", queue: true, referralRun: info.referralRun, template: info.template, from: info.from,
          job: { company: link.companyName || "", title: link.title || "", location: link.location || link.jobLocation || "", url: link.url || "", index: typeof st.currentIndex === "number" ? st.currentIndex : -1 },
          link: { title: link.title, companyName: link.companyName, url: link.url, jobId: link.jobId, location: link.location },
          resume: (resume && (resume.resume_data || resume)) || {},
        }, (r) => { clearTimeout(timer); res(chrome.runtime.lastError ? null : r); });
      } catch (e) { clearTimeout(timer); res(null); }
    });
  }
  // Called the moment the bundle sees the application was submitted, before
  // the later steps (another resume download, analytics) that can fail and end
  // the job early without reaching the referral step.
  async function jobSubmitted(state) {
    try {
      const info = referralInfo(state);
      if (!info.referralRun && (await getCfg()).on !== true) return;
      const st = (state && state.applicationState) || {};
      const link = (st.links && st.links[st.currentIndex]) || {};
      const reply = await queueOwnMail(state, link, null, info);
      if (reply && reply.queued && !reply.dup) panelNote("Application submitted. Referral emails queued, sending from your Gmail in the background", link);
    } catch (e) {}
  }
  // Your name, phone and links for the email, kept from the resume the
  // bundle downloads to fill the form (only in this browser).
  function rememberProfile(data) {
    try {
      if (!data || !data.personalInformation) return;
      chrome.storage.local.set({
        lazyOwnMailProfile: { personalInformation: data.personalInformation, miscellaneous: data.miscellaneous || {}, at: Date.now() },
        // The profile parts the answer rules use (ghFix.js second pass, LinkedIn).
        lazyAnswerProfile: { resume_data: { personalInformation: data.personalInformation, miscellaneous: data.miscellaneous || {}, workExperience: data.workExperience || [], languages: data.languages || [], education: data.education || [], skills: data.skills || [] }, at: Date.now() },
      });
    } catch (e) {}
  }

  async function ownMail(state, original, v2Id, token, resume, link) {
    const cfg = await getCfg();
    const info = referralInfo(state);
    if (cfg.on !== true && !info.referralRun) {
      const out = await original(state, v2Id, token);
      // Say in the panel why nothing went out, instead of moving on silently.
      if (!(out && out.emailStatus) && gateWhy) {
        const st = (state && state.applicationState) || {};
        panelNote(gateWhy + (/Direct Application|credits/.test(gateWhy) ? " To send referral emails, start the run with \"Application with Referral\": they go out from your Gmail with the template you pick there." : ""), link || (st.links && st.links[st.currentIndex]) || {});
        await new Promise((res) => setTimeout(res, 2500));
      }
      return out;
    }
    ownHandled = true;
    try {
      const st = (state && state.applicationState) || {};
      link = link || (st.links && st.links[st.currentIndex]) || {};
      const reply = await queueOwnMail(state, link, resume, info);
      if (reply && reply.handled === false) { ownHandled = false; return original(state, v2Id, token); }
      if (!(reply && reply.dup)) {
        panelNote(reply && reply.queued ? "Referral emails queued, sending from your Gmail in the background" + (reply.ahead ? " (" + reply.ahead + " job" + (reply.ahead > 1 ? "s" : "") + " ahead)" : "")
          : (reply && reply.text) || "Referral emails could not be queued (see the log in Options)", link);
        await new Promise((res) => setTimeout(res, 1200));
      }
    } catch (e) {}
    return { emailStatus: null }; // nothing to report to LazyApply: these are not its emails
  }

  function emailOutcome(status, link) {
    if (ownHandled) { ownHandled = false; return; } // ownMail.js wrote its own log lines
    const text = {
      send_success: "Referral emails finished (see the lines above for each one).",
      company_not_found: "Not sent: the people finder did not recognise this company.",
      profiles_not_found: "Not sent: the people finder found nobody at this company.",
      profiles_found: "People were found but the email window did not finish.",
      failed: "Not sent: the referral step failed or timed out.",
    }[status] || gateWhy || "Not sent: the referral step was skipped.";
    emailLog({ kind: "job", company: (link && link.companyName) || "", title: (link && link.title) || "", status: status || "skipped", text, finder: status ? finder : "" });
  }

  // "Job not found" check. The original matched any page containing the words
  // "job posting" and "closed" ("disclosed" counts, and Greenhouse's equal
  // opportunity text says "will not be disclosed"), or "listing" and "removed",
  // so live jobs were skipped at random. Only whole closing phrases count now,
  // and never on a page that shows an application form.
  const NOT_FOUND = {
    lever_not_found: [/sorry, we couldn['’]t find anything here/, /\b(?:this|the) job (?:posting|post) (?:is|has been|was) (?:closed|removed|filled)\b/, /\bjob posting (?:is )?no longer (?:available|open|active)\b/],
    rippling_not_found: [/the page you['’]re looking for doesn['’]t exist/, /the link you followed may be broken/],
    ashby_not_found: [/the page you requested was not found/, /job you requested was not found/],
    listing_removed: [/\b(?:this|the) (?:job )?listing (?:has been|was|is) (?:removed|taken down)\b/],
    wellfound_not_found: [/page no longer available \(410\)/, /page not found \(404\)/],
    workday_not_found: [/the page you are looking for doesn['’]t exist\./],
    icims_not_found: [/the requested job either does not exist or is no longer open\./],
  };
  function hasForm(doc) {
    try {
      if (doc.querySelector('input[type="file"]')) return true;
      let n = 0;
      doc.querySelectorAll('input[type="text"], input[type="email"], input[type="tel"], input:not([type]), textarea').forEach((el) => { if (el.offsetParent !== null) n++; });
      return n >= 3;
    } catch (e) { return false; }
  }
  function pageNotFound(text, doc) {
    text = String(text || "").toLowerCase();
    const matched = Object.keys(NOT_FOUND).filter((k) => NOT_FOUND[k].some((re) => re.test(text)));
    if (matched.length && doc && hasForm(doc)) return { isPageNotFound: false, matchedPatterns: [] };
    if (matched.length) skipLog("Skipped: the page says the job is closed or gone (" + matched.join(", ") + ").");
    return { isPageNotFound: matched.length > 0, matchedPatterns: matched };
  }
  // Apply button: the original looked once, 3 s after load, and skipped the job
  // as "expired" if the button had not rendered yet. Look up to 4 times over
  // about 10 s, scrolling to wake lazily loaded parts, before giving up.
  let applyTries = { url: "", n: 0 };
  function applyRetry() {
    if (submittedPage()) return false; // nothing to apply to: already sent
    if (applyTries.url !== location.href) applyTries = { url: location.href, n: 0 };
    if (++applyTries.n <= 3) return true;
    skipLog("Skipped: no Apply button found on the job page after 4 looks over about 10 seconds.");
    return false;
  }
  function applyWait() {
    try {
      const y = window.scrollY;
      window.scrollTo(0, document.body ? document.body.scrollHeight : 0);
      setTimeout(() => window.scrollTo(0, y), 400);
    } catch (e) {}
    return new Promise((res) => setTimeout(res, 2500));
  }
  function skipLog(text) {
    try { if (self.__lazyDbg) { self.__lazyDbg.log("skip", "warn", text); self.__lazyDbg.snapshot(text.slice(0, 120)); } } catch (e) {}
    try {
      chrome.storage.local.get("applicationState", (r) => {
        const st = (r && r.applicationState) || {};
        const link = (st.links && st.links[st.currentIndex]) || {};
        emailLog({ kind: "skip", company: link.companyName || "", title: link.title || "", status: "job_skipped", text: text + " " + location.href.slice(0, 150) });
      });
    } catch (e) {}
  }

  // A page that says the application was already sent (the site's own
  // confirmation address or message), seen when no form is left to fill.
  function submittedPage() {
    try {
      const u = location.href;
      if (/greenhouse\.io\/.*\/jobs\/\d+\/confirmation|greenhouse\.io\/embed\/job_app.*confirmation/i.test(u)) return true;
      if (/lever\.co\/[^/]+\/[^/]+\/thanks/i.test(u)) return true;
      if (/ashbyhq\.com\/.*\/application\/(confirmation|success)/i.test(u)) return true;
      if (/rippling\.com\/.*step=confirmation/i.test(u)) return true;
      if (/myworkday(jobs|site)?\.com\/.*\/jobTasks\/completed\/application/i.test(u)) return true;
      if (submittedMark()) return true;
      const t = ((document.body && document.body.innerText) || "").slice(0, 3000);
      return /thank you for (applying|your application)|your application (has been|was) (submitted|received|sent)|application submitted/i.test(t) && !document.querySelector("form input:not([type=hidden]):not([type=search])");
    } catch (e) {
      return false;
    }
  }

  // Greenhouse writes its Submit button in the job's language ("Bewerbung
  // einreichen"); looked for in English only, those jobs were left before a
  // single question was filled. The form's own submit button is it.
  function isSubmit(b) {
    try {
      if (!/(^|\.)greenhouse\.io$/i.test(location.hostname) || !b || b.tagName !== "BUTTON" || b.getAttribute("type") !== "submit" || !(b.innerText || "").trim()) return false;
      const f = b.closest("form");
      return !!(f && f.querySelector("#first_name, #email") && b.getClientRects().length);
    } catch (e) { return false; }
  }

  // The application form is already open (another tab of the page was
  // switched to it, or the site shows the form straight away): fill it
  // instead of looking for an Apply button that is no longer there.
  let formOpened = "";
  function formOpen() {
    try {
      if (submittedPage() || !hasForm(document)) return false;
      const submit = Array.prototype.some.call(document.querySelectorAll('button, input[type="submit"]'), (b) => isSubmit(b) || (b.offsetParent !== null && /submit|send application|apply now|^apply$/i.test((b.innerText || b.value || "").trim())));
      if (!submit) return false;
      if (formOpened === location.href) return false; // once per page
      formOpened = location.href;
      try { if (self.__lazyDbg) self.__lazyDbg.log("job", "info", "The application form was already open; filling it instead of looking for an Apply button."); } catch (e) {}
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * Submit was clicked but no confirmation showed in 20 s. The application
   * script used to skip such a job without a word. Now the reason the page
   * gives (an error, required questions still empty, a per-company limit) is
   * sent to the background so the run report and Debugger say why; if the
   * background does not take it (not a run's tab), the old skip runs.
   */
  function noConfirmReason(doc) {
    doc = doc || document;
    const vis = (el) => !!(el && (el.offsetParent || (el.getClientRects && el.getClientRects().length)));
    const body = ((doc.body && doc.body.innerText) || "").replace(/\s+/g, " ");
    const lim = /(we couldn'?t submit your application[^.]*\.?[^.]{0,160}|candidates may not apply more than[^.]*|you have already applied[^.]*|already (submitted|applied)[^.]*)/i.exec(body);
    if (lim) return "Submit did not go through: " + lim[0].trim().slice(0, 160);
    const errs = [];
    for (const el of doc.querySelectorAll('[role="alert"],[aria-live="assertive"],.error,.errors,[class*="error" i],[class*="Error"],[id$="-error"]')) {
      if (!vis(el)) continue;
      const t = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
      if (t && t.length < 200 && !errs.includes(t)) errs.push(t);
    }
    const empty = [];
    for (const el of doc.querySelectorAll('[aria-invalid="true"],input[required],textarea[required],select[required]')) {
      if (!vis(el)) continue;
      if (el.getAttribute("aria-invalid") !== "true" && String(el.value || "").trim()) continue;
      if (el.type === "checkbox" || el.type === "radio") { const n = el.name && doc.querySelector('input[name="' + CSS.escape(el.name) + '"]:checked'); if (n) continue; }
      const box = el.closest("fieldset,[class*='question' i],[class*='field' i],li,label") || el.parentElement;
      const lab = (box && (box.querySelector("label,legend") || box)) || el;
      const t = (lab.innerText || lab.textContent || el.name || "").replace(/\s+/g, " ").trim().slice(0, 70);
      if (t && !empty.includes(t)) empty.push(t);
    }
    if (empty.length) return "Submit did not go through: required questions still empty: " + empty.slice(0, 4).join(" | ");
    if (errs.length) return "Submit did not go through: " + errs.slice(0, 3).join(" | ").slice(0, 180);
    // A captcha challenge opened by Submit (Lever and others use hCaptcha):
    // it is never solved by the automation, so the application was not sent.
    const challenge = Array.from(doc.querySelectorAll('iframe[src*="hcaptcha"], iframe[src*="recaptcha"], iframe[title*="challenge" i], iframe[src*="challenges.cloudflare.com"]'))
      .some((f) => { const r = f.getBoundingClientRect(), cs = getComputedStyle(f); return vis(f) && r.height > 70 && r.bottom > 0 && r.top > -1000 && cs.visibility !== "hidden" && Number(cs.opacity) > 0.1 && !/checkbox|anchor/i.test(f.getAttribute("src") || ""); });
    if (challenge) return "Submit did not go through: the site showed a captcha challenge after Submit (not solved by the automation)";
    return "No confirmation after Submit (no error shown on the page; the application may or may not have been sent)";
  }
  // The site's own "application received" page or message, with no form left.
  function confirmedPage(doc) {
    doc = doc || document;
    try {
      if (submittedPage()) return true;
      const body = ((doc.body && doc.body.innerText) || "").replace(/\s+/g, " ");
      if (/we couldn'?t submit|could not be submitted|couldn'?t be submitted|flagged as (possible )?spam|something went wrong/i.test(body)) return false;
      if (hasForm(doc)) return false;
      return /application success|application (was |has been )?(successfully )?(submitted|received|sent)|thank you( so much)? for (applying|your application|submitting)|thanks for applying|we('ve| have) received your application|successfully applied|you('ve| have) (successfully )?applied/i.test(body);
    } catch (e) {
      return false;
    }
  }
  // A captcha that opened only AFTER Submit (Ashby's reCAPTCHA picture
  // challenge, 12 Dec 2026): the job used to be dropped as "no confirmation"
  // while the challenge waited. Now the run waits up to 3 minutes for you to
  // solve it, then looks for the confirmation again. Never solved for you.
  async function afterSubmitCaptcha() {
    const P = self.__lazyPick;
    if (!P || P.captcha() !== "pending") return false;
    try { if (self.__lazyDbg) self.__lazyDbg.log("job", "info", "The site showed a captcha after Submit: waiting for you to solve it"); } catch (e) {}
    const say = (m) => { try { chrome.storage.local.get("automationTabId", (r) => { if (r && r.automationTabId) chrome.runtime.sendMessage({ type: "AUTOMATION_CONTROL_TAB", tabId: r.automationTabId, message: Object.assign({ atsForm: true }, m) }, () => void chrome.runtime.lastError); }); } catch (e) {} };
    // The job's clock does not run while it waits for you.
    const hold = () => { try { chrome.runtime.sendMessage({ type: "LAZY_TAILOR_HOLD" }, () => void chrome.runtime.lastError); } catch (e) {} };
    hold();
    const beat = setInterval(hold, 10000);
    let solved = false;
    try { solved = await P.waitCaptcha(say, 180000); } finally { clearInterval(beat); hold(); }
    if (!solved) return false;
    for (let t = 0; t < 30000; t += 1000) {
      await new Promise((r) => setTimeout(r, 1000));
      if (confirmedPage(document)) return true;
    }
    return false;
  }
  // Greenhouse e-mailed a code "to confirm you're a human" after Submit. Typing
  // it is your part: the tab comes to the front with the finished form and the
  // run waits up to 3 minutes for the code and your Submit.
  const codeBoxes = () => Array.from(document.querySelectorAll('input[id*="security-input"]')).filter((x) => x.getClientRects().length);
  async function waitCode() {
    const ms = self.__lazyCodeMs || 180000, end = Date.now() + ms;
    const log = (l, m) => { try { if (self.__lazyDbg) self.__lazyDbg.log("job", l, m); } catch (e) {} };
    const send = (m) => { try { chrome.runtime.sendMessage(m, () => void chrome.runtime.lastError); } catch (e) {} };
    log("info", "Greenhouse e-mailed you a code after Submit: waiting for you to type it in");
    send({ type: "LAZY_SHOW_TAB", why: "type the code Greenhouse e-mailed you" });
    try { codeBoxes()[0].scrollIntoView({ block: "center" }); } catch (e) {}
    for (let n = 0; Date.now() < end; n++) {
      if (n % 10 === 0) {
        send({ type: "LAZY_TAILOR_HOLD" });
        try { chrome.storage.local.get("automationTabId", (r) => { if (r && r.automationTabId) send({ type: "AUTOMATION_CONTROL_TAB", tabId: r.automationTabId, message: { atsForm: true, automationControlMessageMain: "Greenhouse e-mailed you a code", automationControlMessage: "Type the newest code into the form and press Submit. Moving on in " + Math.max(0, Math.ceil((end - Date.now()) / 1000)) + " s if not.", automationControlProgressBar: true } }); }); } catch (e) {}
      }
      await new Promise((r) => setTimeout(r, Math.min(1000, ms / 5)));
      if (confirmedPage(document)) return true;
    }
    return false;
  }
  // "There was an error processing your application. Please try again.":
  // nothing was sent, and the site asks for one more press. One, not more.
  const TRY_AGAIN = /error processing your application.{0,20}try again/i;
  async function pressAgain() {
    const b = Array.from(document.querySelectorAll("button")).find(isSubmit);
    if (!b) return;
    try { chrome.runtime.sendMessage({ type: "LAZY_TAILOR_HOLD" }, () => void chrome.runtime.lastError); } catch (e) {}
    await new Promise((r) => setTimeout(r, self.__lazyAgainMs || 8000));
    if (confirmedPage(document) || b.disabled || !b.isConnected) return;
    try { if (self.__lazyDbg) self.__lazyDbg.log("job", "info", "Greenhouse could not process the application and asked to try again: Submit pressed once more"); } catch (e) {}
    // The first press's error can stay on screen while the site takes the second one: a slow
    // site was read as "not sent" though the application went through (29 Dec 2026). Only an
    // error written after this press counts; otherwise its answer is waited for.
    let fresh = false, mo = null;
    try {
      const says = (n) => TRY_AGAIN.test(String((n && (n.nodeType === 3 ? (n.parentElement || n).textContent : n.textContent)) || "").slice(0, 3000));
      mo = new MutationObserver((list) => { for (const m of list) { if (m.type === "characterData" ? says(m.target) : Array.from(m.addedNodes).some(says)) { fresh = true; return; } } });
      mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    } catch (e) {}
    b.click();
    await new Promise((r) => setTimeout(r, Math.min(3000, self.__lazyAgainMs || 3000)));
    for (let t = 0; t < 25000; t += 500) {
      if (confirmedPage(document) || codeBoxes().length || (fresh && TRY_AGAIN.test(noConfirmReason(document)))) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    try { if (mo) mo.disconnect(); } catch (e) {}
  }
  // The page's own second pass (ghFix.js) held Submit to finish the form and
  // has not sent it yet, or sent it only seconds ago: wait for it (at most
  // 45 s) before judging the page.
  async function heldSubmit() {
    const G = self.__lazyGhFix;
    if (!G || !G.submitPending || !G.submitPending()) return;
    try { if (self.__lazyDbg) self.__lazyDbg.log("job", "info", "Submit is being pressed again after the form was finished: waiting for the site's answer"); } catch (e) {}
    for (let t = 0; t < 45000 && G.submitPending() && !confirmedPage(document); t += 500) await new Promise((r) => setTimeout(r, 500));
  }
  function noConfirm(fallback) {
    const G = self.__lazyGhFix;
    if (G && G.submitPending && G.submitPending() && !noConfirm.heldWait) {
      noConfirm.heldWait = true;
      return heldSubmit().then(() => noConfirm(fallback), () => noConfirm(fallback));
    }
    if (self.__lazyPick && self.__lazyPick.captcha && self.__lazyPick.captcha() === "pending" && !noConfirm.waited) {
      noConfirm.waited = true;
      return afterSubmitCaptcha().then(() => noConfirm(fallback), () => noConfirm(fallback));
    }
    if (confirmedPage(document)) {
      try { if (self.__lazyDbg) { self.__lazyDbg.log("job", "info", "The site confirmed the application after Submit: recorded as applied"); self.__lazyDbg.flush(); } } catch (e) {}
      return new Promise((done) => {
        const old = () => { try { Promise.resolve(fallback && fallback()).then(done, done); } catch (e) { done(); } };
        try {
          chrome.runtime.sendMessage({ type: "LAZY_STUCK_SKIP", kind: "applied", reason: "Submitted: the site showed its confirmation", site: location.hostname, url: location.href.slice(0, 300) }, (r) => {
            void chrome.runtime.lastError;
            if (r && r.skipped) done(); else old();
          });
        } catch (e) { old(); }
      });
    }
    const again = () => noConfirm(fallback);
    if (codeBoxes().length && !noConfirm.code) { noConfirm.code = true; return waitCode().then(again, again); }
    const reason = codeBoxes().length ? "Not sent: Greenhouse e-mailed a code to confirm you are a person, and it was not typed in within 3 minutes. Apply by hand or run this job again while you are at the computer." : noConfirmReason(document);
    if (TRY_AGAIN.test(reason) && !noConfirm.pressed) { noConfirm.pressed = true; return pressAgain().then(again, again); }
    // Nothing on the page says why: the site is still answering (Lever, 21 Dec
    // run: the page was already leaving for the answer when it was judged
    // after 10 s). Give it up to 40 s more before the job is dropped.
    if (/^No confirmation after Submit/.test(reason) && !noConfirm.slow) {
      noConfirm.slow = true;
      return (async () => {
        try { chrome.runtime.sendMessage({ type: "LAZY_TAILOR_HOLD" }, () => void chrome.runtime.lastError); } catch (e) {}
        for (let t = 0; t < (self.__lazySlowMs || 40000); t += 500) {
          await new Promise((r) => setTimeout(r, 500));
          if (confirmedPage(document) || !/^No confirmation after Submit/.test(noConfirmReason(document))) break;
        }
        return noConfirm(fallback);
      })();
    }
    try { if (self.__lazyDbg) { self.__lazyDbg.log("job", "warn", reason); self.__lazyDbg.snapshot("No confirmation: " + reason); self.__lazyDbg.flush(); } } catch (e) {}
    return new Promise((done) => {
      const old = () => { try { Promise.resolve(fallback && fallback()).then(done, done); } catch (e) { done(); } };
      try {
        chrome.runtime.sendMessage({ type: "LAZY_STUCK_SKIP", kind: "unconfirmed", reason, site: location.hostname, url: location.href.slice(0, 300) }, (r) => {
          void chrome.runtime.lastError;
          if (r && r.skipped) done(); else old();
        });
      } catch (e) { old(); }
    });
  }


  // ------------------------------------------------- soft page errors --
  // "Cannot read properties of null (reading 'querySelector')": Workday /
  // iCIMS rebuilt the page (sign-in screen, redirect, next page) while a step
  // was reading it, and the whole job used to be marked failed (jobs 90 and
  // 111 of the 26 Nov log; job 90 had in fact been submitted). Now:
  //  - the company's "application received" page or Workday's
  //    ?Job_Application_ID= address: the job is recorded as applied;
  //  - otherwise the page is loaded again, up to 2 times per job, and the
  //    automation starts over on it; only a third such error fails the job.
  const SOFT_ERR = /cannot read propert(y|ies) of (null|undefined)|null is not an object|reading '(querySelector|querySelectorAll|click|value|closest|textContent|parentElement)'/i;
  function appliedPage() {
    try {
      if (/[?&]Job_Application_ID=/i.test(location.search)) return true;
      const t = String((document.body && document.body.innerText) || "").slice(0, 20000);
      return /(application (has been |was )?(successfully )?(submitted|received)|thank you for (applying|your application)|we('| ha)ve received your application)/i.test(t);
    } catch (e) {
      return false;
    }
  }
  function softError(message, stage) {
    try {
      if (!SOFT_ERR.test(String(message || ""))) return false;
      if (!/(myworkdayjobs|myworkdaysite|icims)\.com$/i.test(location.hostname)) return false;
      const log = (lvl, m) => { try { if (self.__lazyDbg) self.__lazyDbg.log("job", lvl, m); } catch (e) {} };
      if (appliedPage()) {
        log("info", "Page error after the application was sent (" + String(message).slice(0, 80) + "): recorded as applied");
        chrome.runtime.sendMessage({ type: "LAZY_STUCK_SKIP", kind: "applied", reason: "Submitted: the company showed its application-received page", site: location.hostname, url: location.href.slice(0, 300) }, () => void chrome.runtime.lastError);
        return true;
      }
      let jobPath = location.pathname;
      try { jobPath = decodeURIComponent(new URLSearchParams(location.search).get("redirect") || location.pathname); } catch (e) {}
      const key = "lazySoftRetry:" + jobPath.replace(/\/(apply|login)(\/.*)?$/i, "");
      let n = 0;
      try { n = Number(sessionStorage.getItem(key)) || 0; sessionStorage.setItem(key, String(n + 1)); } catch (e) { n = 9; }
      if (n >= 2) return false;
      log("warn", "Page changed while a step was reading it (" + String(message).slice(0, 80) + ", stage " + stage + "): loading the page again, try " + (n + 1) + " of 2");
      setTimeout(() => { try { location.reload(); } catch (e) {} }, 3000);
      return true;
    } catch (e) {
      return false;
    }
  }

  // ------------------------------------------ keep filled answers filled --
  // Workday "salary expectations" (26 Nov log, Marsh McLennan): the AI's
  // answer "60000 EUR" was typed, then a second pass typed "" over it, the
  // page refused "Save and Continue" and this repeated until "max iterations
  // reached" (15 minutes). An answer LazyApply typed is now put back when a
  // later script write empties a required box; the user's own typing (a
  // trusted event) is never touched.
  if (/(myworkdayjobs|myworkdaysite)\.com$/i.test(location.hostname)) {
    const lastGood = new WeakMap();
    const isReq = (el) => el.required || el.getAttribute("aria-required") === "true" || /\*\s*$/.test(String((el.labels && el.labels[0] && el.labels[0].textContent) || ""));
    document.addEventListener("input", (e) => {
      const el = e.target;
      if (!el || !/^(TEXTAREA|INPUT)$/.test(el.tagName) || (el.tagName === "INPUT" && !/^(text|number|tel|)$/i.test(el.type || ""))) return;
      const v = String(el.value || "");
      if (e.isTrusted) { lastGood.delete(el); return; }
      if (v.trim()) { lastGood.set(el, { v, at: Date.now() }); return; }
      const g0 = lastGood.get(el);
      if (!g0 || Date.now() - g0.at > 60000 || !isReq(el)) return;
      setTimeout(() => {
        if (String(el.value || "").trim() || !el.isConnected) return;
        const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const d = Object.getOwnPropertyDescriptor(proto, "value");
        d.set.call(el, g0.v);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        el.dispatchEvent(new Event("blur", { bubbles: true }));
        try { if (self.__lazyDbg) self.__lazyDbg.log("field", "info", "Kept the answer " + JSON.stringify(g0.v.slice(0, 40)) + " in a required box a later step emptied"); } catch (e2) {}
      }, 60);
    }, true);
  }

  // ------------------------------------------- Workday: Apply Manually --
  // A Workday application starts with "Apply Manually". "Autofill with Resume"
  // is used only where a company offers nothing else: there Workday reads the
  // jobs and schools out of the file itself, often wrongly, and the mistakes
  // then have to be undone. The resume is still uploaded, on My Experience.
  const POPUP = '[data-uxi-widget-type="popup"], [role="dialog"]';
  const seen = (el) => !!(el && el.getClientRects().length);
  const wdLog = (lvl, m) => { try { if (self.__lazyDbg) self.__lazyDbg.log("job", lvl, m); } catch (e) {} };
  const wdKey = () => {
    let p = location.pathname;
    try { p = decodeURIComponent(p); } catch (e) {}
    return "lazyWdStart:" + location.host + p.replace(/\/apply(\/.*)?$/i, "");
  };
  function wdOption(scopes, id, text) {
    for (const box of document.querySelectorAll(scopes)) {
      const all = Array.from(box.querySelectorAll('a, button, [role="button"], [role="menuitem"]')).filter(seen);
      const el = all.find((x) => x.getAttribute("data-automation-id") === id) || all.find((x) => text.test(String(x.textContent || "").trim()));
      if (el) return el;
    }
    return null;
  }
  const wdManual = (s) => wdOption(s, "applyManually", /^apply manually$/i);
  const wdAuto = (s) => wdOption(s, "autofillWithResume", /^autofill with resume$/i);
  async function wdChoose(scopes, ms) {
    for (let t = 0, auto = 0; t <= ms; t += 200) {
      const m = wdManual(scopes);
      if (m) return m;
      // Only the other one so far: the list may still be drawing.
      if (wdAuto(scopes) && ++auto > 10) {
        try { sessionStorage.setItem(wdKey(), "auto"); } catch (e) {}
        wdLog("info", 'Workday: this company offers no "Apply Manually", using "Autofill with Resume"');
        return wdAuto(scopes);
      }
      await sleep(200);
    }
    return null;
  }
  async function wdStart() {
    // Already inside the "Autofill with Resume" version (a saved link, or the
    // other button was pressed): changed over, once per job, before anything
    // is filled.
    const step = document.querySelector('[data-automation-id="progressBarActiveStep"]');
    if (step && /\/apply\/autofillWithResume\/?$/i.test(location.pathname) && /autofill with resume/i.test(step.textContent || "")) {
      let done = "1";
      try { done = sessionStorage.getItem(wdKey()); sessionStorage.setItem(wdKey(), done || "moved"); } catch (e) { done = "1"; }
      if (!done) {
        wdLog("info", 'Workday: changing from "Autofill with Resume" to "Apply Manually"');
        location.replace(location.pathname.replace(/autofillWithResume\/?$/i, "applyManually") + location.search);
        await sleep(30000);
        return null;
      }
    }
    if (step && !document.querySelector('div[data-automation-id="applyAdventurePage"]')) {
      await wdWait(2000); // the page settles between steps
      return null;
    }
    return wdChoose('div[data-automation-id="applyAdventurePage"], ' + POPUP, 5000);
  }
  async function wdPopup(btn) {
    btn.click();
    await sleep(600);
    const x = await wdChoose(POPUP, 5000);
    if (x) x.click();
    return true;
  }

  // Sign In / Create Account used to be pressed three times in a row, which
  // sent the form three times (failed sign-ins count towards a locked account,
  // and Workday answered some with its maintenance page). Now: once, and again
  // only when nothing at all happened.
  let pressWorked = false;
  async function pressTook(b) {
    pressWorked = false;
    const here = location.href;
    const said = () => Array.from(document.querySelectorAll('[data-automation-id="errorMessage"], [data-automation-id="errorBanner"], [role="alert"], [data-automation-id*="inputAlert"]')).filter(seen).map((x) => x.textContent).join("|");
    const before = said();
    const busyNow = () => Array.from(document.querySelectorAll('[aria-busy="true"], [data-automation-id*="loading" i], [data-automation-id*="spinner" i], [role="progressbar"]')).some(seen);
    for (let t = 0; t < 4000; t += 200) {
      await sleep(200);
      if (!b.isConnected || !seen(b) || location.href !== here || said() !== before || busyNow()) { pressWorked = true; return true; }
    }
    return false;
  }
  const pressed = () => pressWorked;


  // ------------------------------------------------ Workday, fast waits --
  // Max, 7 Dec 2026: "the speed of the autofill for Workday is too slow,
  // needs to be lightning fast". The application script pauses a fixed
  // 1-4 s after most steps. On Workday these pauses now end as soon as the
  // page has reacted and gone quiet, never later than before:
  //  - the page changed, then stayed still 250 ms (no spinner): done;
  //  - the page has not changed yet: wait on, up to 1.5 s (Workday's server
  //    answering a click), or the full pause when that is shorter;
  //  - pauses under 400 ms (typing pace) are kept as they are.
  const WD_HOST = /(^|\.)myworkdayjobs\.com$|(^|\.)myworkdaysite\.com$|(^|\.)workday\.com$/i;
  const wdBusy = () => {
    try {
      return [...document.querySelectorAll('[data-automation-id="loadingSpinner"], [data-automation-id*="spinner" i], [role="progressbar"]')].some((e) => e.offsetParent !== null || e.getClientRects().length);
    } catch (e) {
      return false;
    }
  };
  // Nothing was pressed in the last 2.5 s and the page has been still for half
  // a second: there is nothing to wait for (28 Dec 2026: five such waits in a
  // row, 1.5 s each, came before the first field of every page).
  let lastPress = 0, lastChange = Date.now(), watching = false;
  function watchPage() {
    if (watching || !document.body) return;
    watching = true;
    try {
      for (const t of ["click", "submit"]) document.addEventListener(t, (e) => { lastPress = Date.now(); if (t === "click") noteSave(e); }, true);
      new MutationObserver(() => { lastChange = Date.now(); }).observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
    lastPress = lastChange = Date.now();
  }
  const nothingComing = () => Date.now() - lastPress > 2500 && Date.now() - lastChange > 500 && !wdBusy();
  // Next / Save and Continue pressed: Workday saves the page, which takes it up
  // to 20 s with five jobs on it. Since 0.10.17 the waits after the press ended
  // after 2.5 s, the page was read again and every box typed again 6 s later,
  // while it was still being saved, so it never moved on: 8 times over at
  // DuPont, Stryker, Cisco, LSEG and others (29 Dec 2026, 9 of 51 applied; 0.10.16
  // had waited about 22 s). Now every wait first waits for Workday's answer to
  // the press: the next step, its errors, or 20 s. A press that moves the page
  // on is over the moment it does.
  const NEXT_BTN = '[data-automation-id="pageFooterNextButton"], [data-automation-id="bottom-navigation-next-button"]';
  const SAVE_MS = 20000; // twice this stays under the 45 s "no progress" limit of workdayStuck.js
  let saving = null;
  const activeStep = () => ((document.querySelector('[data-automation-id="progressBarActiveStep"]') || {}).textContent || "").replace(/\s+/g, " ").trim();
  const refusedNow = () => Array.from(document.querySelectorAll('[data-automation-id="errorBanner"], [data-automation-id="errorMessage"], [data-automation-id="inputAlert"]')).filter((e) => e.getClientRects().length && String(e.textContent || "").trim()).length > 0;
  function noteSave(e) {
    const b = e.target && e.target.closest && e.target.closest(NEXT_BTN);
    if (!b || b.disabled) return;
    if (saving && Date.now() - saving.at < 1500) return; // the same press, made again by a helper
    saving = { at: Date.now(), step: activeStep(), href: location.href, again: !!(saving && saving.again && saving.step === activeStep() && saving.href === location.href) };
  }
  function saveOver() {
    if (!saving) return true;
    const ms = Date.now() - saving.at;
    const step = activeStep();
    if (location.href !== saving.href || (step && step !== saving.step) || !document.querySelector(NEXT_BTN)) {
      // Moved on: the new page needs a moment to draw, unless a spinner says longer.
      if (Date.now() - lastChange > 300 && !wdBusy()) { saving = null; return true; }
      return ms > SAVE_MS;
    }
    if (ms > 1200 && refusedNow() && !wdBusy()) { saving = null; return true; }
    if (ms < SAVE_MS) return false;
    // No next step, no error, nothing: the press did not take. Pressed once
    // more the way a mouse does, before anything is typed again.
    const b = document.querySelector(NEXT_BTN);
    if (!saving.again && b && !b.disabled && !/submit/i.test(b.textContent || "") && !(document.activeElement && document.activeElement !== b && document.activeElement.matches("input, textarea") && document.hasFocus() && Date.now() - lastPress < 3000)) {
      wdLog("warn", 'Workday: "' + (b.textContent || "Save and Continue").trim().slice(0, 30) + '" did nothing for ' + Math.round(ms / 1000) + " s (no next page, no error): pressed again");
      saving = { at: Date.now(), step, href: location.href, again: true };
      try { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true })); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
      try { b.scrollIntoView({ block: "center" }); } catch (e) {}
      for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup"]) try { b.dispatchEvent(new (/^pointer/.test(t) ? PointerEvent : MouseEvent)(t, { bubbles: true, cancelable: true, view: window })); } catch (e) {}
      b.click();
      return false;
    }
    wdLog("warn", 'Workday: "' + ((b && b.textContent) || "Save and Continue").trim().slice(0, 30) + '" did nothing twice: the page is read and filled again');
    saving = null;
    return true;
  }
  g.__lazyWdSaving = () => !!saving;
  async function wdWait(ms) {
    ms = Number(ms) || 0;
    let host = "";
    try { host = location.hostname; } catch (e) {}
    if (ms < 400 || !WD_HOST.test(host) || !document.body) return new Promise((r) => setTimeout(r, ms));
    watchPage();
    if (saving) { while (!saveOver()) await sleep(100); return; }
    return wdPause(ms);
  }
  function wdPause(ms) {
    if (nothingComing()) return new Promise((r) => setTimeout(r, 150));
    const QUIET = 250, NO_CHANGE = Math.min(ms, 1500), FLOOR = 150;
    return new Promise((resolve) => {
      const start = Date.now();
      let changed = false, last = start;
      const obs = new MutationObserver(() => { changed = true; last = Date.now(); });
      try { obs.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true }); } catch (e) {}
      const tick = () => {
        const now = Date.now(), spent = now - start;
        const quietNow = changed && now - last >= QUIET && !wdBusy();
        if (spent >= ms || (spent >= FLOOR && quietNow) || (!changed && spent >= NO_CHANGE && !wdBusy())) {
          obs.disconnect();
          resolve();
          return;
        }
        setTimeout(tick, 50);
      };
      setTimeout(tick, Math.min(FLOOR, ms));
    });
  }
  g.__lazyWdWait = wdWait;
  // A box that already holds this very answer, with no error on it, is not
  // typed again when the page is read a second time.
  g.__lazyWdHeld = (m) => {
    try {
      const el = m && m.element;
      // "How Did You Hear About Us?" is picked by wdSource.js alone: the script
      // took the list's first row when none was named like the answer
      // ("2nd Chance/Offender Program" at DPR, 29 Dec 2026).
      if (el && WD_HOST.test(location.hostname) && m.type === "select-input" && /^source--/.test(el.id || "")) return true;
      if (!el || !WD_HOST.test(location.hostname) || !/^(text|textarea|button-select)$/.test(m.type) || m.answer == null || !String(m.answer).trim()) return false;
      // A list already on this very answer (Degree) is not opened again either:
      // opening and closing it could put it back to "Select One".
      const has = m.type === "button-select" ? String(el.textContent || "").replace(/\s+/g, " ") : el.value;
      if (String(has).trim().toLowerCase() !== String(m.answer).replace(/\s+/g, " ").trim().toLowerCase()) return false;
      if (el.getAttribute("aria-invalid") === "true") return false;
      const f = el.closest('[data-automation-id^="formField"]');
      return !(f && f.querySelector('[data-automation-id="errorMessage"], [data-automation-id="inputAlert"], [aria-invalid="true"]'));
    } catch (e) { return false; }
  };

  // A picture upload (profile photo, headshot) never gets the CV or the
  // cover letter: photo boxes take images, often up to 1-2 MB, and the site
  // answers with a "file too big" or wrong-format alert (Max, 7 Dec 2026).
  // The application script already skipped boxes that take only images;
  // this also skips the ones labelled for a photo.
  function pictureBox(el) {
    try {
      const acc = String(el.getAttribute("accept") || "").toLowerCase();
      if (acc && /image\/|\.(png|jpe?g|gif|webp|heic|bmp)\b/.test(acc) && !/pdf|doc|rtf|odt|txt|application\/|\*\/\*/.test(acc)) return true;
      const parts = [el.getAttribute("aria-label") || "", el.name || "", el.id || ""];
      if (el.id) { const l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]'); if (l) parts.push(l.textContent || ""); }
      const wrap = el.closest("label"); if (wrap) parts.push(wrap.textContent || "");
      let p = el.parentElement;
      for (let i = 0; i < 3 && p; i++, p = p.parentElement) {
        if (p.querySelectorAll('input[type="file"]').length > 1) break;
        parts.push((p.textContent || "").slice(0, 200));
      }
      const t = parts.join(" ").toLowerCase();
      return /(^|[^a-z])(photo|photograph|picture|headshot|avatar|portrait|selfie)([^a-z]|$)/.test(t) && !/resume|résumé|(^|[^a-z])cv([^a-z]|$)|curriculum|cover/.test(t);
    } catch (e) {
      return false;
    }
  }
  g.__lazyPictureBox = pictureBox;

  g.__lazyAts = { isSubmit, pressTook, pressed, wdStart, wdPopup, softError, appliedPage, formOpen, submittedPage, jobSubmitted, rememberProfile, referralInfo, pageNotFound, applyRetry, applyWait, pageJobMeta, jobMetaFromText, jobMetaFromLd, ownMail, emailGate, emailOutcome, emailLog, jobIdFromText, jobIdFromLd, pageJobId, captureJobId, findPeopleFetch, accountPassword, workdayEmailReady, workdayAccount, saveWorkdayAccount, icimsFallback, norm, similarity, matchIndex, bestNode, sharesWord, closeList, setSpin, setDateParts, submittedMark, textOf, noConfirm, noConfirmReason, version: 1 };
})();
