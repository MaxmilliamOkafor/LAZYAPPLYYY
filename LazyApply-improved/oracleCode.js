/*
 * Oracle careers sites e-mail a 6-digit code to an address they already know and
 * show no form until it is typed in (31 Dec 2026: 12 jobs of one run, 32 the
 * evening before). The code is read in the user's own Gmail, the same way
 * wdVerify.js reads Workday's: a background Gmail tab searches for mail that
 * arrived after Next was pressed, reads it and is closed. Nothing in Gmail is
 * moved or deleted, and nothing leaves the browser.
 *
 * Runs in the background (importScripts). Asked by atsMulti.js with
 * {type: "LAZY_ORACLE_CODE", tenant, company, email, since}; answers {ok, code} or {ok: false, why}.
 */
(function () {
  "use strict";
  if (self.LazyOracleCode) return;
  const WAIT_MS = 110000; // for the e-mail to arrive (seen: a few seconds)
  const EVERY = 8000;
  const used = new Set(); // codes already handed out
  const asking = new Map(); // tenant -> its request
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = (lvl, msg) => { try { self.LazyDebug && self.LazyDebug.log("job", lvl, "Oracle code: " + msg); } catch (e) {} };

  // Which of the messages read is this company's. Pure, so it can be tested.
  const plain = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const GENERIC = /^(the|and|for|group|groupe|company|limited|ltd|plc|inc|llc|bank|careers?|international|global|services?|solutions|holdings?|council|city|university|health|technologies|technology|united|national)$/;
  function pickCode(mails, tenant, company, skip, alone) {
    const names = plain(company).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !GENERIC.test(w));
    const whole = plain(company).replace(/[^a-z0-9]/g, "");
    const found = [];
    for (const m of mails || []) {
      const t = plain(m.subject + "\n" + m.text);
      if (!/identi(ty|fy|te)|pass ?code|verification code|code de verification/.test(t)) continue;
      const c = /(?:pass ?code|code|pin)\b[^0-9]{0,60}?\b(\d{6})\b/.exec(t) || (/\b(confirm|verif)\w*\s+(\S+\s+){0,2}identi/.test(t) ? /\b(\d{6})\b/.exec(t) : null);
      if (!c || skip.indexOf(c[1]) >= 0) continue;
      const from = plain(m.from);
      const all = (from + " " + t).replace(/[^a-z0-9]+/g, " ");
      const mine = (tenant && from.split(/[^a-z0-9-]+/).indexOf(plain(tenant)) >= 0) || (whole.length > 3 && all.replace(/ /g, "").includes(whole)) || (names.length > 0 && names.every((w) => (" " + all + " ").includes(" " + w)));
      found.push({ code: c[1], mine: !!mine });
    }
    const own = found.find((f) => f.mine);
    if (own) return own.code;
    // A message that names nobody: only when no other Oracle job waits for a code and it is the only one.
    return alone && new Set(found.map((f) => f.code)).size === 1 ? found[0].code : "";
  }

  // In the Gmail tab. Self-contained: it runs inside Gmail's page.
  async function readGmail(query) {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    if (!/mail\.google\.com$/.test(location.hostname)) return { state: "nosign", mails: [] };
    const shown = (e) => !!e.offsetParent;
    const want = "#search/" + encodeURIComponent(query).replace(/%20/g, "+");
    if (location.hash !== want) location.hash = want;
    const searching = () => { const q = document.querySelector('input[name="q"]'); return !!(q && /identity/i.test(q.value || "")); };
    const rows = () => (searching() ? Array.from(document.querySelectorAll('div[role="main"] tr.zA')).filter(shown) : []);
    let list = [];
    for (let t = 0; t < 12000 && !list.length; t += 500) {
      await sleep(500);
      list = rows();
      if (t > 1500 && Array.from(document.querySelectorAll('div[role="main"] .TC')).some((e) => shown(e) && /no messages matched|no results/i.test(e.textContent || ""))) break;
    }
    const mails = [];
    const tids = list.slice(0, 5).map((r) => { const el = r.querySelector("[data-legacy-thread-id]"); return el ? el.getAttribute("data-legacy-thread-id") : ""; });
    for (let i = 0; i < tids.length; i++) {
      if (tids[i]) location.hash = want + "/" + tids[i];
      else {
        const row = rows()[i];
        if (!row) continue;
        ["mousedown", "mouseup", "click"].forEach((k) => row.dispatchEvent(new MouseEvent(k, { bubbles: true, cancelable: true, view: window })));
      }
      let bodies = [];
      for (let t = 0; t < 10000 && !bodies.length; t += 300) { await sleep(300); bodies = Array.from(document.querySelectorAll("div.a3s")).filter(shown); }
      const body = bodies[bodies.length - 1]; // the newest of the conversation: older codes no longer work
      if (body) {
        const box = body.closest(".adn, .gs") || document;
        const who = box.querySelector("span[email]") || Array.from(document.querySelectorAll('div[role="main"] span[email]')).filter(shown).pop();
        const h = Array.from(document.querySelectorAll("h2.hP")).find(shown);
        mails.push({ from: who ? (who.getAttribute("email") || "") + " " + (who.textContent || "") : "", subject: h ? h.textContent : "", text: (body.innerText || "").slice(0, 4000) });
      }
      location.hash = want;
      for (let t = 0; t < 5000; t += 250) { await sleep(250); if (rows().length && !Array.from(document.querySelectorAll("div.a3s")).some(shown)) break; }
    }
    return { state: mails.length ? "read" : "wait", mails };
  }

  function tabDone(tabId, ms) {
    return new Promise((resolve) => {
      let over = false;
      const end = () => { if (over) return; over = true; chrome.tabs.onUpdated.removeListener(on); clearTimeout(t); resolve(); };
      const on = (id, info) => { if (id === tabId && info.status === "complete") end(); };
      const t = setTimeout(end, ms);
      chrome.tabs.onUpdated.addListener(on);
      chrome.tabs.get(tabId, (tab) => { void chrome.runtime.lastError; if (tab && tab.status === "complete") end(); });
    });
  }

  async function find(req) {
    const since = Math.floor((Number(req.since) || Date.now()) / 1000) - 5;
    const query = '{subject:identity subject:identify subject:identit\u00e9 "pass code" "passcode" "verification code"} after:' + since;
    const email = /^[^@\s]+@[^@\s]+$/.test(String(req.email || "")) ? String(req.email) : "";
    let gmail;
    try { gmail = await chrome.tabs.create({ url: "https://mail.google.com/mail/" + (email ? "?authuser=" + encodeURIComponent(email) : "u/0/"), active: false }); } catch (e) { return { ok: false, why: "could not open Gmail" }; }
    const until = Date.now() + WAIT_MS;
    let why = "no code e-mail arrived in 2 min";
    try {
      await tabDone(gmail.id, 30000);
      while (Date.now() < until) {
        let r = null;
        // Signed out, Gmail goes to Google's sign-in page, which cannot be read: said at once.
        const at = await chrome.tabs.get(gmail.id).catch(() => null);
        if (!at) { why = "the Gmail tab was closed"; break; }
        if (at.url && !/^https:\/\/mail\.google\.com\//.test(at.url)) { why = "Gmail is not signed in in this browser"; break; }
        try { r = ((await chrome.scripting.executeScript({ target: { tabId: gmail.id }, func: readGmail, args: [query] }))[0] || {}).result; } catch (e) {}
        if (r && r.state === "nosign") { why = "Gmail is not signed in in this browser"; break; }
        const code = r && pickCode(r.mails, req.tenant, req.company, Array.from(used), asking.size === 1);
        if (code) { used.add(code); log("info", "found for " + (req.company || req.tenant)); return { ok: true, code }; }
        if (r && r.mails.length) why = "the code e-mails that arrived are another company's";
        await sleep(EVERY);
        try { await chrome.tabs.reload(gmail.id); await tabDone(gmail.id, 30000); } catch (e) { why = "the Gmail tab was closed"; break; }
      }
    } finally {
      try { await chrome.tabs.remove(gmail.id); } catch (e) {}
    }
    log("warn", why + " (" + (req.company || req.tenant) + ")");
    return { ok: false, why };
  }

  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (!request || request.type !== "LAZY_ORACLE_CODE") return;
    if (!sender || sender.id !== chrome.runtime.id || !sender.tab || !/^https:\/\/([^/]+\.)?(oraclecloud\.(com|eu)|careers\.oracle\.com)\//i.test(sender.url || "")) return;
    const key = String(request.tenant || "");
    let p = asking.get(key);
    if (!p) {
      p = find(request).catch((e) => ({ ok: false, why: String((e && e.message) || e) }));
      asking.set(key, p);
      p.finally(() => asking.delete(key));
    }
    p.then(sendResponse);
    return true;
  });
  self.LazyOracleCode = { find, pickCode, readGmail };
})();
