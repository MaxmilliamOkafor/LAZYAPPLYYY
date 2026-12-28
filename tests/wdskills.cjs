// Workday "Type to Add Skills" (required at State Street): profile skills
// that the list names word for word are added; nothing else.
const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/wdSource.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const L = ['Python Programming', 'Python', 'SQL', 'SQL Server', 'Data Analysis', 'Cloud Computing', 'Deep Learning Frameworks'];
const page = (req) => `${req ? '<div data-automation-id="errorMessage">Error: The field Type to Add Skills is required and must have a value.</div>' : ''}
<div data-automation-id="formField-skills" id="ff"><label for="sk">Type to Add Skills${req ? '*' : ''}</label><div id="pills"></div><input data-automation-id="searchBox" id="sk"></div>
<script>
const L=${JSON.stringify(L)}; let lb=null; const box=document.getElementById('sk');
function close(){ if(lb){lb.remove(); lb=null;} }
box.addEventListener('keydown',(e)=>{ if(e.key==='Escape'){close(); box.value=''; return;} if(e.key!=='Enter') return; close(); const q=box.value.toLowerCase();
 setTimeout(()=>{ lb=document.createElement('div'); lb.setAttribute('role','listbox'); document.body.appendChild(lb);
  L.filter(x=>x.toLowerCase().includes(q)).forEach(x=>{ const o=document.createElement('div'); o.setAttribute('role','option'); o.setAttribute('data-automation-id','promptOption'); o.setAttribute('data-automation-label',x); o.textContent=x;
   o.onclick=()=>{ document.getElementById('pills').insertAdjacentHTML('beforeend','<div data-automation-id="selectedItemList"><div data-automation-id="selectedItem" title="'+x+'">'+x+'</div></div>'); close(); }; lb.appendChild(o); }); },700); });
</script>`;
const prof = { lazyAnswerProfile: { resume_data: { skills: [{ skill: 'Python' }, { skill: 'SQL' }, { skill: 'Data Analysis' }, { skill: 'Deep Learning' }, { skill: 'ETL' }] } } };
async function run(b, req) {
  const stub = `window.chrome={runtime:{lastError:null,sendMessage(m,cb){cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){cb(${JSON.stringify(prof)})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: '<html><body>' + page(req) + '</body></html>' }));
  await p.addInitScript(stub);
  await p.goto('https://statestreet.wd1.myworkdayjobs.com/en-US/x/job/y/apply/applyManually');
  await p.addScriptTag({ content: src });
  await p.waitForTimeout(26000);
  const r = await p.evaluate(() => Array.from(document.querySelectorAll('[data-automation-id=selectedItem]')).map((s) => s.getAttribute('title')));
  await p.close();
  return r;
}
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const [a, c] = await Promise.all([run(b, true), run(b, false)]);
  ok(a.includes('Python') && a.includes('SQL') && a.includes('Data Analysis'), 'A exact skills added: ' + a);
  ok(!a.includes('Python Programming') && !a.includes('SQL Server') && !a.includes('Deep Learning Frameworks'), 'B no near matches: ' + a);
  ok(a.length === 3, 'C each once: ' + a);
  ok(c.length === 0, 'D not required: left alone: ' + c);
  await b.close();
  console.log('wdskills: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
