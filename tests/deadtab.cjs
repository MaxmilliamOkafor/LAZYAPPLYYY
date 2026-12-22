// 21 Dec 2026 run: a frozen tab used up 27 jobs, and 27 more were lost while
// LazyApply's server was down. Real parallelApply.js, simulated browser.
const fs = require('fs'), vm = require('vm'), dir = process.argv[2];
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
async function make() {
  let now = 1e12, tab = 100, win = 10, server = 404; const store = {}, chg = [], frozen = new Set(), closed = [], urls = {};
  const t = { frozen, closed, urls, store, now: () => now, adv: (ms) => { now += ms; }, server: (x) => { server = x; } };
  const local = { get: async (k) => { if (k == null) return { ...store }; const o = {}; for (const x of [].concat(k)) if (x in store) o[x] = JSON.parse(JSON.stringify(store[x])); return o; }, set: async (o) => { const ch = {}; for (const k in o) { ch[k] = { newValue: o[k] }; store[k] = JSON.parse(JSON.stringify(o[k])); } chg.forEach((f) => f(ch, 'local')); }, remove: async (k) => { for (const x of [].concat(k)) delete store[x]; } };
  const chrome = { storage: { local, onChanged: { addListener: (f) => chg.push(f) } }, alarms: { create() {}, clear() {}, onAlarm: { addListener() {} } },
    windows: { create: async () => ({ id: win++, tabs: [{ id: tab++ }] }), get: async () => ({ left: 0, top: 0, width: 700, height: 900 }), getLastFocused: async () => ({ width: 1400, height: 900 }), remove: async (id) => { closed.push(id); } },
    tabs: { update: async (id, o) => { if (o.url && !frozen.has(id)) { urls[id] = o.url; setTimeout(() => c.LazyParallel.onTabUpdated(id, { url: o.url, status: 'complete' }, { id, url: o.url }), 0); } return {}; }, get: async (id) => ({ id, url: urls[id] }), sendMessage: () => Promise.resolve(), onRemoved: { addListener() {} } } };
  class D extends Date { constructor(...a) { a.length ? super(...a) : super(now); } static now() { return now; } }
  const c = { chrome, Date: D, setTimeout: (f, ms) => setTimeout(f, Math.min(ms || 0, 5)), clearTimeout, Promise, console, Set, Map, Object, Array, Number, String, JSON, Math, URL, AbortController,
    fetch: async () => { if (!server) throw new Error('Failed to fetch'); return { status: server }; }, closeAutomationChildTabs: async () => {}, executeScripts() {}, isUrlInAllowedPatterns: () => true, processUrl() {}, lazyRecordApplied() {}, handleAutomationComplete: async () => {}, handleAutomationInterrupted: async () => {} };
  c.globalThis = c.self = c; vm.createContext(c); vm.runInContext(fs.readFileSync(dir + '/parallelApply.js', 'utf8'), c);
  await local.set({ lazyParallelTabs: 2, lazyWorkdayLane: true });
  const links = Array.from({ length: 30 }, (_, i) => ({ url: 'https://c' + i + '.wd1.myworkdayjobs.com/x/job/' + i })).concat(Array.from({ length: 30 }, (_, i) => ({ url: 'https://job-boards.greenhouse.io/g' + i + '/jobs/' + i })));
  await c.LazyParallel.start({}, links, {}); await tick();
  t.P = c.LazyParallel; t.I = c.LazyParallel._internal; t.local = local;
  t.w = (slot) => { const id = Object.keys(t.I.run.workers).find((x) => t.I.run.workers[x].slot === slot); return id && Object.assign({ id: Number(id) }, t.I.run.workers[id]); };
  t.end = async (slot, status, extra) => { const w = t.w(slot), k = 'applicationState@w' + w.id, s = JSON.parse(JSON.stringify(store[k])); Object.assign(s.links[w.idx], { status, currentState: status }, extra); await local.set({ [k]: s }); await t.I.finishJob(w.id); await tick(); return w.idx; };
  t.n = (st) => t.I.run.master.links.filter((l) => l.status === st).length;
  return t;
}
const tick = () => new Promise((r) => setTimeout(r, 40));
(async () => {
  // a frozen tab, watched for 30 minutes
  let t = await make(); const old = t.w(1); await t.end(1, 'completed'); t.frozen.add(old.id); await t.end(1, 'completed');
  const job = t.w(1).idx; for (let i = 0; i < 30; i++) { t.adv(60000); await t.local.set({ ['applicationState@w' + t.w(2).id]: t.store['applicationState@w' + t.w(2).id] }); if (i === 5) await t.end(2, 'completed'); if (i === 12) await t.end(2, 'completed'); if (i === 19) await t.end(2, 'completed'); await t.I.watch(); await tick(); if (i === 3) { t.early = t.w(1); t.lost = t.n('skipped'); } }
  ok(t.early.id !== old.id, 'frozen tab replaced within 4 minutes'); ok(t.lost === 0, 'no job lost to it: ' + t.lost);
  ok(t.early.idx === job, 'its job is tried in the new tab: ' + t.early.idx + ' / ' + job); ok(t.closed.includes(old.windowId), 'the frozen window is closed'); ok(t.early.lane === 'workday' && Object.keys(t.I.run.workers).length === 2, 'same lane, still two tabs');
  // a tab that opens its page is left alone
  t = await make(); const a = t.w(1).id; for (let i = 0; i < 3; i++) { t.adv(60000); await t.I.watch(); await tick(); } ok(t.w(1).id === a && t.n('skipped') === 0, 'a working tab is not replaced');
  // the server goes down for 22 minutes
  t = await make(); t.server(0); t.adv(31000); let j = await t.end(1, 'failed'); await t.end(2, 'failed');
  ok(t.n('failed') === 0 && t.I.run.master.links[j].status === 'pending', 'jobs lost to the outage go back in the list: ' + t.n('failed'));
  for (let i = 0; i < 20; i++) { t.adv(60000); await t.I.watch(); }
  ok(t.w(1).idx == null && t.w(2).idx == null && t.n('failed') + t.n('skipped') === 0, 'no job opened while it is down'); ok(/server/.test(t.w(1).why || ''), 'the tab says why it waits: ' + t.w(1).why); ok(t.urls[t.w(1).id] === 'about:blank', 'the old page is closed, so it cannot apply twice');
  t.server(404); t.adv(60000); await t.I.watch(); await tick(); ok(t.w(1).idx === j && t.w(2).idx != null, 'server back: the run goes on with the same jobs');
  // outage, but Submit was already pressed: never tried again
  t = await make(); const k = 'applicationState@w' + t.w(1).id, s = JSON.parse(JSON.stringify(t.store[k])); s.links[t.w(1).idx].currentState = 'submit_clicked'; await t.local.set({ [k]: s }); t.server(502); t.adv(31000); j = await t.end(1, 'failed');
  ok(t.I.run.master.links[j].status === 'failed', 'Submit already pressed: not tried again');
  // server up: a failed job stays failed
  t = await make(); t.adv(31000); j = await t.end(1, 'failed'); ok(t.I.run.master.links[j].status === 'failed' && t.w(1).idx !== j, 'server up: a failed job stays failed');
  // down for over 45 minutes: tried anyway
  t = await make(); t.server(500); t.adv(31000); await t.end(1, 'completed'); for (let i = 0; i < 47; i++) { t.adv(60000); await t.I.watch(); } await tick(); ok(t.w(1) && t.w(1).idx != null, 'after 45 minutes jobs are tried anyway');
  console.log('deadtab: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
