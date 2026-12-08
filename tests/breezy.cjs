// Breezy (atsMulti.js): hidden spam traps (hp_*, .apply-field-extra) never
// filled; salary period set to yearly; work history and education rows added
// from the profile ("add position" / "add education", at most 3); a Submit
// button still on "Submitting..." after 30 s is waited for, not failed.
const { chromium } = require('playwright-core');
const fs = require('fs');
const ext = process.argv[2];
const src = fs.readFileSync(ext + '/atsMulti.js', 'utf8');

const html = (slow) => `
<html><body><h1>Data Engineer</h1>
<form name="applyForm">
 <label for="n">Full Name *</label><input id="n" name="cName" required>
 <label for="e">Email Address *</label><input id="e" name="cEmail" type="email" required>
 <label for="p">Phone Number *</label><input id="p" name="cPhoneNumber" type="tel" required>
 <div class="apply-field-extra" style="position:absolute;left:-5000px"><label for="hp">Website</label><input id="hp" name="hp_url"></div>
 <label for="per">Salary period</label><select id="per" ng-model="candidate.salary.period"><option value="string:hourly">Hourly</option><option value="string:yearly">Yearly</option></select>
 <h3>Work History</h3><ul id="wh"></ul><a href="#" id="addpos">Add Position</a>
 <h3>Education</h3><ul id="ed"></ul><a href="#" id="addedu">Add Education</a>
 <button type="button" id="sub">Submit Application</button>
</form>
<script>
 document.getElementById('addpos').onclick = (ev) => { ev.preventDefault(); const i = document.querySelectorAll('#wh li').length;
   document.getElementById('wh').insertAdjacentHTML('beforeend', '<li ng-repeat="position in candidate.work_history">' + ['company_name','title','summary','date_start','date_end'].map(k => '<label>'+k+'</label><input ng-model="position.'+k+'" name="wh'+i+k+'">').join('') + '</li>'); };
 document.getElementById('addedu').onclick = (ev) => { ev.preventDefault(); const i = document.querySelectorAll('#ed li').length;
   document.getElementById('ed').insertAdjacentHTML('beforeend', '<li ng-repeat="school in candidate.education">' + ['school_name','field_of_study','summary','date_start','date_end'].map(k => '<label>'+k+'</label><input ng-model="school.'+k+'" name="ed'+i+k+'">').join('') + '</li>'); };
 document.getElementById('sub').onclick = () => { const b = document.getElementById('sub'); window.__snap = { hp: document.getElementById('hp').value, per: document.getElementById('per').value,
     wh: [...document.querySelectorAll('#wh li')].map(li => Object.fromEntries([...li.querySelectorAll('input')].map(i => [i.getAttribute('ng-model').split('.')[1], i.value]))),
     ed: [...document.querySelectorAll('#ed li')].map(li => Object.fromEntries([...li.querySelectorAll('input')].map(i => [i.getAttribute('ng-model').split('.')[1], i.value]))) };
   b.textContent = 'Submitting...'; setTimeout(() => { document.querySelector('form').remove(); document.body.insertAdjacentHTML('beforeend', '<h2>Thank you for applying!</h2>'); }, ${slow}); };
</script></body></html>`;

const resume = {
  personalInformation: { firstName: 'Max', lastName: 'Okafor', email: 'm@x.io', phone: '874261508', country: 'Ireland', city: 'Lucan' },
  workExperience: [
    { jobTitle: 'Senior Software Engineer', company: 'Meta', description: 'Built ML systems.', startDate: '2023-01', currentlyWorkHere: true },
    { jobTitle: 'AI Product Manager', company: 'SolimHealth', startDate: '2020-03', endDate: '2022-12-15' },
    { jobTitle: 'Engineer', company: 'A', startDate: '2018-01', endDate: '2019-01' },
    { jobTitle: 'Intern', company: 'B', startDate: '2017-01', endDate: '2017-06' },
  ],
  education: [{ institution: { name: 'Trinity College Dublin' }, degree: { degreeName: 'MSc', specialization: 'Computer Science' }, startDate: '2015-09', endDate: '2016-09' }],
};
function stub(store) {
  return `(() => {
    const S = ${JSON.stringify(store)};
    window.__S = S; window.__msgs = [];
    window.chrome = { runtime: { lastError: null, sendMessage(m, cb) { window.__msgs.push(m.type); const r = m.type==='GET_CURRENT_TAB'?{tabId:7}:{success:true}; cb && setTimeout(()=>cb(r),1); } },
      storage: { local: {
        get(k, cb) { const ks = Array.isArray(k)?k:[k]; const o={}; ks.forEach(x=>{ if(x in S) o[x]=JSON.parse(JSON.stringify(S[x])); }); setTimeout(()=>cb(o),1); },
        set(o, cb) { Object.assign(S, JSON.parse(JSON.stringify(o))); cb && setTimeout(cb,1); },
        remove(k, cb) { (Array.isArray(k)?k:[k]).forEach(x=>delete S[x]); cb && setTimeout(cb,1); } } } };
    globalThis.__lazyResumeFetch = async () => ({ ok: true, json: async () => ({ data: { resumeId: 'r1', resumeName: 'P', resume_data: ${JSON.stringify(resume)} } }) });
  })();`;
}
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function scenario(name, slow) {
    const ctx = await b.newContext(); const pg = await ctx.newPage();
    const url = 'https://acme.breezy.hr/p/' + name + '-data-engineer/apply';
    await pg.route('**/*', (r) => {
      const u = r.request().url();
      if (u.startsWith('https://acme.breezy.hr/')) return r.fulfill({ contentType: 'text/html', body: html(slow) });
      if (u.includes('saveQuestionsV2')) { const q = JSON.parse(r.request().postData()).questions; return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ answers: q.map((x) => ({ id: x.id, answer: /website/i.test(x.question) ? 'https://spam.example' : 'x' })) }) }); }
      return r.fulfill({ status: 204, body: '' });
    });
    await pg.addInitScript(stub({ automationTabId: 7, token: 't', resumeMeta: { resumeId: 'r1' }, applicationSessionId: 's1',
      applicationState: { isAutomationActive: true, currentIndex: 0, links: [{ url, title: 'Data Engineer', companyName: 'Acme' }, { url: 'https://acme.breezy.hr/p/next' }] } }));
    await pg.addInitScript(src);
    const t0 = Date.now();
    await pg.goto(url);
    await pg.waitForFunction(() => window.__msgs.includes('OPEN_NEXT_LINK') || window.__msgs.includes('AUTOMATION_COMPLETE'), null, { timeout: 150000 });
    const r = await pg.evaluate(() => ({ S: window.__S, snap: window.__snap }));
    r.secs = (Date.now() - t0) / 1000;
    await ctx.close();
    return r;
  }
  const [s, q] = await Promise.all([scenario('slow', 38000), scenario('quick', 800)]);
  const L = (r) => r.S.applicationState.links[0];
  ok(q.snap && q.snap.hp === '', 'spam trap hp_url left empty: ' + (q.snap && q.snap.hp));
  ok(q.snap && q.snap.per === 'string:yearly', 'salary period yearly: ' + (q.snap && q.snap.per));
  ok(q.snap && q.snap.wh.length === 3, 'three work history rows: ' + (q.snap && q.snap.wh.length));
  const w = (q.snap && q.snap.wh[0]) || {};
  ok(w.company_name === 'Meta' && w.title === 'Senior Software Engineer' && w.date_start === '2023-01-01' && w.date_end === '', 'current job row: ' + JSON.stringify(w));
  const w2 = (q.snap && q.snap.wh[1]) || {};
  ok(w2.date_start === '2020-03-01' && w2.date_end === '2022-12-15', 'past job dates: ' + JSON.stringify(w2));
  const e = (q.snap && q.snap.ed[0]) || {};
  ok(q.snap && q.snap.ed.length === 1 && e.school_name === 'Trinity College Dublin' && e.field_of_study === 'Computer Science' && e.summary === 'MSc' && e.date_end === '2016-09-01', 'education row: ' + JSON.stringify(e));
  ok(L(q).status === 'completed', 'quick submit applied: ' + L(q).status + ' ' + (L(q).error || ''));
  ok(L(s).status === 'completed', 'Submit still "Submitting..." at 30 s, done at 38 s: applied, not "No confirmation": ' + L(s).status + ' ' + (L(s).error || ''));
  ok(s.secs > 37, 'waited for the slow send: ' + s.secs);
  await b.close();
  console.log('breezy: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((x) => { console.error(x); process.exit(1); });
