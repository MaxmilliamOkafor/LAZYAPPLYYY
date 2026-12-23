// Workday problems of the 22 Dec 2026 run: citizenship in two steps, repeated links, a skills box without the usual wrapper, the site's own menu answering for "Degree".
const { chromium } = require('playwright-core'); const fs = require('fs'); const ext = process.argv[2];
const rd = (f) => fs.readFileSync(ext + '/' + f, 'utf8');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const prof = { resume_data: { personalInformation: { firstName: 'Alex', lastName: 'Example', country: 'Ireland', citizenship: 'Irish' }, links: {}, skills: [{ skill: 'Python' }, { skill: 'SQL' }],
  onlineProfiles: { linkedin: 'https://www.linkedin.com/in/alex-example', github: 'https://github.com/alexexample', portfolio: 'https://alex.example.com' },
  education: [{ institution: { name: 'Test University' }, degree: { degreeName: 'Bachelor of Science in Physics' }, endDate: '2019-06' }] } };
const err = (t) => `<div data-automation-id="errorMessage" role="alert">${t}</div>`;
const LIST = `let lb=null; function shut(){ if(lb){lb.remove(); lb=null;} }
function show(rows,pick,attrs){ shut(); lb=document.createElement('div'); lb.setAttribute('role','listbox'); Object.entries(attrs||{}).forEach(([k,v])=>lb.setAttribute(k,v)); document.body.appendChild(lb); rows.forEach(x=>{ const o=document.createElement('div'); o.setAttribute('role','option'); o.setAttribute('data-automation-id','promptOption'); o.setAttribute('data-automation-label',x); o.textContent=x; o.onclick=()=>pick(x); lb.appendChild(o); }); }
document.addEventListener('keydown',e=>{ if(e.key==='Escape') shut(); });
const pill=(id,x)=>{ document.getElementById(id).insertAdjacentHTML('afterbegin','<div data-automation-id="selectedItemList"><div data-automation-id="selectedItem" title="'+x+'">'+x+'</div></div>'); shut(); };`;
const P = {
  cit: err('Error: The field Citizenship Status is required and must have a value.') + `<div data-automation-id="formField-citizenshipStatus" id="ff"><label for="cit">Citizenship Status*</label><input data-automation-id="searchBox" id="cit"></div><script>${LIST}
   const box=document.getElementById('cit'); const top_=()=>show(['France','Ireland','Northern Ireland'],x=>show(['Non-Citizen ('+x+')','Permanent Resident ('+x+')','Citizen ('+x+')'],y=>pill('ff',y))); box.addEventListener('click',()=>{ if(!lb) top_(); }); box.addEventListener('keydown',e=>{ if(e.key==='Enter') top_(); });</script>`,
  skills: err('Error: The field Type to Add Skills is required and must have a value.') + `<div><div id="ff"><label for="sk">Type to Add Skills*</label><input data-automation-id="searchBox" id="sk"></div></div><script>${LIST}
   const S=['Python (Programming Language)','Python Tools','SQL']; const box=document.getElementById('sk'); box.addEventListener('keydown',e=>{ if(e.key!=='Enter') return; const q=box.value.toLowerCase(); setTimeout(()=>show(S.filter(x=>x.toLowerCase().includes(q)),x=>pill('ff',x)),400); });</script>`,
  web: err("You can't add duplicate website URLs. Remove duplicate URLs.") + [1, 2, 3, 4].map((n) => `<div role="group" aria-labelledby="Websites-${n}-panel"><h4 id="Websites-${n}-panel">Websites ${n}</h4><button data-automation-id="panel-set-delete-button" onclick="this.parentElement.remove()">Delete</button><div data-automation-id="formField-url"><label for="webAddress-${n}--url">URL*</label><input id="webAddress-${n}--url" value="https://www.linkedin.com/in/alex-example"></div></div>`).join(''),
  degree: err('Error: The field Degree is required and must have a value.') + `<div role="group" aria-labelledby="Education-1-panel"><h4 id="Education-1-panel">Education 1</h4><div data-automation-id="formField-schoolName"><label for="education-4--schoolName">School or University</label><input id="education-4--schoolName" value="Test University"></div><div data-automation-id="formField-degree"><label for="education-4--degree">Degree*</label><button id="education-4--degree" aria-haspopup="listbox" name="degree">Select One</button></div></div><script>${LIST}
   let n=0; const b=document.getElementById('education-4--degree'); b.onclick=()=>{ if(!n++){ show(['Change Email','Change Password','Delete My Information'],()=>{}); return; } show(['Select One','High School','Bachelors','Masters','PhD'],x=>{ b.textContent=x; b.value=x; shut(); }); };</script>`,
};
async function run(b, k, ms) {
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: '<html><body>' + P[k] + '</body></html>' }));
  await p.addInitScript(`window.chrome={runtime:{lastError:null,sendMessage(m,cb){cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){cb(${JSON.stringify({ lazyAnswerProfile: prof })})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`);
  await p.goto('https://acme.wd5.myworkdayjobs.com/en-US/x/job/y/apply/applyManually');
  for (const f of ['wdSections.js', 'answerFix.js', 'wdSource.js']) await p.addScriptTag({ content: rd(f) });
  await p.waitForTimeout(ms);
  const r = await p.evaluate(() => ({ pills: Array.from(document.querySelectorAll('[data-automation-id=selectedItem]')).map((s) => s.title), urls: Array.from(document.querySelectorAll('input[id^=webAddress]')).map((i) => i.value), links: (window.__lazyWdSections && window.__lazyWdSections.links ? 1 : 0), degree: (document.getElementById('education-4--degree') || {}).textContent }));
  await p.close(); return r;
}
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const [c, s, w, d] = await Promise.all([run(b, 'cit', 24000), run(b, 'skills', 24000), run(b, 'web', 16000), run(b, 'degree', 24000)]);
  ok(c.pills.join() === 'Citizen (Ireland)', 'citizenship in two steps: ' + c.pills);
  ok(s.pills.includes('Python (Programming Language)') && s.pills.includes('SQL') && !s.pills.includes('Python Tools'), 'skills without the usual wrapper: ' + s.pills);
  ok(w.urls.length >= 1 && new Set(w.urls).size === w.urls.length && w.urls.every(Boolean), 'each link once: ' + w.urls);
  ok(d.degree === 'Bachelors', 'Degree answered from its own list: ' + d.degree);
  await b.close(); console.log('wd23dec: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
