// Resume loading when LazyApply's server is down at the start of a run and no
// copy is saved yet (Max's 14 Dec run: 502 for ~45 s, jobs 1-4 failed with
// "Failed to get resume data"). The outage is waited out; a 404 is not.
// node resumewait.cjs <extension dir>
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/resumeFetch.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const URL1 = 'https://backend.lazyapply.com/lazyapplyV2/resume/d5c5be80-9bce-11f0-abd4-7ba6a07855d5';
const RES = { success: true, data: { resumeId: 'd5c5be80', resumeName: 'PERPLEXITY' } };
async function scenario(downFor, status) {
  // Simulated clock: every sleep moves it on at once.
  let now = 0, calls = 0;
  const g = {};
  // Timers fire in order of their time, once nothing else is under way, and can
  // be cancelled (a time limit that is no longer needed must not move the clock).
  let q = [], id = 0, on = false;
  const idle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
  const pump = async () => { if (on) return; on = true; for (;;) { await idle(); if (!q.length) break; q.sort((x, y) => x.at - y.at); const t = q.shift(); now = Math.max(now, t.at); t.fn(); } on = false; };
  g.setTimeout = (fn, ms) => { q.push({ id: ++id, fn, at: now + (ms || 0) }); pump(); return id; };
  g.clearTimeout = (n) => { q = q.filter((t) => t.id !== n); };
  g.fetch = async () => { calls++; if (now < downFor) { if (status) return new Response('x', { status }); throw new TypeError('Failed to fetch'); } return new Response(JSON.stringify(RES), { status: 200 }); };
  const store = {};
  g.chrome = { runtime: { lastError: null, sendMessage(m, cb) { g.fetch().then(async (r) => cb(r.ok ? { ok: true, json: await r.json() } : { ok: false })).catch(() => cb({ ok: false })); } },
    storage: { local: { get(k, cb) { cb({ [k]: store[k] }); }, set(o) { Object.assign(store, o); } } } };
  const f = new Function('globalThis', 'setTimeout', 'clearTimeout', 'chrome', 'Response', src.replace('const g = typeof globalThis !== "undefined" ? globalThis : window;', 'const g = globalThis;'));
  f(g, g.setTimeout, g.clearTimeout, g.chrome, Response);
  try { const r = await g.__lazyResumeFetch(URL1, { headers: {} }); return { ok: true, json: await r.json(), now, calls, cached: !!(store.lazyResumeCache && store.lazyResumeCache['d5c5be80-9bce-11f0-abd4-7ba6a07855d5']) }; }
  catch (e) { return { ok: false, err: e.message, now, calls }; }
}
(async () => {
  const a = await scenario(45000);
  ok(a.ok && a.json.data.resumeName === 'PERPLEXITY', '45 s outage, no saved copy -> resume loads: ' + JSON.stringify(a));
  ok(a.cached, 'the copy is saved for next time');
  const b = await scenario(45000, 502);
  ok(b.ok, '45 s of 502s -> resume loads: ' + JSON.stringify(b));
  const c = await scenario(1e9, 404);
  ok(!c.ok && c.now < 10000, 'resume gone (404) -> no long wait: ' + JSON.stringify(c));
  const d = await scenario(1e9);
  ok(!d.ok && d.now <= 70000, 'server down for good -> gives up after about a minute: ' + JSON.stringify(d));
  const e = await scenario(0);
  ok(e.ok && e.calls === 1 && e.now === 0, 'server up -> one call, no wait: ' + JSON.stringify(e));
  console.log('resumewait: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
