/*
 * Workday "verify your email": read Workday's email in the user's own Gmail
 * and open its link (or hand back its code), so the account can sign in.
 *
 * After AIHawk's Workday notes (github.com/feder-cr/Jobs_Applier_AI_Agent,
 * MIT): Workday's messages come from an address at myworkday.com, often
 * <company>@myworkday.com; read the mail, then go back to the form. In the
 * logs 15 Workday jobs, and every other job at those companies, were left
 * with "email verification needed".
 *
 * How: a background Gmail tab (the Gmail already signed in to in this browser,
 * the Workday account's address chosen when Gmail has it) searches for Workday
 * mail that arrived after the request, opens the newest, and reads its links.
 * The link used is one on this company's Workday that verifies / activates;
 * it is opened in a background tab and closed once loaded. No Google setup is
 * needed and nothing leaves the browser. The Gmail tab is closed afterwards.
 * Nothing in Gmail is changed: no message is moved, marked or deleted
 * (opening the newest may mark it read, as opening it yourself would).
 *
 * Runs in the background (importScripts). Asked by workdayStuck.js with
 * {type: "LAZY_WD_VERIFY", tenant, email, since}.
 */
(function () {
  "use strict";
  if (self.LazyWdVerify) return;

  const WAIT_MS = 120000; // for the email to arrive
  const SEARCH_EVERY = 15000;
  const used = new Set(); // links already opened in this session
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = (lvl, msg) => { try { self.LazyDebug && self.LazyDebug.log("job", lvl, "Workday email check: " + msg); } catch (e) {} };

  function tabDone(tabId, ms) {
    return new Promise((resolve) => {
      let over = false;
      const end = (v) => { if (over) return; over = true; chrome.tabs.onUpdated.removeListener(on); clearTimeout(t); resolve(v); };
      const on = (id, info, tab) => { if (id === tabId && info.status === "complete") end(tab); };
      const t = setTimeout(() => chrome.tabs.get(tabId, (tab) => { void chrome.runtime.lastError; end(tab || null); }), ms);
      chrome.tabs.onUpdated.addListener(on);
      chrome.tabs.get(tabId, (tab) => { void chrome.runtime.lastError; if (tab && tab.status === "complete") end(tab); });
    });
  }
  const closeTab = (id) => new Promise((r) => { try { chrome.tabs.remove(id, () => { void chrome.runtime.lastError; r(); }); } catch (e) { r(); } });

  /**
   * In the Gmail tab: search, open the newest Workday message, read it.
   * Returns {state: "nosign" | "wait" | "found", link, code, mailbox}.
   * Runs inside Gmail's page (chrome.scripting), so it is self-contained.
   */
  async function readGmail(query, tenant, usedList) {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    if (!/mail\.google\.com$/.test(location.hostname)) return { state: "nosign" };
    const mailbox = (/([^\s]+@[^\s]+)\s*-\s*Gmail\s*$/.exec(document.title) || [])[1] || "";
    const want = "#search/" + encodeURIComponent(query).replace(/%20/g, "+");
    if (location.hash !== want) location.hash = want;
    // The result rows of this search (Gmail keeps earlier views in the page, hidden),
    // read only once the search box shows this search: never the inbox's rows.
    const searching = () => { const q = document.querySelector('input[name="q"]'); return !!(q && /myworkday/i.test(q.value || "")); };
    const rows = () => (searching() ? Array.from(document.querySelectorAll('div[role="main"] tr.zA')).filter((r) => r.offsetParent) : []);
    let list = [];
    await sleep(1500);
    for (let t = 0; t < 15000 && !list.length; t += 500) {
      await sleep(500);
      list = rows();
      const none = Array.from(document.querySelectorAll('div[role="main"] td.TC, div[role="main"] .TC')).some((e) => e.offsetParent && /no messages matched|no results/i.test(e.textContent || ""));
      if (none) break;
    }
    if (!list.length) return { state: "wait", mailbox };
    // With several tabs applying, Workday's "thank you for applying" emails
    // arrive in the same minute as the reset email (9 Dec: Trend Micro's and
    // Wellington's resets came 1 s after the ask, under a GSK and a WebBeds
    // confirmation, and only the newest message was ever opened). Every
    // recent message is read, the likeliest first, until one has this
    // company's link or code.
    const onWorkday = (h) => { try { return /(^|\.)(myworkdayjobs|myworkdaysite|myworkday)\.com$/i.test(new URL(h).hostname); } catch (e) { return false; } };
    // This company's: its name first in the host (fmr.wd1.myworkdayjobs.com) or in the path (wd5.myworkday.com/fmr/...).
    const ofTenant = (h) => {
      try {
        const u = new URL(h);
        return u.hostname.toLowerCase().split(".")[0] === tenant || u.pathname.toLowerCase().split("/").indexOf(tenant) >= 0;
      } catch (e) { return false; }
    };
    // Account verification and password reset links (a reset can also come
    // as an /activate/ link: "a request for a new account or to reset your password").
    const verifies = (h) => /activat|verif|confirm|validat|reset|password/i.test(h);
    const ACCOUNT_MAIL = /password|reset|verif|activat|candidate account|passcode|\bcode\b|passwort|mot de passe|contrase/i;
    const rowInfo = list.slice(0, 8).map((r, i) => {
      const el = r.querySelector("[data-legacy-thread-id]");
      const text = r.innerText || r.textContent || "";
      return { i, tid: el ? el.getAttribute("data-legacy-thread-id") : "", text, score: (ACCOUNT_MAIL.test(text) ? 2 : 0) + (new RegExp("\\b" + tenant.replace(/[^a-z0-9]/g, ".?"), "i").test(text) ? 1 : 0) };
    });
    rowInfo.sort((x, y) => y.score - x.score || x.i - y.i);
    for (const info of rowInfo) {
      if (info.tid) location.hash = want + "/" + info.tid;
      else {
        const row = rows()[info.i];
        if (!row) continue;
        ["mousedown", "mouseup", "click"].forEach((k) => row.dispatchEvent(new MouseEvent(k, { bubbles: true, cancelable: true, view: window })));
      }
      let bodies = [];
      for (let t = 0; t < 12000 && !bodies.length; t += 400) {
        await sleep(400);
        bodies = Array.from(document.querySelectorAll("div.a3s")).filter((b) => b.offsetParent);
      }
      for (const body of bodies.slice().reverse()) { // the newest message of the conversation first
        const hrefs = Array.from(body.querySelectorAll("a[href]")).map((a) => a.getAttribute("href") || "").filter((h) => /^https:\/\//.test(h));
        const fresh = hrefs.filter((h) => onWorkday(h) && usedList.indexOf(h) < 0);
        const link = fresh.find((h) => ofTenant(h) && verifies(h)) || "";
        const text = body.innerText || "";
        const code = link ? "" : ((/(?:code|passcode|pin)\b[^0-9]{0,40}?\b(?=[A-Z0-9]*\d)([A-Z0-9]{4,8})\b/i.exec(text) || [])[1] || "");
        const company = tenant && new RegExp("\\b" + tenant.replace(/[^a-z0-9]/g, ".?"), "i").test(text + " " + hrefs.join(" "));
        if (link || (code && company)) return { state: "found", link, code, mailbox };
      }
      // Back to the results before the next message.
      location.hash = want;
      for (let t = 0; t < 6000; t += 300) {
        await sleep(300);
        if (!Array.from(document.querySelectorAll("div.a3s")).some((b) => b.offsetParent) && rows().length) break;
      }
    }
    return { state: "wait", mailbox };
  }

  async function verify(req) {
    const tenant = String(req.tenant || "").toLowerCase().replace(/[^a-z0-9-]/g, "");
    if (!tenant) return { ok: false, why: "no company" };
    // A password reset reads only mail sent after it was asked for; a
    // verification also takes one sent shortly before.
    const since = Math.floor((Number(req.since) || Date.now()) / 1000) - (req.purpose === "reset" ? 60 : 600);
    // Workday sends "Verify your candidate account" (and reset links) from
    // <company>@otp.workday.com: on 7 Dec Nexperia's arrived while LazyApply
    // searched only myworkday.com and reported that none came.
    // Some companies send it from their own domain (Workday@regeneron.com,
    // barclays@barclays.com): "Reset your password for your candidate account".
    const query = "{from:(myworkday.com OR myworkdayjobs.com OR myworkdaysite.com OR otp.workday.com) subject:\"candidate account\"} after:" + since;
    const email = /^[^@\s]+@[^@\s]+$/.test(String(req.email || "")) ? String(req.email) : "";
    const url = "https://mail.google.com/mail/" + (email ? "?authuser=" + encodeURIComponent(email) : "u/0/");
    let gmail;
    try { gmail = await chrome.tabs.create({ url, active: false }); } catch (e) { return { ok: false, why: "could not open Gmail" }; }
    const until = Date.now() + WAIT_MS;
    let found = null, mailbox = "", why = "no Workday email arrived in 2 min";
    try {
      await tabDone(gmail.id, 30000);
      while (Date.now() < until && !found) {
        let r = null;
        try {
          const [res] = await chrome.scripting.executeScript({ target: { tabId: gmail.id }, func: readGmail, args: [query, tenant, Array.from(used)] });
          r = res && res.result;
        } catch (e) { r = null; }
        if (r && r.mailbox) mailbox = r.mailbox;
        if (r && r.state === "nosign") { why = "Gmail is not signed in in this browser"; break; }
        if (r && r.state === "found") { found = r; break; }
        await sleep(SEARCH_EVERY);
        try { await chrome.tabs.reload(gmail.id); await tabDone(gmail.id, 30000); } catch (e) { break; }
      }
    } finally {
      await closeTab(gmail.id);
    }
    if (!found) {
      log("warn", why + (mailbox ? " (mailbox " + mailbox + ")" : "") + " for " + tenant);
      return { ok: false, why, mailbox };
    }
    if (found.code) {
      log("info", "code found in " + (mailbox || "Gmail") + " for " + tenant);
      return { ok: true, code: found.code, mailbox };
    }
    used.add(found.link);
    // A password reset is finished on the job's own tab (its page asks for the new password).
    if (req.purpose === "reset") {
      log("info", "password reset link found in " + (mailbox || "Gmail") + " for " + tenant);
      return { ok: true, url: found.link, mailbox };
    }
    let tab;
    try {
      tab = await chrome.tabs.create({ url: found.link, active: false });
      await tabDone(tab.id, 30000);
      await sleep(4000); // Workday's page finishes the verification after it loads
    } catch (e) {
    } finally {
      if (tab) await closeTab(tab.id);
    }
    log("info", "verification link from " + (mailbox || "Gmail") + " opened for " + tenant);
    return { ok: true, link: true, mailbox };
  }

  // One check at a time per company; later asks for it share the answer.
  const running = new Map();
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (!request || request.type !== "LAZY_WD_VERIFY") return;
    if (!sender || sender.id !== chrome.runtime.id || !sender.tab || !/^https:\/\/[^/]+\.(myworkdayjobs|myworkdaysite|myworkday)\.com\//i.test(sender.url || "")) return;
    const key = String(request.tenant || "") + ":" + (request.purpose === "reset" ? "reset" : "verify");
    let p = running.get(key);
    if (!p) {
      p = verify(request).catch((e) => ({ ok: false, why: String((e && e.message) || e) }));
      running.set(key, p);
      p.finally(() => running.delete(key));
    }
    p.then(sendResponse);
    return true;
  });

  self.LazyWdVerify = { verify, readGmail };
})();
