// Workable: "Something went wrong, please try again later" after Submit.
// Retry once; two refusals hold Workable jobs; a held job is skipped untried.
const { chromium } = require('playwright-core');
const fs = require('fs');
const ext = process.argv[2];
const src = fs.readFileSync(ext + '/workableAts.js', 'utf8');

// Workable's Cloudflare "Verify you are human" box after Submit (seen live on
// jobs.workable.com 8 Dec 2026): a hidden turnstile-container opens to ~70 px,
// Submit greys out. Nothing is sent until a person ticks it.
const mode = (m) => `
<html><body><h1>Data Engineer</h1>
<form data-ui="application-form">
 <label for="firstname">First name*</label><input id="firstname" name="firstname" required>
 <label for="lastname">Last name*</label><input id="lastname" name="lastname" required>
 <label for="email">Email*</label><input id="email" name="email" type="email" required>
 <label for="phone">Phone*</label><input id="phone" name="phone" type="tel" required>
 <div id="turnstile-container-128849" class="styles__turnstile--3c7V7" hidden style="width:620px"></div>
 <button type="button" data-ui="application-form-submit">Submit application</button>
</form>
<script>
 window.__clicks=0; const MODE=${JSON.stringify(m)};
 const btn=document.querySelector('button'), box=document.querySelector('[id^=turnstile-container]');
 const done=()=>{ document.body.insertAdjacentHTML('beforeend','<div data-ui="application-submitted">Thank you for applying</div>'); document.querySelector('form').remove(); };
 window.__tick=()=>{ box.hidden=true; box.innerHTML=''; setTimeout(done,500); };
 btn.addEventListener('click',()=>{
   const n=++window.__clicks; const plan=MODE[n-1]||MODE[MODE.length-1];
   if(plan==='ok'){ setTimeout(done,300); return; }
   if(plan==='silent') return;
   btn.textContent='Submitting…'; btn.disabled=true;
   setTimeout(()=>{ box.hidden=false; box.innerHTML='<div style="width:300px;height:65px;border:1px solid #ccc">Verify you are human</div>';
     if(plan==='boxReset'){ btn.textContent='Submit application'; btn.disabled=false; }
     if(plan==='boxTick') setTimeout(()=>window.__tick(),3000);
   },1500);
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
    globalThis.__lazyResumeFetch = async () => ({ ok: true, json: async () => ({ data: { resumeId: 'r1', resumeName: 'P', resume_data: { personalInformation: { firstName: 'Max', lastName: 'Example', email: 'm@x.io', phone: '850000000', country: 'Ireland', city: 'Swords' } } } }) });
  })();`;
}
const baseStore = (url) => Object.assign({
  automationTabId: 7, token: 't', resumeMeta: { resumeId: 'r1' }, applicationSessionId: 's1',
  applicationState: { isAutomationActive: true, currentIndex: 0, links: [{ url, title: 'Data Engineer', companyName: 'Acme' }, { url: 'https://jobs.workable.com/view/NEXT/x' }] },
}, {});
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function scenario(name, plan) {
    const ctx = await b.newContext(); const page = await ctx.newPage();
    const url = 'https://jobs.workable.com/view/ABC' + name + '/data-engineer';
    await page.route('**/*', (r) => r.request().url().startsWith('https://jobs.workable.com/view/ABC') ? r.fulfill({ contentType: 'text/html', body: mode(plan) }) : r.fulfill({ status: 204, body: '' }));
    await page.addInitScript(stub(baseStore(url)));
    await page.addInitScript(src);
    const t0 = Date.now();
    await page.goto(url);
    await page.waitForFunction(() => window.__msgs.includes('OPEN_NEXT_LINK') || window.__msgs.includes('AUTOMATION_COMPLETE'), null, { timeout: 200000 });
    const r = await page.evaluate(() => ({ S: window.__S, clicks: window.__clicks, msgs: window.__msgs }));
    r.secs = (Date.now() - t0) / 1000;
    await ctx.close();
    return r;
  }
  const [h, rs, t, sil] = await Promise.all([
    scenario('H', ['boxStuck']),
    scenario('R', ['boxReset']),
    scenario('T', ['boxTick']),
    scenario('S', ['silent', 'ok']),
  ]);
  const L = (r) => r.S.applicationState.links[0];
  ok(L(h).status === 'skipped' && /Verify you are human/.test(L(h).error) && /stays open/.test(L(h).error), 'box, button stuck on Submitting -> skipped, kept open: ' + L(h).status + ' ' + L(h).error);
  ok(h.clicks === 1, 'no second Submit while the box is up: ' + h.clicks);
  ok(h.msgs.includes('LAZY_SHOW_TAB'), 'asks the background to show the tab');
  ok(h.secs > 85 && h.secs < 150, 'waits about 90 s for a person: ' + h.secs);
  ok(L(rs).status === 'skipped' && /Verify you are human/.test(L(rs).error) && rs.clicks === 1, 'box, button back to Submit (as on Max\'s run) -> skipped, not "No confirmation": ' + L(rs).status + ' ' + L(rs).error + ' clicks ' + rs.clicks);
  ok(!(rs.S.applicationState.failedLinks || []).length && !(h.S.applicationState.failedLinks || []).length, 'not counted as failed');
  ok(L(t).status === 'completed' && t.clicks === 1, 'ticked by a person -> applied: ' + L(t).status);
  ok(L(sil).status === 'completed' && sil.clicks === 2 && !sil.msgs.includes('LAZY_SHOW_TAB'), 'hidden box + silent page still gets the one retry: ' + L(sil).status + ' ' + sil.clicks);
  await b.close();
  console.log('wkhuman: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((x) => { console.error(x); process.exit(1); });
