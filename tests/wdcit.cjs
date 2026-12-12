// Workday "Citizenship Status": the country list is filtered late, or draws
// only the rows in view; Ireland is still found and picked.
const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/wdSource.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const C = ['Afghanistan','Aland Islands','Albania','Algeria','American Samoa','Andorra','Angola','Anguilla','Antigua and Barbuda','Argentina','Armenia','Aruba','Australia','Austria','Azerbaijan','Bahamas','Bahrain','Bangladesh','Barbados','Belarus','Belgium','Belize','Benin','Bermuda','Bhutan','Bolivia','Brazil','Bulgaria','Canada','Chile','China','Colombia','Croatia','Cyprus','Czechia','Denmark','Egypt','Estonia','Finland','France','Germany','Ghana','Greece','Hungary','Iceland','India','Indonesia','Iraq','Ireland','Isle of Man','Israel','Italy','Japan','Kenya','Latvia','Lithuania','Luxembourg','Malta','Mexico','Netherlands','Nigeria','Northern Ireland','Norway','Poland','Portugal','Romania','Spain','Sweden','Switzerland','Ukraine','United Kingdom','United States'];
const page = (mode) => `<div data-automation-id="errorMessage">Error: The field Citizenship Status is required and must have a value.</div>
<div data-automation-id="formField-citizenshipStatus" id="ff"><label for="cit">Citizenship Status*</label><input data-automation-id="searchBox" id="cit"></div>
<script>
const C=${JSON.stringify(C)}, MODE='${mode}', ROW=30, VIEW=25;
let lb=null, list=C;
function draw(){ if(!lb) return; const top=Math.floor(lb.scrollTop/ROW); const inner=lb.firstChild; inner.style.height=(list.length*ROW)+'px'; inner.innerHTML='';
  list.slice(top, top+VIEW).forEach((c,i)=>{ const o=document.createElement('div'); o.setAttribute('role','option'); o.setAttribute('data-automation-id','promptOption'); o.setAttribute('data-automation-label',c); o.textContent=c; o.style.cssText='position:absolute;height:'+ROW+'px;top:'+((top+i)*ROW)+'px';
  o.addEventListener('click',()=>{ const ff=document.getElementById('ff'); ff.insertAdjacentHTML('afterbegin','<div data-automation-id="selectedItemList"><div data-automation-id="selectedItem" title="'+c+'">'+c+'</div></div>'); lb.remove(); lb=null; }); inner.appendChild(o); }); }
function open(){ if(lb) return; lb=document.createElement('div'); lb.setAttribute('role','listbox'); lb.style.cssText='height:300px;overflow:auto;position:relative'; lb.appendChild(document.createElement('div')); lb.firstChild.style.position='relative'; document.body.appendChild(lb); lb.addEventListener('scroll',draw); draw(); }
const box=document.getElementById('cit');
box.addEventListener('click',open);
box.addEventListener('keydown',(e)=>{ if(e.key==='Escape'){ if(lb){lb.remove(); lb=null;} list=C; box.value=''; return; } if(e.key!=='Enter') return; open(); const q=box.value.toLowerCase();
  if(MODE==='late') setTimeout(()=>{ list=C.filter(c=>c.toLowerCase().includes(q)); lb && (lb.scrollTop=0, draw()); },1500);
  if(MODE==='late2') setTimeout(()=>{ list=C.filter(c=>c.toLowerCase().includes(q)); lb && (lb.scrollTop=0, draw()); },4000);
});
</script>`;
async function run(b, mode, cit) {
  const prof = { lazyAnswerProfile: { resume_data: { personalInformation: cit ? { citizenship: cit } : {} } } };
  const stub = `window.chrome={runtime:{lastError:null,sendMessage(m,cb){cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){cb(${JSON.stringify(prof)})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: '<html><body>' + page(mode) + '</body></html>' }));
  await p.addInitScript(stub);
  await p.goto('https://thermofisher.wd5.myworkdayjobs.com/en-US/x/job/y/apply/applyManually');
  await p.addScriptTag({ content: src });
  await p.waitForTimeout(19000);
  const r = await p.evaluate(() => { const s = document.querySelector('[data-automation-id=selectedItem]'); return s ? s.getAttribute('title') : ''; });
  await p.close();
  return r;
}
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const rs = await Promise.all([run(b, 'late', 'Ireland'), run(b, 'late2', 'Ireland'), run(b, 'none', 'Ireland'), run(b, 'none', 'Irish'), run(b, 'late', '')]);
  ok(rs[0] === 'Ireland', 'A list filtered 1.5 s after Enter: ' + rs[0]);
  ok(rs[1] === 'Ireland', 'B list filtered 4 s after Enter: ' + rs[1]);
  ok(rs[2] === 'Ireland', 'C search ignored, only rows in view drawn: scrolled to Ireland: ' + rs[2]);
  ok(rs[3] === 'Ireland', 'D profile says Irish: Ireland picked, not Northern Ireland: ' + rs[3]);
  ok(rs[4] === '', 'E no citizenship in profile: nothing picked: ' + rs[4]);
  await b.close();
  console.log('wdcit: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
