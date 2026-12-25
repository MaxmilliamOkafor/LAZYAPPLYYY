// atsMulti.js, faults measured on real public forms of ~20 job sites (24 Dec 2026).
// Small pages built like the real ones; every person and value here is invented.
// Two months ahead, so it is always later than your notice period.
const SOON = new Date(Date.now() + 60 * 864e5), two = (n) => String(n).padStart(2, '0');
// "Available to Start" gets the applicant's own start date: a month's notice from today.
const START = new Date(); START.setMonth(START.getMonth() + 1);
const START_US = two(START.getMonth() + 1) + '/' + two(START.getDate()) + '/' + START.getFullYear();
const SOON_US = two(SOON.getMonth() + 1) + '/' + two(SOON.getDate()) + '/' + SOON.getFullYear(), SOON_ISO = SOON.getFullYear() + '-' + two(SOON.getMonth() + 1) + '-' + two(SOON.getDate());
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

  t(async () => { // BambooHR: hidden CV box, key-opened country list, a state list that turns into a text box
    const r = await form('acme.bamboohr.com', `<form><label for=e>Email</label><input id=e name=email type=text>
      <label for=cv>Resume</label><input id=cv type=file tabindex=-1 style="position:absolute;opacity:0;width:0;height:0">
      <label>County</label><div id=st><button type=button id=sb aria-haspopup=listbox aria-expanded=false aria-label="State –Select–">–Select–</button></div>
      <div><button type=button id=c aria-haspopup=listbox aria-expanded=false aria-label="Country –Select–">–Select–</button><div id=m></div></div>
      <fieldset role=radiogroup><div>How did you hear about this job opening? *</div><label><input type=radio name=h value=1>Website</label><label><input type=radio name=h value=2>Other</label></fieldset></form>
      <script>const c=document.getElementById('c'),m=document.getElementById('m');c.addEventListener('keydown',e=>{if(e.key==='Escape'){m.innerHTML='';c.setAttribute('aria-expanded','false')}if(e.key!=='ArrowDown'&&e.key!=='Enter')return;c.setAttribute('aria-expanded','true');m.innerHTML='<div role=listbox><div role=option>Iceland</div><div role=option>Ireland</div></div>';m.querySelectorAll('[role=option]').forEach(o=>o.onclick=()=>{c.textContent=o.textContent;c.setAttribute('aria-label','Country '+o.textContent);c.setAttribute('aria-expanded','false');m.innerHTML='';document.getElementById('st').innerHTML='<label for=s2>County</label><input id=s2 name=state.value type=text>'})});</script>`,
    { 'How did you hear': 'Other' }, rd('{cv:v("#cv"),country:document.getElementById("c").textContent,state:v("#s2"),radio:v("input[value=\'2\']")}'));
    ok(r.cv === 'cv.pdf', 'BambooHR: CV in the hidden file box ' + JSON.stringify(r));
    ok(r.country === 'Ireland', 'BambooHR: country list opened by key ' + JSON.stringify(r));
    ok(r.state === 'County Galway', 'BambooHR: state box that appears after the country ' + JSON.stringify(r));
    ok(r.radio === true, 'BambooHR: radio question without a label ' + JSON.stringify(r));
  });

  t(async () => { // Teamtailor: Rails hidden zero + consent in French; contact later stays off
    const r = await form('acme.teamtailor.com', `<form id=new_candidate><label for=e>Email</label><input id=e name=candidate[email] type=email required>
      <label><input type=hidden name=c1 value=0><input id=a type=checkbox name=c1 value=1 required><span>Requis. Oui, je déclare avoir lu la Politique de confidentialité et j'accepte le traitement de mes données personnelles</span></label>
      <label><input type=hidden name=c2 value=0><input id=b type=checkbox name=c2 value=1><span>Oui, Acme puisse me contacter pour de nouvelles offres</span></label></form>`, {}, rd('{a:v("#a"),b:v("#b")}'));
    ok(r.a === true, 'Teamtailor: required privacy consent ticked ' + JSON.stringify(r));
    ok(r.b === false, 'Teamtailor: future-contact box left alone ' + JSON.stringify(r));
  });

  t(async () => { // JazzHR: the CV goes in the CV's box only
    const r = await form('acme.applytojob.com', `<form id=form_submit_new_resume><label for=e>Email</label><input id=e name=email type=email>
      <label for=f1>Resume</label><input id=f1 type=file><label for=f2>Copy of your SSN card</label><input id=f2 type=file><label for=f3>Certificates</label><input id=f3 type=file><label for=f4>Photo</label><input id=f4 type=file accept="image/*">
      <label><input id=s type=checkbox>I consent to receive SMS/text messages regarding my application</label></form>`, { consent: 'Yes' }, rd('[v("#f1"),v("#f2"),v("#f3"),v("#f4"),v("#s")]'));
    ok(r[0] === 'cv.pdf', 'CV in the CV box ' + JSON.stringify(r));
    ok(r[1] === '' && r[2] === '' && r[3] === '', 'CV not in the SSN, certificate or photo box ' + JSON.stringify(r));
    ok(r[4] === false, 'SMS consent left alone ' + JSON.stringify(r));
  });

  t(async () => { // Zoho: labels in the row, drawn lists named by aria-controls
    const r = await form('acme.zohorecruit.com', `<form>
      <div class=crc-form-row><div>First Name *</div><div class=crc-form-field><lyte-dropdown><div id=sal role=combobox aria-haspopup=listbox aria-expanded=false aria-controls=Salutation>-None-</div></lyte-dropdown><lyte-input><input id=f type=text></lyte-input></div></div>
      <div class=crc-form-row><div>Last Name *</div><div class=crc-form-field><lyte-input><input id=l type=text></lyte-input></div></div>
      <div class=crc-form-row><div>Email *</div><div class=crc-form-field><lyte-input><input id=e type=text name=email></lyte-input></div></div>
      <div class=crc-form-row><div>Mobile *</div><div class=crc-form-field><lyte-input><input id=m type=text></lyte-input></div></div></form>`, {}, rd('[v("#f"),v("#l"),v("#e"),v("#m").replace(/\\D/g,"")]'));
    ok(r[0] === 'Alex' && r[1] === 'Example' && r[2] === 'alex@example.com' && /850000000$/.test(r[3]), 'Zoho: own details from the row labels ' + JSON.stringify(r));
  });

  t(async () => { // Recruitee: country-code button beside the phone; ISO date box
    const r = await form('acme.recruitee.com', `<form><label for=e>Email</label><input id=e name=candidate.email type=email>
      <button type=button role=combobox aria-expanded=false aria-label="Select country calling code: United States">+1</button><div role=listbox></div>
      <label for=p>Phone</label><input id=p name=candidate.phone type=tel value="+1"><label for=d>When can you start?</label><input id=d type=date></form>`, { 'When can you': SOON_US }, rd('{p:v("#p"),d:v("#d"),asked:(window.__asked||[]).map(q=>q.question).join("|")}'));
    ok(/850000000$/.test(String(r.p).replace(/\D/g, '')), 'a phone box that starts with "+1" is still filled ' + JSON.stringify(r));
    ok(r.d === SOON_ISO, 'date box takes a month/day/year answer ' + JSON.stringify(r));
    ok(!/calling code/i.test(r.asked || ''), 'the country-code button is not asked to the AI ' + JSON.stringify(r));
  });

  t(async () => { // HiringThing: a phone box that keeps only the code; subscribe box; Dropzone file boxes outside the form
    const r = await form('acme.hiringthing.com', `<form id=job-application-form><label for=e>Email Address</label><input id=e name=user.email type=text>
      <label for=p>Phone</label><input id=p name=user.phone type=tel><div><label>Cover Letter: (Word/PDF)</label><div class="dropzone dz-clickable">Drop</div></div><div><label>Resume: (Word/PDF)</label><div class="dropzone dz-clickable">Drop</div></div>
      <label><input id=s type=checkbox>Subscribe! Please notify me of new opportunities as they are posted.</label></form>
      <input id=h1 type=file class=dz-hidden-input style="position:absolute;visibility:hidden;width:0;height:0"><input id=h2 type=file class=dz-hidden-input style="position:absolute;visibility:hidden;width:0;height:0">
      <script>const p=document.getElementById('p');let last='';p.addEventListener('input',()=>{const d=p.value.replace(/\\D/g,'');if(Math.abs(d.length-last.length)>1&&p.value[0]==='+'){last='353';p.value='+353'}else{last=d}});</script>`, { Subscribe: 'Yes' }, rd('{p:v("#p"),s:v("#s"),c:v("#h1"),r:v("#h2")}'));
    ok(/850000000$/.test(String(r.p).replace(/\D/g, '')), 'phone box that drops a pasted +353 number ' + JSON.stringify(r));
    ok(r.s === false, 'Subscribe box left alone ' + JSON.stringify(r));
    ok(r.r === 'cv.pdf' && r.c === '', 'Dropzone: CV in the resume area only ' + JSON.stringify(r));
  });

  t(async () => { // Paylocity: placeholder dates, work history
    const r = await form('recruiting.paylocity.com', `<div><label for="info.email">Email Address (required)</label><input id="info.email" type=text><label for=d>Available to Start</label><input id=d type=text placeholder="MM/DD/YYYY">
      <label for=co>Company Name (required)</label><input id=co type=text><label for=po>Position (required)</label><input id=po type=text><label for=sd>Start Date (required)</label><input id=sd type=text placeholder="MM/YYYY"><label for=ed>End Date (required)</label><input id=ed type=text placeholder="MM/YYYY">
      <label><input id=cw type=checkbox>Currently Working Here</label>
      <label for=sms>We may use SMS during the hiring process. Do you give us permission to text you?</label><select id=sms required><option value="">--</option><option>Yes</option><option>No</option></select></div>`,
    { 'Available to Start': 'as soon as possible', SMS: 'Yes' }, rd('[v("#d"),v("#co"),v("#po"),v("#sd"),v("#ed"),v("#cw"),v("#sms"),v("[id=\'info.email\']")]'));
    ok(r[0] === START_US, 'date written the way the box shows ' + JSON.stringify(r));
    ok(r[1] === 'Globex' && r[2] === 'Software Engineer' && r[3] === '01/2023' && r[4] === '' && r[5] === true, 'current job filled from the profile ' + JSON.stringify(r));
    ok(r[6] === 'No', 'text messages not agreed to ' + JSON.stringify(r));
    ok(r[7] === 'alex@example.com', 'e-mail box known by its id ' + JSON.stringify(r));
  });

  t(async () => { // Dayforce in French; other languages
    const r = await form('jobs.dayforcehcm.com', `<form id=jobPostingApplication><label for=a>Adresse courriel</label><input id=a type=text><label for=b>Confirmer l’adresse de courriel</label><input id=b type=text>
      <label for=c>Voornaam</label><input id=c type=text><label for=d>Achternaam</label><input id=d type=text><label for=g>Förnamn</label><input id=g type=text><label for=h>Nazwisko</label><input id=h type=text><label for=i>Woonplaats</label><input id=i type=text>
      <button type=submit>Mettre à jour</button></form><button type=button test-id=application-next-step>Suivant</button>`, {}, `()=>{${val}const A=window.__lazyMultiAtsApi,r=document.querySelector('form');const s=A.submitButton(r),n=A.nextButton(r);return {v:['#a','#b','#c','#d','#g','#h','#i'].map(v),s:s&&s.textContent,n:n&&n.textContent}}`);
    ok(r.v && r.v[0] === 'alex@example.com' && r.v[1] === 'alex@example.com', 'French e-mail boxes ' + JSON.stringify(r));
    ok(r.v && r.v.slice(2).join() === 'Alex,Example,Alex,Example,Galway', 'Dutch, Swedish, Polish boxes ' + JSON.stringify(r));
    ok(!r.s && r.n === 'Suivant', '"Mettre à jour" is not Submit ' + JSON.stringify(r));
  });

  t(async () => { // choosing: whole words only
    const r = await form('acme.breezy.hr', '<form><input name=cEmail type=email></form>', {}, `()=>{const A=window.__lazyMultiAtsApi;const u=A.urlSaysSent||(()=>null);return {
      a:A.pickIndex(['Norway','Not yet','No, I do not'],'No'),b:A.pickIndex(['None','North','No'],'No'),c:A.pickIndex(['Yes, I am','No'],'Yes'),d:A.pickIndex(['Norway','Sweden'],'No'),
      e:u('/jobs/applied-scientist-ai'),f:u('/jobs/customer-success-manager/apply'),g:u('/jobs/12/thank-you'),h:u('/apply?success=true'),i:u('/jobs/12/applied')}}`);
    ok(r.a === 2 && r.b === 2 && r.c === 0 && r.d === -1, '"No" is not "Norway" or "Not yet" ' + JSON.stringify(r));
    ok(r.e === false && r.f === false && r.g && r.h && r.i, 'Applied Scientist / Success Manager links are not a success page ' + JSON.stringify(r));
  });

  // Whole runs: the page after Submit, and a refused form.
  async function run(pages) {
    const url = 'https://acme.breezy.hr/p/1-applied-scientist/apply';
    const link = { url, title: 'Applied Scientist', companyName: 'Acme', status: 'pending' };
    const c = await b.newContext(); const p = await c.newPage();
    await c.addInitScript(stub({ automationTabId: 7, applicationState: { isAutomationActive: true, currentIndex: 0, links: [link, { url: 'https://x.breezy.hr/p/2', status: 'pending' }] }, token: 't', resumeMeta: { resumeId: 'r1' }, applicationSessionId: 's1' }));
    await c.addInitScript(answer); await c.addInitScript(src);
    let n = 0; const seen = [];
    await c.route('**/*', (r) => { const q = r.request(); if (q.isNavigationRequest()) { seen.push(q.method() + ' ' + q.url()); return r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset=utf-8><body>' + pages[Math.min(n++, pages.length - 1)] + '</body>' }); } return /backend\.lazyapply/.test(q.url()) ? r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'application/json', body: '{"answers":[]}' }) : r.abort(); });
    await p.goto(url);
    let st = {};
    for (let i = 0; i < 80; i++) { await p.waitForTimeout(500); st = await p.evaluate(() => (window.__S.applicationState || { links: [{}] })).catch(() => st); const l = st.links[0]; if (/completed|failed|skipped/.test(l.status) || st.currentIndex > 0) break; }
    const extra = await p.evaluate(() => ({ clicks: window.__clicks, phone: (document.querySelector('[type=tel]') || {}).value })).catch(() => ({}));
    await c.close();
    return { ...st.links[0], extra, seen };
  }
  const F = '<form method=post action="/p/1-applied-scientist/sent"><label for=n>Full Name</label><input id=n name=cName required><label for=e>Email</label><input id=e name=cEmail type=email required>';
  t(async () => {
    const r = await run([F + '<button type=submit>Submit Application</button></form>', '<h1>Thank you for applying!</h1>']);
    ok(r.status === 'completed', 'a new page that thanks after Submit counts as applied ' + JSON.stringify(r).slice(0, 400));
  });
  t(async () => {
    const r = await run([F + '<label for=p>Phone</label><input id=p name=cPhoneNumber type=tel required><div id=er></div><button type=button id=go>Submit Application</button></form><script>window.__clicks=0;const p=document.getElementById("p");document.getElementById("go").onclick=()=>{window.__clicks++;if(!/^\\+?353/.test(p.value.replace(/\\s/g,""))&&window.__clicks>1||/^0?85/.test(p.value.replace(/\\s/g,""))){document.querySelector("form").remove();document.body.insertAdjacentHTML("beforeend","<h2>Thank you for applying!</h2>");}else{p.setAttribute("aria-invalid","true");document.getElementById("er").innerHTML="<div role=alert class=error>Phone number is not valid</div>"}}</script>']);
    ok(r.status === 'completed' && r.extra.clicks === 2, 'a refused phone is written the other way and sent once more ' + JSON.stringify(r).slice(0, 400));
  });
  t(async () => {
    const r = await run([F + '<button type=submit>Submit Application</button></form>', F + '<button type=submit>Submit Application</button></form>']);
    ok(r.status !== 'completed' && r.seen.length <= 2, 'the empty form again after Submit is not success, and is not sent twice ' + JSON.stringify(r).slice(0, 400));
  });

  let i = 0;
  await Promise.all(Array.from({ length: 5 }, async () => { while (i < jobs.length) { const f = jobs[i++]; try { await f(); } catch (e) { ok(false, 'test error ' + e.message.slice(0, 200)); } } }));
  await b.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
