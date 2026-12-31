// 31 Dec 2026: with only Doit (Ashby) and European Dynamics (Workable) left, tab 3
// sat on CrowdStrike's page and looked crashed. Real parallelApply.js, simulated browser.
const fs = require('fs'), vm = require('vm'), dir = process.argv[2];
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const tick = () => new Promise((r) => setTimeout(r, 25));
async function make(todo, slow) {
  // three tabs need a list of 400 or more: the rest of it is already done
  const links = todo.concat(Array.from({ length: 420 }, (_, i) => ({ url: 'https://jobs.lever.co/d' + i + '/1', status: 'completed' })));
  let now = 1e12, tab = 100, win = 10; const store = {}, chg = [], urls = {}, opened = [], closed = [];
  const cp = (x) => x === undefined ? x : JSON.parse(JSON.stringify(x));
  const local = { get: async (k) => { if (k == null) return cp(store); const o = {}; for (const x of [].concat(k)) if (x in store) o[x] = cp(store[x]); return o; }, set: async (o) => { const ch = {}; for (const k in o) { ch[k] = { newValue: o[k] }; store[k] = cp(o[k]); } chg.forEach((f) => f(ch, 'local')); }, remove: async (k) => { for (const x of [].concat(k)) delete store[x]; } };
  const t = { slow, urls, opened, closed, store, local };
  const chrome = { runtime: { getURL: (x) => 'chrome-extension://abc/' + x, onMessage: { addListener() {} } }, storage: { local, onChanged: { addListener: (f) => chg.push(f) } }, alarms: { create() {}, clear() {}, onAlarm: { addListener() {} } },
    windows: { create: async () => ({ id: win++, tabs: [{ id: tab++ }] }), get: async () => ({ width: 700, height: 900 }), getLastFocused: async () => ({ width: 1400, height: 900 }), remove: async (id) => { closed.push(id); } },
    tabs: { update: async (id, o) => { if (o.url) { opened.push([id, o.url]); if (!t.slow) { urls[id] = o.url; await c.LazyParallel.onTabUpdated(id, { url: o.url, status: 'loading' }, { id, url: o.url }); } } return {}; }, get: async (id) => ({ id, url: urls[id] }), sendMessage: () => Promise.resolve(), onRemoved: { addListener() {} } } };
  class D extends Date { constructor(...a) { a.length ? super(...a) : super(now); } static now() { return now; } }
  const c = { chrome, Date: D, setTimeout, clearTimeout, Promise, console, Set, Map, Object, Array, Number, String, JSON, Math, URL, AbortController, fetch: async () => ({ status: 404 }), closeAutomationChildTabs: async () => {}, executeScripts() {}, processed: [], isUrlInAllowedPatterns: () => true, processUrl(u) { c.processed.push(u); }, lazyRecordApplied() {}, handleAutomationComplete: async () => { t.over = true; }, handleAutomationInterrupted: async () => { t.broken = true; } };
  c.globalThis = c.self = c; vm.createContext(c); vm.runInContext(fs.readFileSync(dir + '/parallelApply.js', 'utf8'), c);
  await local.set({ lazyParallelTabs: 3, lazyWorkdayLane: true });
  await c.LazyParallel.start({}, links, {}); await tick();
  t.c = c; t.P = c.LazyParallel; t.I = c.LazyParallel._internal;
  t.ids = () => t.I.run ? Object.keys(t.I.run.workers).map(Number) : [];
  t.done = async (id) => { const w = t.I.run.workers[id], k = 'applicationState@w' + id, s = cp(store[k]); s.links[w.idx].status = 'completed'; s.links[w.idx].currentState = 'completed'; await local.set({ [k]: s }); await t.msg(id); };
  t.msg = (id) => new Promise((r) => t.P.route({ type: 'OPEN_NEXT_LINK' }, { tab: { id } }, r, () => r('legacy')));
  t.tabUpd = (id, url, status) => { urls[id] = url; return t.P.onTabUpdated(id, { url, status }, { id, url }); };
  return t;
}
const gh = (n, a = 0) => Array.from({ length: n }, (_, i) => ({ url: 'https://job-boards.greenhouse.io/g' + (i + a) + '/jobs/' + i }));
const wd = (n) => Array.from({ length: n }, (_, i) => ({ url: 'https://c' + i + '.wd1.myworkdayjobs.com/x/job/' + i }));
const doit = (n) => Array.from({ length: n }, (_, i) => ({ url: 'https://jobs.ashbyhq.com/doit/' + i }));
const ed = (n) => Array.from({ length: n }, (_, i) => ({ url: 'https://jobs.workable.com/view/' + i + '/x' }));
(async () => {
  // 1) two sites left for three tabs: the third shows the waiting page, never the old job
  let t = await make([...doit(3), ...ed(3), ...wd(1)]);
  let wdTab = t.ids().find((id) => /myworkday/.test(t.urls[id])); ok(wdTab, 'one tab starts on Workday');
  await t.done(wdTab);
  ok(/waiting\.html$/.test(t.urls[wdTab]), 'idle tab leaves the old page: ' + t.urls[wdTab]);
  ok(/another tab is applying on/.test(t.I.run.workers[wdTab].why), 'and says why');
  const n0 = t.opened.length; await t.I.watch(); await t.I.watch(); ok(t.opened.filter((x) => /waiting/.test(x[1])).length === 1, 'the waiting page is opened once, not every minute (' + (t.opened.length - n0) + ')');
  ok(!t.c.processed.some((u) => /^chrome-extension/.test(u)), 'our page is never treated as a job');
  for (let i = 0; i < 40 && t.I.run; i++) { const b = t.ids().find((id) => t.I.run.workers[id].idx != null); if (!b) break; await t.done(b); }
  ok(t.over && !t.broken, 'the run finishes by itself');
  // 2) a late "done" from the page before never ends the next job
  t = await make([...gh(30), ...wd(30)]); let id = t.ids()[0]; t.slow = true; await t.done(id); const next = t.I.run.workers[id].idx;
  await t.msg(id); ok(t.I.run.workers[id].idx === next && t.I.run.master.links[next].status === 'pending', 'a second done from the old page is left aside');
  const r = await t.P.skipStuck(id, 'no progress'); ok(!r.skipped && t.I.run.workers[id].idx === next, 'so is a late stuck');
  // 3) the old page moves by itself: the new job is opened again, the old one is not filled for it
  const old = t.I.run.workers[id].lastSite, want = t.I.run.master.links[next].url, k0 = t.c.processed.length;
  const oldUrl = [...t.opened].reverse().find((x) => x[0] === id && x[1] !== want)[1];
  await t.tabUpd(id, oldUrl + '/create-account', 'complete');
  ok(t.opened[t.opened.length - 1][1] === want && t.c.processed.length === k0, 'the new job is opened again (' + old + ')');
  t.slow = false; await t.tabUpd(id, want, 'complete'); ok(t.I.run.workers[id].openedAt && t.c.processed.includes(want), 'and then runs as usual');
  await t.done(id); ok(t.I.run.workers[id].idx !== next && t.I.run.master.links[next].status === 'completed', 'and finishes as usual');
  // 4) a long site is started early, so three tabs stay busy
  t = await make([...gh(60), ...wd(60), ...doit(40)]); let steps = 0, idle = 0;
  while (t.I.run && steps < 400) { const b = t.ids().filter((x) => t.I.run.workers[x].idx != null); if (!b.length) break; steps++; idle += 3 - b.length; for (const x of b) if (t.I.run && t.I.run.workers[x] && t.I.run.workers[x].idx != null) await t.done(x); }
  console.log('160 jobs, 40 on one site: ' + steps + ' rounds, ' + idle + ' idle tab-rounds');
  ok(t.over && steps <= 58, 'no long one-site tail: ' + steps + ' rounds (54 is the best possible)');
  // 5) everything done but Workable's paused jobs: each tab says so and offers to finish (31 Dec: 16 min of it looked like a crash)
  t = await make([...gh(2), ...ed(2)]); const prog = (id) => new Promise((r) => t.P.route({ type: 'PARALLEL_WHOAMI' }, { tab: { id } }, (x) => r(x.progress), () => r(null)));
  await t.local.set({ lazyWorkableHold: { until: 1e12 + 9e6 } });
  const wk = t.ids().find((x) => /workable/.test(t.urls[x])); { const k = 'applicationState@w' + wk, s = JSON.parse(JSON.stringify(t.store[k])); s.links[t.I.run.workers[wk].idx].status = 'held'; await t.local.set({ [k]: s }); await t.msg(wk); }
  ok(!(await prog(wk)).last, 'another tab still works: not the end');
  for (const x of t.ids()) if (t.I.run.workers[x].idx != null) await t.done(x);
  let g = await prog(wk); ok(g.last && g.left === 2 && t.ids().every((x) => /waiting\.html$/.test(t.urls[x])), 'only paused Workable jobs left: ' + JSON.stringify(g));
  await t.local.set({ lazyWorkableHold: { until: 1 } }); await t.I.watch(); g = await prog(wk); ok(!g.last && t.ids().some((x) => /workable/.test(t.urls[x])), 'the pause over, they are applied to');
  console.log('idletab: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
