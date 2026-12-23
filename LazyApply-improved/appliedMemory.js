/*
 * Jobs already applied to, and companies whose application limit is reached.
 *
 * The search offered jobs that were already applied to (22 Dec 2026: 14 of the
 * 134 "failed" jobs were Workday pages saying "You applied for this job on ...")
 * and more jobs at companies that had just refused ("we only allow a maximum of
 * 2 applications every 90 days"). Both are remembered here, in this browser
 * only (chrome.storage.local), and searchBoost.js leaves them out.
 *
 *   lazyAppliedJobs  {jobKey: [time, "applied" | "already"]}
 *   lazyCompanyHold  {companyKey: {till, why}}
 *
 * Loaded by background.js after searchBoost.js, and by the tests.
 */
(function (g) {
  "use strict";
  if (g.LazyApplied) return;
  const JOBS = "lazyAppliedJobs", HOLD = "lazyCompanyHold", SEEDED = "lazyAppliedSeeded";
  const MAX = 30000, DAY = 86400000;
  const HOLD_MAX_DAYS = 30; // tried again after this at the latest: older applications may no longer count
  const store = () => (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) || null;

  // One key per job, whichever of its links is used. Greenhouse numbers are
  // unique across companies, so gh_jid links match the board's own link.
  function key(url) {
    const S = g.LazyApplySearchBoost;
    const k = S && S.jobKey ? S.jobKey(url) : String(url || "").split("#")[0].toLowerCase();
    const m = /^gh:.*:(\d+)$/.exec(k);
    return m ? "gh:" + m[1] : k;
  }
  const words = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
  function company(name, url) {
    const S = g.LazyApplySearchBoost;
    const b = S && S.boardFromUrl && url ? S.boardFromUrl(url) : null;
    if (b) return b.kind + ":" + String(b.token).split("/")[0].toLowerCase();
    return words(name).replace(/[^a-z0-9]+/g, "");
  }

  // "maximum of 2 applications every 90 days", "may not apply more than 2
  // times in any 60 day span", "maximum de 2 candidatures tous les 90 jours":
  // the number of days, or 0. Only a refusal counts, not a page that merely
  // states its limits.
  function limitDays(reason) {
    const t = words(reason);
    if (!/(did not go through|couldn.?t submit|could not submit|only allow|n.autorisons)/.test(t)) return 0;
    if (!/(application|candidature|apply|candidate|bewerbung)/.test(t)) return 0;
    const m = /(?:max(?:imum|imal)?|more than|only allow|limit|not apply)[^.!]{0,90}?(\d{1,3})\s*[- ]?(day|jour|tage|week|semaine|month|mois|monat)/.exec(t);
    if (!m) return 0;
    const n = Number(m[1]);
    return n * (/^(week|semaine)/.test(m[2]) ? 7 : /^(month|mois|monat)/.test(m[2]) ? 30 : 1);
  }

  let line = Promise.resolve();
  const serial = (fn) => (line = line.then(fn, fn).catch(() => {}));

  function add(url, how) {
    if (!url) return Promise.resolve();
    return serial(async () => {
      const s = store();
      if (!s) return;
      const all = (await s.get(JOBS))[JOBS] || {};
      const k = key(url);
      if (all[k] && how !== "applied") return;
      all[k] = [Date.now(), how || "applied"];
      const ks = Object.keys(all);
      if (ks.length > MAX) for (const x of ks.sort((a, b) => all[a][0] - all[b][0]).slice(0, ks.length - MAX)) delete all[x];
      await s.set({ [JOBS]: all });
    });
  }

  /** The company's limit named in a refusal: remembered. Resolves to its key, or "". */
  function hold(url, name, reason) {
    const days = limitDays(reason);
    const c = days ? company(name, url) : "";
    if (!c) return Promise.resolve("");
    return serial(async () => {
      const s = store();
      if (!s) return;
      const all = (await s.get(HOLD))[HOLD] || {};
      for (const k of Object.keys(all)) if (!(all[k].till > Date.now())) delete all[k];
      all[c] = { till: Date.now() + Math.min(days, HOLD_MAX_DAYS) * DAY, why: String(name || c).slice(0, 60) + " limits how often you can apply (counted over " + days + " days)" };
      await s.set({ [HOLD]: all });
    }).then(() => c);
  }

  // The last run's report also counts: jobs applied to before this was added.
  async function read() {
    const s = store();
    if (!s) return { jobs: new Set(), holds: {} };
    const r = await s.get([JOBS, HOLD, SEEDED, "lazyLastRun"]);
    if (!r[SEEDED]) {
      const rows = ((r.lazyLastRun && r.lazyLastRun.rows) || []).filter((x) => x && x.outcome === "applied" && x.url);
      await serial(async () => {
        const all = (await s.get(JOBS))[JOBS] || {};
        for (const x of rows) if (!all[key(x.url)]) all[key(x.url)] = [r.lazyLastRun.at || Date.now(), "applied"];
        await s.set({ [JOBS]: all, [SEEDED]: true });
        r[JOBS] = all;
      });
    }
    const holds = {};
    for (const [k, v] of Object.entries(r[HOLD] || {})) if (v && v.till > Date.now()) holds[k] = v;
    return { jobs: new Set(Object.keys(r[JOBS] || {})), holds };
  }

  /** Why this job is left out ("applied" / "limit"), or "". m = read(). */
  function leftOut(m, url, name) {
    if (!m) return "";
    if (m.jobs.has(key(url))) return "applied";
    for (const _ in m.holds) return m.holds[company(name, url)] ? "limit" : "";
    return "";
  }

  g.LazyApplied = { add, hold, read, leftOut, key, company, limitDays };
  if (typeof module !== "undefined" && module.exports) module.exports = g.LazyApplied;
})(typeof self !== "undefined" ? self : globalThis);
