// A whole run of the real extension over pretend Greenhouse jobs (22 Dec 2026 run): a link that jumps
// to the company's site, one whose form is gone, a German form, "please try again", an e-mailed code.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1';
const { chromium } = require('playwright-core'); const os = require('os'), fs = require('fs'), path = require('path');
const L = require('./_lib.cjs'), { ok } = L;
const form = (co, id, o = {}) => `<!doctype html><html><head><title>Job Application for Engineer at ${co}</title></head><body><h1>Engineer</h1><div class="job__location">Dublin, Ireland</div>${o.apply ? '<button type="button">' + o.apply + '</button>' : ''}
<p>${'We build tools for people who build things. '.repeat(12)}</p>
<form id="application-form"><div class="field"><label for="first_name">${o.de ? 'Vorname' : 'First Name'}*</label><input id="first_name" type="text" aria-required="true"></div>
<div class="field"><label for="last_name">${o.de ? 'Nachname' : 'Last Name'}*</label><input id="last_name" type="text" aria-required="true"></div>
<div class="field"><label for="email">${o.de ? 'E-Mail' : 'Email'}*</label><input id="email" type="text" aria-required="true"></div>
<div id="err" role="alert"></div><div id="code"></div><button type="submit" class="btn">${o.de ? 'Bewerbung einreichen' : 'Submit application'}</button></form>
<script>let n=0;const done=()=>{location.href=${JSON.stringify(o.embed ? 'https://job-boards.greenhouse.io/embed/job_app/confirmation?for=' + co + '&token=' + id : 'https://job-boards.greenhouse.io/' + co + '/jobs/' + id + '/confirmation')}};
document.querySelector('form').addEventListener('submit',(e)=>{e.preventDefault();n++;fetch('https://log.test/'+${JSON.stringify(co)}+'?n='+n+'&f='+encodeURIComponent(document.getElementById('first_name').value));
${o.fail ? `if(n<=${o.fail}){document.getElementById('err').textContent='There was an error processing your application. Please try again.';return;}` : ''}
${o.code ? `if(!document.getElementById('security-input-0')){document.getElementById('code').innerHTML='<p>A verification code was sent to you. To submit your application, enter the 8-character code to confirm you\\'re a human.</p>'+Array.from({length:8},(_,i)=>'<input maxlength="1" id="security-input-'+i+'">').join('');${o.user ? "setTimeout(()=>{document.querySelectorAll('[id^=security-input]').forEach(x=>x.value='a');document.querySelector('form').requestSubmit();},9000);" : ''}return;}if(Array.from(document.querySelectorAll('[id^=security-input]')).some(x=>!x.value))return;` : ''}
setTimeout(done,${o.slow || 300});});</script></body></html>`;
const ALL = [['jumpco', 101], ['goneco', 102], ['deco', 103, { de: true, apply: 'Get the job' }], ['againco', 104, { fail: 1, slow: 7000 }], ['errco', 105, { fail: 9 }], ['codeco', 106, { code: true }], ['typedco', 108, { code: true, user: true }], ['lastco', 107]];
// Two short runs side by side, and one with a Workday job in the list (jobs then run in two tabs).
async function run(names, mixed) {
  const JOBS = names.map((n) => ALL.find((x) => x[0] === n));
  const src = path.resolve(process.argv[2]), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lz-')), ext = path.join(dir, 'ext');
  fs.cpSync(src, ext, { recursive: true });
  // The code wait is 3 minutes; 30 s here.
  { const f = path.join(ext, 'atsControls.js'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('self.__lazyCodeMs || 180000', '30000')); }
  const c = await chromium.launchPersistentContext(path.join(dir, 'p'), { executablePath: process.env.CHROMIUM_PATH, headless: false, args: ['--headless=new', '--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + ext, '--load-extension=' + ext] });
  const sent = [], opened = [];
  const html = (r, body, status) => r.fulfill({ status: status || 200, contentType: 'text/html; charset=utf-8', body });
  const json = (r, o) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(o) });
  await c.route('**/*', (r) => {
    const q = r.request(), u = new URL(q.url());
    if (!/^https?:$/.test(u.protocol)) return r.continue();
    if (u.hostname === 'log.test') { sent.push(u.pathname.slice(1) + ' ' + u.search); return json(r, {}); }
    if (u.hostname === 'backend.lazyapply.com') {
      if (/get-questions/.test(u.pathname)) return json(r, { textInputQuestions: [], textareaQuestions: [], radioInputQuestions: [], checkboxInputQuestions: [], resumeFileInputQuestions: [], coverLetterFileInputQuestions: [], numberInputQuestions: [], selectQuestions: [] });
      if (/\/resume\//.test(u.pathname)) return json(r, { data: { ...L.PROFILE.resume_data, personalInformation: { ...L.PROFILE.resume_data.personalInformation, email: 'alex@example.test' }, resumeId: 'x', resumeName: 'Alex', mainFileDetails: { originalname: 'cv.pdf', location: 'https://files.test/cv.pdf' } } });
      return json(r, { success: true, data: [], answers: [] });
    }
    if (/details$/.test(u.pathname)) return json(r, { user: { v2Id: 'x' } });
    if (u.hostname === 'app.lazyapply.com') return html(r, '<h1>Dashboard</h1>');
    if (u.hostname === 'careers.jumpco.test') return html(r, '<h1>Our own careers site</h1>');
    if (/greenhouse\.io$/.test(u.hostname) && (q.resourceType() === 'document' || /embed/.test(u.pathname))) {
      if (/confirmation/.test(u.pathname)) return html(r, '<h1>Thank you for applying</h1><p>Your application has been received.</p>');
      if (/^\/embed\/job_app/.test(u.pathname)) { const co = u.searchParams.get('for'); opened.push('embed ' + co); return co === 'jumpco' ? html(r, form(co, 101, { embed: true })) : html(r, 'Not found', 404); }
      const m = /^\/([^/]+)\/jobs\/(\d+)/.exec(u.pathname);
      if (m) { const j = JOBS.find((x) => x[0] === m[1]); opened.push(m[1]); if (m[1] === 'jumpco' || m[1] === 'goneco') return r.fulfill({ status: 302, headers: { location: m[1] === 'jumpco' ? 'https://careers.jumpco.test/?gh_jid=101' : 'https://job-boards.greenhouse.io/goneco?error=true' } }); return html(r, form(j[0], j[1], j[2])); }
      return html(r, '<h1>Current openings</h1>');
    }
    return r.fulfill({ status: 204, body: '' });
  });
  const w = c.serviceWorkers()[0] || (await c.waitForEvent('serviceworker', { timeout: 20000 }));
  for (let i = 0; i < 40 && !(await w.evaluate(() => !!(self.chrome && chrome.storage && chrome.storage.local)).catch(() => false)); i++) await new Promise((r) => setTimeout(r, 250));
  await w.evaluate((prof) => chrome.storage.local.set({ token: 't', lazyAnswerProfile: prof, lazyAutomationSpeed: 3 }), L.PROFILE);
  // The run's tab is there already: one the extension opens itself starts loading before this test can answer for the site.
  const tab = await c.newPage(); await tab.goto('https://app.lazyapply.com/tab');
  await w.evaluate(async () => { const t = (await chrome.tabs.query({})).find((x) => /\/tab$/.test(x.url || x.pendingUrl || '')); await chrome.storage.local.set({ automationTabId: t.id }); });
  // The dashboard starts a run from its own page.
  const p = await c.newPage(); await p.goto('https://app.lazyapply.com/dashboard');
  await p.evaluate(([jobs, id, mixed]) => {
    chrome.runtime.sendMessage(id, { type: 'START_AUTOMATION', data: jobs.map(([co, id]) => ({ companyName: co, title: 'Engineer', jobId: String(id), link: 'https://job-boards.greenhouse.io/' + co + '/jobs/' + id })).concat(mixed ? [{ companyName: 'wdco', title: 'Engineer', jobId: 'R1', link: 'https://wdco.wd3.myworkdayjobs.com/en-US/x/job/Dublin/Engineer_R1' }] : []), resumeMeta: { v2Id: 'x', resumeId: 'x' }, sessionId: 's' });
  }, [JOBS, w.url().split('/')[2], !!mixed]);
  const seen = {}, t0 = Date.now();
  let quiet = 0;
  while (Date.now() - t0 < 150000 && quiet < 3 && (opened.length || Date.now() - t0 < 25000)) {
    await new Promise((r) => setTimeout(r, 700));
    // One run, or one list per tab (applicationState, applicationState_<tab> ...).
    const lists = await w.evaluate(async () => { const a = await chrome.storage.local.get(null), out = []; for (const k of Object.keys(a)) { const v = a[k]; const m = v && (v.links ? v : v.master && v.links ? v : null); if (m && Array.isArray(m.links) && m.links[0] && m.links[0].url) out.push({ on: !!m.isAutomationActive, links: m.links.map((l) => [l.companyName, l.status, l.error || ((m.skippedLinks || []).find((x) => x.url === l.url) || {}).reason || '']) }); } return out; });
    for (const l of lists) for (const [co, st, why] of l.links) if (/completed|skipped|failed/.test(st)) seen[co] = { st, why: why || (seen[co] || {}).why || '' };
    quiet = !lists.length || JOBS.every(([co]) => seen[co] || (co === 'lastco' && sent.some((x) => x.startsWith('lastco')))) ? quiet + 1 : 0;
  }
  await c.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
  if (process.env.SHOW) console.log(names.join(), Math.round((Date.now() - t0) / 1000) + 's', JSON.stringify(seen), sent.join(' ; '), '|', opened.join());
  return { sent, opened, n: (co) => sent.filter((x) => x.startsWith(co + ' ')).length, st: (co) => (seen[co] || {}).st || '', why: (co) => { const x = seen[co] || {}; return (x.st || 'nothing') + ' | ' + (x.why || ''); } };
}
(async () => {
  const [a, b, k, e, m] = await Promise.all([run(['jumpco', 'goneco', 'deco', 'lastco']), run(['againco', 'typedco', 'lastco']), run(['codeco', 'lastco']), run(['errco', 'lastco']), run(['jumpco', 'goneco'], true)]);
  ok(a.st('jumpco') === 'completed' && a.n('jumpco') === 1, 'a link that jumps to the company site is applied to on its Greenhouse form: ' + a.why('jumpco'));
  ok(/^skipped \| Job closed/.test(a.why('goneco')), 'a job without a form is reported as closed: ' + a.why('goneco'));
  ok(a.st('deco') === 'completed' && a.n('deco') === 1, 'a form with a German Submit button is sent once: ' + a.why('deco') + ' x' + a.n('deco'));
  ok(b.st('againco') === 'completed' && b.n('againco') === 2, '"please try again": pressed once more and sent: ' + b.why('againco') + ' x' + b.n('againco'));
  ok(e.st('errco') === 'skipped' && e.n('errco') === 2, 'never more than one more press: ' + e.why('errco') + ' x' + e.n('errco'));
  ok(k.st('codeco') === 'skipped' && /e-mailed a code/.test(k.why('codeco')) && k.n('codeco') === 1, 'an e-mailed code waits for the user, then says so: ' + k.why('codeco') + ' x' + k.n('codeco'));
  ok(b.st('typedco') === 'completed', 'the code typed by the user: the application is recorded as sent: ' + b.why('typedco'));
  ok(a.n('lastco') === 1 && b.n('lastco') === 1 && e.n('lastco') === 1 && k.n('lastco') === 1, 'the runs go on after all of these');
  ok(m.n('jumpco') === 1 && m.opened.includes('embed jumpco'), 'with Workday in the list (two tabs): the jumping link is applied to as well: ' + m.why('jumpco'));
  ok(/Job closed/.test(m.why('goneco')), 'two tabs: a job without a form is reported as closed: ' + m.why('goneco'));
  ok([a, b, k, e, m].every((x) => x.sent.every((y) => /f=Alex/.test(y))), 'every form was filled before it was sent');
  L.done('ghrun');
})().catch((e) => { console.error(e); process.exit(1); });
