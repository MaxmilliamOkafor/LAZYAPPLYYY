// Workable: "Something went wrong, please try again later" after Submit.
// Retry once; two refusals hold Workable jobs; a held job is skipped untried.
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
    window.chrome = { runtime: { lastError: null, sendMessage(m, cb) { window.__msgs.push(m.type); const r = m.type==='GET_CURRENT_TAB'?{tabId:7}:m.type==='PARALLEL_WHOAMI'?(S.__par?{worker:7,main:true}:{worker:null}):{success:true}; cb && setTimeout(()=>cb(r),1); } },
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
  if (o.hold) st.lazyWorkableHoldBoard = o.hold; if (o.par) st.__par = true; return st; };
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function scenario(name, plan, o) {
    const ctx = await b.newContext(); const page = await ctx.newPage();
    const url = 'https://jobs.workable.com/view/ABC' + name + '/data-engineer';
    await page.route('**/*', (r) => r.request().url().startsWith('https://jobs.workable.com/view/ABC') ? r.fulfill({ contentType: 'text/html', body: mode(plan) }) : r.fulfill({ status: 204, body: '' }));
    await page.addInitScript(stub(baseStore(url, o)));
    await page.addInitScript(src);
    await page.goto(url);
    let r = null;
    for (let i = 0; i < 300; i++) {
      await new Promise((z) => setTimeout(z, 500));
      try { r = await page.evaluate(() => ({ S: window.__S, clicks: window.__clicks, msgs: window.__msgs, loads: window.__loads })); } catch (e) { continue; }
      if (r.msgs.includes('OPEN_NEXT_LINK') || r.msgs.includes('AUTOMATION_COMPLETE')) break;
    }
    await ctx.close();
    return r;
  }
  const now = Date.now(), M = 60000;
  const [A, C, D, E, F, G, H, I] = await Promise.all([
    scenario('A', ['refuse', 'ok']),
    scenario('C', ['refuse', 'refuse']),
    scenario('D', ['silent', 'ok']),
    scenario('E', ['ok'], { hold: { until: now + 10 * M } }),
    scenario('F', ['ok'], { hold: { until: now + 10 * M }, par: true }),
    scenario('G', ['ok'], { hold: { until: now + 4000 }, nextUrl: 'https://jobs.workable.com/view/OTHER/x' }),
    scenario('H', ['refuse', 'refuse'], { hold: { until: now - 10 * M, n: 0 } }),
    scenario('I', ['ok'], { hold: { until: now + 10 * M }, link: { heldCount: 4 } }),
  ]);
  const links = (r) => r.S.applicationState.links;
  const mine = (r, n) => links(r).find((l) => /ABC/.test(l.url));
  ok(mine(A).status === 'completed' && A.clicks === 2 && !A.S.lazyWorkableHoldBoard, 'A refused then ok -> applied, no pause');
  ok(C.clicks === 2 && links(C)[1] === mine(C) && mine(C).status === 'pending' && links(C)[0].url.includes('greenhouse'), 'C refused twice -> not failed, moved behind the next job: ' + JSON.stringify(links(C)));
  ok(C.S.lazyWorkableHoldBoard && C.S.lazyWorkableHoldBoard.until > now + 14 * M && C.S.lazyWorkableHoldBoard.until < now + 16 * M, 'C pause is 15 min');
  ok(!(C.S.applicationState.failedLinks || []).length && !(C.S.applicationState.skippedLinks || []).length, 'C not counted failed or skipped');
  ok(D.clicks === 2 && mine(D).status === 'completed', 'D silent then ok -> applied');
  ok(E.clicks === 0 && mine(E).status === 'pending' && links(E)[1] === mine(E) && E.msgs.includes('OPEN_NEXT_LINK'), 'E paused -> untried, moved to the end, next job opened');
  ok(F.clicks === 0 && mine(F).status === 'held', 'F multi-tab -> marked held for the list: ' + mine(F).status);
  ok(G.clicks === 1 && mine(G).status === 'completed' && G.loads === 2, 'G only Workable left -> waits for the pause, then applies: ' + mine(G).status + ' clicks ' + G.clicks + ' loads ' + G.loads);
  ok(H.S.lazyWorkableHoldBoard && H.S.lazyWorkableHoldBoard.n === 1 && H.S.lazyWorkableHoldBoard.until > now + 29 * M, 'H refused again within an hour -> 30 min pause');
  ok(I.clicks === 0 && mine(I).status === 'skipped' && /put back 4 times/.test(mine(I).error), 'I held 5th time -> skipped');
  await b.close();
  console.log('wkhold: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((x) => { console.error(x); process.exit(1); });
