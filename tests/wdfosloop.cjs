// 21 Dec 2026 run: "Other" was picked for a field the list does not hold, then
// emptied as "not your field", over and over; and a redrawn list gave a
// different row from the one pressed. A list that redraws like Workday's.
const { chromium } = require('playwright-core');
const fs = require('fs'), src = fs.readFileSync(process.argv[2] + '/wdSource.js', 'utf8');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const prof = { lazyAnswerProfile: { resume_data: { education: [{ institution: { name: 'Imperial College London' }, degree: { degreeName: 'Master of Science in Artificial Intelligence and Machine Learning', specialization: [] } }] } } };
const stub = `window.__log=[];window.__lazyDbg={log(a,b,m){window.__log.push(m)},flush(){},snapshot(){}};window.chrome={runtime:{lastError:null,sendMessage(m,cb){cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){cb(${JSON.stringify(prof)})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
const page = (rows, late) => `<html><body><div><div data-automation-id="formField-school"><label>School or University*</label><input id="education-1--schoolName" value="Imperial College London"></div>
<div data-automation-id="formField-fieldOfStudy" id="f"><label>Field of Study*</label><div id="pill"></div><input data-automation-id="searchBox" id="education-1--fieldOfStudy"><div data-automation-id="errorMessage">required</div></div></div><div id="list" role="listbox"></div>
<script>const R=${JSON.stringify(rows)};window.picks=[];const L=document.getElementById('list'),P=document.getElementById('pill'),B=document.querySelector('[data-automation-id=searchBox]');
const draw=(rs)=>{rs.forEach((t,i)=>{let o=L.children[i];if(!o){o=document.createElement('div');o.setAttribute('data-automation-id','promptOption');o.style.height='20px';o.addEventListener('click',()=>{const t=o.textContent;window.picks.push(t);L.textContent='';P.innerHTML='<div data-automation-id="selectedItemList"><div data-automation-id="selectedItem" title="'+t+'"><span>'+t+'</span><div data-automation-id="DELETE_charm">x</div></div></div>';P.querySelector('[data-automation-id=DELETE_charm]').addEventListener('click',()=>{P.textContent='';});});L.appendChild(o);}o.textContent=t;o.setAttribute('data-automation-label',t);});while(L.children.length>rs.length)L.lastChild.remove();};
B.addEventListener('keydown',(e)=>{if(e.key==='Escape')L.textContent='';if(e.key==='Enter'){const q=B.value.toLowerCase();const hit=R.filter(x=>x.toLowerCase().includes(q));if(${late}){setTimeout(()=>draw(['Accounting','Other','Biology']),200);setTimeout(()=>draw(hit.length?['Artificial Intelligence and Robotics'].concat(hit):R),420);}else setTimeout(()=>draw(hit),200);}});</script></body></html>`;
async function run(b, rows, late) {
  const p = await b.newPage(); await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: page(rows, late) })); await p.addInitScript(stub);
  await p.goto('https://acme.wd1.myworkdayjobs.com/en-US/x/job/y/apply/applyManually'); await p.addScriptTag({ content: src }); await p.waitForTimeout(32000);
  const r = await p.evaluate(() => ({ now: (document.querySelector('[data-automation-id=selectedItem]') || { title: '' }).title, picks: window.picks, emptied: window.__log.filter((x) => /emptied/.test(x)).length, log: window.__log.filter((x) => /Field of Study/.test(x)) })); await p.close(); return r;
}
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const [a, c, d] = await Promise.all([run(b, ['Accounting', 'Biology', 'Other'], false), run(b, ['Accounting', 'Biology', 'Other'], true), run(b, ['Accounting', 'Artificial Intelligence', 'Other'], false)]);
  ok(a.now === 'Other' && a.emptied === 0 && a.picks.length === 1, 'not listed: "Other" picked once and kept: ' + JSON.stringify(a));
  ok(c.now === 'Other' && c.emptied === 0, 'list redrawn while filtering: the row meant is the one taken: ' + JSON.stringify(c));
  ok(d.now === 'Artificial Intelligence' && d.picks.length === 1, 'a listed part of the field is still preferred: ' + JSON.stringify(d));
  await b.close(); console.log('wdfosloop: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
