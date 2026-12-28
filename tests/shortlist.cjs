// 28 Dec 2026: 128 jobs with "2 tabs" chosen opened two windows behind the
// dashboard. A short list keeps to one tab in view; 400+ jobs use the tabs asked for.
const fs = require('fs'), vm = require('vm'), dir = process.argv[2];
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
async function start(set, n) {
  let id = 1, wins = 0; const store = { ...set };
  const local = { get: async (k) => { if (k == null) return { ...store }; const o = {}; for (const x of [].concat(k)) if (x in store) o[x] = store[x]; return o; }, set: async (o) => { Object.assign(store, o); }, remove: async (k) => { for (const x of [].concat(k)) delete store[x]; } };
  const ev = { addListener() {} };
  const chrome = { storage: { local, onChanged: ev }, alarms: { create() {}, clear() {}, onAlarm: ev }, runtime: { onMessage: ev, getURL: (x) => x },
    windows: { create: async () => { wins++; return { id: id++, tabs: [{ id: id++ }] }; }, get: async () => ({ left: 0, top: 0, width: 1400, height: 900 }), getLastFocused: async () => ({ width: 1400, height: 900 }), remove: async () => {}, onRemoved: ev, onFocusChanged: ev },
    tabs: { update: async (i, o) => ({ id: i, ...o }), get: async (i) => ({ id: i, windowId: 1 }), query: async () => [], sendMessage: async () => ({}), remove: async () => {}, onRemoved: ev, onUpdated: ev, onActivated: ev, onCreated: ev } };
  const c = { chrome, setTimeout, clearTimeout, Promise, console, Set, Map, Object, Array, Number, String, JSON, Math, URL, Date, AbortController, fetch: async () => ({ status: 404 }), closeAutomationChildTabs: async () => {}, executeScripts() {}, isUrlInAllowedPatterns: () => true, setInterval: () => 0, clearInterval() {} };
  c.globalThis = c.self = c; vm.createContext(c); vm.runInContext(fs.readFileSync(dir + '/parallelApply.js', 'utf8'), c);
  const links = Array.from({ length: n }, (_, i) => ({ title: 'Data Engineer ' + i, companyName: 'Co' + i, url: i % 2 ? 'https://c' + i + '.wd1.myworkdayjobs.com/x/job/' + i : 'https://job-boards.greenhouse.io/g' + i + '/jobs/' + i }));
  const r = await c.LazyParallel.start({}, links, {});
  return { r, wins, view: c.LazyParallel.current && c.LazyParallel.current() };
}
(async () => {
  let t = await start({ lazyParallelTabs: 2 }, 128); ok(t.r === null && t.wins === 0, '128 mixed jobs, 2 tabs chosen: one tab in view, windows opened: ' + t.wins);
  t = await start({}, 128); ok(t.r === null && t.wins === 0, 'default: one tab');
  t = await start({ lazyParallelTabs: 2 }, 400); ok(t.r && t.wins === 2, '400 jobs, 2 tabs chosen: 2 tabs: ' + t.wins);
  ok(t.view && t.view.tabs && t.view.tabs.length === 2 && t.view.tabs.every((x) => /Data Engineer/.test(x.title) && /^Co/.test(x.company)), 'the panel is told each tab\'s job: ' + JSON.stringify(t.view && t.view.tabs));
  t = await start({ lazyParallelTabs: 1 }, 400); ok(t.r === null, '400 jobs, 1 tab chosen: one tab');
  t = await start({ lazyParallelTabs: 2, lazyWorkdayLane: true }, 60); ok(t.r && t.wins === 2, 'lane asked for by name: 2 tabs');
  console.log('shortlist: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
