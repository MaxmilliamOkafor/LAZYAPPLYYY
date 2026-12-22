// Workable job-board link -> the company's own form (9 Dec debug export: 0 of 77 board jobs went through).
const { chromium } = require('playwright-core');
const fs = require('fs');
const ext = process.argv[2];
const src = fs.readFileSync(ext + '/workableAts.js', 'utf8');
const mode = (m) => `
<html><body><h1>Data Engineer</h1>
<form data-ui="application-form">
 <label for="firstname">First name*</label><input id="firstname" name="firstname" required>
 <label for="lastname">Last name*</label><input id="lastname" name="lastname" required>
 <label for="email">Email*</label><input id="email" name="email" type="email" required>
 <label for="phone">Phone*</label><input id="phone" name="phone" type="tel" required>
 <button type="button" data-ui="application-form-submit">Submit application</button>
</form><div id="msg"></div>
<script>
 window.__clicks=0; const MODE=${JSON.stringify(m)};
 document.querySelector('button').addEventListener('click',()=>{
   const n=++window.__clicks; const plan=MODE[n-1]||MODE[MODE.length-1];
   setTimeout(()=>{
     if(plan==='refuse') document.getElementById('msg').textContent='Something went wrong. We are working on this, please try again later.';
     else if(plan==='ok'){ document.getElementById('msg').textContent=''; document.body.insertAdjacentHTML('beforeend','<div data-ui="application-submitted">Thank you for applying</div>'); document.querySelector('form').remove(); }
   },300);
 });
</script></body></html>`;
function stub(store) {
  return `(() => {
    const S = sessionStorage.__S ? JSON.parse(sessionStorage.__S) : ${JSON.stringify(store)};
    const save = () => { sessionStorage.__S = JSON.stringify(S); };
    window.__S = S; window.__msgs = []; window.__loads = (Number(sessionStorage.__loads) || 0) + 1; sessionStorage.__loads = window.__loads;
    window.chrome = { runtime: { lastError: null, sendMessage(m, cb) { window.__msgs.push(m.type); const r = m.type==='LAZY_WORKABLE_RESOLVE'?(window.__msgs.push('id:'+m.id), S.__resolve||{url:'',why:'company page not found'}):m.type==='GET_CURRENT_TAB'?{tabId:7}:m.type==='PARALLEL_WHOAMI'?(S.__par?{worker:7,main:true}:{worker:null}):{success:true}; cb && setTimeout(()=>cb(r),1); } },
      storage: { local: {
        get(k, cb) { const ks = Array.isArray(k)?k:[k]; const o={}; ks.forEach(x=>{ if(x in S) o[x]=JSON.parse(JSON.stringify(S[x])); }); setTimeout(()=>cb(o),1); },
        set(o, cb) { Object.assign(S, JSON.parse(JSON.stringify(o))); save(); cb && setTimeout(cb,1); },
        remove(k, cb) { (Array.isArray(k)?k:[k]).forEach(x=>delete S[x]); save(); cb && setTimeout(cb,1); } } } };
    globalThis.__lazyResumeFetch = async () => ({ ok: true, json: async () => ({ data: { resumeId: 'r1', resumeName: 'P', resume_data: { personalInformation: { firstName: 'Max', lastName: 'Example', email: 'm@x.io', phone: '850000000', country: 'Ireland', city: 'Swords' } } } }) });
  })();`;
}
const baseStore = (url, o) => { o = o || {}; const st = {
  automationTabId: 7, token: 't', resumeMeta: { resumeId: 'r1' }, applicationSessionId: 's1',
  applicationState: { isAutomationActive: true, currentIndex: 0, links: [Object.assign({ url, title: 'Data Engineer', companyName: 'Acme' }, o.link || {}), { url: o.nextUrl || 'https://boards.greenhouse.io/x/jobs/1' }] } };
  if (o.hold) st.lazyWorkableHoldBoard = o.hold; if (o.resolve) st.__resolve = o.resolve; if (o.par) st.__par = true; return st; };
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function scenario(name, o) {
    const ctx = await b.newContext(); const page = await ctx.newPage();
    const url = 'https://jobs.workable.com/view/' + name + 'Kq7Zz9/data-engineer';
    const served = [];
    await page.route('**/*', (r) => { const u = r.request().url(); if (/^https:\/\/(jobs|apply)\.workable\.com\/(view|j)\//.test(u)) { served.push(u); return r.fulfill({ contentType: 'text/html', body: mode(['ok']) }); } return r.fulfill({ status: 204, body: '' }); });
    await page.addInitScript(stub(baseStore(url, o)));
    await page.addInitScript(src);
    await page.goto(url);
    let r = null;
    for (let i = 0; i < 120; i++) {
      await new Promise((z) => setTimeout(z, 500));
      try { r = await page.evaluate(() => ({ S: window.__S, clicks: window.__clicks, msgs: window.__msgs, href: location.href })); } catch (e) { continue; }
      if (r.msgs.includes('OPEN_NEXT_LINK') || r.msgs.includes('AUTOMATION_COMPLETE')) break;
    }
    r.served = served;
    await ctx.close();
    return r;
  }
  const [A, B] = await Promise.all([
    scenario('AAAA', { resolve: { url: 'https://apply.workable.com/j/AB12CD34EF/apply', why: '' } }),
    scenario('BBBB', {}),
  ]);
  ok(A.served.some((u) => u.startsWith('https://apply.workable.com/j/AB12CD34EF/apply')), 'A opened the company form: ' + A.served.join(' , '));
  ok(/^https:\/\/apply\.workable\.com\//.test(A.href), 'A applied on apply.workable.com: ' + A.href);
  ok(A.clicks === 1 && A.S.applicationState.links[0].status === 'completed', 'A completed on the company form: ' + (A.S.applicationState.links[0].status) + ' clicks ' + A.clicks);
  ok(B.served.length === 1 && /jobs\.workable\.com/.test(B.href), 'B no company form -> stays on the board');
  ok(B.msgs.includes('id:BBBBKq7Zz9'), 'B asked with the board id');
  ok(B.S.applicationState.links[0].wkResolved === 'none' && B.S.applicationState.links[0].status === 'completed', 'B applied on the board: ' + B.S.applicationState.links[0].status);
  await b.close();
  console.log('wkresolve: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
