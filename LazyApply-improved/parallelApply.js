/*
 * Parallel applying: up to 3 tabs work through one job list at the same time.
 *
 * - Each worker is ONE tab in its own small window (side by side where the
 *   dashboard window was). The tab is reused from job to job; tabs a job
 *   opens (sign-in pop-ups, "Apply" buttons) are closed before the next job.
 *   Its own window keeps the tab visible, so Chrome does not slow it down
 *   the way it slows hidden background tabs.
 * - Each worker sees its own copy of the application script's progress
 *   (workerShim.js), so tabs never take or overwrite each other's job.
 * - Jobs are handed out one at a time from the shared list; two workers are
 *   never on the same company's site at once (sites rate-limit that).
 * - Pause / Quit in any tab applies to all of them. When the list is done the
 *   dashboard gets the same results message as a normal run.
 *
 * Only for long lists (MIN_JOBS = 400 jobs or more); shorter lists keep the
 * original single-tab run, untouched.
 *
 * Workday lane: a list of 400+ jobs (any length when "lazyWorkdayLane" is
 * true) that mixes Workday jobs with other sites (Greenhouse,
 * Lever, Ashby, Workable, iCIMS ...) is run in 2 tabs or more, one
 * for the Workday jobs only and one for all the others, so the slow Workday
 * applications (sign-in, 5-7 pages each) no longer hold the quick ones up.
 * A tab that runs out of its own jobs helps with the other's. Setting:
 * "lazyWorkdayLane" in chrome.storage.local (false = off); a "lazyParallelTabs"
 * setting of 1 also keeps the single tab.
 * Settings: "lazyParallelTabs" in chrome.storage.local = 1, 2 or 3
 * (default 1 since 0.9.84). 1 = always the original single-tab run, in view.
 *
 * Applications still go through the normal flow: the same application script,
 * the same LazyApply records and allowance; only the number of tabs changes.
 */
(function () {
  "use strict";
  const RUN_KEY = "lazyParallelRun";
  const SETTING_KEY = "lazyParallelTabs";
  const DEFAULT_TABS = 1; // one visible tab: covered windows are slowed by the browser and hide the work
  const MAX_TABS = 3;
  const MIN_JOBS = 400; // shorter lists keep the normal single tab
  const WATCH_ALARM = "lazyapply-parallel-watch";
  const HARD_TIMEOUT_MS = 15 * 60 * 1000; // a job still open after this is moved on from
  const QUIET_MS = 5 * 60 * 1000; // a tab where nothing at all happened for this long is moved on from
  // Last sign of life of each worker tab: its page loading or changing, or its
  // application script writing its progress.
  const lastSeen = new Map();
  const touch = (tabId) => lastSeen.set(Number(tabId), Date.now());
  try {
    chrome.runtime.onMessage.addListener((m, sender) => {
      if (m && m.type === "LAZY_ALIVE" && sender && sender.tab && sender.tab.id != null) touch(sender.tab.id);
    });
  } catch (e) {}
  const PENDING = new Set(["pending", undefined, null, ""]);
  const OPEN_MS = 90 * 1000; // a job page that has not opened at all by then: the tab is dead
  const say = (lvl, msg) => { try { if (self.LazyDebug) self.LazyDebug.log("job", lvl, msg); } catch (e) {} };

  // ------------------------------------------------------- server check --
  // LazyApply's own server gives the resume and the AI answers. While it was
  // down (21 Dec, 18:07-18:29) the run went on and lost 27 jobs. Now a job is
  // handed out only when the server answers; any answer below 500 counts.
  const PROBE_URL = "https://backend.lazyapply.com/workday-content/ids";
  const DOWN_MAX = 45 * 60 * 1000; // after this a job is tried anyway
  const health = { at: 0, up: true };
  async function probeOnce() {
    let t;
    try {
      const c = new AbortController();
      t = setTimeout(() => c.abort(), 8000);
      const r = await fetch(PROBE_URL, { cache: "no-store", credentials: "omit", signal: c.signal });
      return r.status < 500;
    } catch (e) {
      return false;
    } finally { clearTimeout(t); }
  }
  async function serverUp() {
    if (typeof fetch !== "function" || typeof AbortController !== "function") return true;
    if (Date.now() - health.at < 30000) return health.up;
    const was = health.up;
    let up = await probeOnce();
    if (!up && was) { await new Promise((res) => setTimeout(res, 2000)); up = await probeOnce(); } // one lost request is not an outage
    health.up = up;
    health.at = Date.now();
    if (run) {
      if (!up && !run.downSince) { run.downSince = Date.now(); say("warn", "LazyApply's server is not answering: no new job is opened until it does"); }
      if (up && run.downSince) { say("info", "LazyApply's server answers again after " + Math.round((Date.now() - run.downSince) / 60000) + " min; the run goes on"); run.downSince = 0; }
    }
    return up;
  }

  const store = chrome.storage.local;
  const g = globalThis;
  let run = null; // the active run (mirrored in storage under RUN_KEY)
  let lock = Promise.resolve();
  // Runs fn after every earlier call has finished (one change at a time).
  // A step that never ends (a browser call that hangs on a stuck tab) is let
  // go after STEP_MAX_MS, so it cannot freeze every tab and the watchdog.
  const STEP_MAX_MS = 90 * 1000;
  const serial = (fn) => {
    const p = lock.then(fn, fn);
    let t;
    const capped = Promise.race([p, new Promise((res) => { t = setTimeout(() => { try { if (self.LazyDebug) self.LazyDebug.log("job", "warn", "Parallel tabs: a step took over 90 s; the other tabs carry on"); } catch (e) {} res(); }, STEP_MAX_MS); })]);
    lock = capped.catch(() => {}).finally(() => clearTimeout(t));
    return p;
  };
  const save = () => (run ? store.set({ [RUN_KEY]: run }) : store.remove(RUN_KEY));
  const wkey = (k, tabId) => `${k}@w${tabId}`;

  let loaded = false; // has the saved run (if any) been read back yet?
  const ready = (async () => {
    try {
      const r = await store.get(RUN_KEY);
      if (r && r[RUN_KEY] && r[RUN_KEY].active) run = r[RUN_KEY];
    } catch (e) {}
    loaded = true;
  })();

  // A readable site name for the waiting message ("Workable", "Greenhouse (stripe)").
  function siteName(url) {
    try {
      const u = new URL(url);
      const h = u.hostname.toLowerCase().replace(/^www\./, "");
      const seg = u.pathname.split("/").filter(Boolean);
      if (/workable\.com$/.test(h)) return "Workable";
      if (/smartrecruiters\.com$/.test(h)) return "SmartRecruiters";
      if (/greenhouse\.io$/.test(h)) return "Greenhouse (" + (seg[0] === "embed" ? u.searchParams.get("for") || "" : seg[0] || "") + ")";
      if (/lever\.co$/.test(h)) return "Lever (" + (seg[0] || "") + ")";
      if (/ashbyhq\.com$/.test(h)) return "Ashby (" + (seg[0] || "") + ")";
      if (/myworkdayjobs\.com$/.test(h)) return "Workday (" + h.split(".")[0] + ")";
      return h;
    } catch (e) {
      return "the same site";
    }
  }

  function siteKey(url) {
    try {
      const u = new URL(url);
      const h = u.hostname.toLowerCase();
      const seg = u.pathname.split("/").filter(Boolean);
      if (/greenhouse\.io$/.test(h)) return "gh:" + (seg[0] === "embed" ? u.searchParams.get("for") || "" : seg[0] || "");
      if (/lever\.co$/.test(h)) return "lever:" + (seg[0] || "");
      if (/ashbyhq\.com$/.test(h)) return "ashby:" + (seg[0] || "");
      return h; // Workday / iCIMS / ...: one host per company
    } catch (e) {
      return String(url);
    }
  }

  // ------------------------------------------------------ Workday lane --
  const isWorkday = (link) => {
    try {
      if (/workday/i.test(String((link && link.jobBoard) || ""))) return true;
      return /(^|\.)(myworkdayjobs|myworkdaysite|myworkday)\.com$/i.test(new URL(link.url).hostname);
    } catch (e) {
      return false;
    }
  };
  const laneOf = (link) => (isWorkday(link) ? "workday" : "other");
  /** Does this list have both Workday and other jobs? */
  function mixed(links) {
    let wd = 0, other = 0;
    for (const l of links || []) (isWorkday(l) ? wd++ : other++);
    return wd > 0 && other > 0;
  }
  async function laneSetting(short) {
    try {
      const r = await store.get(["lazyWorkdayLane", SETTING_KEY]);
      if (r && r.lazyWorkdayLane === false) return false;
      // A short list runs in one tab, in view, as the setting says ("tabs for
      // queues of 400+ jobs"): in windows of their own the jobs ended up behind
      // the dashboard and the run looked stuck (Max, 28 Dec 2026).
      if (short && !(r && r.lazyWorkdayLane === true)) return false;
      return !!(r && Number(r[SETTING_KEY]) >= 2); // only when more tabs were asked for

    } catch (e) {
      return false;
    }
  }

  async function tabsSetting() {
    try {
      const r = await store.get(SETTING_KEY);
      const n = Number(r && r[SETTING_KEY]);
      return n >= 1 && n <= MAX_TABS ? Math.floor(n) : DEFAULT_TABS;
    } catch (e) {
      return DEFAULT_TABS;
    }
  }

  const workerIds = () => (run ? Object.keys(run.workers).map(Number) : []);
  const isWorker = (tabId) => !!(run && run.workers[tabId]);

  // Main worker tab for a tab (itself, or the worker tab that opened it).
  async function workerFor(tab) {
    await ready;
    if (!run || !tab) return null;
    if (run.workers[tab.id]) return tab.id;
    // A tab you opened yourself is never part of a worker (Max, 8 Dec 2026).
    const mine = (id) => !!(self.__lazyUserTabs && self.__lazyUserTabs.has(id));
    if (mine(tab.id)) return null;
    let opener = tab.openerTabId;
    for (let i = 0; opener && i < 4; i++) {
      if (mine(opener)) return null;
      if (run.workers[opener]) return opener;
      try {
        opener = (await chrome.tabs.get(opener)).openerTabId;
      } catch (e) {
        break;
      }
    }
    return null;
  }

  function progress(slot) {
    const links = run.master.links;
    const done = links.filter((l) => !PENDING.has(l.status)).length;
    const wk = Object.values(run.workers).find((x) => x.slot === slot) || {};
    const helping = !!(wk.lane && wk.idx != null && links[wk.idx] && laneOf(links[wk.idx]) !== wk.lane);
    const last = !!(wk.waiting && wk.held && workerIds().every((id) => run.workers[id].idx == null));
    return { last, left: links.length - done, slot, slots: run.slots, done, total: links.length, paused: !!run.master.isPaused, lane: wk.lane || null, helping, why: wk.waiting && !run.master.isPaused ? wk.why || "" : "" };
  }

  function broadcast() {
    if (!run) return;
    for (const id of workerIds()) {
      chrome.tabs.sendMessage(id, { type: "PARALLEL_PROGRESS", progress: progress(run.workers[id].slot) }).catch(() => {});
    }
  }

  // Window layout: side by side over the dashboard window's area.
  async function layout(n) {
    let b = { left: 0, top: 0, width: 1400, height: 900 };
    try {
      const { globalTabId } = await store.get("globalTabId");
      const t = globalTabId ? await chrome.tabs.get(Number(globalTabId)) : null;
      const w = t ? await chrome.windows.get(t.windowId) : await chrome.windows.getLastFocused();
      if (w && w.width) b = { left: w.left || 0, top: w.top || 0, width: w.width, height: w.height };
    } catch (e) {}
    const width = Math.max(420, Math.floor(b.width / n));
    return Array.from({ length: n }, (_, i) => ({ left: b.left + i * width, top: b.top, width, height: b.height }));
  }

  // ------------------------------------------------------------- start --
  async function start(request, links, meta) {
    const want = await tabsSetting();
    const lanes = mixed(links) && (await laneSetting(links.length < MIN_JOBS));
    if (links.length < MIN_JOBS && !lanes) return null;
    // Workday lane: 2 tabs for a shorter list (1 Workday + 1 other), or the
    // usual number (at least 2) for a long one.
    const n = lanes ? (links.length < MIN_JOBS ? 2 : Math.max(2, Math.min(want, MAX_TABS))) : Math.min(want, MAX_TABS, links.length);
    if (n <= 1) return null; // single-tab run: the original code handles it
    return serial(async () => {
      await ready;
      if (run) await stopAll(false);
      run = {
        active: true,
        slots: n,
        lanes,
        startedAt: Date.now(),
        workers: {},
        windows: [],
        master: {
          ...meta,
          links,
          currentIndex: 0,
          failedLinks: [],
          skippedLinks: [],
          timedOutLinks: [],
          isAutomationActive: true,
          isPaused: false,
        },
      };
      // Ask ahead, in list order, which postings have already closed.
      try { if (self.LazyLive) self.LazyLive.precheck(links.map((l) => l && l.url)); } catch (e) {}
      const places = await layout(n);
      const firstTabs = [];
      for (let slot = 1; slot <= n; slot++) {
        let win;
        try {
          win = await chrome.windows.create({ url: "about:blank", focused: slot === 1, ...places[slot - 1] });
        } catch (e) {
          win = await chrome.windows.create({ url: "about:blank", focused: slot === 1 }).catch(() => null);
        }
        const tab = win && win.tabs && win.tabs[0];
        if (!tab) continue;
        run.windows.push(win.id);
        // Chrome's Memory Saver must never unload a tab that is applying.
        try { await chrome.tabs.update(tab.id, { autoDiscardable: false }); } catch (e) {}
        // Slot 1 takes the Workday jobs, the other slots the rest.
        run.workers[tab.id] = { slot, windowId: win.id, idx: null, site: "", claimedAt: 0, waiting: false, lane: lanes ? (slot === 1 ? "workday" : "other") : null };
        firstTabs.push(tab.id);
      }
      if (!firstTabs.length) {
        run = null;
        await save();
        return null;
      }
      await save();
      try {
        chrome.alarms.create(WATCH_ALARM, { delayInMinutes: 1, periodInMinutes: 1 });
      } catch (e) {}
      for (const id of firstTabs) await claimNext(id);
      return { tabId: firstTabs[0], tabs: firstTabs.length };
    });
  }

  // The free site whose jobs alone take longer than an even share per tab, or "".
  function longSite(links, taken, busySites, held) {
    const tabs = workerIds().length;
    if (tabs < 2) return "";
    const count = new Map();
    let all = 0;
    links.forEach((l, i) => {
      if (!PENDING.has(l.status) || taken.has(i) || l.lazyLate || held(l)) return;
      all++;
      const k = siteKey(l.url);
      count.set(k, (count.get(k) || 0) + 1);
    });
    let best = "", n = 2;
    for (const [k, c] of count) if (c > n && c * tabs > all && !busySites.has(k)) { best = k; n = c; }
    return best;
  }

  // A tab with nothing to do yet leaves the last job's page: left there it looked
  // crashed, and other extensions went on pressing its buttons (31 Dec, CrowdStrike).
  async function park(tabId) {
    const w = run && run.workers[tabId];
    if (!w || w.parked) return;
    try {
      const url = chrome.runtime.getURL("waiting.html");
      w.parked = true;
      await save();
      await chrome.tabs.update(tabId, { url });
    } catch (e) {}
  }

  // Hands the worker its next job (or parks / closes it). Call inside serial().
  async function claimNext(tabId) {
    if (!run || !run.workers[tabId]) return;
    const w = run.workers[tabId];
    if (w.site) w.lastSite = w.site;
    w.idx = null;
    w.site = "";
    if (run.master.isPaused) {
      w.waiting = true;
      await save();
      return;
    }
    if (run.master.links.some((l) => PENDING.has(l.status)) && !(await serverUp()) && Date.now() - (run.downSince || Date.now()) < DOWN_MAX) {
      w.waiting = true;
      w.why = "Waiting: LazyApply's server is not answering. The run goes on by itself when it does";
      await save();
      await park(tabId);
      broadcast();
      return;
    }
    const taken = new Set(workerIds().map((id) => run.workers[id].idx).filter((i) => i != null));
    const busySites = new Set(workerIds().filter((id) => id !== tabId).map((id) => run.workers[id].site).filter(Boolean));
    const links = run.master.links;
    let pick = -1;
    let anyPending = false;
    let heldSeen = false;
    let busySeen = "";
    // Own lane first; with none of its own left, the tab helps the other lane.
    // "lazyLaneStrict": true keeps each tab on its own kind of jobs only.
    const strict = !!(((await store.get("lazyLaneStrict")) || {}).lazyLaneStrict);
    // Workable paused (its own "please try again later"): its jobs stay in
    // the list and are handed out once the pause ends.
    const wkHold = ((await store.get("lazyWorkableHold")) || {}).lazyWorkableHold;
    const wkHeld = !!(wkHold && Number(wkHold.until) > Date.now());
    const isWk = (l) => /(^|\/\/|\.)(jobs|apply)\.workable\.com\//i.test(String((l && l.url) || ""));
    const lanes = w.lane ? (strict ? [(l) => laneOf(l) === w.lane] : [(l) => laneOf(l) === w.lane, () => true]) : [() => true];
    // Second tries come last, whatever their lane.
    const passes = lanes.map((f) => (l) => !l.lazyLate && f(l)).concat(lanes);
    // One tab per site: a site with more jobs left than one tab's share would be
    // all that is left at the end, with the other tabs idle (31 Dec: Doit had 40
    // of the last 120 jobs). A tab starts on it now, while the others still have work.
    const long = strict ? "" : longSite(links, taken, busySites, (l) => wkHeld && isWk(l));
    if (long) passes.unshift((l) => !l.lazyLate && siteKey(l.url) === long);
    for (const ok of passes) {
      for (let i = 0; i < links.length; i++) {
        if (!PENDING.has(links[i].status) || taken.has(i) || !ok(links[i])) continue;
        // Found closed by a plain request (liveness.js): skipped without opening it.
        if (self.LazyLive && self.LazyLive.isClosed(links[i].url)) {
          links[i].status = "skipped";
          links[i].currentState = "skipped";
          run.master.skippedLinks.push({ url: links[i].url, timestamp: new Date().toISOString(), reason: "Posting closed (checked before opening)" });
          continue;
        }
        anyPending = true;
        if (wkHeld && isWk(links[i])) { heldSeen = true; continue; }
        if (busySites.has(siteKey(links[i].url))) { if (!busySeen) busySeen = siteName(links[i].url); continue; }
        pick = i;
        break;
      }
      if (pick >= 0) break;
    }
    if (pick < 0) {
      if (anyPending) {
        // Only jobs on a site another tab is using: wait for it, and say so
        // on the tab, so a waiting tab never looks paused or stuck.
        w.waiting = true;
        const at = wkHeld ? new Date(Number(wkHold.until)).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
        w.held = heldSeen && !busySeen;
        w.why = busySeen
          ? "Waiting: another tab is applying on " + busySeen + " (one tab per site)" + (heldSeen ? "; Workable jobs resume at " + at : "")
          : heldSeen ? "Waiting: Workable asked to try again later, its jobs resume at " + at : "Waiting for the next job";
        await save();
        await park(tabId);
        broadcast();
        return;
      }
      // Nothing left for this tab: close its window to free memory.
      delete run.workers[tabId];
      await save();
      try {
        await chrome.windows.remove(w.windowId);
      } catch (e) {}
      await maybeFinish();
      return;
    }
    w.waiting = false;
    w.why = "";
    w.parked = false;
    w.reopened = 0;
    w.idx = pick;
    w.site = siteKey(links[pick].url);
    w.claimedAt = Date.now();
    w.openedAt = 0; // set when the browser reports the job's page (onTabUpdated)
    touch(tabId);
    w.creditsAtClaim = run.master.emailApplyDetails && typeof run.master.emailApplyDetails.creditsRemaining === "number" ? run.master.emailApplyDetails.creditsRemaining : null;
    links[pick].status = "pending";
    const doneNow = links.filter((l, i) => !PENDING.has(l.status) && i !== pick).length;
    // "Job 12 of 451": a job tried a second time keeps the number it had. It used
    // to take a new one, so a run with second tries reached "Job 453 of 451".
    if (!links[pick].lazyNo) {
      run.seq = Math.min(Math.max(Number(run.seq) || 0, doneNow) + 1, links.length);
      links[pick].lazyNo = run.seq;
    }
    w.seq = links[pick].lazyNo;
    const state = {
      ...run.master,
      links: links.map((l) => ({ ...l })),
      currentIndex: pick,
      displayIndex: w.seq,
      failedLinks: [],
      skippedLinks: [],
      timedOutLinks: [],
      isAutomationActive: true,
    };
    await store.remove([
      wkey("jobTimeoutSet", tabId),
      wkey("automationControlMessage", tabId),
      wkey("automationControlProgressBar", tabId),
      wkey("toBeClosedTabId", tabId),
    ]);
    await store.set({
      [wkey("applicationState", tabId)]: state,
      [wkey("automationTabId", tabId)]: tabId,
      [wkey("automationControlJobDetails", tabId)]: { companyName: links[pick].companyName || "", title: links[pick].title || "" },
    });
    await save();
    try {
      await g.closeAutomationChildTabs(tabId);
    } catch (e) {}
    try {
      await chrome.tabs.update(tabId, { url: links[pick].url });
    } catch (e) {
      // The tab is gone: its job goes back to the list.
      links[pick].status = "pending";
      delete run.workers[tabId];
      run.windows = run.windows.filter((x) => x !== w.windowId);
      await save();
      // Other tabs may be waiting for work, or this was the last tab.
      for (const id of workerIds()) if (run && run.workers[id] && run.workers[id].waiting) await claimNext(id);
      await maybeFinish();
      if (!run) return;
    }
    broadcast();
  }

  // The worker's job is over (done, failed, skipped or timed out): copy its
  // result into the shared list and give it the next one.
  // The worker's copy said "completed" for its job at some point.
  try {
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== "local" || !run) return;
      for (const k of Object.keys(ch)) {
        const any = /@w(\d+)$/.exec(k);
        if (any && run.workers[any[1]]) touch(any[1]);
        const m = /^applicationState@w(\d+)$/.exec(k);
        const w = m && run.workers[m[1]];
        const l = w && w.idx != null && ch[k].newValue && ch[k].newValue.links && ch[k].newValue.links[w.idx];
        if (l && l.status === "completed") w.doneIdx = w.idx;
        if (l && (l.status === "submit_clicked" || l.currentState === "submit_clicked")) w.submitIdx = w.idx;
      }
    });
  } catch (e) {}
  // The tab's job goes back in the list untouched. The page is closed first, so
  // the old one can never go on and send an application that is tried again.
  async function putBack(tabId) {
    const w = run.workers[tabId];
    const link = run.master.links[w.idx];
    link.status = "pending";
    link.currentState = "pending";
    link.lazyAgain = (link.lazyAgain || 0) + 1;
    w.idx = null;
    w.site = "";
    await store.remove([wkey("applicationState", tabId)]);
    try { await chrome.tabs.update(tabId, { url: "about:blank" }); } catch (e) {}
    await save();
    await claimNext(tabId);
    broadcast();
  }
  // A tab that no longer opens pages (21 Dec: tab 1 froze at 18:30 and used up
  // 27 jobs in 2 h 45 min) is swapped for a new one, and its job tried there.
  async function replaceTab(tabId) {
    const w = run.workers[tabId];
    const link = run.master.links[w.idx];
    let win = null;
    try {
      const old = await chrome.windows.get(w.windowId).catch(() => null);
      const at = old && old.width ? { left: old.left, top: old.top, width: old.width, height: old.height } : {};
      win = await chrome.windows.create({ url: "about:blank", focused: false, ...at });
    } catch (e) { win = await chrome.windows.create({ url: "about:blank", focused: false }).catch(() => null); }
    const tab = win && win.tabs && win.tabs[0];
    if (!tab || !run || !run.workers[tabId]) return false;
    say("warn", "Tab " + w.slot + " stopped opening pages: replaced with a new tab, its job is tried again");
    try { await chrome.tabs.update(tab.id, { autoDiscardable: false }); } catch (e) {}
    link.status = "pending";
    link.currentState = "pending";
    link.lazyAgain = (link.lazyAgain || 0) + 1;
    delete run.workers[tabId];
    run.workers[tab.id] = { slot: w.slot, windowId: win.id, idx: null, site: "", claimedAt: 0, waiting: false, lane: w.lane };
    run.windows = run.windows.filter((x) => x !== w.windowId).concat(win.id);
    lastSeen.delete(tabId);
    await save();
    await store.remove(["applicationState", "automationTabId", "automationControlJobDetails", "jobTimeoutSet", "automationControlMessage", "automationControlProgressBar", "toBeClosedTabId"].map((k) => wkey(k, tabId)));
    chrome.windows.remove(w.windowId).catch(() => {}); // not waited for: a frozen page can hold this up
    await claimNext(tab.id);
    broadcast();
    return true;
  }
  async function finishJob(tabId, forced) {
    if (!run || !run.workers[tabId]) return;
    const w = run.workers[tabId];
    const idx = w.idx;
    if (idx == null) return;
    const key = wkey("applicationState", tabId);
    const ws = ((await store.get(key)) || {})[key];
    const link = run.master.links[idx];
    const got = ws && ws.links && ws.links[idx];
    // Lost to the server outage, and Submit never pressed: the job goes back in
    // the list (twice at most) instead of being counted as failed.
    const outcome = forced ? (/^Stuck: (no progress|same step|nothing happened)/.test((forced.entry && forced.entry.reason) || "") || forced.status === "timeout" ? "lost" : "") : got && got.status === "failed" ? "lost" : "";
    if (outcome && w.doneIdx !== idx && w.submitIdx !== idx && !(got && /submit_clicked|completed/.test(got.status + " " + got.currentState)) && (link.lazyAgain || 0) < 2 && !(await serverUp())) {
      say("warn", "Job " + (idx + 1) + ": lost to LazyApply's server not answering, so it goes back in the list");
      await putBack(tabId);
      return;
    }
    // A Workday job lost to a frozen or broken page, Submit never pressed: tried
    // once more, after every other job. Workday only: it refuses a second
    // application itself, so nothing can be sent twice.
    if (forced && !forced.held && !link.lazyLate && w.doneIdx !== idx && w.submitIdx !== idx && !(got && /submit_clicked|completed/.test(got.status + " " + got.currentState)) && /^https?:\/\/[^/]*\bmyworkday(jobs|site)?\.com\//i.test(link.url || "") && (forced.status === "timeout" || /^Stuck: (no progress|same step|nothing happened|Workday error page)/.test((forced.entry && forced.entry.reason) || ""))) {
      link.lazyLate = true;
      say("info", "Job " + (idx + 1) + ": left (" + String((forced.entry && forced.entry.reason) || "took too long").replace(/^Stuck: /, "") + "); it is tried once more at the end of the list");
      await putBack(tabId);
      return;
    }
    if (got) Object.assign(link, got);
    if (forced) link.status = forced.status;
    if (forced && forced.status === "completed") link.currentState = "completed";
    const sent = w.doneIdx === idx && (!forced || forced.status === "skipped") && link.status !== "failed";
    if (sent && link.status !== "completed") { link.status = "completed"; link.currentState = "completed"; if (self.LazyDebug) self.LazyDebug.log("job", "info", "Job " + (idx + 1) + ": the site confirmed it, so it stays applied (not skipped)"); }
    if (link.status === "completed" && g.lazyRecordApplied) g.lazyRecordApplied(link);
    // Held by a Workable pause and not sent: back in the list for later.
    if (link.status === "held" && !sent) { link.status = "pending"; link.currentState = "pending"; }
    else if (PENDING.has(link.status)) link.status = "skipped"; // never handed out twice
    for (const k of ["failedLinks", "skippedLinks", "timedOutLinks"]) {
      if (ws && Array.isArray(ws[k])) run.master[k].push(...ws[k].filter((e) => !(sent && e && e.url === link.url)));
    }
    if (forced && forced.list && !sent) run.master[forced.list].push(forced.entry);
    // Referral emails: each tab counts down its own copy of the credits left;
    // keep the shared count in step so tabs stop emailing when they run out.
    const used = ws && ws.emailApplyDetails && w.creditsAtClaim != null ? w.creditsAtClaim - Number(ws.emailApplyDetails.creditsRemaining) : 0;
    if (used > 0 && run.master.emailApplyDetails && typeof run.master.emailApplyDetails.creditsRemaining === "number") {
      run.master.emailApplyDetails = { ...run.master.emailApplyDetails, creditsRemaining: Math.max(0, run.master.emailApplyDetails.creditsRemaining - used) };
    }
    run.master.currentIndex = run.master.links.filter((l) => !PENDING.has(l.status)).length;
    w.idx = null;
    w.lastSite = w.site;
    w.site = "";
    await save();
    await claimNext(tabId);
    // A finished job may free a site another tab was waiting for.
    for (const id of workerIds()) if (run && run.workers[id] && run.workers[id].waiting) await claimNext(id);
    broadcast();
  }

  async function maybeFinish() {
    if (!run) return;
    const left = run.master.links.some((l) => PENDING.has(l.status));
    const busy = workerIds().some((id) => run.workers[id].idx != null);
    if (busy) return;
    if (left && workerIds().length) return;
    const master = { ...run.master, isAutomationActive: false };
    const interrupted = left; // every tab closed before the list was done
    await stopAll(true);
    if (interrupted) {
      await g.handleAutomationInterrupted(master);
    } else {
      // Same results message and clean-up as a normal run.
      await store.set({ applicationState: master });
      await g.handleAutomationComplete(null);
    }
  }

  // Closes every worker window and forgets the run.
  async function stopAll(keepResults) {
    if (!run) return;
    const ids = workerIds();
    const windows = run.windows.slice();
    run = null;
    await save();
    try {
      chrome.alarms.clear(WATCH_ALARM);
    } catch (e) {}
    for (const winId of windows) {
      try {
        await chrome.windows.remove(winId);
      } catch (e) {}
    }
    // Drop every worker's private keys.
    try {
      const all = await store.get(null);
      const stale = Object.keys(all || {}).filter((k) => /@w\d+$/.test(k));
      if (stale.length) await store.remove(stale);
    } catch (e) {}
    if (!keepResults) {
      try {
        chrome.power && chrome.power.releaseKeepAwake();
      } catch (e) {}
    }
    void ids;
  }

  async function interruptAll() {
    if (!run) return;
    const master = { ...run.master, isAutomationActive: false };
    await stopAll(false);
    await g.handleAutomationInterrupted(master);
  }

  // Not queued behind the other steps (opening a job, asking the server): a
  // press used to take effect up to 8 s later, so the other windows still
  // showed the old button and a second press undid the first (21 Dec log).
  async function setPaused(paused) {
    if (!run) return;
    const since = run.master.pausedAt || 0;
    if (paused && !run.master.isPaused) run.master.pausedAt = Date.now();
    if (!paused) delete run.master.pausedAt;
    run.master.isPaused = paused;
    // Read by the Pause button of every window (inject-autofill-template.js).
    if (!paused) await store.set({ lazyResumedAt: Date.now() });
    for (const id of workerIds()) {
      const key = wkey("applicationState", id);
      const ws = ((await store.get(key)) || {})[key];
      if (ws) {
        ws.isPaused = paused;
        await store.set({ [key]: ws });
      }
      chrome.tabs.sendMessage(id, { type: "AUTOMATION_STATE_CHANGED", isPaused: paused }).catch(() => {});
    }
    // Time spent paused does not count towards any tab's job timeout.
    if (!paused && since) {
      const gap = Math.max(0, Date.now() - since);
      for (const id of workerIds()) {
        const w = run && run.workers[id];
        if (w && w.claimedAt) w.claimedAt += gap;
        const key = wkey("jobTimeoutSet", id);
        const jt = ((await store.get(key)) || {})[key];
        if (jt && jt.time) await store.set({ [key]: { ...jt, time: jt.time + gap } });
      }
    }
    await save();
    if (!paused) for (const id of workerIds()) touch(id); // time spent paused is not "nothing happened"
    broadcast();
    if (!paused) await serial(async () => {
      for (const id of workerIds()) if (run && !run.master.isPaused && run.workers[id] && run.workers[id].waiting) await claimNext(id);
      broadcast();
    });
  }

  // A job tab whose own copy says something else than the run (an old copy was
  // saved over it) is put right: it sat on "Automation Paused..." by itself.
  try {
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== "local" || !run) return;
      for (const k of Object.keys(ch)) {
        const m = /^applicationState@w(\d+)$/.exec(k), nv = m && ch[k].newValue;
        if (!nv || !nv.isAutomationActive || !isWorker(+m[1]) || !!nv.isPaused === !!run.master.isPaused) continue;
        setTimeout(() => serial(async () => {
          if (!run || !isWorker(+m[1])) return;
          const cur = ((await store.get(k)) || {})[k], want = !!run.master.isPaused;
          if (!cur || !cur.isAutomationActive || !!cur.isPaused === want) return;
          await store.set({ [k]: { ...cur, isPaused: want } });
          chrome.tabs.sendMessage(+m[1], { type: "AUTOMATION_STATE_CHANGED", isPaused: want }).catch(() => {});
          try { if (self.LazyDebug) self.LazyDebug.log("run", "warn", "Tab " + run.workers[m[1]].slot + " had an old copy saying " + (want ? "running" : "paused") + "; put right"); } catch (e) {}
        }), 1500);
      }
    });
  } catch (e) {}

  // ------------------------------------------------------------ events --
  // Every message from the extension's own pages goes through here first.
  // Messages from worker tabs (and tabs they open) are handled here; all the
  // rest go to the original handler (`legacy`) exactly as before.
  const WATCHED = ["OPEN_NEXT_LINK", "AUTOMATION_COMPLETE", "AUTOMATION_CONTROL", "QUIT_AUTOMATION_BUTTON", "REMOVE_TAB_AND_MAKE_FOCUS_ON_AUTOMATION_TAB"];
  function route(request, sender, sendResponse, legacy) {
    const type = request && request.type;
    if (type === "PARALLEL_WHOAMI") {
      (async () => {
        const id = await workerFor(sender && sender.tab);
        sendResponse(id ? { worker: id, main: sender.tab.id === id, progress: progress(run.workers[id].slot) } : { worker: null });
      })();
      return true;
    }
    if (!WATCHED.includes(type)) return legacy(request, sender, sendResponse);
    (async () => {
      const id = await workerFor(sender && sender.tab); // waits for a restarted worker to reload the run
      if (!id) return legacy(request, sender, sendResponse);
      await handleWorkerMessage(id, type, request, sendResponse);
    })();
    return true;
  }

  // A "done" or "stuck" from the page of the job before, sent after the next job
  // was handed out: it would end a job whose page has not even opened.
  function fromOldPage(id) {
    const w = run && run.workers[id];
    const old = !!(w && w.idx != null && w.claimedAt && w.openedAt === 0);
    if (old) say("info", "Tab " + w.slot + ": a late message from the job before was left aside");
    return old;
  }

  async function handleWorkerMessage(id, type, request, sendResponse) {
    {
      if (type === "OPEN_NEXT_LINK" || type === "AUTOMATION_COMPLETE") {
        await serial(() => (fromOldPage(id) ? null : finishJob(id)));
        sendResponse({ success: true, tabId: id });
      } else if (type === "AUTOMATION_CONTROL") {
        if (request.action === "PAUSE" || request.action === "RESUME") setPaused(request.action === "PAUSE").catch(() => {});
        sendResponse({ success: true });
      } else if (type === "QUIT_AUTOMATION_BUTTON") {
        await serial(() => interruptAll());
      } else if (type === "REMOVE_TAB_AND_MAKE_FOCUS_ON_AUTOMATION_TAB") {
        try {
          if (request.tabId && request.tabId !== id) await chrome.tabs.remove(request.tabId);
        } catch (e) {}
        try {
          await chrome.tabs.update(id, { active: true });
        } catch (e) {}
        sendResponse({ success: true, message: "Automation tab focused successfully." });
      }
    }
  }

  // "Stop" from the dashboard during a parallel run. Returns true if handled.
  // `legacyStop` is the normal single-tab stop, used when no parallel run exists.
  function stopFromDashboard(sendResponse, legacyStop) {
    if (loaded && !run) return false;
    // The extension may have just been woken by this message: wait until the
    // saved run has been read back before deciding there is none.
    ready.then(() => {
      if (!run) return legacyStop ? legacyStop() : sendResponse({ message: "stopped" });
      return serial(() => interruptAll()).then(() => sendResponse({ message: "stopped" }));
    });
    return true;
  }

  // Page loads in a worker tab: the same handling a single run's tab gets.
  async function onTabUpdated(tabId, changeInfo, tab) {
    await ready;
    if (!isWorker(tabId)) return false;
    touch(tabId);
    if (!tab || !tab.url || run.workers[tabId].idx == null) return true;
    if (!(changeInfo.url || changeInfo.status === "complete")) return true;
    if (/^chrome-extension:/i.test(tab.url)) return true; // our own waiting page
    // The page before went somewhere by itself and so stopped the new job from
    // opening (another extension pressed its button): open the new job again.
    {
      const w = run.workers[tabId], link = run.master.links[w.idx], at = siteKey(tab.url);
      if (!w.openedAt && w.lastSite && at === w.lastSite && at !== siteKey(link.url) && (w.reopened || 0) < 2) {
        w.reopened = (w.reopened || 0) + 1;
        save();
        say("info", "Tab " + w.slot + ": the page before was still moving, the job is opened again");
        chrome.tabs.update(tabId, { url: link.url }).catch(() => {});
        return true;
      }
    }
    if (!run.workers[tabId].openedAt && !/^about:/i.test(tab.url)) { run.workers[tabId].openedAt = Date.now(); save(); }
    if (changeInfo.status === "complete" && /^https?:/i.test(tab.url)) {
      g.executeScripts(tabId, [{ file: "jquery.min.js" }, { file: "inject-autofill-template.js" }, { file: "autoFillTemplate.bundle.js" }]);
    }
    if (/^about:/i.test(tab.url)) return true;
    if (g.noteWorkdayApply) g.noteWorkdayApply(tabId, tab.url, run.workers[tabId].idx);
    if (!g.isUrlInAllowedPatterns(tab.url)) {
      const url = tab.url;
      const idx = run.workers[tabId].idx;
      setTimeout(async () => {
        try {
          const cur = await chrome.tabs.get(tabId);
          if (cur.url === url && !g.isUrlInAllowedPatterns(cur.url)) {
            if (g.waitForSignin && (await g.waitForSignin(tabId, url))) {
              const now = await chrome.tabs.get(tabId).catch(() => null);
              if (now && String(now.url).split("#")[0] === url.split("#")[0] && run && run.workers[tabId] && run.workers[tabId].idx === idx && g.isUrlInAllowedPatterns(url)) g.processUrl(url, tabId);
              return;
            }
            const now = async () => {
              const k = wkey("applicationState", tabId);
              const ws = ((await store.get(k)) || {})[k];
              return (ws && ws.links && ws.links[idx]) || (run && run.master.links[idx]) || null;
            };
            if (!run || !run.workers[tabId] || run.workers[tabId].idx !== idx) return;
            if (g.backToApplication && (await g.backToApplication(tabId, url, await now(), idx))) return;
            const form = g.openGreenhouseForm ? await g.openGreenhouseForm(tabId, await now(), idx) : "";
            if (form === "opened") return;
            await serial(async () => {
              if (!run || !run.workers[tabId] || run.workers[tabId].idx !== idx) return;
              const link = run.master.links[idx];
              // Workday's "completed applications" page, a company's thank-you
              // page: the application was sent. (Only the single-tab run knew;
              // with several tabs these were counted as skipped.)
              if (g.jobWasSent && (await g.jobWasSent(tabId, url, await now(), idx))) {
                await finishJob(tabId, { status: "completed" });
                return;
              }
              link.lastUrl = String(url).slice(0, 200);
              await finishJob(tabId, {
                status: "skipped",
                list: "skippedLinks",
                entry: { url: link.url, timestamp: new Date().toISOString(), reason: (g.strayReason && g.strayReason(url)) || (form === "gone" ? g.GH_GONE : "URL pattern not allowed") },
              });
            });
          }
        } catch (e) {}
      }, 1000);
    } else if (changeInfo.status === "complete") {
      g.processUrl(tab.url, tabId);
    }
    return true;
  }

  async function onTabRemoved(tabId) {
    await ready;
    if (!isWorker(tabId)) return;
    await serial(async () => {
      if (!run || !run.workers[tabId]) return;
      const w = run.workers[tabId];
      if (w.idx != null) {
        const link = run.master.links[w.idx];
        link.status = "skipped";
        run.master.skippedLinks.push({ url: link.url, timestamp: new Date().toISOString(), reason: "Tab closed" });
      }
      delete run.workers[tabId];
      run.windows = run.windows.filter((x) => x !== w.windowId);
      await save();
      await maybeFinish();
      broadcast();
    });
  }

  // Every minute: move on from jobs that are stuck.
  async function watch() {
    await ready;
    if (!run) {
      try {
        chrome.alarms.clear(WATCH_ALARM);
      } catch (e) {}
      return;
    }
    await serial(async () => {
      for (const id of workerIds()) {
        if (!run || !run.workers[id]) continue;
        const w = run.workers[id];
        if (w.idx == null) {
          if (w.waiting && !run.master.isPaused) await claimNext(id);
          continue;
        }
        if (run.master.isPaused) continue;
        const key = wkey("jobTimeoutSet", id);
        const jt = ((await store.get(key)) || {})[key];
        // The background just restarted (nothing remembered yet): start counting now.
        if (!lastSeen.has(id)) touch(id);
        // The job's page never opened: the tab itself is dead, not the job.
        if (w.openedAt === 0 && w.claimedAt && Date.now() - w.claimedAt > OPEN_MS && (run.master.links[w.idx].lazyAgain || 0) < 2) {
          if (await replaceTab(id)) continue;
        }
        const seen = Math.max(lastSeen.get(id) || 0, w.claimedAt || 0);
        const quiet = Date.now() - seen > QUIET_MS;
        const late = (jt && jt.time && Date.now() - jt.time > jt.timeoutMs) || Date.now() - w.claimedAt > HARD_TIMEOUT_MS || quiet;
        if (!late) continue;
        const link = run.master.links[w.idx];
        if (quiet) {
          try { if (self.LazyDebug) self.LazyDebug.log("job", "warn", "Tab " + w.slot + ": nothing happened on the page for 5 minutes, moving on"); } catch (e) {}
          chrome.tabs
            .sendMessage(id, { type: "AUTOMATION_CONTROL_MESSAGE", message: { automationControlMessageMain: "This page stopped responding", automationControlMessage: "Moving to the next job...", automationControlProgressBar: false } })
            .catch(() => {});
          await finishJob(id, { status: "skipped", list: "skippedLinks", entry: { url: link.url, timestamp: new Date().toISOString(), reason: "Stuck: nothing happened on the page for 5 minutes" } });
          continue;
        }
        chrome.tabs
          .sendMessage(id, {
            type: "AUTOMATION_CONTROL_MESSAGE",
            message: { automationControlMessageMain: "Application took too long", automationControlMessage: "Moving to the next job...", automationControlProgressBar: false },
          })
          .catch(() => {});
        await finishJob(id, {
          status: "timeout",
          list: "timedOutLinks",
          entry: { url: link.url, timestamp: new Date().toISOString(), jobBoard: link.jobBoard || "unknown", title: link.title || "unknown" },
        });
      }
    });
  }

  try {
    chrome.alarms.onAlarm.addListener((a) => {
      if (a && a.name === WATCH_ALARM) watch();
    });
  } catch (e) {}
  chrome.tabs.onRemoved.addListener((tabId) => {
    onTabRemoved(tabId);
  });

  // Storage keys the original handlers should use for a message: the
  // sender's private copy when it is a worker tab.
  async function keysFor(sender) {
    const id = sender && sender.tab ? await workerFor(sender.tab) : null;
    return id
      ? { state: wkey("applicationState", id), pending: wkey("pendingAnalytics", id) }
      : { state: "applicationState", pending: "pendingAnalytics" };
  }

  // A worker's Workday page stopped moving (see atsControls.js): leave it now.
  async function skipStuck(id, reason, url, kind, site) {
    let done = false, paused = false;
    await serial(async () => {
      if (!run || !run.workers[id] || run.workers[id].idx == null) return;
      if (run.master.isPaused) { paused = true; return; }
      if (fromOldPage(id)) return;
      const w = run.workers[id];
      const link = run.master.links[w.idx];
      // "Already applied" on the page this run's own Submit led to: that is its confirmation.
      const now = ((await store.get(wkey("applicationState", id))) || {})[wkey("applicationState", id)];
      const cur = now && now.links && now.links[w.idx];
      const pressed = w.submitIdx === w.idx || (cur && /submit_clicked/.test(cur.status + " " + cur.currentState));
      if (kind === "already" && !pressed) {
        if (self.LazyApplied) self.LazyApplied.add(link.url, "already");
        await finishJob(id, { status: "skipped", list: "skippedLinks", entry: { url: link.url, timestamp: new Date().toISOString(), reason: "Already applied: " + reason } });
        done = true;
        return;
      }
      if (kind === "applied" || kind === "already") {
        link.currentState = "completed";
        await finishJob(id, { status: "completed" });
        done = true;
        return;
      }
      chrome.tabs
        .sendMessage(id, {
          type: "AUTOMATION_CONTROL_MESSAGE",
          message: { automationControlMessageMain: String(site || "The job site").slice(0, 30) + " got stuck (" + reason + ")", automationControlMessage: "Moving to the next job...", automationControlProgressBar: false },
        })
        .catch(() => {});
      let held = null;
      if (self.LazyApplied) {
        held = await self.LazyApplied.hold(link.url, link.companyName || link.company, reason);
        // Not the jobs other tabs are on: only those not started.
        if (held && g.lazyHoldCompany) {
          const busyNow = workerIds().map((x) => run.workers[x].idx).filter((x) => x != null);
          const was = busyNow.map((i) => run.master.links[i].status);
          busyNow.forEach((i) => { run.master.links[i].status = "working"; });
          g.lazyHoldCompany(run.master, held, w.idx);
          busyNow.forEach((i, n) => { run.master.links[i].status = was[n]; });
        }
      }
      await finishJob(id, {
        status: "skipped",
        held: !!held,
        list: "skippedLinks",
        entry: { url: link.url, timestamp: new Date().toISOString(), reason: (kind === "answer" ? "Needs you: " : "Stuck: ") + reason },
      });
      done = true;
    });
    return { skipped: done, paused };
  }

  g.LazyParallel = {
    pauseAll: (p) => setPaused(p),
    // What the dashboard's dialog shows (panelKeeper.js).
    current: () => {
      if (!run) return null;
      const links = run.master.links || [];
      const left = links.filter((l) => !l.status || l.status === "pending").length;
      return { paused: !!run.master.isPaused, n: Math.max(1, links.length - left), total: links.length, title: "", company: "",
        // One line per tab, so a run never looks stuck without saying why.
        tabs: workerIds().map((id) => {
          const w = run.workers[id], l = (w.idx != null && links[w.idx]) || null;
          return { id, slot: w.slot, windowId: w.windowId, title: l ? String(l.title || "") : "", company: l ? String(l.companyName || "") : "", why: w.idx == null ? w.why || "" : "", ms: l && w.claimedAt ? Date.now() - w.claimedAt : 0 };
        }).sort((a, b) => a.slot - b.slot) };
    },
    MIN_JOBS,
    mixed,
    laneOf,
    ready,
    start,
    skipStuck,
    route,
    stopFromDashboard,
    onTabUpdated,
    isWorker: (id) => isWorker(id),
    workerTabs: () => workerIds(),
    keysFor,
    siteKey,
    // Job Genie tailoring in this tab: the tab is working, and its job's hard limit moves on with the wait.
    holdTab(tabId) { touch(tabId); try { const w = run && run.workers[tabId]; if (w && w.claimedAt) { const now = Date.now(); if (now - w.claimedAt > HARD_TIMEOUT_MS - 120000) w.claimedAt = now - HARD_TIMEOUT_MS + 120000; } } catch (e) {} },
    _internal: { get run() { return run; }, setPaused, claimNext, finishJob, watch, onTabRemoved, serial, lastSeen, QUIET_MS, OPEN_MS, health },
  };
})();
