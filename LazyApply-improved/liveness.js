/*
 * Is a posting still open? Asked with one plain request before a tab opens it.
 *
 * Adapted from AIHawk's liveness.py (github.com/feder-cr/Jobs_Applier_AI_Agent,
 * MIT licence, (c) 2026 feder-cr). AIHawk measured about one listed posting in
 * six as already closed; each of those cost a tab 30-90 s to open, read
 * "no longer available" and move on. A plain request tells the same in under a
 * second, on the sites below, each by the sign the site itself gives:
 *  - Lever: the posting answers 404.
 *  - Ashby: 404 with the board's own page (title "Jobs"); another 404 is unclear.
 *  - Greenhouse: redirect to the board with "error=true"; else the board's
 *    public API answers 404 for the job (also for embed/job_app?for=&token=).
 *  - Workable: redirect to apply.workable.com/oops.
 *  - Workday: the JSON the page reads (/wday/cxs/...) answers 403 with error S22.
 * Only a clear "closed" counts. Any other answer, an error, a timeout or a site
 * with no sure sign is "unclear", and the job is applied to as before.
 *
 * Runs in the background (importScripts). The run's list is checked ahead of
 * the tabs, a few at a time; parallelApply.js skips a job found closed.
 */
(function (g) {
  "use strict";
  if (g.LazyLive) return;

  const OPEN = "open", CLOSED = "closed", UNCLEAR = "unclear";
  const TIMEOUT = 8000;
  const LOOKED_AT = 20000;
  const AT_ONCE = 4;
  const verdicts = new Map(); // url -> verdict
  const pending = new Map(); // url -> Promise

  const GH_BOARDS = new Set(["boards.greenhouse.io", "job-boards.greenhouse.io", "boards.eu.greenhouse.io", "job-boards.eu.greenhouse.io"]);
  const WD_PATH = /^\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/]+)\/job\/(.+)$/;
  const WD_APPLY = /\/(?:apply|applyManually|autofillWithResume|useMyLastApplication)\/?$/;

  const titleOf = (t) => ((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(t || "") || [])[1] || "").trim();

  function workdayApi(u) {
    const host = u.hostname.toLowerCase();
    if (!host.endsWith(".myworkdayjobs.com")) return "";
    const m = WD_PATH.exec(u.pathname.replace(WD_APPLY, ""));
    return m ? "https://" + host + "/wday/cxs/" + host.split(".")[0] + "/" + m[1] + "/job/" + m[2] : "";
  }
  function greenhouseApi(u) {
    const host = u.hostname.toLowerCase();
    if (!GH_BOARDS.has(host)) return "";
    let m = /^\/([^/]+)\/jobs\/(\d+)/.exec(u.pathname);
    if (m) return "https://boards-api.greenhouse.io/v1/boards/" + m[1] + "/jobs/" + m[2];
    const board = u.searchParams.get("for"), id = u.searchParams.get("token");
    if (/\/embed\/job_app/.test(u.pathname) && board && /^\d+$/.test(id || "")) return "https://boards-api.greenhouse.io/v1/boards/" + board + "/jobs/" + id;
    return "";
  }

  /** The one request for a posting: [check, address], or null for a site with no sure sign. */
  function plan(url) {
    let u;
    try { u = new URL(url); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    const h = u.hostname.toLowerCase();
    if (h.endsWith(".myworkdayjobs.com")) { const a = workdayApi(u); return a ? ["workday", a] : null; }
    if (h === "jobs.lever.co" || h === "jobs.eu.lever.co") return ["lever", url.replace(/\/apply\/?(\?.*)?$/, "")];
    if (h === "jobs.ashbyhq.com") return ["ashby", url.replace(/\/application\/?(\?.*)?$/, "")];
    if (GH_BOARDS.has(h)) return ["greenhouse", url];
    if (h === "apply.workable.com") return ["workable", url];
    return null;
  }

  /** What one answer says: "closed" only for a clear sign of it. */
  function classify(check, status, finalUrl, text) {
    const fin = String(finalUrl || "").split("#")[0];
    let path = "", host = "";
    try { const f = new URL(fin); path = f.pathname.replace(/\/+$/, ""); host = f.hostname; } catch (e) {}
    switch (check) {
      case "lever": return status === 404 ? CLOSED : status === 200 ? OPEN : UNCLEAR;
      case "ashby": return status === 404 ? (titleOf(text) === "Jobs" ? CLOSED : UNCLEAR) : status === 200 ? OPEN : UNCLEAR;
      case "greenhouse":
        if (fin.includes("error=true")) return CLOSED;
        return status === 200 && !String(text).includes("page_title") ? OPEN : UNCLEAR;
      case "greenhouse_api": return status === 404 ? CLOSED : status === 200 ? OPEN : UNCLEAR;
      case "workable": return host === "apply.workable.com" && path === "/oops" ? CLOSED : status === 200 ? OPEN : UNCLEAR;
      case "workday": {
        if (status === 200 && String(text).includes("jobPostingInfo")) return OPEN;
        let code = "";
        try { code = String((JSON.parse(text) || {}).errorCode || ""); } catch (e) {}
        return status === 403 && code === "S22" ? CLOSED : UNCLEAR;
      }
    }
    return UNCLEAR;
  }

  async function ask(check, target) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TIMEOUT);
    try {
      const r = await fetch(target, {
        redirect: "follow",
        credentials: "omit",
        signal: ctl.signal,
        headers: { Accept: check === "workday" ? "application/json" : "text/html,application/json;q=0.9,*/*;q=0.5" },
      });
      const text = (await r.text()).slice(0, LOOKED_AT);
      return classify(check, r.status, r.url, text);
    } finally { clearTimeout(t); }
  }

  /** "open", "closed" or "unclear". Never throws, never takes longer than about 16 s. */
  function check(url) {
    if (verdicts.has(url)) return Promise.resolve(verdicts.get(url));
    if (pending.has(url)) return pending.get(url);
    const p = (async () => {
      let v = UNCLEAR;
      try {
        const made = plan(url);
        if (made) {
          v = await ask(made[0], made[1]);
          if (made[0] === "greenhouse" && v === UNCLEAR) {
            const api = greenhouseApi(new URL(url));
            if (api) v = await ask("greenhouse_api", api);
          }
        }
      } catch (e) { v = UNCLEAR; }
      verdicts.set(url, v);
      pending.delete(url);
      return v;
    })();
    pending.set(url, p);
    return p;
  }

  const isClosed = (url) => verdicts.get(url) === CLOSED;

  // The run's list, in its own order, a few at a time, ahead of the tabs.
  let queue = [], running = 0, generation = 0;
  function precheck(urls) {
    generation++;
    queue = Array.from(new Set((urls || []).filter((u) => u && plan(u) && !verdicts.has(u))));
    const mine = generation;
    const next = () => {
      if (mine !== generation) return;
      while (running < AT_ONCE && queue.length) {
        const u = queue.shift();
        running++;
        check(u).then((v) => {
          running--;
          if (v === CLOSED) try { self.LazyDebug && self.LazyDebug.log("job", "info", "Posting already closed, will be skipped without opening: " + u.slice(0, 160)); } catch (e) {}
          next();
        });
      }
    };
    next();
    return queue.length;
  }
  function stop() { generation++; queue = []; }

  g.LazyLive = { check, isClosed, precheck, stop, plan, classify, OPEN, CLOSED, UNCLEAR };
})(typeof self !== "undefined" ? self : globalThis);
