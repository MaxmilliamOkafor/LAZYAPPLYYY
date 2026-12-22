// 14 Dec live run (Genesys, Regeneron): after a good reset Workday's Sign In page
// shows "Password has been reset" in an alert box; LazyApply read it as a refusal.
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
<script>document.getElementById('cf').onclick=()=>{const v=[...document.querySelectorAll('input')].map(i=>i.value);localStorage.setItem('t_newpw',JSON.stringify(v));location.href='/en-US/x/login?ok=1&redirect='+encodeURIComponent('/en-US/x/job/Dublin/Data-Engineer_JR1/apply/applyManually');};</script>`);
const signinOk = page(`<h2>Sign In</h2><div data-automation-id="signInContent"><div role="alert" data-automation-id="errorMessage">Password has been reset</div>
<input data-automation-id="email" value=""><input data-automation-id="password" type="password" value="">
<div data-automation-id="signInSubmitButton" role="button">Sign In</div><button data-automation-id="forgotPasswordLink">Forgot your password?</button></div>`);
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
  await p.route('**/*', (r) => { const u = r.request().url(); r.fulfill({ contentType: 'text/html', body: /passwordreset/.test(u) ? (++resetLoads <= (opt.dead || 0) ? resetDead : reset) : /\/login\?ok=1/.test(u) ? signinOk : /\/login/.test(u) ? signin : job }); });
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
  const a = await run(b, 'works', { store: { lazyAtsPassword: PW } }, 40);
  ok(a.newpw && a.newpw.length === 2 && a.newpw.every((v) => v === PW), 'new password typed ' + JSON.stringify(a.newpw));
  ok(a.log.some((x) => /Workday confirmed the new password/.test(x)), 'confirmation seen');
  ok(!a.log.some((x) => /did not take the new password/.test(x)), '"Password has been reset" is not read as a refusal ' + JSON.stringify(a.log.slice(-3)));
  ok(a.log.some((x) => /password reset done; back to the job/.test(x)), 'went back to the job ' + JSON.stringify(a.log.slice(-3)));
  ok(a.url === H + JOB, 'on the job after the reset: ' + a.url);
  ok(a.skip.length === 0, 'job not skipped: ' + JSON.stringify(a.skip));
  await b.close();
  console.log('wdresetmsg: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
