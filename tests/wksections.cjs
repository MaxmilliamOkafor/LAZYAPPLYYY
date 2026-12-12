// Workable: Experience / Education sections filled from the profile
// ("Add Experience" -> fields -> Save), dates typed as MMYYYY, at most 3,
// a section Workable already filled from the CV left alone.
const { chromium } = require('playwright-core');
const fs = require('fs');
const ext = process.argv[2];
const src = fs.readFileSync(ext + '/workableAts.js', 'utf8');

const page = (prefilled) => `
<html><body><h1>Data Engineer</h1>
<div role="dialog">
<form data-ui="application-form">
 <label for="firstname">First name*</label><input id="firstname" name="firstname" required>
 <label for="lastname">Last name*</label><input id="lastname" name="lastname" required>
 <label for="email">Email*</label><input id="email" name="email" type="email" required>
 <label for="phone">Phone*</label><input id="phone" name="phone" type="tel" required>
 <div><div><h3>Experience</h3><button type="button" data-ui="add-section" aria-label="Add Experience">+ Add</button><ul id="exp">${prefilled ? '<li data-ui="edit-section">Parsed from CV</li>' : ''}</ul></div></div>
 <div><div><h3>Education</h3><button type="button" data-ui="add-section" aria-label="Add Education">+ Add</button><ul id="edu"></ul></div></div>
 <div id="editor"></div>
 <button type="button" data-ui="application-form-submit">Submit application</button>
</form></div>
<script>
 window.__saved = { exp: [], edu: [] };
 const ed = document.getElementById('editor');
 function open(kind) {
   const f = kind === 'exp' ? ['title','company','summary','start_date','end_date'] : ['school','degree','field_of_study','start_date','end_date'];
   ed.innerHTML = f.map(n => '<label>'+n+'</label>' + (n==='summary' ? '<textarea name="summary"></textarea>' : '<input name="'+n+'">')).join('') +
     (kind==='exp' ? '<div role="checkbox" id="current" aria-checked="false">Current</div>' : '') +
     '<button type="button" data-ui="cancel-section">Cancel</button><button type="button" data-ui="save-section">Save</button>';
   const cur = ed.querySelector('#current'); if (cur) cur.onclick = () => cur.setAttribute('aria-checked', cur.getAttribute('aria-checked') === 'true' ? 'false' : 'true');
   ed.querySelector('[data-ui=save-section]').onclick = () => {
     const v = {}; ed.querySelectorAll('[name]').forEach(e => v[e.name] = e.value);
     if (cur) v.current = cur.getAttribute('aria-checked');
     window.__saved[kind].push(v);
     document.getElementById(kind).insertAdjacentHTML('beforeend', '<li data-ui="edit-section">' + (v.title || v.school) + '</li>');
     ed.innerHTML = '';
   };
 }
 document.querySelector('[aria-label="Add Experience"]').onclick = () => open('exp');
 document.querySelector('[aria-label="Add Education"]').onclick = () => open('edu');
 document.querySelector('[data-ui=application-form-submit]').onclick = () => { window.__exp = window.__saved; document.body.insertAdjacentHTML('beforeend','<div data-ui="application-submitted">Thank you for applying</div>'); document.querySelector('form').remove(); };
</script></body></html>`;

const resume = {
  personalInformation: { firstName: 'Max', lastName: 'Okafor', email: 'm@x.io', phone: '874261508', country: 'Ireland', city: 'Lucan' },
  workExperience: [
    { jobTitle: 'Senior Software Engineer', company: 'Meta', description: 'Built ML systems.', startDate: '2023-01-01', currentlyWorkHere: true },
    { jobTitle: 'AI Product Manager', company: 'SolimHealth', description: 'Led AI products.', startDate: '2020-03', endDate: '2022-12-01' },
    { jobTitle: 'Engineer', company: 'A', startDate: '2018-01', endDate: '2019-01' },
    { jobTitle: 'Intern', company: 'B', startDate: '2017-01', endDate: '2017-06' },
  ],
  education: [{ institution: { name: 'Trinity College Dublin' }, degree: { degreeName: 'MSc', specialization: ['Computer Science'] }, startDate: '2015-09', endDate: '2016-09' }],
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
  async function scenario(name, prefilled) {
    const ctx = await b.newContext(); const pg = await ctx.newPage();
    const url = 'https://jobs.workable.com/view/SEC' + name + '/data-engineer';
    await pg.route('**/*', (r) => r.request().url().startsWith('https://jobs.workable.com/view/SEC') ? r.fulfill({ contentType: 'text/html', body: page(prefilled) }) : r.fulfill({ status: 204, body: '' }));
    await pg.addInitScript(stub({ automationTabId: 7, token: 't', resumeMeta: { resumeId: 'r1' }, applicationSessionId: 's1',
      applicationState: { isAutomationActive: true, currentIndex: 0, links: [{ url, title: 'Data Engineer', companyName: 'Acme' }, { url: 'https://jobs.workable.com/view/NEXT/x' }] } }));
    await pg.addInitScript(src);
    await pg.goto(url);
    await pg.waitForFunction(() => window.__msgs.includes('OPEN_NEXT_LINK') || window.__msgs.includes('AUTOMATION_COMPLETE'), null, { timeout: 120000 });
    const r = await pg.evaluate(() => ({ S: window.__S, saved: window.__exp || window.__saved }));
    await ctx.close();
    return r;
  }
  const [a, p] = await Promise.all([scenario('A', false), scenario('P', true)]);
  const L = (r) => r.S.applicationState.links[0];
  ok(L(a).status === 'completed', 'applied: ' + L(a).status + ' ' + (L(a).error || ''));
  ok(a.saved.exp.length === 3, 'three experience entries (profile has 4): ' + a.saved.exp.length);
  const m = a.saved.exp[0] || {};
  ok(m.title === 'Senior Software Engineer' && m.company === 'Meta' && m.summary === 'Built ML systems.', 'first job fields: ' + JSON.stringify(m));
  ok(m.start_date === '012023' && m.current === 'true' && !m.end_date, 'current job: start 012023, Current ticked, no end: ' + JSON.stringify(m));
  const s = a.saved.exp[1] || {};
  ok(s.start_date === '032020' && s.end_date === '122022' && s.current === 'false', 'past job dates MMYYYY: ' + JSON.stringify(s));
  ok(a.saved.edu.length === 1 && a.saved.edu[0].school === 'Trinity College Dublin' && a.saved.edu[0].degree === 'MSc' && a.saved.edu[0].field_of_study === 'Computer Science' && a.saved.edu[0].start_date === '092015' && a.saved.edu[0].end_date === '092016', 'education: ' + JSON.stringify(a.saved.edu));
  ok(L(p).status === 'completed' && p.saved.exp.length === 0, 'experience already filled from the CV: left alone (' + p.saved.exp.length + ')');
  ok(p.saved.edu.length === 1, 'education still added when only experience was prefilled');
  await b.close();
  console.log('wksections: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((x) => { console.error(x); process.exit(1); });
