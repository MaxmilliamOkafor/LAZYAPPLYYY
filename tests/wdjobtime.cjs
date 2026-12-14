// 14 Dec 2026 live run: Regeneron and Coca-Cola ended "Application took too
// long" (the run's 5 minutes per job) while still moving through Workday's
// steps. Each new step gives the job its time again, up to 20 minutes.
const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/workdayStuck.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const H = 'https://acme.wd1.myworkdayjobs.com/en-US/x/job/Dublin/Data-Engineer_JR1/apply/applyManually';
const body = `<html><body><ol><li data-automation-id="progressBarActiveStep" id="bar">current step 1 of 5 My Information</li></ol><h2 id="h">My Information</h2><input data-automation-id="legalNameSection_firstName" value="Max"><input value="x">
<script>setTimeout(()=>{document.getElementById('bar').textContent='current step 2 of 5 My Experience';document.getElementById('h').textContent='My Experience';},4000);</script></body></html>`;
const stub = (store) => `(() => { const LS = localStorage; if (!LS.getItem('t_init')) { LS.setItem('t_init','1'); LS.setItem('t_store', JSON.stringify(${JSON.stringify(store)})); }
  const read = () => JSON.parse(LS.getItem('t_store') || '{}');
  window.chrome = { runtime: { lastError: null, id: 'x', sendMessage(m, cb) { cb && setTimeout(() => cb({}), 10); }, onMessage: { addListener() {} } },
    storage: { local: { get(k, cb) { const s = read(); const out = {}; (Array.isArray(k) ? k : typeof k === 'string' ? [k] : Object.keys(k || s)).forEach((x) => { if (x in s) out[x] = s[x]; }); setTimeout(() => cb && cb(out), 5); },
      set(o, cb) { LS.setItem('t_store', JSON.stringify(Object.assign(read(), o))); cb && cb(); }, remove() {} }, onChanged: { addListener() {} } } };
  self.__lazyDbg = { log() {}, snapshot() {}, flush() {} }; })();`;
async function run(b, store) {
  const ctx = await b.newContext(); const p = await ctx.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body }));
  await p.addInitScript(stub(store)); await p.addInitScript(src);
  await p.goto(H); const t0 = Date.now();
  await p.waitForTimeout(9000);
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem('t_store')));
  await ctx.close(); return { st, t0 };
}
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const now = Date.now();
  const [a, c, d] = await Promise.all([
    run(b, { jobTimeoutSet: { time: now - 280000, jobIndex: 2, timeoutMs: 300000 } }),
    run(b, { jobTimeoutSet: { time: now - 280000, firstAt: now - 21 * 60000, jobIndex: 2, timeoutMs: 300000 } }),
    run(b, { jobTimeoutSet: { time: now - 100000, jobIndex: 2, timeoutMs: 300000, pausedAt: now - 1000 } }),
  ]);
  const j = a.st.jobTimeoutSet;
  ok(j.time >= a.t0, 'next step: the job gets its 5 minutes again ' + (j.time - now));
  ok(j.firstAt === now - 280000 && j.jobIndex === 2 && j.timeoutMs === 300000, 'start of the job kept, rest unchanged ' + JSON.stringify(j));
  ok(c.st.jobTimeoutSet.time === now - 280000, 'past 20 minutes on the job: no more time');
  ok(d.st.jobTimeoutSet.time === now - 100000, 'paused: clock left to the pause rules');
  await b.close();
  console.log('wdjobtime: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
