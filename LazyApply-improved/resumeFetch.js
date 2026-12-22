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
  function retry(fn) {
    const ask = asking(fn);
    return async function () {
      if (!ai.open++) ai.since = Date.now();
      try { return await ask.apply(this, arguments); }
      finally { ai.open = Math.max(0, ai.open - 1); ai.last = Date.now(); }
    };
  }
  function asking(fn) {
    return async function () {
      let err;
      for (const wait of [0, 2000, 5000]) {
        if (wait) await sleep(wait);
        try { return await limited(fn.apply(this, arguments), AI_LIMIT, "AI answers"); }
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
