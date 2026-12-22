// Workable pre-fills Address from the visitor's IP ("Roubaix, France" on the
// live TetraScience form, 9 Dec 2026). Name, e-mail and location come from the
// profile; boxes like Headline keep what is there.
// (harness from wkhuman) Workable: "Something went wrong, please try again later" after Submit.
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
 <label for="firstname">First name*</label><input id="firstname" name="firstname" required value="Maxim">
 <label for="lastname">Last name*</label><input id="lastname" name="lastname" required>
 <label for="email">Email*</label><input id="email" name="email" type="email" required>
 <label for="phone">Phone*</label><input id="phone" name="phone" type="tel" required>
 <span id="address_label"><strong>Address</strong></span><input id="address" name="address" aria-labelledby="address_label" value="Roubaix, France">
 <span id="summary_label"><strong>Summary</strong></span><textarea id="summary" name="summary" aria-labelledby="summary_label"></textarea>
 <span id="headline_label"><strong>Headline</strong></span><input id="headline" name="headline" aria-labelledby="headline_label" value="Data person">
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
    globalThis.__lazyResumeFetch = async () => ({ ok: true, json: async () => ({ data: { resumeId: 'r1', resumeName: 'P', resume_data: { personalInformation: { firstName: 'Max', lastName: 'Example', email: 'm@x.io', phone: '850000000', country: 'Ireland', city: 'Swords', address: '37 Sample Rd', state: 'Co. Dublin' }, additionalContext: 'Career goals: senior roles. Employment history: no gaps.' } } }) });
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
  const ctx = await b.newContext(); const page = await ctx.newPage();
  const url = 'https://apply.workable.com/acme/j/ABC1234567/apply/';
  await page.route('**/*', (r) => r.request().url().startsWith('https://apply.workable.com/acme/') ? r.fulfill({ contentType: 'text/html', body: mode(['ok']).replace("setTimeout(done,300)", "window.__vals=['firstname','lastname','email','address','headline','summary'].map(i=>document.getElementById(i).value);setTimeout(done,300)") }) : r.fulfill({ status: 204, body: '' }));
  await page.addInitScript(stub(baseStore(url)));
  await page.addInitScript(src);
  await page.goto(url);
  await page.waitForFunction(() => window.__msgs.includes('OPEN_NEXT_LINK') || window.__msgs.includes('AUTOMATION_COMPLETE'), null, { timeout: 120000 });
  const r = await page.evaluate(() => ({ v: window.__vals || [], S: window.__S }));
  const [first, last, email, address, headline, summary] = r.v;
  ok(!/Career goals|Employment history/.test(summary || ''), 'private Additional Context never put in Summary: ' + summary);
  ok(address === '37 Sample Rd, Swords, Co. Dublin, Ireland', 'address from the profile, not the IP guess: ' + address);
  ok(first === 'Max' && last === 'Example' && email === 'm@x.io', 'name and e-mail from the profile: ' + [first, last, email].join(' | '));
  ok(headline === 'Data person', 'headline already filled is kept: ' + headline);
  ok(r.S.applicationState.links[0].status === 'completed', 'applied: ' + r.S.applicationState.links[0].status);

  // Required Summary: the AI answers with the private notes word for word
  // (as LazyApply's server did live on 9 Dec). The copy is dropped.
  const page2 = await ctx.newPage();
  const url2 = 'https://apply.workable.com/acme/j/ABC7654321/apply/';
  let asked = 0;
  await page2.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith('https://apply.workable.com/acme/')) return r.fulfill({ contentType: 'text/html', body: mode(['ok']).replace('name="summary" aria-labelledby="summary_label"', 'name="summary" aria-labelledby="summary_label" required').replace("setTimeout(done,300)", "window.__sum=document.getElementById('summary').value;setTimeout(done,300)") });
    if (/saveQuestionsV2/.test(u)) {
      asked++;
      const qs = JSON.parse(r.request().postData() || '{}').questions || [];
      return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ answers: qs.map((q) => ({ id: q.id, answer: /summary/i.test(q.question) ? 'Senior roles where architecture matters. Career goals: senior roles. Employment history: no gaps.' : 'x' })) }) });
    }
    return r.fulfill({ status: 204, body: '' });
  });
  await page2.addInitScript(stub(baseStore(url2)));
  await page2.addInitScript(src);
  await page2.goto(url2);
  await page2.waitForFunction(() => window.__msgs.includes('OPEN_NEXT_LINK') || window.__msgs.includes('AUTOMATION_COMPLETE'), null, { timeout: 120000 });
  const sum2 = await page2.evaluate(() => (document.getElementById('summary') || {}).value ?? window.__sum ?? '');
  ok(asked > 0, 'required Summary was asked of the AI');
  ok(!/Career goals|Employment history/.test(sum2 || ''), 'AI copy of the private notes dropped: ' + sum2);
  await b.close();
  console.log('wkaddress: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((x) => { console.error(x); process.exit(1); });
