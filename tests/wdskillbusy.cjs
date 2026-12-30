/* Workday "Type to Add Skills" while the page is still being filled (12 jobs lost, 30 Dec 2026): Workday shuts the skills search when
   another box gets the focus. The skills are searched once the page is still. Usage: node tests/wdskillbusy.cjs <ext> */
const L = require('./_lib.cjs'), { ok } = L, fs = require('fs'), path = require('path'); const ext = process.argv[2] || path.resolve(__dirname, '../LazyApply-improved');
const html = `<html><body><h2>My Experience</h2><div data-automation-id="errorMessage">Error: The field Type to Add Skills is required and must have a value.</div>
<div data-automation-id="formField-jobTitle"><label for="jt">Job Title*</label><input id="jt" type="text"></div>
<div data-automation-id="formField-skills" id="ff"><label for="sk">Type to Add Skills*</label><div id="pills"></div><input data-automation-id="searchBox" id="sk"></div>
<script>const L=['Python','SQL','Data Analysis','Tableau'];let lb=null,n=0;const box=document.getElementById('sk');window.__s=0;
const close=()=>{n++;if(lb){lb.remove();lb=null;}};
const show=(rows)=>{close();lb=document.createElement('div');lb.setAttribute('role','listbox');document.body.appendChild(lb);if(!rows.length){lb.textContent='No Items.';return;}rows.forEach(x=>{const o=document.createElement('div');o.setAttribute('role','option');o.setAttribute('data-automation-id','promptOption');o.setAttribute('data-automation-label',x);o.textContent=x;o.onclick=()=>{document.getElementById('pills').insertAdjacentHTML('beforeend','<div data-automation-id="selectedItemList"><div data-automation-id="selectedItem" title="'+x+'">'+x+'</div></div>');close();};lb.appendChild(o);});};
box.addEventListener('keydown',(e)=>{if(e.key==='Escape')return close();if(e.key!=='Enter')return;const q=box.value.toLowerCase();if(!q)return;window.__s++;show([]);const me=n;setTimeout(()=>{if(me===n)show(L.filter(x=>x.toLowerCase().includes(q)));},900);});
document.getElementById('jt').addEventListener('focus',close);document.getElementById('jt').addEventListener('input',close);
let k=0;const t=setInterval(()=>{if(++k>28)return clearInterval(t);const j=document.getElementById('jt');j.focus();j.value='x'+k;j.dispatchEvent(new Event('input',{bubbles:true}));},600);</script></body></html>`;
(async () => {
  const b = await L.launch();
  const p = await L.open(b, 'https://iqvia.wd1.myworkdayjobs.com/en-US/x/job/y/apply/applyManually', html, [ext + '/wdSource.js'], { resume_data: { skills: ['Python', 'SQL', 'Data Analysis', 'ETL'].map((skill) => ({ skill })) } });
  await p.waitForTimeout(48000);
  const r = await p.evaluate(() => ({ got: [...document.querySelectorAll('[data-automation-id=selectedItem]')].map((s) => s.getAttribute('title')), s: window.__s }));
  console.log(JSON.stringify(r)); ok(r.got.includes('Python') && r.got.includes('SQL') && r.got.includes('Data Analysis'), 'skills added once the page is still: ' + r.got); ok(new Set(r.got).size === r.got.length, 'each once');
  await b.close(); L.done('wdskillbusy');
})();
