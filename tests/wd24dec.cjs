// Workday, 23 Dec 2026 run: sign-in left before anything was typed, a long page
// left while it was being filled, a finished run still asking to skip, today's
// date with a curly apostrophe, a reset page that needs a moment, a refused reset.
const L = require('./_lib.cjs'), { ok } = L; const ext = process.argv[2];
const H = 'https://acme.wd1.myworkdayjobs.com', JOB = H + '/en-US/x/job/Dublin/Engineer_JR1/apply/applyManually';
(async () => {
  const b = await L.launch();
  const p = await L.open(b, JOB, '<h2>My Experience</h2><button aria-haspopup="listbox" id="deg">Select One</button><input><input>', [ext + '/workdayStuck.js']);
  const r = await p.evaluate(() => {
    const G = window.__lazyStuck, S = 1000, P = (o) => Object.assign({ key: 'k', step: 'st', auth: false, refused: '', errors: '', dead: '', submitted: false }, o), out = {};
    // DXC: "valid email" stands there on arrival; Create Account opened at 20 s, typing at 24 s.
    let s = G.fresh(0); const E = 'Error: Please enter a valid email address';
    G.step(s, P({ key: 'signin', auth: true, errors: E }), 0); s.busy = 20 * S;
    out.dxc = [G.step(s, P({ key: 'create', auth: true, errors: E }), 21 * S), G.step(s, P({ key: 'create', auth: true, errors: E }), 26 * S)];
    out.dxcLater = G.step(s, P({ key: 'create', auth: true, errors: E }), 40 * S);
    // A drop-down chosen is progress.
    const k1 = G.probe(document).key; document.getElementById('deg').textContent = "Bachelor's Degree"; out.list = k1 !== G.probe(document).key;
    // The same few states again and again with an error shown: a loop, ended after 4 min.
    s = G.fresh(0); let why = '', t = 0;
    for (; t < 600 && !why; t += 3) { s.busy = t * S; why = G.step(s, P({ key: 'k' + (t / 3) % 2, errors: 'Err ' + (t / 3) % 2 }), t * S); }
    out.loop = [why, t];
    // New values all the time: never left.
    s = G.fresh(0); why = ''; for (t = 0; t < 600 && !why; t += 3) { s.busy = t * S; why = G.step(s, P({ key: 'n' + t }), t * S); } out.busy = why;
    return out;
  });
  ok(!r.dxc[0] && !r.dxc[1], 'sign-in: an email error from before typing does not end the job: ' + JSON.stringify(r.dxc));
  ok(/sign-in/.test(r.dxcLater), 'sign-in: the same error 14 s after the screen changed does');
  ok(r.list, 'choosing in a Workday list counts as progress');
  ok(/same step/.test(r.loop[0]) && r.loop[1] < 300, 'the same answers over and over end after 4 min: ' + JSON.stringify(r.loop));
  ok(r.busy === '', 'a page still being filled with new answers is not left');
  await p.close();

  const fld = `<div data-automation-id="formField-x"><label>Please select today\u2019s date below*</label><input data-automation-id="dateSectionMonth-input" value="12"><input data-automation-id="dateSectionDay-input"><input data-automation-id="dateSectionYear-input" value="2026"><div data-automation-id="errorMessage">Invalid Date: 12//2026</div></div>`;
  const d = await L.open(b, JOB, '<h2>Application Questions</h2>' + fld, [ext + '/answerFix.js', ext + '/wdSource.js']);
  await d.waitForTimeout(9000);
  const day = await d.evaluate(() => document.querySelector('[data-automation-id="dateSectionDay-input"]').value);
  ok(+day === new Date().getDate(), 'today\u2019s date (curly apostrophe) gets its day: ' + JSON.stringify(day));
  await d.close();

  // A reset page that takes the password only once it has noticed the typing, and only from the button itself.
  const drive = async (html, stage, path, secs) => {
    const c = await b.newContext(), q = await c.newPage();
    await q.route('**/*', (x) => (x.request().resourceType() === 'document' ? x.fulfill({ contentType: 'text/html', body: html }) : x.fulfill({ status: 204, body: '' })));
    await q.addInitScript(L.stub);
    await q.addInitScript((st) => { window.__log = JSON.parse(sessionStorage.getItem('t_log') || '[]'); self.__lazyDbg = { log(c, l, m) { window.__log.push(m); sessionStorage.setItem('t_log', JSON.stringify(window.__log)); }, snapshot() {}, flush() {} };
      window.chrome.storage.local.get = (k, cb) => cb({ lazyAtsPassword: 'Test-Pw-1!' }); window.chrome.runtime.sendMessage = (m, cb) => { if (m.type !== 'LAZY_WD_VERIFY') cb && cb({}); };
      if (!sessionStorage.getItem('t_i')) { sessionStorage.setItem('t_i', '1'); sessionStorage.setItem('lazyWdReset', JSON.stringify({ stage: st, tenant: 'acme', email: 'alex@example.com', back: location.origin + '/en-US/x/job/a', at: Date.now(), since: Date.now() })); } }, stage);
    await q.goto(H + path); await q.addScriptTag({ path: ext + '/workdayStuck.js' });
    await q.waitForTimeout(secs * 1000);
    const o = await q.evaluate(() => ({ log: window.__log, took: window.__took || 0 })); await c.close(); return o;
  };
  const slow = `<h2>Reset</h2><input type="password"><input type="password"><div style="position:relative"><button data-automation-id="resetPasswordSave" id="s">Reset Password</button><div data-automation-id="click_filter" style="position:absolute;inset:0">.</div></div>
<script>let seen=0;document.querySelectorAll('input').forEach(i=>i.addEventListener('input',()=>setTimeout(()=>{seen=1},500)));document.getElementById('s').addEventListener('click',()=>{if(seen){window.__took=1;document.body.innerHTML='<h2>Your password has been changed</h2>';}});</script>`;
  const [a, n] = await Promise.all([drive(slow, 'link', '/en-US/x/passwordreset/t1', 9), drive('<h2>Forgot</h2><div role="alert">Failed to initiate password reset, please contact administrator</div>', 'mail', '/en-US/x/login', 4)]);
  ok(a.took === 1, 'reset: the button is pressed again on the same page until Workday takes it');
  ok(n.log.some((m) => /would not send a reset email/.test(m)), 'reset: "contact administrator" ends it at once: ' + JSON.stringify(n.log).slice(0, 160));

  // The run is over: asked three times, then quiet.
  const z = await b.newPage(); await z.clock.install();
  await z.route('**/*', (x) => (x.request().resourceType() === 'document' ? x.fulfill({ contentType: 'text/html', body: '<h2>My Information</h2><input>' }) : x.fulfill({ status: 204, body: '' })));
  await z.addInitScript(L.stub); await z.addInitScript(() => { window.__asked = 0; window.chrome.runtime.sendMessage = (m, cb) => { if (m.type === 'LAZY_STUCK_SKIP') { window.__asked++; cb && cb({ skipped: false, why: 'not the automation tab' }); } else cb && cb({}); }; });
  await z.goto(JOB); await z.addScriptTag({ path: ext + '/workdayStuck.js' });
  await z.clock.runFor(15 * 60000);
  const asked = await z.evaluate(() => window.__asked);
  ok(asked === 3, 'a finished run is asked three times to skip, not for ever: ' + asked);
  await b.close(); L.done('wd24dec');
})().catch((e) => { console.error(e); process.exit(1); });
