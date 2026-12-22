// 21 Dec 2026 run: 37 My Experience pages were reloaded or left after 45 s
// while the AI answer was still on its way. Real files, simulated clock.
const fs = require('fs'), vm = require('vm'), dir = process.argv[2];
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const T0 = 1e12; let now = T0;
class D extends Date { constructor(...a) { a.length ? super(...a) : super(now); } static now() { return now; } }
const real = (ms) => new Promise((r) => setTimeout(r, ms));
function ctx(extra) {
  const c = Object.assign({ Date: D, setTimeout, clearTimeout, setInterval() {}, Promise, console, Error, Object, Array, Number, String, JSON, Math, URL, RegExp, Response, AbortController, Set, Map, WeakMap, WeakSet, sessionStorage: { getItem() {}, setItem() {}, removeItem() {} },
    location: { hostname: 'x.test', pathname: '/', href: 'https://x.test/' }, document: { addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } }, addEventListener() {},
    fetch: () => new Promise(() => {}), chrome: { runtime: { sendMessage(m, cb) { cb && cb(null); }, onMessage: { addListener() {} } }, storage: { local: { get(k, cb) { cb && cb({}); }, set() {} }, onChanged: { addListener() {} } } } }, extra);
  c.globalThis = c.window = c.self = c.top = c; vm.createContext(c);
  for (const f of ['resumeFetch.js', 'workdayStuck.js']) vm.runInContext(fs.readFileSync(dir + '/' + f, 'utf8'), c);
  return c;
}
(async () => {
  const c = ctx(); const S = c.__lazyStuck;
  const page = { key: 'exp', step: 'My Experience', errors: '', auth: false }, bad = Object.assign({}, page, { errors: 'Job Title is required' });
  const walk = (p, secs, each) => { const s = S.fresh(T0); now = T0; for (let i = 0; i <= secs; i += 3) { now = T0 + i * 1000; if (each) each(i); if (S.aiSeen) s.ai = S.aiSeen(now); const w = S.step(s, p, now); if (w) return i + ' s: ' + w; } return ''; };
  let done; const call = c.__lazyRetry(() => new Promise((r) => { done = r; })); const p = call();
  ok(walk(page, 100) === '', 'answer on its way for 100 s: page kept: ' + walk(page, 100));
  ok(walk(bad, 100) === '', 'required errors showing meanwhile: page kept: ' + walk(bad, 100));
  ok(/no progress/.test(walk(page, 235)), 'never answers: page left in the end: ' + walk(page, 235));
  now = T0 + 80000; done({ data: 1 }); ok((await p).data === 1, 'the answer reaches the filler');
  const s = S.fresh(T0); S.step(s, page, T0); if (S.aiSeen) s.ai = S.aiSeen(now); ok(S.step(s, page, T0 + 110000) === '', 'answer in after 80 s: time to type it');
  ok(/no progress/.test(S.step(s, page, T0 + 130000)), 'nothing typed 50 s after the answer: page left');
  const c2 = ctx(); const s2 = c2.__lazyStuck; const f = s2.fresh(T0); s2.step(f, page, T0); ok(/no progress/.test(s2.step(f, page, T0 + 46000)), 'no AI request: still 45 s');
  // a server that never answers: the saved resume is used, the AI call ends
  const saved = { data: { resumeId: 'r1' } };
  const c3 = ctx({ __lazyFetchLimit: 60, __lazyAiLimit: 60, setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 60)), fetch: (u, o) => new Promise((_, no) => { o && o.signal && o.signal.addEventListener('abort', () => no(new Error('aborted'))); }) });
  c3.chrome.storage.local.get = (k, cb) => cb({ lazyResumeCache: { r1: { json: saved, at: T0 } } });
  const got = await Promise.race([c3.__lazyResumeFetch('https://backend.lazyapply.com/lazyapplyV2/resume/r1', {}).then((r) => r.json()), real(3000)]);
  ok(got && got.data && got.data.resumeId === 'r1', 'server hangs: the saved resume is used');
  const end = await Promise.race([c3.__lazyRetry(() => new Promise(() => {}))().then(() => 'ok', (e) => e.message), real(3000)]);
  ok(/took over/.test(end || ''), 'server hangs: the AI request ends: ' + end);
  console.log('aiwait: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
