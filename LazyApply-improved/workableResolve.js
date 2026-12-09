/*
 * Workable job-board links (jobs.workable.com/view/<id>) -> the company's own
 * form on apply.workable.com.
 *
 * Applying through the job board fails for most jobs with Workable's own
 * "Something went wrong, please try again later" (Max's 8 Dec run: 0 of 77).
 * The same job on the company's own Workable page takes the application with
 * no account. The worker looks the job up on the board API, finds the company
 * account on apply.workable.com and matches the job on the exact title, then
 * the city. Anything less certain returns no url, and the job stays on the
 * board as before.
 *
 * Message: { type: "LAZY_WORKABLE_RESOLVE", id: "<board id>" }
 *   -> { url: "https://apply.workable.com/j/<shortcode>/apply" | "", why }
 */
(function () {
  "use strict";
  const cache = new Map();
  const norm = (x) =>
    String(x || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();

  function slugs(job) {
    const out = [];
    const add = (v) => {
      v = String(v || "").toLowerCase().replace(/^-+|-+$/g, "");
      if (v && /^[a-z0-9-]{2,60}$/.test(v) && !out.includes(v)) out.push(v);
    };
    const name = norm(job && job.company && job.company.title);
    add(name.replace(/ /g, "-"));
    add(name.replace(/ /g, ""));
    add(name.replace(/\b(ltd|limited|inc|llc|gmbh|plc|sa|bv|ag|group)\b/g, "").trim().replace(/ +/g, "-"));
    try { add(new URL(job.company.website).hostname.replace(/^www\./, "").split(".")[0]); } catch (e) {}
    try { const m = /\/jobs-at-([a-z0-9-]+)/i.exec((job.company && job.company.url) || ""); if (m) add(m[1]); } catch (e) {}
    return out.slice(0, 6);
  }

  // Workable answers 429 to quick lookups in a row: wait and ask again.
  async function getJson(u) {
    for (let i = 0; ; i++) {
      let r;
      const stop = typeof AbortController === "function" ? new AbortController() : null;
      const timer = stop ? setTimeout(() => stop.abort(), 10000) : 0;
      try { r = await fetch(u, { credentials: "omit", signal: stop ? stop.signal : undefined }); } finally { clearTimeout(timer); }
      if (r.status === 429 && i < 3) {
        const after = Number(r.headers.get("retry-after")) || 0;
        await new Promise((ok) => setTimeout(ok, Math.min(15000, Math.max(after * 1000, 2000 * (i + 1)))));
        continue;
      }
      if (!r.ok) throw new Error(r.status + " " + u);
      return r.json();
    }
  }

  async function resolve(id, fetchJson) {
    fetchJson = fetchJson || getJson;
    if (!/^[A-Za-z0-9]{8,40}$/.test(String(id || ""))) return { url: "", why: "bad id" };
    if (cache.has(id)) return cache.get(id);
    let job;
    try { job = await fetchJson("https://jobs.workable.com/api/v1/jobs/" + id); } catch (e) { return { url: "", why: "board lookup failed" }; }
    if (job && job.linkoutUrl && /^https:\/\//i.test(job.linkoutUrl)) {
      const r = { url: "", why: "the job is applied for on the company site" };
      cache.set(id, r);
      return r;
    }
    const title = norm(job && job.title);
    const city = norm(job && job.location && job.location.city);
    let res = { url: "", why: "company page not found" };
    // A lookup Workable throttled or that timed out is not an answer: the
    // result is then not kept, and the next job of that company asks again.
    let unsure = false;
    for (const slug of slugs(job)) {
      let acct;
      try { acct = await fetchJson("https://apply.workable.com/api/v1/widget/accounts/" + slug); } catch (e) { if (!/^404\b/.test(String((e && e.message) || ""))) unsure = true; continue; }
      if (norm(acct && acct.name) !== norm(job.company && job.company.title)) continue;
      const list = (acct && acct.jobs) || [];
      if (!list.length) { res = { url: "", why: "the job is only on Workable's job board" }; continue; }
      const same = list.filter((j) => norm(j.title) === title);
      const codes = [...new Set(same.map((j) => j.shortcode))];
      let pick = codes.length === 1 ? codes[0] : "";
      if (!pick && codes.length > 1 && city) {
        const byCity = [...new Set(same.filter((j) => norm(j.city) === city).map((j) => j.shortcode))];
        if (byCity.length === 1) pick = byCity[0];
      }
      if (pick && /^[A-Z0-9]{6,16}$/i.test(pick)) { res = { url: "https://apply.workable.com/j/" + pick + "/apply", why: "" }; break; }
      res = { url: "", why: codes.length ? "several matching jobs" : "job not on the company page" };
      break;
    }
    if (!unsure || res.url) cache.set(id, res);
    return res;
  }

  globalThis.__lazyWorkableResolve = resolve;
  try {
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (!msg || msg.type !== "LAZY_WORKABLE_RESOLVE") return;
      if (!sender || sender.id !== chrome.runtime.id || !sender.tab) return;
      resolve(String(msg.id || "")).then(
        (r) => { try { sendResponse(r); } catch (e) {} },
        (e) => { try { sendResponse({ url: "", why: String((e && e.message) || e) }); } catch (x) {} }
      );
      return true;
    });
  } catch (e) {}
})();
