// 10 Dec live run (Johnson Controls): Workday's "Create Account/Sign In" step
// drew no form (its account settings got a 429); the job was left after 30 s.
// Now the page is loaded again once; a form that then draws is used.
// node wdblank.cjs <extension dir>   (NODE_PATH, CHROMIUM_PATH set)
const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/workdayStuck.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const steps = '<ol><li data-automation-id="progressBarActiveStep" aria-current="step">Create Account/Sign In</li><li>My Information</li></ol>';
const BLANK = steps + '<a href="#">Back to Job Posting</a><h2>Senior Engineer</h2><div data-automation-id="authContainer"></div>';
const FORM = steps + '<h2>Create Account</h2><input data-automation-id="email" type="text"><input data-automation-id="password" type="password"><input data-automation-id="verifyPassword" type="password">';
const mock = `(() => {
  const S = JSON.parse(localStorage.getItem('__store') || '{}');
  const msgs = () => JSON.parse(localStorage.getItem('__msgs') || '[]');
  window.chrome = { runtime: { lastError: null, sendMessage(m, cb) {
      const a = msgs(); a.push(m); localStorage.setItem('__msgs', JSON.stringify(a));
      if (m.type === 'LAZY_STUCK_RESTART') setTimeout(() => cb && cb({ ok: true }), 10);
      else if (m.type === 'LAZY_STUCK_SKIP') setTimeout(() => cb && cb({ skipped: true }), 10);
      else cb && cb({});
    }, onMessage: { addListener() {} } },
    storage: { local: { get(k, cb) { const o = {}; [].concat(k).forEach((x) => { if (x in S) o[x] = S[x]; }); cb && cb(o); },
      set(o, cb) { Object.assign(S, o); localStorage.setItem('__store', JSON.stringify(S)); cb && cb(); }, remove() {} }, onChanged: { addListener() {} } } };
})();`;
async function run(b, blankLoads, secs) {
  const p = await b.newPage();
  let loads = 0;
  await p.route('**/*', (r) => { loads++; r.fulfill({ contentType: 'text/html', body: '<html><body>' + (loads <= blankLoads ? BLANK : FORM) + '</body></html>' }); });
  await p.addInitScript('if(!sessionStorage.getItem("__seeded")){sessionStorage.setItem("__seeded","1");localStorage.clear()}');
  await p.addInitScript(mock);
  await p.addInitScript('document.addEventListener("DOMContentLoaded",()=>{(0,eval)(' + JSON.stringify(src) + ')})');
  await p.goto('https://jci.wd5.myworkdayjobs.com/en-US/JCI/job/Cork/AI-Engineer_WD1/apply/applyManually');
  await p.waitForTimeout(secs * 1000);
  const m = await p.evaluate(() => JSON.parse(localStorage.getItem('__msgs') || '[]'));
  await p.close();
  return { loads, restarts: m.filter((x) => x.type === 'LAZY_STUCK_RESTART').length, skip: m.filter((x) => x.type === 'LAZY_STUCK_SKIP') };
}
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const [once, form, always] = await Promise.all([run(b, 1, 24), run(b, 0, 24), run(b, 99, 60)]);
  ok(once.loads === 2 && once.restarts === 1, 'blank sign-in step loaded again once: loads ' + once.loads + ', restarts ' + once.restarts);
  ok(once.skip.length === 0, 'form drawn after the reload: job not left ' + JSON.stringify(once.skip));
  ok(form.loads === 1 && form.restarts === 0 && form.skip.length === 0, 'a sign-in step with its form is left alone ' + JSON.stringify(form));
  ok(always.loads === 2, 'reloaded only once when it stays blank: loads ' + always.loads);
  await b.close();
  console.log('wdblank: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
