// 21 Dec 2026 run: "Field of Study" searched for seven names, 2-8 s each, on every job of a company
// whose list holds none of them. Looked up once per company, then known. Lists as Workday shows them:
// whole, whatever is searched.
const { chromium } = require('playwright-core');
const fs = require('fs'), src = fs.readFileSync(process.argv[2] + '/wdSource.js', 'utf8');
let pass = 0, fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); c ? pass++ : fail++; };
const prof = { resume_data: { education: [{ institution: { name: 'Imperial College London' }, degree: { degreeName: 'MSc AI', specialization: 'Artificial Intelligence and Machine Learning' } }] } };
const stub = `window.chrome={runtime:{lastError:null,sendMessage(m,cb){cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){const s=JSON.parse(localStorage.s||'{}');s.lazyAnswerProfile=${JSON.stringify(prof)};const o={};[].concat(k).forEach(x=>{if(s[x]!==undefined)o[x]=s[x]});cb(o)},set(o,cb){localStorage.s=JSON.stringify(Object.assign(JSON.parse(localStorage.s||'{}'),o));cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
const page = (rows) => `<html><body><div data-automation-id="formField-school"><label>School or University*</label><input id="education-1--schoolName" value="Imperial College London"></div>
<div data-automation-id="formField-fieldOfStudy"><label>Field of Study*</label><div id="pill"></div><input data-automation-id="searchBox" id="education-1--fieldOfStudy"><div data-automation-id="errorMessage" id="er">required</div></div>
<div role="listbox" id="list" style="height:120px;overflow:auto"></div>
<script>window.asked=[];const R=${JSON.stringify(rows)},L=document.getElementById('list'),B=document.querySelector('[data-automation-id=searchBox]');
B.addEventListener('keydown',(e)=>{if(e.key==='Escape')L.textContent='';if(e.key==='Enter'){window.asked.push(B.value);setTimeout(()=>{L.textContent='';R.forEach(t=>{const o=document.createElement('div');o.setAttribute('role','option');o.style.height='24px';o.textContent=t;o.onclick=()=>{document.getElementById('pill').innerHTML='<div data-automation-id="selectedItem" title="'+t+'">'+t+'</div>';document.getElementById('er').remove();L.textContent=''};L.append(o)})},300)}});</script></body></html>`;
const AZ = 'Accounting,Actuarial Science,Agriculture,Anthropology,Archaeology,Architecture,Astronomy,Biology,Botany,Chemistry,Dentistry,Economics,Geology,History,Law,Linguistics,Medicine,Music,Nursing,Philosophy'.split(',');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const run = async (rows, times, ms) => {
    const c = await b.newContext(), out = [];
    for (let i = 0; i < times; i++) {
      const p = await c.newPage(); await p.addInitScript(stub);
      await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: page(rows) }));
      await p.goto('https://acme.wd1.myworkdayjobs.com/en-US/x/job/y' + i + '/apply/applyManually'); await p.addScriptTag({ content: src });
      const t0 = Date.now(); let last = 0, n = 0;
      while (Date.now() - t0 < ms) { await p.waitForTimeout(250); const k = await p.evaluate(() => window.asked.length); if (k !== n) { n = k; last = Date.now() - t0; } }
      out.push(await p.evaluate(() => ({ asked: window.asked, now: (document.querySelector('[data-automation-id=selectedItem]') || { title: '' }).title }))); await p.close();
    }
    return out;
  };
  const [none, cs] = await Promise.all([run(AZ, 2, 30000), run(AZ.concat('Computer Science'), 2, 30000)]);
  ok(none[0].now === '' && none[0].asked.length <= 4 && none[0].asked.length > 0, 'nothing fits: read to the end once, then left: ' + JSON.stringify(none[0]));
  ok(none[1].asked.length === 0 && none[1].now === '', 'next job of that company: not searched again: ' + JSON.stringify(none[1]));
  ok(cs[0].now === 'Computer Science', 'the broader field is still found: ' + JSON.stringify(cs[0]));
  ok(cs[1].now === 'Computer Science' && cs[1].asked.length === 1, 'next job: straight to it: ' + JSON.stringify(cs[1]));
  await b.close(); console.log('wdfieldmem: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
