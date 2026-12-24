// Time spent paused does not count towards a job's timeout: a job paused on
// its Review page is not closed as "took too long" (single tab and multi-tab).
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('ok   ' + m); } else { fail++; console.log('FAIL ' + m); } };

// ---- single tab: background.js checkJobTimeout
function single() {
  const src = fs.readFileSync(path.join(dir, 'background.js'), 'utf8').replace(/\r\n/g, '\n');
  const a = src.indexOf('let jobTimeoutCheckRunning = false;');
  const b = src.indexOf('\n}\n', src.indexOf('async function checkJobTimeout()')) + 3;
  let now = 1e12;
  const store = {}; const moved = [];
  const chrome = { storage: { local: {
    get: async (k) => { const o = {}; for (const x of [].concat(k)) if (x in store) o[x] = JSON.parse(JSON.stringify(store[x])); return o; },
    set: async (o) => { for (const k in o) store[k] = JSON.parse(JSON.stringify(o[k])); },
    remove: async (k) => { for (const x of [].concat(k)) delete store[x]; } } } };
  const D = class extends Date { constructor(...x) { x.length ? super(...x) : super(now); } static now() { return now; } };
  const ctx = { chrome, Date: D, console: { log() {}, error() {} }, setTimeout, moveOnFromJob: async (i, why) => { moved.push([i, why.status]); } };
  vm.createContext(ctx);
  vm.runInContext(src.slice(a, b) + '\nthis.checkJobTimeout = checkJobTimeout;', ctx);
  return { ctx, store, moved, adv: (ms) => { now += ms; }, now: () => now };
}

(async () => {
  {
    const t = single();
    t.store.applicationState = { isAutomationActive: true, isPaused: false, currentIndex: 0 };
    t.store.jobTimeoutSet = { time: t.now(), jobIndex: 0, timeoutMs: 360000 };
    t.adv(300000); await t.ctx.checkJobTimeout();
    ok(t.moved.length === 0, '5 min in, not late');
    t.store.applicationState.isPaused = true;
    await t.ctx.checkJobTimeout();
    t.adv(600000); await t.ctx.checkJobTimeout();
    ok(t.moved.length === 0, 'paused 10 min: job kept open');
    t.store.applicationState.isPaused = false;
    await t.ctx.checkJobTimeout();
    ok(t.moved.length === 0, 'just resumed: not late (paused time not counted)');
    t.adv(30000); await t.ctx.checkJobTimeout();
    ok(t.moved.length === 0, '30 s after resume (5.5 min of work): not late');
    t.adv(60000); await t.ctx.checkJobTimeout();
    ok(t.moved.length === 1 && t.moved[0][1] === 'timeout', '6.5 min of work: moved on as took too long');
  }
  {
    const t = single();
    t.store.applicationState = { isAutomationActive: true, isPaused: false, currentIndex: 0 };
    t.store.jobTimeoutSet = { time: t.now(), jobIndex: 0, timeoutMs: 360000 };
    t.adv(400000); await t.ctx.checkJobTimeout();
    ok(t.moved.length === 1, 'never paused: timeout unchanged');
  }

  // ---- multi-tab: parallelApply.js setPaused
  {
    let now = 1e12; const store = {};
    const chrome = { storage: { local: {
      get: async (k) => { if (k == null) return { ...store }; const o = {}; for (const x of [].concat(k)) if (x in store) o[x] = store[x]; return o; },
      set: async (o) => { for (const k in o) store[k] = o[k]; }, remove: async (k) => { for (const x of [].concat(k)) delete store[x]; } }, onChanged: { addListener() {} } },
      alarms: { create() {}, clear() {}, onAlarm: { addListener() {} } },
      windows: { create: async () => ({ id: 10, tabs: [{ id: 100 + Math.floor(Math.random() * 1e6) }] }), get: async () => ({ width: 1400, height: 900 }), getLastFocused: async () => ({ width: 1400, height: 900 }), remove: async () => {} },
      tabs: { update: async () => ({}), get: async (id) => ({ id, url: 'https://x' }), sendMessage: () => Promise.resolve(), onRemoved: { addListener() {} } } };
    const D = class extends Date { constructor(...x) { x.length ? super(...x) : super(now); } static now() { return now; } };
    const ctx = { chrome, self: {}, Date: D, setTimeout, clearTimeout, Promise, console: { log() {}, error() {}, warn() {} }, Set, Map, Object, Array, Number, String, JSON, Math, URL };
    ctx.globalThis = ctx; ctx.self = ctx; ctx.closeAutomationChildTabs = async () => {}; ctx.lazyRecordApplied = () => {}; ctx.handleAutomationComplete = async () => {}; ctx.handleAutomationInterrupted = async () => {};
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(dir, 'parallelApply.js'), 'utf8').replace(/\r\n/g, '\n'), ctx);
    await chrome.storage.local.set({ lazyParallelTabs: 2 });
    const links = Array.from({ length: 400 }, (_, i) => ({ url: 'https://job-boards.greenhouse.io/c' + i + '/jobs/' + i, title: 'g' + i }));
    await ctx.LazyParallel.start({}, links, {});
    const I = ctx.LazyParallel._internal;
    const ids = Object.keys(I.run.workers);
    const key = Object.keys(store).find((k) => /jobTimeoutSet/.test(k)) || null;
    // give each tab a timeout record like the page would
    const keys = [];
    for (const id of ids) { const k = Object.keys(store).find((x) => x.includes('jobTimeoutSet') && x.includes(id)) || ('jobTimeoutSet@w' + id); keys.push(k); }
    const src = fs.readFileSync(path.join(dir, 'parallelApply.js'), 'utf8').replace(/\r\n/g, '\n');
    const wk = /const wkey = \(([^)]*)\) => ([^;]+);/.exec(src);
    const realKeys = ids.map((id) => { try { return vm.runInContext('(' + wk[1] + ') => ' + wk[2], ctx)('jobTimeoutSet', Number(id)); } catch (e) { return null; } });
    const k0 = realKeys[0] || keys[0];
    store[k0] = { time: now, timeoutMs: 360000 };
    const claimed = I.run.workers[ids[0]].claimedAt;
    await I.setPaused(true);
    now += 600000;
    await I.setPaused(false);
    ok(store[k0].time === 1e12 + 600000, 'multi-tab: job clock moved by the 10 min paused: ' + (store[k0].time - 1e12));
    ok(I.run.workers[ids[0]].claimedAt === claimed + 600000, 'multi-tab: hard 15-min limit moved too');
  }
  console.log('pausetime: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
