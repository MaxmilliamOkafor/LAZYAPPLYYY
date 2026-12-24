// 10 Dec live run: Workday's reset page loaded without its settings (429),
// its Submit did nothing, and the old code signed in with a password Workday
// never took. Now: wait for Workday to confirm, else load the page again.
// Workday password reset after "wrong email address or password" (7 Dec run:
// 164 jobs at 63 companies whose accounts had been made with another password).
const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/workdayStuck.js', 'utf8');
const ver = fs.readFileSync(process.argv[2] + '/wdVerify.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const H = 'https://acme.wd1.myworkdayjobs.com';
const JOB = '/en-US/x/job/Dublin/Data-Engineer_JR1/apply/applyManually';
const LOGIN = '/en-US/x/login?redirect=' + encodeURIComponent(JOB);
const page = (body) => '<html><body>' + body + '</body></html>';
const signin = page(`<h2>Sign In</h2><div data-automation-id="signInContent">
<div role="alert" id="msg">You may have entered the wrong email address or password or your account might be locked.</div>
<input data-automation-id="email" value="alex.example@example.com"><input data-automation-id="password" type="password" value="old">
<div style="position:relative"><div data-automation-id="signInSubmitButton" role="button">Sign In</div></div>
<button data-automation-id="createAccountLink">Create Account</button>
<button data-automation-id="forgotPasswordLink" id="forgot">Forgot your password?</button></div>
<script>document.getElementById('forgot').onclick=()=>{document.body.innerHTML='<h2>Forgot your password?</h2><input data-automation-id="email"><button data-automation-id="resetPasswordSubmit" id="send">Reset Password</button>';
document.getElementById('send').onclick=()=>{localStorage.setItem('t_forgotEmail',document.querySelector('input').value);document.body.innerHTML='<h2>Check your email</h2><p>We have sent you an email with a link to reset your password.</p>';};};</script>`);
const resetDead = page(`<h2>Reset Password</h2><input data-automation-id="password" type="password"><input data-automation-id="verifyPassword" type="password">
<div style="position:relative;display:inline-block"><button data-automation-id="resetPasswordButton">Submit</button><div data-automation-id="click_filter" id="cf" style="position:absolute;inset:0"></div></div>
<script>document.getElementById('cf').onclick=()=>{localStorage.setItem('t_deadpress',String(+(localStorage.getItem('t_deadpress')||0)+1));};</script>`);
const reset = page(`<h2>Reset your password</h2><input data-automation-id="newPassword" type="password"><input data-automation-id="verifyNewPassword" type="password">
<div style="position:relative;display:inline-block"><div data-automation-id="resetPasswordSave" role="button">Reset Password</div><div data-automation-id="click_filter" id="cf" style="position:absolute;inset:0"></div></div>
<script>document.getElementById('cf').onclick=()=>{const v=[...document.querySelectorAll('input')].map(i=>i.value);localStorage.setItem('t_newpw',JSON.stringify(v));document.body.innerHTML='<h2>Your password has been changed</h2>';};</script>`);
const job = page('<h2>My Information</h2><div data-automation-id="progressBarActiveStep">My Information</div><input data-automation-id="legalNameSection_firstName">');
const stub = (opt) => `
(() => {
  const opt = ${JSON.stringify(opt)};
  const LS = localStorage;
  if (!LS.getItem('t_init')) { LS.setItem('t_init','1'); LS.setItem('t_store', JSON.stringify(opt.store || {})); }
  const read = () => JSON.parse(LS.getItem('t_store') || '{}');
  const push = (k, v) => { const a = JSON.parse(LS.getItem(k) || '[]'); a.push(v); LS.setItem(k, JSON.stringify(a)); };
  window.chrome = { runtime: { lastError: null, id: 'x',
    sendMessage(m, cb) { push('t_msgs', m.type + (m.purpose ? ':' + m.purpose : ''));
      if (m.type === 'LAZY_STUCK_RESTART') return setTimeout(() => cb && cb({ ok: opt.runTab !== false }), 20);
      if (m.type === 'LAZY_WD_VERIFY') { push('t_verify', m); return setTimeout(() => cb && cb(opt.mail === false ? { ok: false, why: 'no Workday email arrived in 2 min' } : { ok: true, url: '${H}/en-US/x/passwordreset/tok123' }), 600); }
      if (m.type === 'LAZY_STUCK_SKIP') { push('t_skip', m.reason); return setTimeout(() => cb && cb({ skipped: true }), 20); }
      cb && setTimeout(() => cb({}), 10); },
    onMessage: { addListener() {} } },
    storage: { local: {
      get(k, cb) { const s = read(); const out = {}; (Array.isArray(k) ? k : typeof k === 'string' ? [k] : Object.keys(k || s)).forEach((x) => { if (x in s) out[x] = s[x]; }); setTimeout(() => cb && cb(out), 5); },
      set(o, cb) { LS.setItem('t_store', JSON.stringify(Object.assign(read(), o))); cb && cb(); }, remove() {} },
      onChanged: { addListener() {} } } };
  self.__lazyDbg = { log(c, l, m) { push('t_log', m); }, snapshot() {}, flush() {} };
})();`;
async function run(b, name, opt, secs) {
  let resetLoads = 0;
  const ctx = await b.newContext();
  const p = await ctx.newPage();
  await p.route('**/*', (r) => { const u = r.request().url(); r.fulfill({ contentType: 'text/html', body: /passwordreset/.test(u) ? (++resetLoads <= (opt.dead || 0) ? resetDead : reset) : /\/login/.test(u) ? signin : job }); });
  await p.addInitScript(stub(opt));
  await p.addInitScript(src);
  await p.goto(H + LOGIN);
  await p.waitForTimeout(secs * 1000);
  const g = await p.evaluate(() => { const j = (k) => JSON.parse(localStorage.getItem(k) || 'null'); return { url: location.href, store: j('t_store'), skip: j('t_skip') || [], msgs: j('t_msgs') || [], verify: j('t_verify') || [], newpw: j('t_newpw'), dead: +(localStorage.getItem('t_deadpress') || 0), email: localStorage.getItem('t_forgotEmail'), log: j('t_log') || [] }; });
  await ctx.close();
  return g;
}
(async () => {
  ok(/otp\.workday\.com/.test(ver) && /purpose === "reset"/.test(ver), 'Gmail search includes otp.workday.com and reset hands the link back');
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const PW = 'Lz-Local-Pw-91!';
  const [a, t, m, n] = await Promise.all([
    run(b, 'works', { store: { lazyAtsPassword: PW, lazyWdSignin: { acme: { failed: ['server'] } } } }, 32),
    run(b, 'tried', { store: { lazyAtsPassword: PW, lazyWdResetTried: { acme: Date.now() } } }, 16),
    run(b, 'nomail', { store: { lazyAtsPassword: PW }, mail: false }, 20),
    run(b, 'notrun', { store: { lazyAtsPassword: PW }, runTab: false }, 16),
  ]);
  const [d1, d9] = await Promise.all([
    run(b, 'dead once', { store: { lazyAtsPassword: PW }, dead: 1 }, 62),
    run(b, 'dead always', { store: { lazyAtsPassword: PW }, dead: 9 }, 115),
  ]);
  // 1. reset works
  ok(a.email === 'alex.example@example.com', 'reset asked for the account email: ' + a.email);
  ok(a.verify.length === 1 && a.verify[0].purpose === 'reset' && a.verify[0].tenant === 'acme', 'Gmail asked for the reset email ' + JSON.stringify(a.verify));
  ok(a.newpw && JSON.parse(JSON.stringify(a.newpw)).every((v) => v === PW) && a.newpw.length === 2, 'both new-password boxes got the LazyApply password ' + JSON.stringify(a.newpw));
  const acc = (a.store.lazyAtsAccounts || {})['workday:acme'];
  ok(acc && acc.password === PW && acc.email === 'alex.example@example.com', 'account saved for the company');
  ok(!(a.store.lazyWdSignin || {}).acme, 'old sign-in failure for the company cleared');
  ok(a.url === H + JOB, 'back on the job after the reset: ' + a.url);
  ok(a.skip.length === 0, 'job not skipped: ' + JSON.stringify(a.skip));
  ok((a.store.lazyWdResetTried || {}).acme > 0, 'reset remembered for the day');
  // 2. already reset today: leaves as before
  ok(t.skip.length === 1 && /wrong email address or password/.test(t.skip[0]) && !t.msgs.some((x) => /VERIFY/.test(x)), 'second reset in a day not tried ' + JSON.stringify(t.skip));
  // 3. no email: leaves saying why
  ok(m.skip.length === 1 && /password reset: no Workday email arrived/.test(m.skip[0]), 'no email: skip says why ' + JSON.stringify(m.skip));
  ok(!(m.store.lazyAtsAccounts || {})['workday:acme'], 'no email: nothing saved');
  // 4. not the run's tab: nothing pressed
  ok(n.skip.length === 1 && !n.email && !n.msgs.some((x) => /VERIFY/.test(x)), 'not a run tab: no reset ' + JSON.stringify(n.skip));
  // 5. reset page ignored the first Submit: loaded again, password sent again, then back to the job
  ok(d1.dead === 1 && d1.newpw && d1.newpw.every((v) => v === PW), 'dead page: Submit sent again after a reload ' + d1.dead + ' ' + JSON.stringify(d1.newpw));
  ok(d1.log.some((x) => /did not answer; loading it again/.test(x)) && d1.log.some((x) => /Workday confirmed the new password/.test(x)), 'dead page: reload and confirmation logged');
  ok(d1.url === H + JOB && d1.skip.length === 0, 'dead page once: back on the job, not skipped ' + d1.url + ' ' + JSON.stringify(d1.skip));
  // 6. reset page never takes it: no sign-in with an untaken password, the job leaves saying why
  ok(d9.dead === 4 && !d9.log.some((x) => /Workday confirmed/.test(x)), 'never taken: 4 tries, never called confirmed ' + d9.dead);
  ok(d9.log.some((x) => /did not take the new password after 4 tries/.test(x)), 'never taken: reason logged ' + JSON.stringify(d9.log.slice(-3)));
  ok(d9.url !== H + JOB, 'never taken: not sent back to sign in as if it worked ' + d9.url);
  await b.close();
  console.log('wdreset: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
