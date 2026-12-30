/*
 * Loading the chosen resume (backend.lazyapply.com/lazyapplyV2/resume/{id}).
 *
 * The application scripts fetched it once per job with no retry. When the
 * server did not answer for a while ("network error or blocked" in ~200 ms),
 * every job in the run failed with "Failed to get resume data".
 *
 * Now every script asks through this file, which:
 *  1. tries from the page 3 times (0 s, 1.5 s, 4 s);
 *  2. then asks the background (it is not bound by the job site's CORS rules);
 *  3. then uses the last copy of this resume that loaded fine in this browser
 *     (kept in chrome.storage.local "lazyResumeCache", one entry per resume);
 *  4. with no saved copy yet, waits out a short outage (5, 10, 15, 25 s).
 * A copy that loaded fine is saved every time, so step 3 always has the newest.
 */
(function () {
  "use strict";
  const g = typeof globalThis !== "undefined" ? globalThis : window;
  if (g.__lazyResumeFetch) return;
  const CACHE = "lazyResumeCache";
  const OUTAGE_WAITS = g.__lazyResumeOutageWaits || [5000, 10000, 15000, 25000];
  const RE = /^https:\/\/backend\.lazyapply\.com\/lazyapplyV2\/resume\/([^/?#]+)/;
  // A server that accepts the request and never answers (18:07-18:25 on 21 Dec)
  // must not hold the job: 20 s, then the next step (the saved copy) is used.
  const FETCH_LIMIT = g.__lazyFetchLimit || 20000;
  const plainFetch = g.fetch.bind(g);
  const realFetch = (url, opts) => {
    if (!RE.test(String(url)) || typeof AbortController === "undefined") return plainFetch(url, opts);
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), FETCH_LIMIT);
    return plainFetch(url, Object.assign({}, opts, { signal: c.signal })).finally(() => clearTimeout(t));
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = (lvl, msg) => { try { if (g.__lazyDbg) g.__lazyDbg.log("net", lvl, msg); } catch (e) {} };

  function plainHeaders(h) {
    const out = {};
    if (!h) return out;
    if (typeof h.forEach === "function" && !Array.isArray(h)) h.forEach((v, k) => { out[k] = v; });
    else Object.keys(h).forEach((k) => { if (typeof h[k] === "string") out[k] = h[k]; });
    return out;
  }
  const good = (j) => !!(j && j.data && typeof j.data === "object" && (j.data.resumeId || j.data.mainFileDetails || j.data.resume_data));

  function cacheGet(id) {
    return new Promise((res) => {
      try { chrome.storage.local.get(CACHE, (r) => { void chrome.runtime.lastError; res(((r && r[CACHE]) || {})[id] || null); }); }
      catch (e) { res(null); }
    });
  }
  function cachePut(id, json) {
    try {
      chrome.storage.local.get(CACHE, (r) => {
        void chrome.runtime.lastError;
        const all = Object.assign({}, (r && r[CACHE]) || {});
        all[id] = { json, at: Date.now() };
        // Keep the 5 newest resumes only.
        const keep = Object.keys(all).sort((a, b) => all[b].at - all[a].at).slice(0, 5);
        const out = {};
        keep.forEach((k) => { out[k] = all[k]; });
        chrome.storage.local.set({ [CACHE]: out });
      });
    } catch (e) {}
  }
  function viaBackground(url, headers) {
    return new Promise((res) => {
      try {
        chrome.runtime.sendMessage({ type: "LAZY_RESUME_FETCH", url, headers }, (r) => {
          void chrome.runtime.lastError;
          res(r && r.ok && good(r.json) ? r.json : null);
        });
      } catch (e) { res(null); }
    });
  }
  const asResponse = (json) => new Response(JSON.stringify(json), { status: 200, headers: { "Content-Type": "application/json" } });

  /** fetch() look-alike for the resume address; other addresses go straight through. */
  async function resumeFetch(url, opts) {
    url = String(url);
    const m = RE.exec(url);
    if (!m) return realFetch(url, opts);
    const id = decodeURIComponent(m[1]);
    const headers = plainHeaders(opts && opts.headers);
    let last = null;
    for (const wait of [0, 1500, 4000]) {
      if (wait) await sleep(wait);
      try {
        const r = await realFetch(url, Object.assign({}, opts, { headers }));
        last = r.status;
        if (r.ok) {
          const json = await r.clone().json().catch(() => null);
          if (good(json)) { cachePut(id, json); return r; }
        } else if (r.status === 401 || r.status === 403 || r.status === 404) break; // retrying will not help
      } catch (e) { last = e && e.message; }
    }
    log("warn", "Resume: page could not load it (" + last + "), asking the background");
    const bg = await viaBackground(url, headers);
    if (bg) { cachePut(id, bg); return asResponse(bg); }
    const c = await cacheGet(id);
    if (c && good(c.json)) {
      log("warn", "Resume: server unreachable, using the copy saved " + new Date(c.at).toLocaleString());
      return asResponse(c.json);
    }
    // No saved copy yet (a fresh install, Max's 14 Dec run): the server was
    // down for ~45 s and the first 4 jobs failed ~9 s each. A short outage is
    // waited out (about a minute) instead of failing job after job.
    if (last !== 401 && last !== 403 && last !== 404) {
      for (const wait of OUTAGE_WAITS) {
        log("warn", "Resume: server not answering and no saved copy yet, trying again in " + Math.round(wait / 1000) + " s");
        await sleep(wait);
        try {
          const r = await realFetch(url, Object.assign({}, opts, { headers }));
          if (r.ok) {
            const json = await r.clone().json().catch(() => null);
            if (good(json)) { cachePut(id, json); log("info", "Resume: loaded after the server came back"); return r; }
          } else if (r.status === 401 || r.status === 403 || r.status === 404) break;
        } catch (e) {}
        const b2 = await viaBackground(url, headers);
        if (b2) { cachePut(id, b2); log("info", "Resume: loaded after the server came back"); return asResponse(b2); }
      }
    }
    log("error", "Resume: server unreachable and no saved copy of this resume");
    throw new TypeError("Failed to fetch");
  }

  /** axios.get look-alike (what the bundled scripts use): resolves {data, status}. */
  async function resumeGet(url, cfg) {
    const r = await resumeFetch(url, { headers: (cfg && cfg.headers) || {} });
    if (!r.ok) { const e = new Error("Request failed with status code " + r.status); e.response = { status: r.status }; throw e; }
    return { data: await r.json(), status: r.status, headers: {}, config: cfg || {} };
  }

  /**
   * Wraps an axios-style call (the AI answers request) so a dropped request
   * is tried again: 3 tries, on network errors and 5xx only.
   */
  // An answer still on its way is work, not a stuck page: workdayStuck.js reads
  // this (21 Dec run: 37 My Experience pages were left while it was awaited).
  const ai = (g.__lazyAi = g.__lazyAi || { open: 0, since: 0, last: 0 });
  const AI_LIMIT = g.__lazyAiLimit || (/myworkday(jobs|site)?\.com$/i.test((g.location && g.location.hostname) || "") ? 150000 : 100000);
  function limited(p, ms, what) {
    let t;
    return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => { const e = new Error(what + " took over " + Math.round(ms / 1000) + " s"); e.lazyTimeout = true; no(e); }, ms); })]).finally(() => clearTimeout(t));
  }
  // Workday's My Experience asked LazyApply's server 40-60 questions a page,
  // five in six of them read from the profile whatever it answered (jobs,
  // schools, dates: wdSections.fix), and the page stood still meanwhile: 3 s as
  // a rule, over 45 s once in twenty, up to 5 min (21 Dec 2026 run). Those are
  // not asked any more; the few left (language levels) are waited for 12 s,
  // then the page goes on, and an answer that comes later is kept for the next
  // time the page asks.
  const FROM_PROFILE = /^(job title|title|company|company name|employer|location|i currently work here|(work experience|education) .*(date|year|attended).*|from|to|role description|school or university|school|university|degree|field of study|major|overall result( \(gpa\))?|gpa|grade average|skip to main content|english|open positions|search for jobs|search results.*)\s*\**$/i;
  const isWorkday = () => /(^|\.)myworkday(jobs|site)\.com$/i.test((g.location && g.location.hostname) || "");
  function experiencePage(body) {
    if (!isWorkday() || !g.document || !g.__lazyWdSections || !body || !Array.isArray(body.questions) || body.questions.length < 8) return false;
    const rd = body.resumeData || {};
    if (!(rd.workExperience || []).length || !(rd.education || []).length) return false;
    const step = g.document.querySelector('[data-automation-id="progressBarActiveStep"]');
    return /my experience/i.test((g.__lazyWdSections.stepName ? g.__lazyWdSections.stepName(g.document) : step && step.textContent) || "");
  }
  // Answers of this page's questions, kept while the tab is on this job: the
  // same page is often read twice (sent back by an error, opened again).
  const memo = new Map();
  const memoKey = (b) => { try { return location.pathname + "|" + JSON.stringify([b.resumeId, b.questions.map((q) => [q.id, q.type, q.question, q.options])]); } catch (e) { return ""; } };
  const usable = (r) => !!(r && r.data && Array.isArray(r.data.answers) && r.data.answers.length);
  const EXPERIENCE_WAIT = g.__lazyExperienceWait || 12000;
  function retry(fn) {
    const send = waiting(fn);
    return async function (url, body) {
      if (!/saveQuestionsV2/.test(String(url)) || !body || !Array.isArray(body.questions)) return send.apply(this, arguments);
      const rest = Array.prototype.slice.call(arguments, 2);
      const mine = experiencePage(body);
      if (mine) {
        const left = body.questions.filter((q) => { const t = String((q && q.question) || "").trim(); return !(FROM_PROFILE.test(t) || t.length > 200); });
        log("info", "My Experience: " + (body.questions.length - left.length) + " of " + body.questions.length + " questions answered from your profile without asking the server");
        if (!left.length) return { data: { answers: [] }, status: 200 };
        body = Object.assign({}, body, { questions: left });
      }
      const key = memoKey(body);
      if (key && memo.has(key)) return memo.get(key);
      const p = send.apply(this, [url, body].concat(rest)).then((r) => { if (key && usable(r)) memo.set(key, r); return r; });
      if (!mine) return p;
      let t;
      const late = new Promise((r) => { t = setTimeout(() => { log("warn", "My Experience: no answer in " + Math.round(EXPERIENCE_WAIT / 1000) + " s; going on with your profile"); r({ data: { answers: [] }, status: 200 }); }, EXPERIENCE_WAIT); });
      return Promise.race([p.catch(() => ({ data: { answers: [] }, status: 200 })), late]).finally(() => clearTimeout(t));
    };
  }
  function waiting(fn) {
    const ask = asking(fn);
    return async function () {
      if (!ai.open++) ai.since = Date.now();
      try { return await ask.apply(this, arguments); }
      finally { ai.open = Math.max(0, ai.open - 1); ai.last = Date.now(); }
    };
  }
  // A request that hangs is asked again beside it (after 8 s, then 20 s); the
  // first answer counts. One slow answer in four was overtaken by a request
  // sent later (21 Dec 2026 run).
  const AGAIN = g.__lazyAskAgain || [8000, 20000];
  function hedged(fn, self, args) {
    return new Promise((yes, no) => {
      let open = 0, done = false;
      const timers = [];
      const end = (f, v) => { if (done) return; done = true; timers.forEach(clearTimeout); f(v); };
      const go = () => {
        if (done) return;
        open++;
        let p;
        try { p = Promise.resolve(fn.apply(self, args)); } catch (e) { p = Promise.reject(e); }
        p.then((r) => end(yes, r), (e) => { open--; if (!open) end(no, e); });
      };
      go();
      for (const ms of AGAIN) timers.push(setTimeout(() => { if (!done) { log("info", "AI answers: slow, asked again"); go(); } }, ms));
    });
  }
  function asking(fn) {
    return async function () {
      let err;
      for (const wait of [0, 2000, 5000]) {
        if (wait) await sleep(wait);
        try { return await limited(hedged(fn, this, arguments), AI_LIMIT, "AI answers"); }
        catch (e) {
          err = e;
          if (e && e.lazyTimeout) { log("warn", "AI answers: no answer in " + Math.round(AI_LIMIT / 1000) + " s"); throw e; }
          const st = e && e.response && e.response.status;
          if (st && st < 500) throw e;
        }
      }
      log("warn", "AI answers: server did not answer after 3 tries");
      throw err;
    };
  }

  g.__lazyRetry = retry;
  g.__lazyResumeFetch = resumeFetch;
  g.__lazyResumeGet = resumeGet;
})();
