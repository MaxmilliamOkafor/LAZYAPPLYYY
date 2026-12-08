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
    const S = ${JSON.stringify(store)};
    window.__S = S; window.__msgs = [];
    window.chrome = { runtime: { lastError: null, sendMessage(m, cb) { window.__msgs.push(m.type); const r = m.type==='GET_CURRENT_TAB'?{tabId:7}:{success:true}; cb && setTimeout(()=>cb(r),1); } },
      storage: { local: {
        get(k, cb) { const ks = Array.isArray(k)?k:[k]; const o={}; ks.forEach(x=>{ if(x in S) o[x]=JSON.parse(JSON.stringify(S[x])); }); setTimeout(()=>cb(o),1); },
        set(o, cb) { Object.assign(S, JSON.parse(JSON.stringify(o))); cb && setTimeout(cb,1); },
        remove(k, cb) { (Array.isArray(k)?k:[k]).forEach(x=>delete S[x]); cb && setTimeout(cb,1); } } } };
    globalThis.__lazyResumeFetch = async () => ({ ok: true, json: async () => ({ data: { resumeId: 'r1', resumeName: 'P', resume_data: { personalInformation: { firstName: 'Max', lastName: 'Okafor', email: 'm@x.io', phone: '874261508', country: 'Ireland', city: 'Lucan' } } } }) });
  })();`;
}
const baseStore = (url, hold) => Object.assign({
  automationTabId: 7, token: 't', resumeMeta: { resumeId: 'r1' }, applicationSessionId: 's1',
  applicationState: { isAutomationActive: true, currentIndex: 0, links: [{ url, title: 'Data Engineer', companyName: 'Acme' }, { url: 'https://jobs.workable.com/view/NEXT/x' }] },
}, hold ? { lazyWorkableHold: { until: Date.now() + 600000 } } : {});
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function scenario(name, plan, hold) {
    const ctx = await b.newContext(); const page = await ctx.newPage();
    const url = 'https://jobs.workable.com/view/ABC' + name + '/data-engineer';
    await page.route('**/*', (r) => r.request().url().startsWith('https://jobs.workable.com/view/ABC') ? r.fulfill({ contentType: 'text/html', body: mode(plan) }) : r.fulfill({ status: 204, body: '' }));
    await page.addInitScript(stub(baseStore(url, hold)));
    await page.addInitScript(src);
    await page.goto(url);
    await page.waitForFunction(() => window.__msgs.includes('OPEN_NEXT_LINK') || window.__msgs.includes('AUTOMATION_COMPLETE'), null, { timeout: 150000 });
    const r = await page.evaluate(() => ({ S: window.__S, clicks: window.__clicks }));
    await ctx.close();
    return r;
  }
  const [a, c, d, e] = await Promise.all([
    scenario('A', ['refuse', 'ok']),
    scenario('C', ['refuse', 'refuse']),
    scenario('D', ['silent', 'ok']),
    scenario('E', ['ok'], true),
  ]);
  const L = (r) => r.S.applicationState.links[0];
  ok(L(a).status === 'completed' && a.clicks === 2, 'refused then ok -> applied with 2 clicks: ' + L(a).status + ' ' + a.clicks);
  ok(!a.S.lazyWorkableHold, 'no hold after a retry that worked');
  ok(L(c).status === 'failed' && /twice/.test(L(c).error) && c.clicks === 2, 'refused twice -> failed: ' + L(c).status + ' ' + L(c).error);
  ok(c.S.lazyWorkableHold && c.S.lazyWorkableHold.until > Date.now() + 40 * 60000, 'hold of ~45 min set');
  ok(L(d).status === 'completed' && d.clicks === 2, 'silent then ok -> applied: ' + L(d).status + ' ' + d.clicks);
  ok(L(e).status === 'skipped' && e.clicks === 0 && /stays open for a later run/.test(L(e).error), 'held -> skipped untried: ' + L(e).status + ' ' + e.clicks);
  await b.close();
  console.log('wkhold: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((x) => { console.error(x); process.exit(1); });
