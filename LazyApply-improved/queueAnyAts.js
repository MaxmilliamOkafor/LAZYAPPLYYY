/*
 * Job Queue for every job site LazyApply applies on (runs in the dashboard's
 * own JavaScript world, before the dashboard loads).
 *
 * LazyApply's server only queues Greenhouse, Lever, Ashby and Rippling links
 * and refuses the rest, although the extension applies on Workday, iCIMS,
 * Workable, Wellfound and VivaHR too. Links from those sites are kept here, in
 * this browser, and shown with the server's own queue: in "Your Queued Jobs",
 * in the counts and in Start Applying. Removing one, or LazyApply marking it
 * applied or failed after a run, updates this list the same way the server's
 * queue is updated. Greenhouse, Lever, Ashby and Rippling links still go to
 * LazyApply's server unchanged.
 */
(function () {
  "use strict";
  if (window.__lazyQueueAnyAts) return;
  window.__lazyQueueAnyAts = true;

  const STORE = "lazyapply_extra_queue_v1";
  const QUEUE_RE = /\/lazyapplyv2\/queued-jobs(?:\/([^/?#]+))?(?:\/([^/?#]+))?\/?(?:\?|#|$)/i;
  // Sites the extension applies on that LazyApply's server does not queue.
  const SITES = [
    { platform: "workday", name: "Workday", re: /(^|\.)myworkdayjobs\.com$/i },
    { platform: "icims", name: "iCIMS", re: /(^|\.)icims\.com$/i },
    { platform: "workable", name: "Workable", re: /(^|\.)workable\.com$/i },
    { platform: "wellfound", name: "Wellfound", re: /(^|\.)wellfound\.com$/i },
    { platform: "vivahr", name: "VivaHR", re: /(^|\.)vivahr\.com$/i },
  ];
  const SERVER_SITES = "Greenhouse, Lever, Ashby, Rippling";
  const ALL_SITES = SERVER_SITES + ", " + SITES.map((s) => s.name).join(", ");
  const dbg = (lvl, msg, data) => {
    try { window.postMessage({ __lazyDbg: 1, cat: "queue", lvl, msg, data }, location.origin); } catch (e) {}
  };

  function siteOf(url) {
    let u;
    try { u = new URL(String(url || "").trim()); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    return SITES.find((s) => s.re.test(u.hostname)) || null;
  }

  // One key per job, whichever form of its link was pasted.
  function keyOf(url) {
    const s = String(url || "").trim();
    let m = /\/\/([^./]+)\.wd\d+\.myworkdayjobs\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/?#]+)\/job\/.*?_([A-Za-z0-9-]+?)(?:-\d)?(?:\/apply.*)?(?:[/?#]|$)/i.exec(s);
    if (m) return "wd:" + m[1].toLowerCase() + ":" + m[3].toLowerCase();
    m = /jobs\.workable\.com\/view\/([A-Za-z0-9]+)/i.exec(s) || /apply\.workable\.com\/[^/]+\/j\/([A-Za-z0-9]+)/i.exec(s);
    if (m) return "wk:" + m[1].toLowerCase();
    m = /icims\.com\/jobs\/(\d+)/i.exec(s);
    if (m) {
      const h = /\/\/([^/]+)/.exec(s);
      return "ic:" + (h ? h[1].toLowerCase() : "") + ":" + m[1];
    }
    return s.split("#")[0].split("?")[0].replace(/\/(apply|application|login)(\/.*)?$/i, "").replace(/\/$/, "").toLowerCase();
  }

  function words(slug) {
    return String(slug || "").replace(/[-_+]+/g, " ").replace(/\s+/g, " ").trim();
  }
  function titleCase(s) {
    return String(s || "").replace(/\b([a-z])/g, (c) => c.toUpperCase());
  }
  // Company and title read from the link, when the dashboard was given none.
  function guess(url, site) {
    let u;
    try { u = new URL(url); } catch (e) { return {}; }
    const parts = u.pathname.split("/").filter(Boolean);
    const sub = u.hostname.split(".")[0];
    if (site.platform === "workday") {
      const after = parts.slice(parts.indexOf("job") + 1).filter((p) => !/^(apply|applyManually|autofillWithResume|useMyLastApplication)$/i.test(p));
      const raw = decodeURIComponent(after.find((p) => /_[A-Za-z0-9-]+$/.test(p)) || after[after.length - 1] || "");
      const m = /^(.*?)_([A-Za-z0-9-]+)$/.exec(raw);
      return { company: titleCase(words(sub)), title: words(m ? m[1] : raw), reqId: m ? m[2] : "" };
    }
    if (site.platform === "icims") {
      const i = parts.indexOf("jobs");
      const slug = i >= 0 && parts[i + 2] && parts[i + 2] !== "job" ? parts[i + 2] : "";
      return { company: titleCase(words(sub.replace(/^(careers|jobs|uscareers|external)-?/i, ""))) || "", title: words(decodeURIComponent(slug)), reqId: i >= 0 ? parts[i + 1] || "" : "" };
    }
    if (site.platform === "workable") {
      return { company: u.hostname.startsWith("apply.") ? titleCase(words(parts[0])) : "", title: "", reqId: parts[parts.length - 1] || "" };
    }
    if (site.platform === "wellfound") {
      const slug = parts[parts.length - 1] || "";
      const m = /^(\d+)-(.*)$/.exec(slug);
      return { company: "", title: titleCase(words(m ? m[2] : slug)), reqId: m ? m[1] : "" };
    }
    return { company: titleCase(words(sub)), title: titleCase(words(parts[parts.length - 1])), reqId: parts[parts.length - 1] || "" };
  }

  function load() {
    try {
      const v = JSON.parse(localStorage.getItem(STORE) || "[]");
      return Array.isArray(v) ? v : [];
    } catch (e) {
      return [];
    }
  }
  function save(list) {
    try { localStorage.setItem(STORE, JSON.stringify(list)); } catch (e) {}
  }
  const pending = () => load().filter((j) => j.status === "pending");

  function addJob(body) {
    const url = String((body && body.jobUrl) || "").trim();
    const site = siteOf(url);
    if (!site) return null;
    const list = load();
    const key = keyOf(url);
    const had = list.find((j) => j.key === key);
    if (had && had.status === "pending") return { status: 409, data: { success: false, message: "This job is already in your queue" } };
    const g = guess(url, site);
    const id = "lazyext-" + key.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
    const job = {
      _id: id,
      jobUrl: url,
      jobTitle: String((body && body.jobTitle) || "").trim() || g.title || "",
      companyName: g.company || "",
      platform: site.platform,
      canonicalJobId: site.platform + "-" + String(g.reqId || key).replace(/[^A-Za-z0-9]+/g, ""),
      status: "pending",
      createdAt: new Date().toISOString(),
      key,
      local: true,
    };
    if (had) Object.assign(had, job);
    else list.unshift(job);
    save(list);
    dbg("info", "Queued on this browser (LazyApply's server does not queue " + site.name + " links): " + url);
    return { status: 201, data: { success: true, message: "Job added to queue successfully!", job } };
  }

  function removeJob(id) {
    const list = load();
    const left = list.filter((j) => j._id !== id);
    if (left.length === list.length) return null;
    save(left);
    return { status: 200, data: { success: true, message: "Job removed from queue" } };
  }

  function markDone(body) {
    const ups = (body && Array.isArray(body.updates) && body.updates) || [];
    if (!ups.length) return;
    const list = load();
    let n = 0;
    for (const u of ups) {
      if (!u || !u.jobUrl || !/^(applied|failed)$/.test(String(u.status))) continue;
      const k = keyOf(u.jobUrl);
      for (const j of list) if (j.status === "pending" && j.key === k) { j.status = u.status; j.doneAt = new Date().toISOString(); n++; }
    }
    if (n) { save(list); dbg("info", n + " queued job(s) from other job sites marked done after the run"); }
  }

  // What the server answered, with this browser's jobs added.
  function mergeList(text, url) {
    let data;
    try { data = JSON.parse(text); } catch (e) { return text; }
    if (!data || !Array.isArray(data.jobs)) return text;
    let q;
    try { q = new URL(url, location.href).searchParams; } catch (e) { q = new URLSearchParams(); }
    const status = q.get("status") || "pending";
    const page = parseInt(q.get("page") || "1", 10) || 1;
    if (page !== 1) return text;
    const mine = load().filter((j) => j.status === status);
    if (!mine.length) return text;
    const seen = new Set(data.jobs.map((j) => keyOf(j && j.jobUrl)));
    const add = mine.filter((j) => !seen.has(j.key)).map((j) => { const { key, local, ...rest } = j; return rest; });
    data.jobs = add.concat(data.jobs);
    if (data.pagination && typeof data.pagination.total === "number") data.pagination.total += add.length;
    return JSON.stringify(data);
  }
  function mergeCount(text, url) {
    let data;
    try { data = JSON.parse(text); } catch (e) { return text; }
    if (!data || typeof data !== "object") return text;
    let status = "pending";
    try { status = new URL(url, location.href).searchParams.get("status") || "pending"; } catch (e) {}
    const n = load().filter((j) => j.status === status).length;
    if (!n) return text;
    data.count = (Number(data.count) || 0) + n;
    return JSON.stringify(data);
  }

  // Sorts a dashboard request: answered here, sent with its answer adjusted,
  // or passed through untouched.
  function route(method, url, body) {
    const m = QUEUE_RE.exec(String(url || ""));
    if (!m) return null;
    const a = (m[1] || "").toLowerCase();
    const b = m[2] || "";
    if (method === "POST" && !a) {
      let json = null;
      try { json = typeof body === "string" ? JSON.parse(body) : body; } catch (e) {}
      const r = addJob(json);
      return r ? { local: r } : null;
    }
    if (method === "DELETE" && a && !b && /^lazyext-/.test(m[1])) {
      const r = removeJob(decodeURIComponent(m[1]));
      return { local: r || { status: 404, data: { success: false, message: "Job not found in queue" } } };
    }
    if (method === "PUT" && a === "bulk-update") {
      try { markDone(typeof body === "string" ? JSON.parse(body) : body); } catch (e) {}
      return null;
    }
    if (method === "GET" && !a) return { edit: mergeList };
    if (method === "GET" && a === "count") return { edit: mergeCount };
    return null;
  }

  // ---------------------------------------------------------------- XHR --
  const XHR = XMLHttpRequest.prototype;
  const getter = (name) => {
    const d = Object.getOwnPropertyDescriptor(XHR, name);
    return d && d.get ? (x) => d.get.call(x) : (x) => x[name];
  };
  const realText = getter("responseText");
  const realResponse = getter("response");
  const origOpen = XHR.open;
  const origSend = XHR.send;
  XHR.open = function (method, url) {
    try { this.__lazyQ = { method: String(method).toUpperCase(), url: String(url) }; } catch (e) { this.__lazyQ = null; }
    return origOpen.apply(this, arguments);
  };

  function define(xhr, name, get) {
    try { Object.defineProperty(xhr, name, { configurable: true, get }); } catch (e) {}
  }

  function answerLocally(xhr, r) {
    const text = JSON.stringify(r.data);
    define(xhr, "readyState", () => 4);
    define(xhr, "status", () => r.status);
    define(xhr, "statusText", () => (r.status < 300 ? "OK" : r.status === 404 ? "Not Found" : "Conflict"));
    define(xhr, "responseText", () => text);
    define(xhr, "response", () => (xhr.responseType === "json" ? JSON.parse(text) : text));
    define(xhr, "responseURL", () => xhr.__lazyQ.url);
    try { xhr.getAllResponseHeaders = () => "content-type: application/json; charset=utf-8\r\n"; } catch (e) {}
    try { xhr.getResponseHeader = (h) => (String(h).toLowerCase() === "content-type" ? "application/json; charset=utf-8" : null); } catch (e) {}
    setTimeout(() => {
      for (const t of ["readystatechange", "load", "loadend"]) {
        try { xhr.dispatchEvent(new Event(t)); } catch (e) {}
      }
    }, 0);
  }

  XHR.send = function (body) {
    const info = this.__lazyQ;
    let r = null;
    try { r = info && route(info.method, info.url, body); } catch (e) { r = null; }
    if (r && r.local) {
      answerLocally(this, r.local);
      return;
    }
    if (r && r.edit) {
      const xhr = this;
      let cache = null;
      const edited = () => {
        const raw = realText(xhr);
        if (getter("readyState")(xhr) !== 4 || getter("status")(xhr) < 200 || getter("status")(xhr) >= 300) return raw;
        if (!cache || cache.raw !== raw) {
          let out = raw;
          try { out = r.edit(raw, info.url); } catch (e) {}
          cache = { raw, out };
        }
        return cache.out;
      };
      define(xhr, "responseText", () => (xhr.responseType && xhr.responseType !== "text" ? realText(xhr) : edited()));
      define(xhr, "response", () => {
        if (xhr.responseType === "json") {
          const t = getter("readyState")(xhr) === 4 ? edited() : null;
          try { return t == null ? realResponse(xhr) : JSON.parse(t); } catch (e) { return realResponse(xhr); }
        }
        if (!xhr.responseType || xhr.responseType === "text") return edited();
        return realResponse(xhr);
      });
    }
    return origSend.apply(this, arguments);
  };

  // -------------------------------------------------------------- fetch --
  const origFetch = window.fetch;
  if (typeof origFetch === "function") {
    window.fetch = async function (input, init) {
      const url = typeof input === "string" ? input : input && input.url;
      const method = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
      let r = null;
      try { r = route(method, url, init && init.body); } catch (e) { r = null; }
      if (r && r.local) {
        return new Response(JSON.stringify(r.local.data), { status: r.local.status, headers: { "Content-Type": "application/json" } });
      }
      const res = await origFetch.apply(this, arguments);
      if (!r || !r.edit || !res.ok) return res;
      try {
        const raw = await res.clone().text();
        const out = r.edit(raw, String(url));
        if (out === raw) return res;
        return new Response(out, { status: res.status, statusText: res.statusText, headers: res.headers });
      } catch (e) {
        return res;
      }
    };
  }

  // ------------------------------------------------------------- wording --
  // The Job Queue page names the sites its box takes.
  const OLD_LINES = [
    [/Add job URLs from Greenhouse, Lever, Ashby,? and Rippling/g, "Add job URLs from " + ALL_SITES.replace(/, ([^,]+)$/, " and $1")],
    [/Paste a job URL from Greenhouse, Lever, Ashby,? or Rippling/g, "Paste a job URL from " + ALL_SITES.replace(/, ([^,]+)$/, " or $1")],
  ];
  function reword(root) {
    try {
      const w = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        const v = n.nodeValue;
        if (!v || v.indexOf("Rippling") < 0) continue;
        let out = v;
        for (const [re, to] of OLD_LINES) out = out.replace(re, to);
        if (out !== v) n.nodeValue = out;
      }
    } catch (e) {}
  }
  function watchWords() {
    if (!document.body) return void setTimeout(watchWords, 50);
    reword(document.body);
    let queued = false;
    new MutationObserver(() => {
      if (queued) return;
      queued = true;
      setTimeout(() => { queued = false; reword(document.body); }, 100);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  watchWords();

  // For tests and the run log.
  window.__lazyQueueAnyAtsApi = { siteOf, keyOf, guess, load, route };
})();
