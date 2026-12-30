/* Another extension swallows LazyApply's press on Submit and never lets it through (6 jobs, 30 Dec 2026): it is pressed again, once.
   And a required Ashby list is seen by its label's class. Usage: node tests/pressstopped.cjs <ext> */
const L = require('./_lib.cjs'), { ok } = L, path = require('path'); const ext = process.argv[2] || path.resolve(__dirname, '../LazyApply-improved');
const html = (swallow) => `<html><body><h1>Engineer</h1><form onsubmit="return false"><label class="_label_1 _required_f7" for="e">Email</label><input id="e" type="email" value="alex@example.com">
<fieldset class="_fieldEntry_1"><label class="_heading_f7 _required_f7cvd_91 _label_1 ashby-application-form-question-title" for="zz">How did you find this opportunity?</label><div><input id="cb" placeholder="Start typing..." aria-autocomplete="list" aria-expanded="false" aria-haspopup="listbox" role="combobox"></div></fieldset>
<button type="button" id="s">Submit Application</button></form><script>window.__p=0;let k=${swallow};window.addEventListener('click',(e)=>{if(e.target.id==='s'&&k-->0){e.preventDefault();e.stopImmediatePropagation();}},true);
const cb=document.getElementById('cb');let lb;const O=['Our Website or Career Page','LinkedIn job search','Other'];cb.addEventListener('keydown',(e)=>{if(e.key!=='ArrowDown'||lb)return;lb=document.createElement('div');lb.setAttribute('role','listbox');lb.id='lb1';cb.setAttribute('aria-controls','lb1');cb.setAttribute('aria-expanded','true');document.body.appendChild(lb);O.forEach(x=>{const o=document.createElement('div');o.setAttribute('role','option');o.textContent=x;o.addEventListener('click',()=>{cb.value=x;lb.remove();lb=null;cb.setAttribute('aria-expanded','false');});lb.appendChild(o);});});
document.getElementById('s').addEventListener('click',()=>{window.__p++;});</script></body></html>`;
async function go(b, swallow, blank) {
  const p = await L.open(b, 'https://jobs.ashbyhq.com/acme/1/application', html(swallow), []);
  await p.evaluate((blank) => { const old = window.chrome.runtime.sendMessage; window.chrome.runtime.sendMessage = (m, cb) => { if (m && m.type === 'LAZY_IS_RUN_TAB') { cb && cb({ ok: true }); return; } return old(m, cb); }; if (!blank) document.getElementById('cb').value = 'Other'; }, blank);
  for (const s of ['answerFix.js', 'ghFix.js']) await p.addScriptTag({ path: ext + '/' + s });
  await p.waitForTimeout(800); await p.evaluate(() => document.getElementById('s').click()); await p.waitForTimeout(blank ? 26000 : 24000);
  const r = await p.evaluate(() => ({ n: window.__p, v: document.getElementById('cb').value })); await p.close(); return r;
}
(async () => {
  const b = await L.launch(); const [a, c, d] = await Promise.all([go(b, 1, false), go(b, 0, false), go(b, 0, true)]);
  console.log(JSON.stringify([a, c, d]));
  ok(a.n >= 1, 'a press that was swallowed is made again: ' + a.n); ok(c.n >= 1 && c.n <= 2, 'a press that arrived is not repeated by this: ' + c.n);
  ok(/LinkedIn job search/.test(d.v), 'the required list is answered before Submit: ' + d.v); await b.close(); L.done('pressstopped');
})();
