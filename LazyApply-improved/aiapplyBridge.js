// "Send to AI Apply": hands jobs picked in LazyApply to the user's own AI Apply
// Auto Apply, through AI Apply's official connection (https://aiapply.co/mcp).
// Background worker. AI Apply does the applying from its own servers, with its
// own CV and cover letter writing; every job uses one AI Apply credit, exactly
// as Auto Apply does. Nothing is sent before the user presses the button that
// shows how many jobs will go. Works only while the AI Apply plan is active.
(function () {
  "use strict";
  if (self.__lazyAiApply) return;
  var MCP = "https://aiapply.co/mcp";
  var BASE = "https://aiapply.co/oauth/";
  // AI Apply accepts local return addresses only (not chromiumapp.org): the
  // sign-in tab ends on this address and its code is read from the tab's link.
  var REDIRECT = "http://127.0.0.1:8766/lazyapply-aiapply";
  var SCOPE = "mcp:use mcp:queue mcp:submit mcp:manage";
  var KEY = "lazyAiApply"; // { clientId, access, refresh, until, email }
  var KEY_SENT = "lazyAiApplySent"; // { [jobUrl]: { at, aaId, title, company } }
  var get = function (k) { return chrome.storage.local.get(k); };
  var set = function (o) { return chrome.storage.local.set(o); };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var norm = function (s) { return String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim(); };
  var COMPANY_TAIL = /\b(inc|llc|ltd|limited|plc|gmbh|ag|sa|bv|corp|corporation|co|company|group|holdings|technologies|technology|labs)\b/g;
  var company = function (s) { return norm(s).replace(COMPANY_TAIL, " ").replace(/\s+/g, " ").trim(); };

  function b64url(bytes) {
    var s = ""; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  async function pkce() {
    var v = b64url(crypto.getRandomValues(new Uint8Array(32)));
    var h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));
    return { verifier: v, challenge: b64url(h) };
  }
  async function form(url, body) {
    var r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body) });
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(d.error_description || d.error || "AI Apply said no (" + r.status + ")");
    return d;
  }
  async function saveToken(cfg, d) {
    cfg.access = d.access_token;
    if (d.refresh_token) cfg.refresh = d.refresh_token;
    cfg.until = Date.now() + (Number(d.expires_in) || 3600) * 1000 - 60000;
    await set({ [KEY]: cfg });
    return cfg;
  }

  // Sign in: a tab on AI Apply's own sign-in page; the user approves there.
  async function connect() {
    var cfg = (await get(KEY))[KEY] || {};
    if (!cfg.clientId) {
      var r = await fetch(BASE + "register", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ client_name: "LazyApply", redirect_uris: [REDIRECT], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none", scope: SCOPE }) });
      var d = await r.json().catch(function () { return {}; });
      if (!d.client_id) throw new Error(d.error_description || "AI Apply did not accept the connection.");
      cfg.clientId = d.client_id;
      await set({ [KEY]: cfg });
    }
    var p = await pkce(), state = b64url(crypto.getRandomValues(new Uint8Array(16)));
    var url = BASE + "authorize?" + new URLSearchParams({ response_type: "code", client_id: cfg.clientId, redirect_uri: REDIRECT, scope: SCOPE, state: state, code_challenge: p.challenge, code_challenge_method: "S256", resource: MCP });
    var tab = await chrome.tabs.create({ url: url, active: true });
    var code = await new Promise(function (resolve, reject) {
      var t = setTimeout(function () { stop(); reject(new Error("The AI Apply sign-in was not finished within 5 minutes.")); }, 300000);
      function look(id, info) {
        if (id !== tab.id || !info.url || info.url.indexOf(REDIRECT) !== 0) return;
        var q = new URL(info.url).searchParams;
        stop();
        chrome.tabs.remove(tab.id, function () { void chrome.runtime.lastError; });
        if (q.get("state") !== state) return reject(new Error("The AI Apply sign-in answer did not match. Try again."));
        if (!q.get("code")) return reject(new Error(q.get("error_description") || "AI Apply sign-in was cancelled."));
        resolve(q.get("code"));
      }
      function closed(id) { if (id === tab.id) { stop(); reject(new Error("The AI Apply sign-in tab was closed.")); } }
      function stop() { clearTimeout(t); chrome.tabs.onUpdated.removeListener(look); chrome.tabs.onRemoved.removeListener(closed); }
      chrome.tabs.onUpdated.addListener(look);
      chrome.tabs.onRemoved.addListener(closed);
    });
    var tok = await form(BASE + "token", { grant_type: "authorization_code", code: code, redirect_uri: REDIRECT, client_id: cfg.clientId, code_verifier: p.verifier, resource: MCP });
    await saveToken(cfg, tok);
    return status();
  }
  async function access() {
    var cfg = (await get(KEY))[KEY] || {};
    if (!cfg.access) return null;
    if (Date.now() < (cfg.until || 0)) return cfg.access;
    if (!cfg.refresh) return null;
    try { return (await saveToken(cfg, await form(BASE + "token", { grant_type: "refresh_token", refresh_token: cfg.refresh, client_id: cfg.clientId, resource: MCP }))).access; }
    catch (e) { cfg.access = ""; cfg.refresh = ""; await set({ [KEY]: cfg }); return null; }
  }

  // One tool call (a fresh session each time, as AI Apply's server expects).
  function parse(text) {
    var t = String(text || "").trim();
    if (t[0] === "{") return JSON.parse(t);
    var last = null;
    t.split(/\r?\n/).forEach(function (l) { if (l.indexOf("data:") === 0) { try { last = JSON.parse(l.slice(5)); } catch (e) {} } });
    return last || {};
  }
  async function call(name, args) {
    var tok = await access();
    if (!tok) { var e = new Error("Not connected to AI Apply."); e.signedOut = true; throw e; }
    var h = { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + tok };
    var r = await fetch(MCP, { method: "POST", headers: h, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "LazyApply", version: chrome.runtime.getManifest().version } } }) });
    if (r.status === 401) { var cfg = (await get(KEY))[KEY] || {}; cfg.until = 0; await set({ [KEY]: cfg }); var e2 = new Error("AI Apply asked to sign in again."); e2.signedOut = true; throw e2; }
    var sid = r.headers.get("mcp-session-id");
    if (sid) h["mcp-session-id"] = sid;
    await fetch(MCP, { method: "POST", headers: h, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized", params: {} }) }).catch(function () {});
    var body = JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: name, arguments: args || {} } });
    var resp = await fetch(MCP, { method: "POST", headers: h, body: body });
    // "AIApply is receiving too many requests. Please wait a minute": wait, then once more.
    for (var k = 0; resp.status === 429 && k < 2; k++) {
      await sleep(Math.min(120, Number(resp.headers.get("retry-after")) || 65) * 1000);
      resp = await fetch(MCP, { method: "POST", headers: h, body: body });
    }
    if (resp.status === 429) throw new Error("AI Apply is busy right now. Try again in a few minutes.");
    var res = parse(await resp.text());
    var out = res.result || {};
    var text = out.content && out.content[0] && out.content[0].text;
    if (out.isError || res.error) throw new Error(text || (res.error && res.error.message) || "AI Apply returned an error.");
    if (out.structuredContent) return out.structuredContent;
    try { return JSON.parse(text); } catch (e) { return { message: text }; }
  }

  async function status() {
    var cfg = (await get(KEY))[KEY] || {};
    if (!cfg.access && !cfg.refresh) return { ok: true, connected: false };
    try {
      var c = await call("get_credits_summary", {});
      var bal = c.credits && typeof c.credits.balance === "number" ? c.credits.balance : null;
      return { ok: true, connected: true, active: c.auto_apply_active === true, plan: c.plan_slug || "", credits: bal, dailyLimit: c.daily_application_limit || null };
    } catch (e) { return { ok: !e.signedOut, connected: !e.signedOut, text: e.message }; }
  }

  // The same job in AI Apply's catalogue: same company, and the title's words.
  function words(t) { return norm(t).split(" ").filter(function (w) { return w.length > 1 && !/^(and|the|of|for|in|at|to|a|an|i|ii|iii|iv|m|f|d|w)$/.test(w); }); }
  function sameTitle(a, b) {
    var x = words(a), y = words(b);
    if (!x.length || !y.length) return false;
    var hit = x.filter(function (w) { return y.indexOf(w) >= 0; }).length;
    return hit / Math.max(x.length, y.length) >= 0.75;
  }
  // AI Apply's search is loose: "title company" alone often misses a job it
  // holds, while the same words with the job's country find it first. So:
  // with the country, then without; same company (or one name inside the
  // other: "Johnson & Johnson" = "Johnson & Johnson Innovative Medicine").
  function sameCompany(a, b) {
    var x = company(a), y = company(b);
    if (!x || !y) return false;
    if (x === y) return true;
    var s = x.length < y.length ? x : y, l = s === x ? y : x;
    return s.length >= 4 && (" " + l + " ").indexOf(" " + s + " ") === 0;
  }
  function countryOf(j) {
    try { return (self.LazyApplySearchBoost && self.LazyApplySearchBoost.countryOf(j.place || "")) || null; } catch (e) { return null; }
  }
  async function match(job) {
    var cc = countryOf(job);
    if (!cc) { var last = (await get("lazyLastSearchPlace")).lazyLastSearchPlace; cc = countryOf({ place: last || "" }); }
    var q = (job.title + " " + job.company).slice(0, 200);
    var tries = [];
    if (cc) tries.push({ query: q, country_code: cc, limit: 10 }, { query: job.title.slice(0, 200), country_code: cc, limit: 10 });
    tries.push({ query: q, limit: 10 });
    for (var i = 0; i < tries.length; i++) {
      var r = await call("search_jobs", tries[i]);
      var hit = (r.jobs || []).filter(function (x) { return x.job_id && sameCompany(x.company, job.company) && sameTitle(x.title, job.title); })[0];
      if (hit) return hit;
    }
    return null;
  }

  // Send picked jobs; one result per job, in order.
  async function send(jobs) {
    var st = await status();
    if (!st.connected) return { ok: false, text: "Connect AI Apply first.", results: [] };
    if (st.active === false) return { ok: false, text: "Your AI Apply Auto Apply plan is not active, so AI Apply cannot apply for you.", results: [] };
    var sent = (await get(KEY_SENT))[KEY_SENT] || {};
    var done = [];
    try {
      var apps = await call("list_applications", { limit: 20 });
      done = (apps.applications || apps.jobs || []).filter(function (a) { return !/expired|failed|rejected_by_user/i.test(String(a.status || "")); });
    } catch (e) {}
    var already = function (j) { return done.some(function (a) { return sameCompany(a.company, j.company) && sameTitle(a.role || a.title || "", j.title); }); };
    var results = [], n = 0;
    for (var i = 0; i < jobs.length; i++) {
      var j = jobs[i] || {};
      var row = { title: j.title, company: j.company, url: j.url };
      try {
        if (j.url && sent[j.url]) { row.status = "already"; row.text = "Already sent to AI Apply on " + new Date(sent[j.url].at).toLocaleDateString("en-GB") + "."; }
        else if (already(j)) { row.status = "already"; row.text = "Already with AI Apply (sent or applied), so it was not sent again and no credit was used."; }
        else {
          var m = await match(j);
          if (!m) { row.status = "missing"; row.text = "Not in AI Apply's job list, so AI Apply cannot take it. Apply to it with Direct Application instead."; }
          else {
            var a = await call("apply_to_job", { search_job_id: m.job_id, confirmed: true });
            // AI Apply's own answer is written for assistants ("call preview_application"): say it plainly.
            row.status = "sent"; row.text = "Sent. AI Apply will apply to it with its own CV and cover letter (1 credit)."; row.aaId = m.job_id; n++;
            sent[j.url || m.job_id] = { at: Date.now(), aaId: m.job_id, title: j.title, company: j.company };
            await set({ [KEY_SENT]: sent });
          }
        }
      } catch (e) {
        row.status = /already/i.test(e.message) ? "already" : "failed"; row.text = e.message;
        if (e.signedOut) { results.push(row); break; }
      }
      results.push(row);
      await sleep(400);
    }
    return { ok: true, sent: n, results: results, text: n + " of " + jobs.length + " sent to AI Apply" };
  }

  chrome.runtime.onMessage.addListener(function (req, sender, reply) {
    if (!req || typeof req.type !== "string" || req.type.indexOf("LAZY_AA_") !== 0) return;
    if (sender && sender.id && sender.id !== chrome.runtime.id) return;
    var work =
      req.type === "LAZY_AA_STATUS" ? status() :
      req.type === "LAZY_AA_CONNECT" ? connect() :
      req.type === "LAZY_AA_SEND" ? send(Array.isArray(req.jobs) ? req.jobs.slice(0, 200) : []) :
      req.type === "LAZY_AA_PAUSE" ? call("pause_resume_applications", { action: req.resume ? "resume" : "pause", confirmed: true }).then(function (r) { return { ok: true, text: (r && r.message) || (req.resume ? "AI Apply Auto Apply restarted." : "AI Apply Auto Apply paused.") }; }) :
      req.type === "LAZY_AA_DISCONNECT" ? set({ [KEY]: {} }).then(function () { return { ok: true, connected: false }; }) :
      null;
    if (!work) return;
    work.then(reply, function (e) { reply({ ok: false, text: (e && e.message) || "failed", signedOut: !!(e && e.signedOut) }); });
    return true;
  });
  self.__lazyAiApply = { status: status, send: send, connect: connect, _match: match, _sameTitle: sameTitle, _company: company, _sameCompany: sameCompany };
})();
