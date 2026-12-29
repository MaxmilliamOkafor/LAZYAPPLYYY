// Faults seen on real ads of 29 Dec 2026 (Dayforce, JazzHR, softgarden, Breezy, Pinpoint, Traffit, Recruitee).
// Small pages with the real markup; every person and value here is invented.
const { chromium } = require('playwright-core');
const fs = require('fs');
const ext = process.argv[2];
const answer = fs.readFileSync(ext + '/answerFix.js', 'utf8');
const src = fs.readFileSync(ext + '/atsMulti.js', 'utf8');
const RD = {
  personalInformation: { firstName: 'Alex', lastName: 'Example', email: 'alex@example.com', phoneNumber: '+353850000000', country: 'Ireland', city: 'Galway', state: 'County Galway', address: '1 Test Street', zipCode: 'H91 0000' },
  miscellaneous: { linkedinUrl: 'https://www.linkedin.com/in/alex-example' }, skills: ['Python', 'SQL'],
  workExperience: [{ jobTitle: 'Software Engineer', company: 'Globex', startDate: '2023-01', endDate: 'Present', currentlyWorkHere: true }],
};
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

const stub = (state) => `(() => {
  const S = window.__S = ${JSON.stringify(state || {})}; window.__msgs = [];
  const has = sessionStorage.getItem('S'); if (has) Object.assign(S, JSON.parse(has));
  const save = () => sessionStorage.setItem('S', JSON.stringify(S));
  window.chrome = { runtime: { lastError: null, onMessage: { addListener() {} }, sendMessage(m, cb) { window.__msgs.push(m);
      const r = m.method === 'getFile' ? { arrayBuffer: [37, 80, 68, 70], fileName: 'cv.pdf', type: 'application/pdf' } : m.type === 'GET_CURRENT_TAB' ? { tabId: 7 } : { success: true }; setTimeout(() => cb && cb(r), 1); } },
    storage: { onChanged: { addListener() {} }, local: {
      get(k, cb) { const o = {}; (Array.isArray(k) ? k : [k]).forEach((x) => { if (x in S) o[x] = JSON.parse(JSON.stringify(S[x])); }); setTimeout(() => cb(o), 1); },
      set(o, cb) { Object.assign(S, JSON.parse(JSON.stringify(o))); save(); cb && setTimeout(cb, 1); },
      remove(k, cb) { (Array.isArray(k) ? k : [k]).forEach((x) => delete S[x]); save(); cb && setTimeout(cb, 1); } } } };
  globalThis.__lazyResumeFetch = async () => ({ ok: true, json: async () => ({ data: { resumeId: 'r1', resumeName: 'P', resume_data: ${JSON.stringify(RD)} } }) });
})();`;

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });

  // Fills a form with the extension's own fill loop; the AI's answers are given by the test.
  async function form(host, html, ai, read) {
    const c = await b.newContext(); const p = await c.newPage();
    await c.addInitScript(stub()); await c.addInitScript(answer);
    await c.addInitScript(src.replace('let SITE = null;', 'let SITE = siteFor(location.hostname);'));
    await c.route('**/*', (r) => (r.request().isNavigationRequest() ? r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset=utf-8><body>' + html + '</body>' }) : r.abort()));
    try {
      await p.goto('https://' + host + '/x', { timeout: 15000 });
      return await Promise.race([p.evaluate(async ([RD, ai, read]) => {
        window.fetch = async (u, o) => { const q = JSON.parse(o.body).questions; window.__asked = q; return { ok: true, json: async () => ({ answers: q.map((x) => ({ id: x.id, answer: (Object.entries(ai).find(([k]) => x.question.includes(k)) || [])[1] ?? null })) }) }; };
        const A = window.__lazyMultiAtsApi, P = { resume_data: RD, fileUrl: 'x', fileName: 'cv.pdf', token: 'x', resumeId: 'r' };
        const root = A.formRoot() || document.querySelector('form') || document.body;
        const B = A.basics(P);
        if (A.fillStep) await A.fillStep(root, P, B, 1);
        else {
          // Versions before 0.10.11 exported the parts only.
          const qs = A.collect(root, B);
          for (const q of qs) { const k = Object.entries(ai).find(([x]) => (q.question || '').includes(x)); if (q.type !== 'basic') q.answer = k ? k[1] : null; }
          for (const q of qs) try { await A.fillOne(q, B, P); } catch (e) {}
        }
        return (0, eval)('(' + read + ')')();
      }, [RD, ai || {}, read.toString()]), new Promise((r) => setTimeout(() => r({ slow: true }), 40000))]);
    } catch (e) { return { error: e.message.slice(0, 200) }; } finally { await c.close(); }
  }
  const val = 'const v=(s)=>{const e=document.querySelector(s);return e?(e.type==="file"?[...e.files].map(f=>f.name).join():e.type==="checkbox"||e.type==="radio"?e.checked:e.value):"none"};';
  const rd = (body) => `()=>{${val}return ${body}}`;
  const jobs = [];
  const t = (f) => jobs.push(f);

  // ---- cases
  const YN = (id, q, star) => `<div class="form-group"><label id="resumator-questionnaire-q${id}-label" for="resumator-questionnaire-q${id}" class="control-label">${q}${star ? '<i class="asterisk">*</i>' : ''}</label>
    <input type="hidden" name="resumator-questionnaire[${id}]" id="resumator-questionnaire-q${id}" value=""><label class="checkbox" for="resumator-checkbox-${id}-1"><input type="checkbox" id="resumator-checkbox-${id}-1" name="resumator-checkbox-${id}-1" value="Yes">Yes</label><label class="checkbox" for="resumator-checkbox-${id}-2"><input type="checkbox" id="resumator-checkbox-${id}-2" name="resumator-checkbox-${id}-2" value="No">No</label></div>`;
  t(async () => { // JazzHR: each choice has a name of its own
    const r = await form('acme.applytojob.com', `<form id=form_submit_new_resume><label for=e>Email</label><input id=e name=email type=email>
      <input id=z name="resumator-postal-value" placeholder="Postal">${YN(11, 'Have you ever applied for employment here before?', 1)}${YN(12, 'Are you available to work full time?', 1)}</form>`,
      { 'applied for employment': 'No', 'full time': 'Yes' }, rd('{z:v("#z"),a:[v("#resumator-checkbox-11-1"),v("#resumator-checkbox-11-2")],b:[v("#resumator-checkbox-12-1"),v("#resumator-checkbox-12-2")],asked:(window.__asked||[]).map(q=>q.question)}'));
    ok(r.asked.length === 2 && /applied for employment/.test(r.asked[0]) && /full time/.test(r.asked[1]), 'JazzHR: two questions, not four boxes ' + JSON.stringify(r));
    ok(!r.a[0] && r.a[1], 'JazzHR: No ticked, Yes left ' + JSON.stringify(r));
    ok(r.b[0] && !r.b[1], 'JazzHR: Yes ticked, No left ' + JSON.stringify(r));
    ok(!!r.z, 'JazzHR: postal box filled ' + JSON.stringify(r));
  });
  const SG = (n, q) => `<div class="Q__Container"><div class="Q__Text">${q}</div><div class="RadioGroup__Container"><label class="Radio__Container"><div><input type="radio" name="applicationData.answers.${n}.answer" value="Yes"></div><span class="Radio__Label">Yes</span></label><label class="Radio__Container"><div><input type="radio" name="applicationData.answers.${n}.answer" value="No"></div><span class="Radio__Label">No</span></label></div></div>`;
  t(async () => { // softgarden: the class of a choice says "Label"
    const r = await form('jobs-x.career.softgarden.de', `<form><label for=e>Email</label><input id=e name=email type=email>${SG(0, 'Do you live in Qatar? *')}${SG(1, 'Do you speak French? *')}<button class=btn-submit type=button>Submit application</button></form>`,
      { 'live in Qatar': 'No', 'speak French': 'Yes' }, rd('{a:[...document.querySelectorAll("input[type=radio]")].map(x=>x.checked),asked:(window.__asked||[]).map(q=>q.question)}'));
    ok(/live in Qatar/.test(r.asked[0]) && /speak French/.test(r.asked[1]), 'softgarden: the question is asked, not "Yes" ' + JSON.stringify(r));
    ok(JSON.stringify(r.a) === '[false,true,true,false]', 'softgarden: both answered ' + JSON.stringify(r));
  });
  const ANT = (id, lab, opts) => `<div class="ant-form-item"><label for="${id}" class="ant-form-item-required" title="${lab}">${lab}</label><div class="ant-select"><div class="ant-select-selector"><input id="${id}" ${id === 'countryCode' ? '' : 'readonly style="opacity:0"'} class="ant-select-selection-search-input" role="combobox" type="search" aria-required="true" aria-expanded="false" aria-haspopup="listbox" aria-autocomplete="list" aria-controls="${id}_list" value=""><span class="ant-select-selection-item"></span></div></div></div>
    <script>(()=>{const e=document.getElementById(${JSON.stringify(id)}),sel=e.closest('.ant-select');e.addEventListener('mousedown',()=>{if(e.getAttribute('aria-expanded')==='true')return;e.setAttribute('aria-expanded','true');const l=document.createElement('div');l.id=e.id+'_list';l.setAttribute('role','listbox');for(const o of ${JSON.stringify(opts)}){const d=document.createElement('div');d.setAttribute('role','option');d.textContent=o;d.onclick=()=>{sel.querySelector('.ant-select-selection-item').textContent=o;l.remove();e.setAttribute('aria-expanded','false')};l.append(d)}document.body.append(l)});e.addEventListener('blur',()=>{setTimeout(()=>{const l=document.getElementById(e.id+'_list');if(l)l.remove();e.setAttribute('aria-expanded','false')},300)})})()</script>`;
  t(async () => { // Dayforce: every list is a box of type "search"
    const r = await form('jobs.dayforcehcm.com', `<form id=personalInfo><label for=e>Email Address</label><input id=e name=email type=email>
      ${ANT('countryCode', 'Country', ['Iran', 'Ireland', 'United Kingdom'])}${ANT('preferredContactMethod', 'Preferred Contact Method', ['Email', 'Mobile Phone'])}${ANT('candidateSource', 'How did you hear about this job?', ['Job Board', 'Indeed', 'Recruiter'])}
      <label for=l2 class=ant-form-item-required>Address Line 2</label><input id=l2 type=text required>
      <label for=site>Search jobs</label><input id=site type=search></form>`, { 'hear about': 'Job Board' }, rd('{l:[...document.querySelectorAll(".ant-select-selection-item")].map(x=>x.textContent),s:v("#site"),l2:v("#l2")}'));
    ok(r.l && r.l[0] === 'Ireland', 'Dayforce: country chosen ' + JSON.stringify(r));
    ok(r.l && r.l[1] === 'Email', 'Dayforce: contacted by e-mail ' + JSON.stringify(r));
    ok(r.l && r.l[2] === 'Job Board', 'Dayforce: source chosen ' + JSON.stringify(r));
    ok(r.l2 === 'N/A', 'Dayforce: a second address line it insists on ' + JSON.stringify(r));
    ok(r.s === '', 'a plain search box is left alone ' + JSON.stringify(r));
  });
  t(async () => { // Breezy: the heading over the box, and the currency beside the amount
    const r = await form('acme-uk.breezy.hr', `<form><div class=section><h3><span>Full Name</span><span class=required>*</span></h3><input name=cName required><h3><span>Email Address</span></h3><input name=cEmail type=email required>
      <h3><span>Phone Number</span></h3><input name=cPhoneNumber><p>By providing your phone number you agree to receive informational text messages from Acme.</p><h3><span>Address</span><span class=required>*</span></h3><input name=cAddress id=a required placeholder=Address>
      <h3><span>Desired Salary</span></h3><span><select name=salaryCurrency id=cur><option value=USD>US Dollar ($)</option><option value=AUD>Australian Dollar ($)</option><option value=EUR>Euro (€)</option><option value=EGP>Egyptian Pound (£)</option><option value=GBP>British Pound Sterling (£)</option></select></span></div></form>`, {}, rd('{a:v("#a"),c:v("#cur")}'));
    ok(/Test S/.test(r.a), 'Breezy: address under a text-message notice ' + JSON.stringify(r));
  });
  t(async () => { // rules on their own
    const r = await form('acme.breezy.hr', '<form><input name=cEmail type=email></form>', {}, `()=>{const F=(q,place)=>{const x=[q];try{window.__lazyAnswers.fix(x,{resume_data:RDX},place)}catch(e){return 'ERR '+e.message}return x[0].answer};
      const RDX={personalInformation:{firstName:'Alex',country:'Ireland',city:'Galway'},miscellaneous:{expectedSalaryAmount:'60000',expectedSalaryCurrency:'EUR',noticePeriod:'1 month'}};
      const V=['Active Wartime Or Campaign Badge Veteran','Disabled Veteran','I Am A Protected Veteran, But I Choose Not To Self-Identify The Classifications To Which I Belong','I Am Not A Protected Veteran','I Choose Not To Identify','Prefer Not To Say'];
      return {vet:F({id:1,type:'select',question:'Veteran Status',options:V,answer:null}),
        vet2:F({id:1,type:'select',question:'Veteran Status',options:V.slice(0,4),answer:null}),
        how:F({id:1,type:'select',question:'Preferred Contact Method',options:['Email','Mobile Phone'],answer:null}),
        age:(()=>{const x=[{id:1,type:'radio',question:'Are you 18 years old or older? (Proof of citizenship or immigration status will be required upon employment)',options:['Yes','No'],answer:null}];window.__lazyAnswers.fix(x,{resume_data:{...RDX,workExperience:[{jobTitle:'Engineer',company:'Acme',startDate:'2020-01'}]}});return x[0].answer})(),
        wk:F({id:1,type:'text',question:'What is your notice period in weeks?',options:[],answer:null}),
        np:F({id:1,type:'text',question:'What is your notice period?',options:[],answer:null}),
        av:F({id:1,type:'date',question:'Available from',options:[],answer:null}),
        cur:F({id:1,type:'select',question:'Salary currency',options:['US Dollar ($)','Euro (€)','Egyptian Pound (£)'],answer:null})}}`);
    ok(r.vet === 'I Choose Not To Identify' || r.vet === 'Prefer Not To Say', 'veteran: a choice that claims nothing ' + JSON.stringify(r));
    ok(!/^I Am A Protected/.test(String(r.vet2)), 'veteran: never "I am a protected veteran, but..." ' + JSON.stringify(r));
    ok(r.age === 'Yes', '18 or older, with a note about citizenship after it ' + JSON.stringify(r));
    ok(r.wk === '4', 'a month of notice is 4 weeks ' + JSON.stringify(r));
    ok(r.np === '1 month', 'notice in its own words ' + JSON.stringify(r));
    ok(!!r.av, '"Available from" is a start date ' + JSON.stringify(r));
    ok(r.how === 'Email', 'contact method ' + JSON.stringify(r));
    ok(r.cur === 'Euro (€)', 'currency by its name ' + JSON.stringify(r));
  });
  t(async () => { // Traffit in Polish
    const r = await form('acme.traffit.com', `<form><label for=e>E-mail</label><input id=e name=email type=email><label for=p class=required>Numer telefonu<span>&nbsp;*</span></label><input id=p type=text name="dynamic_form[properties][222][701]" required></form>`, {}, rd('v("#p")'));
    ok(/850000000/.test(String(r).replace(/\D/g, '')), 'Traffit: phone in Polish ' + JSON.stringify(r));
  });
  t(async () => { // Recruitee: a tab that opens on mousedown only
    const c = await b.newContext(); const p = await c.newPage(); const url = 'https://acme.recruitee.com/o/data-engineer';
    await c.addInitScript(stub({ automationTabId: 7, applicationState: { isAutomationActive: true, currentIndex: 0, links: [{ url, title: 'Data Engineer', companyName: 'Acme', status: 'pending' }] }, token: 't', resumeMeta: { resumeId: 'r1' }, applicationSessionId: 's1' }));
    await c.addInitScript(answer); await c.addInitScript(src);
    await c.route('**/*', (r) => (r.request().isNavigationRequest() ? r.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset=utf-8><body><button id=t type=button role=tab aria-selected=false data-testid="header-tab-apply-button">Apply</button><div id=f hidden><form id="offer-application-form"><label for=n>Full name</label><input id=n name="candidate.name"><label for=e>Email</label><input id=e name="candidate.email" type=email></form></div><script>document.getElementById('t').addEventListener('mousedown',()=>{document.getElementById('f').hidden=false})</script>` }) : r.abort()));
    await p.goto(url); let v = '';
    for (let i = 0; i < 40 && !v; i++) { await p.waitForTimeout(500); v = await p.evaluate(() => document.getElementById('n').value).catch(() => ''); }
    await c.close();
    ok(v === 'Alex Example', 'Recruitee: the Apply tab opens and the form is filled ' + JSON.stringify(v));
  });

  let i = 0;
  await Promise.all(Array.from({ length: 5 }, async () => { while (i < jobs.length) { const f = jobs[i++]; try { await f(); } catch (e) { ok(false, 'test error ' + e.message.slice(0, 200)); } } }));
  await b.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
