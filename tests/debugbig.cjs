/* The Debugger with a very long run in several job windows (Max, 30 Dec 2026: 251,156 events, "Loading…" for 10 minutes
   and "No runs recorded yet"). Usage: node tests/debugbig.cjs <ext> [a real export .json] */
const { chromium } = require('playwright-core'), fs = require('fs'), path = require('path');
const dir = path.resolve(process.argv[2] || path.join(__dirname, '../LazyApply-improved')), real = process.argv[3];
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const p = await b.newPage(); p.setDefaultTimeout(150000);
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.route('**/*', (r) => {
    const f = new URL(r.request().url()).pathname.slice(1);
    if (f === 'blank.html') return r.fulfill({ contentType: 'text/html', body: '<p>x</p>' });
    return fs.existsSync(dir + '/' + f) ? r.fulfill({ path: dir + '/' + f }) : r.fulfill({ status: 404, body: '' });
  });
  await p.goto('http://dbg.test/blank.html');
  const now = Date.now();
  if (real) { let l = JSON.parse(fs.readFileSync(real, 'utf8')).events; await p.evaluate(() => { window.__ev = []; }); for (let i = 0; i < l.length; i += 4000) await p.evaluate((x) => { for (const e of x) window.__ev.push(e); }, l.slice(i, i + 4000)); l = null; }
  await p.evaluate(async ([useReal, now]) => {
    const db = await new Promise((res) => { const r = indexedDB.open('lazyDebug', 1); r.onupgradeneeded = () => { const s = r.result.createObjectStore('ev', { keyPath: 'id', autoIncrement: true }); s.createIndex('run', 'run'); s.createIndex('ts', 'ts'); }; r.onsuccess = () => res(r.result); });
    let ev;
    if (useReal) { ev = window.__ev; window.__ev = null; const last = ev[ev.length - 1].ts; const d0 = new Date(); d0.setHours(0, 0, 0, 0); const len = last - ev[0].ts; const at = d0.getTime() + 1000; for (const e of ev) e.ts = at + Math.round((e.ts - ev[0].ts) * Math.min(1, (now - at) / len)); }
    else {
      ev = []; const d0 = new Date(); d0.setHours(0, 0, 0, 0); const t = Math.max(d0.getTime(), now - 3000000); let k = 0; const add = (o) => ev.push(Object.assign({ ts: Math.min(now, t + Math.round((k++) * (now - t) / 140000)), run: null, lvl: 'info', src: 'page', data: { by: 'x' } }, o));
      for (let j = 0; j < 100; j++) {
        const tab = 100 + (j % 3);
        add({ cat: 'job', job: j, jurl: 'https://acme.myworkdayjobs.com/x/job/' + j, jt: 'Engineer ' + j + ' – Acme', ats: 'Workday', msg: 'Job ' + (j + 1) + ' (tab ' + tab + '): pending → inProgress (initial)', data: { status: 'inProgress', url: 'https://acme.myworkdayjobs.com/x/job/' + j } });
        for (let i = 0; i < 1390; i++) add({ cat: 'dom', lvl: 'debug', tab, msg: 'Fired input ' + i });
        add({ cat: 'field', tab, msg: 'Filled "City" = "Dublin"', data: { label: 'City', answer: 'Dublin' } });
        add({ cat: 'job', job: j, jurl: 'https://acme.myworkdayjobs.com/x/job/' + j, jt: 'Engineer ' + j + ' – Acme', ats: 'Workday', msg: 'Job ' + (j + 1) + ' (tab ' + tab + '): inProgress → ' + (j % 2 ? 'completed' : 'failed'), data: { status: j % 2 ? 'completed' : 'failed', error: 'No confirmation' } });
      }
      add({ cat: 'run', msg: 'Run report: applied 50, failed 50', data: { total: 100 } });
    }
    for (let i = 0; i < ev.length; i += 20000) await new Promise((res, rej) => { const tx = db.transaction('ev', 'readwrite'), s = tx.objectStore('ev'); for (const e of ev.slice(i, i + 20000)) { delete e.id; if (e.run === null) e.run = null; s.add(e); } tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    db.close();
  }, [!!real, now]);
  const t0 = Date.now();
  await p.goto('http://dbg.test/debugger.html');
  let seen = '', s = {};
  for (let i = 0; i < 240; i++) { await p.waitForTimeout(250); s = await p.evaluate(() => ({ t: document.getElementById('content').innerText.slice(0, 160), stats: [...document.querySelectorAll('#content .stat')].map((x) => x.innerText.replace(/\s+/g, ' ')).join(', '), rows: document.querySelectorAll('#content .tl .row').length })); if (/ of /.test(s.t)) seen = s.t; if (s.rows || /could not/i.test(s.t)) break; }
  console.log('shown after ' + (Date.now() - t0) + ' ms:', JSON.stringify(s).slice(0, 600));
  ok(s.rows > 0, 'the recording is shown, not "Loading…" for ever: ' + s.t);
  ok(/\d+ jobs/.test(s.stats), 'a run in several windows without a name is still shown job by job: ' + s.stats);
  if (!real) ok(/100 jobs/.test(s.stats) && /50 .*pplied/.test(s.stats), 'the right counts: ' + s.stats);
  ok(!errs.length, 'no error on the page: ' + errs.slice(0, 3).join(' | '));
  // It stays usable while the run goes on.
  let worst = 0; for (let i = 0; i < 12; i++) { const a = Date.now(); await p.evaluate(() => 1); worst = Math.max(worst, Date.now() - a); await p.waitForTimeout(500); }
  ok(worst < 6000, 'answers while live: ' + worst + ' ms'); console.log('longest wait while live ' + worst + ' ms');
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await b.close();
  // ---- the recorder names a run of several windows
  const on = []; global.self = global; global.chrome = { runtime: { getManifest: () => ({ version: 't' }), onMessage: { addListener() {} } }, storage: { onChanged: { addListener: (f) => on.push(f) }, local: { get: async () => ({}), set() {} } }, tabs: { onCreated: { addListener() {} }, onRemoved: { addListener() {} } } };
  global.addEventListener = () => {}; global.indexedDB = { open: () => ({}) };
  require(dir + '/debugCore.js'); const logs = console.log; require(dir + '/debugRecorder.js'); console.log = logs;
  const say = (k, v) => on.forEach((f) => f({ [k]: { newValue: v } }, 'local'));
  const st = { links: [{ url: 'https://a.wd1.myworkdayjobs.com/1' }, { url: 'https://jobs.lever.co/b/2' }], isAutomationActive: true };
  say('lazyParallelRun', { active: true, startedAt: 5, master: st }); const r1 = global.LazyDebug.ctx.run;
  say('lazyParallelRun', { active: true, startedAt: 5, master: st }); const r2 = global.LazyDebug.ctx.run;
  ok(/^run-\d{8}-\d{6}$/.test(r1 || ''), 'the run is named: ' + r1); ok(r1 === r2, 'one name for the whole run');
  logs('debugbig: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
