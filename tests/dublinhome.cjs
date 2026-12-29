// A home in Lucan, Co. Dublin (28 Dec 2026): location questions get "Dublin, Ireland" even where the
// list offers "Lucan, Ireland" too; a postal address (street + postcode boxes) keeps Lucan.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1';
const { chromium } = require('playwright-core'); const os = require('os'), fs = require('fs'), path = require('path');
const L = require('./_lib.cjs'), { ok } = L; const E = path.resolve(process.argv[2]);
const P = JSON.parse(JSON.stringify(L.PROFILE)); Object.assign(P.resume_data.personalInformation, { city: 'Lucan', state: 'Dublin', zipCode: 'K78 0000', email: 'alex@example.test', phoneNumber: '+353 87 000 0000' });
const PLACES = ['Lucan, Ontario, Canada', 'Lucan, Ireland', 'Lucan, County Dublin, Ireland', 'Dublin, Ohio, United States', 'Dublin, Ireland', 'Dublin, California, United States'];
const list = `const PL=${JSON.stringify(PLACES)};`;
const combo = (id, label) => `<div class="select__container"><label for="${id}" id="${id}-label">${label}*</label><div class="select-shell"><div class="select__control"><div class="select__value-container"><div id="sv"></div><input id="${id}" class="select__input" type="text" role="combobox" aria-required="true" aria-autocomplete="list" aria-controls="lb"></div></div></div></div>
<script>(()=>{${list}const i=document.getElementById(${JSON.stringify(id)});let l;window.__typed=[];i.addEventListener('input',()=>{if(l)l.remove();l=null;const v=i.value;if(!v)return;window.__typed.push(v);setTimeout(()=>{if(l)l.remove();l=document.createElement('div');l.id='lb';l.setAttribute('role','listbox');for(const t of PL.filter(x=>x.toLowerCase().startsWith(v.split(',')[0].trim().toLowerCase()))){const o=document.createElement('div');o.setAttribute('role','option');o.className='select__option';o.textContent=t;o.onclick=()=>{const s=document.getElementById('sv');s.className='select__single-value';s.textContent=t;i.value='';l.remove();l=null};l.appendChild(o)}document.body.appendChild(l)},300)})})()</script>`;
const gh = `<!doctype html><html><head><title>Job Application for Engineer at townco</title></head><body><h1>Engineer</h1><div class="job__location">Dublin, Ireland</div><p>${'We build tools. '.repeat(30)}</p><form id="application-form">
<div class="field"><label for="first_name">First Name*</label><input id="first_name" type="text" aria-required="true"></div><div class="field"><label for="last_name">Last Name*</label><input id="last_name" type="text" aria-required="true"></div><div class="field"><label for="email">Email*</label><input id="email" type="text" aria-required="true"></div>
${combo('candidate-location', 'Location (City)')}
<button type="submit" class="btn">Submit application</button></form><script>document.querySelector('form').addEventListener('submit',(e)=>{e.preventDefault();fetch('https://log.test/x?l='+encodeURIComponent(document.getElementById('sv').textContent)+'&t='+encodeURIComponent(window.__typed.join('|')));setTimeout(()=>{location.href='https://job-boards.greenhouse.io/townco/jobs/1/confirmation'},300)})</script></body></html>`;
async function wholeRun() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lz-')), ext = path.join(dir, 'ext'); fs.cpSync(E, ext, { recursive: true });
  const c = await chromium.launchPersistentContext(path.join(dir, 'p'), { executablePath: process.env.CHROMIUM_PATH, headless: false, args: ['--headless=new', '--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + ext, '--load-extension=' + ext] });
  const sent = [], json = (r, o) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(o) }), html = (r, b) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: b });
  await c.route('**/*', (r) => { const q = r.request(), u = new URL(q.url()); if (!/^https?:$/.test(u.protocol)) return r.continue();
    if (u.hostname === 'log.test') { sent.push([u.searchParams.get('l'), u.searchParams.get('t')]); return json(r, {}); }
    if (u.hostname === 'backend.lazyapply.com') {
      if (/get-questions/.test(u.pathname)) return json(r, { textInputQuestions: [], textareaQuestions: [], radioInputQuestions: [], checkboxInputQuestions: [], resumeFileInputQuestions: [], coverLetterFileInputQuestions: [], numberInputQuestions: [], selectQuestions: [] });
      if (/\/resume\//.test(u.pathname)) return json(r, { data: { ...P.resume_data, resumeId: 'x', resumeName: 'Alex', mainFileDetails: { originalname: 'cv.pdf', location: 'https://files.test/cv.pdf' } } });
      // LazyApply's own server answers with the postal town.
      if (/saveQuestions/i.test(u.pathname)) { let b = {}; try { b = JSON.parse(q.postData()); } catch (e) {} return json(r, { success: true, answers: (b.questions || []).map((x) => ({ id: x.id, question: x.question, answer: /location/i.test(x.question) ? 'Lucan, Ireland' : '' })) }); }
      return json(r, { success: true, data: [], answers: [] }); }
    if (/details$/.test(u.pathname)) return json(r, { user: { v2Id: 'x' } });
    if (u.hostname === 'app.lazyapply.com') return html(r, '<h1>Dashboard</h1>');
    if (/greenhouse\.io$/.test(u.hostname) && q.resourceType() === 'document') return html(r, /confirmation/.test(u.pathname) ? '<h1>Thank you for applying</h1><p>Your application has been received.</p>' : gh);
    return r.fulfill({ status: 204, body: '' }); });
  const w = c.serviceWorkers()[0] || (await c.waitForEvent('serviceworker', { timeout: 20000 }));
  for (let i = 0; i < 40 && !(await w.evaluate(() => !!(self.chrome && chrome.storage && chrome.storage.local)).catch(() => false)); i++) await new Promise((r) => setTimeout(r, 250));
  await w.evaluate((prof) => chrome.storage.local.set({ token: 't', lazyAnswerProfile: prof, lazyAutomationSpeed: 3 }), P);
  const tab = await c.newPage(); await tab.goto('https://app.lazyapply.com/tab');
  await w.evaluate(async () => { const t = (await chrome.tabs.query({})).find((x) => /\/tab$/.test(x.url || x.pendingUrl || '')); await chrome.storage.local.set({ automationTabId: t.id }); });
  const p = await c.newPage(); await p.goto('https://app.lazyapply.com/dashboard');
  await p.evaluate((id) => { chrome.runtime.sendMessage(id, { type: 'START_AUTOMATION', data: [{ companyName: 'townco', title: 'Engineer', jobId: '1', link: 'https://job-boards.greenhouse.io/townco/jobs/1' }], resumeMeta: { v2Id: 'x', resumeId: 'x' }, sessionId: 's' }); }, w.url().split('/')[2]);
  for (let t0 = Date.now(); Date.now() - t0 < 110000 && !sent.length;) await new Promise((r) => setTimeout(r, 500));
  await c.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
  return sent[0] || ['(never sent)', ''];
}
(async () => {
  const b = await L.launch(), F = (...x) => x.map((f) => E + '/' + f);
  try {
    const q = await L.open(b, 'https://x.test/', '<body></body>', F('pickFix.js', 'answerFix.js'), P);
    const a = await q.evaluate((prof) => { const A = window.__lazyAnswers, t = (x) => A.textAnswer(x, prof), f = (x, ans) => { const l = [{ question: x, type: 'text', answer: ans }]; A.fix(l, prof); return l[0].answer; };
      return { loc: t('Location'), cur: t('Current location'), where: t('Where are you based?'), city: t('City'), ai: f('Which place are you in now?', 'Lucan, County Dublin, Ireland'), one: f('Nearest town to you', 'Lucan'), addr: f('Address', ''), essay: f('Tell us about a place you like', 'Lucan Demesne is a park near me') }; }, P);
    ok(a.loc === 'Dublin, Ireland' && a.cur === a.loc && a.where === a.loc, 'location questions: ' + JSON.stringify([a.loc, a.cur, a.where]));
    ok(a.city === 'Dublin', 'a City box alone: ' + a.city);
    ok(a.ai === 'Dublin, Ireland' && a.one === 'Dublin', "the server's Lucan answer: " + a.ai + ' / ' + a.one);
    ok(/Lucan/.test(a.addr) && /K78/.test(a.addr), 'the full postal address keeps Lucan: ' + a.addr);
    ok(a.essay === 'Lucan Demesne is a park near me', 'other text is left alone');
    await q.close();
    const r = await L.open(b, 'https://x.test/', '<body><label for=s>Street address</label><input id=s><label for=c>City</label><input id=c><label for=z>Postcode</label><input id=z></body>', F('pickFix.js', 'answerFix.js'), P);
    ok((await r.evaluate((prof) => window.__lazyAnswers.textAnswer('City', prof), P)) === 'Lucan', 'City beside street and postcode keeps Lucan'); await r.close();
    const lab = 'What would be your current location?';
    const h = await L.open(b, 'https://jobs.ashbyhq.com/x/1/application', `<div class="_fieldEntry_1 ashby-application-form-field-entry" data-field-path="_systemfield_location"><label class="_required_1" for="_systemfield_location">${lab}</label><input id="i" role="combobox" aria-autocomplete="list" placeholder="Start typing..."></div><script>${list}const i=document.getElementById('i');let l;i.addEventListener('input',()=>{if(l)l.remove();l=null;const v=i.value.split(',')[0].toLowerCase();setTimeout(()=>{if(l)l.remove();l=document.createElement('div');l.setAttribute('role','listbox');for(const t of PL.filter(x=>x.toLowerCase().startsWith(v))){const o=document.createElement('div');o.setAttribute('role','option');o.textContent=t;o.onclick=()=>{i.value=t;window.__got=t;l.remove()};l.appendChild(o)}document.body.appendChild(l)},200)})</script>`, F('pickFix.js', 'answerFix.js', 'ghFix.js'), P);
    await h.waitForTimeout(400); await h.evaluate(() => window.__lazyGhFix.assist('test')); const ash = await h.evaluate(() => window.__got); ok(ash === 'Dublin, Ireland', 'Ashby picks ' + ash); await h.close();
    // Lever's own script (29 Dec 2026): it searches half a second after a keydown, empties the box on blur, and names countries "IRL".
    const lever = (value) => `<div class="application-field"><input id="location-input" class="location-input" name="location" required value="${value}"><input type="hidden" id="selected-location" name="selectedLocation"><div class="dropdown-container" style="display:none"><div class="dropdown-results"></div></div></div><script>const PL=['Lucan, Dublin, IRL','Lucan, MN, USA','Dublin, OH, USA','Dublin, IRL','Dublin, Leinster, IRL'];const i=document.getElementById('location-input'),d=document.querySelector('.dropdown-results'),box=d.parentElement,h=document.getElementById('selected-location');let T;
i.addEventListener('input',()=>{box.style.display='block'});i.addEventListener('keydown',()=>{clearTimeout(T);T=setTimeout(()=>{d.innerHTML='';const v=i.value.split(',')[0].toLowerCase();if(v)for(const t of PL.filter(x=>x.toLowerCase().startsWith(v))){const o=document.createElement('div');o.className='dropdown-location';o.textContent=t;d.appendChild(o)}},500)});
i.addEventListener('blur',()=>{if(box.style.display!=='none'){box.style.display='none';d.innerHTML='';i.value='';h.value=''}});document.addEventListener('mousedown',(e)=>{const o=e.target.closest&&e.target.closest('.dropdown-location');if(o){box.style.display='none';i.value=o.textContent;h.value=o.textContent;d.innerHTML=''}})</script>`;
    for (const [value, what] of [['Lucan, Ireland', 'a typed Lucan'], ['', 'an empty required box']]) {
      const v = await L.open(b, 'https://jobs.lever.co/x/1/apply', lever(value), F('pickFix.js', 'answerFix.js', 'ghFix.js'), P);
      let lev = ''; for (let k = 0; k < 40 && !lev; k++) { await v.waitForTimeout(500); lev = await v.evaluate(() => document.getElementById('selected-location').value); } ok(lev === 'Dublin, IRL', 'Lever, ' + what + ': ' + lev); await v.close();
    }
  } finally { await b.close(); }
  const [got, typed] = await wholeRun();
  ok(got === 'Dublin, Ireland', 'whole Greenhouse run sends ' + got + ' (typed ' + typed + ')');
  ok(!/lucan/i.test(typed), 'Lucan is never typed in the location box');
  // The other sites' vendor scripts carry the same rule.
  for (const f of ['atsAutomation', 'linkedin', 'indeed', 'glassdoor', 'simplyHired', 'ziprecruiter']) { const s = fs.readFileSync(E + '/' + f + '.bundle.js', 'utf8'); ok(!/resume_data\.personalInformation\.city\b/.test(s) && /__lazyPick\.homeCity\(/.test(s), f + ' asks for the city, not the postal town'); }
  L.done('dublinhome');
})().catch((e) => { console.log(e); process.exit(1); });
