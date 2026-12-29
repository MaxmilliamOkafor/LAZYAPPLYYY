// Max's run of 28 Dec 2026 (0.10.16): what lost jobs, each on a small copy of the page.
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path');
const E = path.resolve(process.argv[2]);
const rd = (f) => fs.readFileSync(E + '/' + f, 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const PROF = { resume_data: { personalInformation: { city: 'Lucan', state: 'Dublin', country: 'Ireland' }, miscellaneous: { willingToRelocation: 'Yes', highestEducationLevel: "Master's Degree" }, workExperience: [], languages: [],
  education: [{ institution: { name: 'Imperial College London' }, degree: { degreeName: 'Master of Science in Artificial Intelligence and Machine Learning', specialization: [] } }, { institution: { name: 'University of Derby' }, degree: { degreeName: 'Bachelor of Science in Computer Science', specialization: [] } }],
  skills: ['Python', 'SQL', 'Data Analysis'].map((skill) => ({ skill, experience: '9' })) } };
const stub = `window.chrome={runtime:{lastError:null,id:'x',getURL:(x)=>x,sendMessage(m,cb){cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){const v={lazyAnswerProfile:${JSON.stringify(PROF)}};if(cb)cb(v);return Promise.resolve(v)},set(o,cb){cb&&cb();return Promise.resolve()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
async function open(b, url, html, files) {
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await p.addInitScript(stub);
  await p.goto(url);
  for (const f of files) await p.addScriptTag({ content: rd(f) });
  return p;
}
// Citi: the first school is a search box, still empty; the second one names nothing yet.
const search = (id, lab, list, star, delay) => `<div data-automation-id="formField-${id}"><label for="${id}">${lab}${star ? '*' : ''}</label><div class="pick"></div><div data-automation-id="multiSelectContainer"><input id="${id}" data-automation-id="searchBox"></div><script>(()=>{const L=${JSON.stringify(list)},box=document.getElementById(${JSON.stringify(id)});let lb;
 const shut=()=>{if(lb)lb.remove();lb=null};box.addEventListener('keydown',(e)=>{if(e.key==='Escape')return shut();if(e.key!=='Enter')return;shut();const q=box.value.toLowerCase();setTimeout(()=>{shut();lb=document.createElement('div');lb.setAttribute('role','listbox');document.body.appendChild(lb);const h=L.filter(x=>x.toLowerCase().includes(q));if(!h.length)lb.textContent='No Items.';h.forEach(x=>{const o=document.createElement('div');o.setAttribute('role','option');o.setAttribute('data-automation-id','promptOption');o.setAttribute('data-automation-label',x);o.textContent=x;o.onclick=()=>{box.closest('[data-automation-id^=formField]').querySelector('.pick').innerHTML='<div data-automation-id="selectedItem" title="'+x+'">'+x+'</div>';box.value='';shut()};lb.appendChild(o)})},${delay})})})()</script></div>`;
const DEG = ['Select One', 'B.A.', 'BE / B. Tech', 'MCA', 'M. Tech', 'High School Diploma / G.E.D.', 'Ph.D', 'B.S.', 'No Degree', 'M.S. / M.B.A.', 'A.S.'];
const degree = (n, shown) => `<div data-automation-id="formField-degree"><label for="education-${n}--degree">Degree*</label><button id="education-${n}--degree" name="degree" aria-haspopup="listbox" aria-invalid="true">${shown}</button></div>`;
const degJs = `<script>document.querySelectorAll('button[aria-haspopup=listbox]').forEach((b)=>b.addEventListener('click',()=>{const old=document.getElementById('dl');if(old){old.remove();return}const lb=document.createElement('ul');lb.id='dl';lb.setAttribute('role','listbox');document.body.appendChild(lb);${JSON.stringify(DEG)}.forEach(t=>{const o=document.createElement('li');o.setAttribute('role','option');o.innerHTML='<div data-automation-id="promptOption" data-automation-label="'+t+'">'+t+'</div>';o.firstChild.onclick=()=>{b.textContent=t;lb.remove()};lb.appendChild(o)})}))</script>`;
const wd = `<html><body><div data-automation-id="errorMessage">Error: The field School or University is required and must have a value.</div>
<div>${search('education-106--school', 'School or University', ['Imperial College', 'Imperial Valley College'], true, 600)}${degree(106, 'Select One')}${search('education-106--fieldOfStudy', 'Field of Study', ['Biology', 'Chemistry', 'Geography', 'History'], false, 2500)}</div>
<div>${search('education-115--school', 'School or University', ['University of Derby'], true, 600)}${degree(115, 'M.S. / M.B.A.')}</div>
${search('skills', 'Type to Add Skills', ['Python', 'SQL', 'SQL Server', 'Data Analysis'], true, 500)}${degJs}</body></html>`;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  try {
    // The profile copy the fillers read holds the skills.
    ok(/lazyAnswerProfile: \{ resume_data: \{[^}]*\bskills: data\.skills/.test(rd('atsControls.js').replace(/\{\}/g, '')), 'skills are saved with the profile copy');
    const p = await open(b, 'https://citi.wd5.myworkdayjobs.com/en-US/2/job/Warsaw/X_1/apply/applyManually', wd, ['answerFix.js', 'wdSource.js']);
    await p.evaluate(() => { for (const [id, v] of [['education-106--school', 'Imperial College London'], ['education-106--fieldOfStudy', 'Artificial Intelligence and Machine Learning'], ['education-115--school', 'University of Derby']]) { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } });
    const read = () => p.evaluate(() => ({ s1: (document.querySelector('[data-automation-id="formField-education-106--school"] [data-automation-id=selectedItem]') || {}).title, d1: document.getElementById('education-106--degree').textContent, d2: document.getElementById('education-115--degree').textContent, sk: (document.querySelector('[data-automation-id="formField-skills"] [data-automation-id=selectedItem]') || {}).title }));
    const t0 = Date.now(); let r = {}, at = {};
    while (Date.now() - t0 < 60000) { r = await read(); for (const k in r) if (!at[k] && r[k] && (k !== 'd1' || r.d1 !== 'Select One') && (k !== 'd2' || r.d2 === 'B.S.')) at[k] = Math.round((Date.now() - t0) / 1000); if (Object.keys(at).length === 4) break; await p.waitForTimeout(500); }
    console.log('  seconds', JSON.stringify(at), JSON.stringify(r));
    ok(r.s1 === 'Imperial College', 'school picked under its short name: ' + r.s1);
    ok(r.d1 === 'M.S. / M.B.A.', 'first degree is the master: ' + r.d1);
    ok(r.d2 === 'B.S.', 'second degree is the bachelor, though the box said M.S.: ' + r.d2);
    ok(/Python|SQL|Data Analysis/.test(r.sk || ''), 'required skills filled: ' + r.sk);
    await p.close();
    // Lists.
    const q = await open(b, 'https://x.test/', '<html><body></body></html>', ['answerFix.js']);
    const a = await q.evaluate((prof) => { const A = window.__lazyAnswers; const S = ['No Formal Education', 'University or College Diploma; Undergraduate or Bachelor’s Degree', 'Advanced University or College Diploma; Graduate or Master’s Degree', 'Highest University or College Diploma; Doctorate, PhD or MD'];
      return { m: A.degreePick('Master of Science in AI', S), b: A.degreePick('Bachelor of Science in Computer Science', S), t: A.textAnswer('Are you currently based in the Munich / Berlin metropolitan area, or would you be open to relocating there?', prof), no: A.textAnswer('Do you need a relocation package?', prof), why: A.textAnswer('Why would you be open to relocating?', prof) }; }, PROF);
    ok(/Master/.test(a.m || '') && /Bachelor/.test(a.b || ''), 'Stryker degree list: ' + a.m + ' | ' + a.b);
    ok(/based in Dublin, Ireland/.test(a.t) && /open to relocating/.test(a.t), 'Celonis text box: ' + a.t);
    ok(!/open to relocating/.test(a.no + a.why), 'other relocation questions left alone: ' + a.no + '|' + a.why);
    await q.close();
    // ABB / Ankura: lists of rights to work, by the job's own country.
    const abb = ['Select One', 'Passport holder with right to work in country or region;', 'Valid work permit/work visa;', 'Permanent resident;', 'Other'], ank = ['Select One', 'I am authorized to work permanently in the country', 'I have an active temporary work permit'];
    const Q1 = 'If yes, please choose the option that best describes your right to work', Q2 = "You answered 'Yes' to the previous question. Please choose the answer below which most accurately fits your situation.";
    const cit = JSON.parse(JSON.stringify(PROF)); cit.resume_data.personalInformation.citizenship = 'Ireland';
    for (const [at, qn, opts, want] of [['abb.wd3/Ostrava%2C-Moravskoslezsk%C3%BD-kraj%2C-Czech-Republic', Q1, abb, abb[1]], ['ankura.wd5/UK-London', Q2, ank, ank[1]], ['abb.wd3/Bangalore%2C-Karnataka%2C-India', Q1, abb, null]]) {
      const [host, place] = at.split('/');
      const w = await open(b, 'https://' + host + '.myworkdayjobs.com/en-US/x/job/' + place + '/Job_R1/apply/applyManually', '<body></body>', ['answerFix.js']);
      const got = await w.evaluate(([question, options, prof]) => { const l = [{ question, options, type: 'button-select', answer: null }]; window.__lazyAnswers.fix(l, prof); return l[0].answer || null; }, [qn, opts, cit]);
      ok(got === want, 'right to work list, ' + decodeURIComponent(place) + ': ' + got); await w.close();
    }
    // Ashby: required location box, Lucan not listed, Dublin is.
    const ash = `<html><body><div class="_fieldEntry_1 ashby-application-form-field-entry" data-field-path="_systemfield_location"><label class="_heading _required_1 _label_1" for="_systemfield_location">What would be your preferred main location for your contract?</label><input id="i" role="combobox" aria-autocomplete="list" placeholder="Start typing..."></div>
<script>const i=document.getElementById('i');let l;i.addEventListener('input',()=>{if(l)l.remove();l=null;if(!/^dublin/i.test(i.value))return;setTimeout(()=>{l=document.createElement('div');l.setAttribute('role','listbox');for(const t of ['Dublin, California, United States','Dublin, County Dublin, Ireland']){const o=document.createElement('div');o.setAttribute('role','option');o.textContent=t;o.onclick=()=>{i.value=t;l.remove();window.__got=t};l.appendChild(o)}document.body.appendChild(l)},300)})</script></body></html>`;
    const h = await open(b, 'https://jobs.ashbyhq.com/n8n/1/application', ash, ['pickFix.js', 'answerFix.js', 'ghFix.js']);
    await h.waitForTimeout(500);
    await h.evaluate(() => window.__lazyGhFix.assist('test'));
    ok((await h.evaluate(() => window.__got)) === 'Dublin, County Dublin, Ireland', 'Ashby location: ' + (await h.evaluate(() => window.__got)));
    await h.close();
    // Greenhouse: "Lucan" unknown, Dublin listed.
    const gh = `<html><body><div class="select__container"><label for="candidate-location">Location (City)*</label><div class="select-shell"><div class="select__control"><div class="select__value-container"><div id="sv"></div><input id="candidate-location" role="combobox" aria-required="true" aria-controls="lb"></div></div></div></div>
<script>const i=document.getElementById('candidate-location');let l;i.addEventListener('input',()=>{if(l)l.remove();l=null;const v=i.value;if(!v)return;setTimeout(()=>{if(l)l.remove();l=document.createElement('div');l.id='lb';for(const t of /dublin/i.test(v)&&!/lucan/i.test(v)?['Dublin, Ohio, United States','Dublin, Dublin, Ireland']:[]){const o=document.createElement('div');o.setAttribute('role','option');o.className='select__option';o.textContent=t;o.onclick=()=>{document.getElementById('sv').className='select__single-value';document.getElementById('sv').textContent=t;i.value='';l.remove()};l.appendChild(o)}document.body.appendChild(l)},300)})</script></body></html>`;
    const g = await open(b, 'https://job-boards.greenhouse.io/commvault/jobs/1', gh, ['pickFix.js', 'answerFix.js', 'ghFix.js']);
    await g.waitForTimeout(500);
    await g.evaluate(() => window.__lazyGhFix.assist('test'));
    ok((await g.evaluate(() => document.getElementById('sv').textContent)) === 'Dublin, Dublin, Ireland', 'Greenhouse town: ' + (await g.evaluate(() => document.getElementById('sv').textContent)));
    await g.close();
  } finally { await b.close(); }
  // The office map keeps off Workday while a run is on, and does not ask dead companies every 2 minutes.
  const mem = { lazyParallelRun: { active: true, workers: { 5: {} } } }; let calls = 0;
  const get = async (k) => { const o = {}; for (const x of [].concat(k)) if (x in mem) o[x] = mem[x]; return o; };
  global.self = globalThis;
  global.chrome = { runtime: { onMessage: { addListener() {} }, getManifest: () => ({ version: '0' }), getURL: (x) => x }, tabs: { get: async () => ({ id: 5 }) }, storage: { local: { get, set: async (o) => { Object.assign(mem, o); }, remove: async () => {} }, session: { get: async () => ({}), set: async () => {} } } };
  global.fetch = async () => { calls++; return { ok: false, status: 403, json: async () => ({}), headers: { get: () => null } }; };
  const S = require(E + '/searchBoost.js'), I = S._internal;
  I.BASE_BOARDS.workday = ['deadco/Careers/wd1'];
  await I.wdMapStep(() => false); ok(calls === 0, 'no background Workday reads during a run: ' + calls);
  mem.lazyParallelRun = { active: false };
  await I.wdMapStep(() => false); const first = calls; ok(first === 1, 'reads again after the run: ' + first);
  await I.wdMapStep(() => false); ok(calls === first, 'a refused company is not asked again at once: ' + calls);
  console.log(`run28dec: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
