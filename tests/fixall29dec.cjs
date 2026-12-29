// Faults found on 29 Dec 2026 in a real run and on live forms: the panel of another extension sent
// to the AI, lists read from the question before, Comeet's hidden form, Traffit's "Mark all" and lists,
// questions in other languages. Small pages with the real markup; every person here is invented.
const { chromium } = require('playwright-core');
const fs = require('fs');
const ext = process.argv[2], R = (f) => fs.readFileSync(ext + '/' + f, 'utf8');
const RD = {
  personalInformation: { firstName: 'Alex', lastName: 'Example', email: 'alex@example.com', phoneNumber: '+353850000000', country: 'Ireland', city: 'Galway', state: 'County Galway', address: '1 Test Street', zipCode: 'H91 0000' },
  miscellaneous: { linkedinUrl: 'https://www.linkedin.com/in/alex-example', expectedSalaryAmount: '60000', expectedSalaryCurrency: 'EUR', noticePeriod: '1 month', authorisedToWork: ['Ireland'] }, skills: ['Python'],
  education: [{ degree: { degreeName: 'BSc', specialization: ['Computer Science'] }, institution: { name: 'Example University' }, endDate: '2017-06' }, { degree: { degreeName: 'MSc' }, institution: { name: 'Sample College' }, endDate: '2021-09' }],
  workExperience: [{ jobTitle: 'Software Engineer', company: 'Globex', startDate: '2018-01', endDate: 'Present', currentlyWorkHere: true }],
};
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const stub = (state) => `(() => {
  const S = window.__S = ${JSON.stringify(state || {})}; window.__msgs = [];
  window.chrome = { runtime: { lastError: null, onMessage: { addListener() {} }, sendMessage(m, cb) { window.__msgs.push(m);
      const r = m.method === 'getFile' ? { arrayBuffer: [37, 80, 68, 70], fileName: 'cv.pdf', type: 'application/pdf' } : m.type === 'GET_CURRENT_TAB' ? { tabId: 7 } : { success: true, ok: true }; setTimeout(() => cb && cb(r), 1); } },
    storage: { onChanged: { addListener() {} }, local: {
      get(k, cb) { const o = {}; (Array.isArray(k) ? k : [k]).forEach((x) => { if (x in S) o[x] = JSON.parse(JSON.stringify(S[x])); }); setTimeout(() => cb(o), 1); },
      set(o, cb) { Object.assign(S, JSON.parse(JSON.stringify(o))); cb && setTimeout(cb, 1); },
      remove(k, cb) { (Array.isArray(k) ? k : [k]).forEach((x) => delete S[x]); cb && setTimeout(cb, 1); } } } };
  globalThis.__lazyResumeFetch = async () => ({ ok: true, json: async () => ({ data: { resumeId: 'r1', resumeName: 'P', resume_data: ${JSON.stringify(RD)} } }) });
})();`;

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const open = async (url, html, setup) => { const p = await b.newPage(); await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: r.request().url() === url ? html : '' })); if (setup) await p.addInitScript(setup); await p.goto(url); return p; };

  // 1. Answers.
  { const p = await open('https://jobs.test/', '<p>x</p>', stub()); await p.addScriptTag({ content: R('answerFix.js') });
    const T = (q) => p.evaluate(([q, r]) => String(self.__lazyAnswers.textAnswer(q, { resume_data: r }, {}) || ''), [q, RD]);
    const C = (q, o) => p.evaluate(([q, o, r]) => self.__lazyAnswers.answerFor({ question: q, options: o }, { resume_data: r }, 'London, United Kingdom'), [q, o, RD]);
    ok(await T('What is your city of residence?*') === 'Galway', 'city of residence');
    ok(await T('What is your country of residence?*') === 'Ireland', 'country of residence');
    ok(await T('In which city do you currently live?') === 'Galway', 'which city do you live in');
    ok(await T('What is your favourite city?') === '', 'a favourite city is left');
    ok(await T('* Jak wygląda Twoja dostępność lub okres wypowiedzenia?') === '1 month', 'Polish notice period');
    ok(await T('Kündigungsfrist') === '1 month', 'German notice period');
    ok(/60,?000/.test(await T('Gehaltsvorstellung (brutto/Jahr)')), 'German salary');
    ok(/60,?000/.test(await T('Prétentions salariales')), 'French salary');
    ok(await T('Aktuelles Gehalt') === '', 'a current salary is not the expected one');
    ok(/\d/.test(await T('Salary Expectations * What are your gross salary expectations for this position? Please specify your expected monthly or annual salary.')), 'an amount, not "Annual"');
    ok(await T('Current or Most Recent University') === 'Sample College', 'latest university');
    { const L = ['Select...', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13+'], y = String(Math.floor((Date.now() - new Date(2018, 0, 1)) / (365.25 * 864e5)));
      ok(await C('How many years of relevant, post college work experience do you have?', L) === y, 'years since the first job');
      ok(!(await C('How many years of relevant Salesforce experience do you have?', L)), 'years with one tool are left'); }
    ok(await C('What is your tax residence?', ['Bulgaria', 'Croatia', 'Greece', 'Spain', 'My country is not listed here']) === 'My country is not listed here', 'country not listed');
    ok(await C('What is your tax residence?', ['Bulgaria', 'Ireland', 'My country is not listed here']) === 'Ireland', 'own country when listed');
    ok(await C('Degree Programme', ['Economics', 'Computer Science', 'None of the above']) === 'Computer Science', 'degree programme');
    ok(await C('What is your age range?', ['18-29', '30-39', 'I prefer not to answer']) === 'I prefer not to answer', 'age is never guessed');
    ok(await C('Are you amenable to working in US Timezone?', ['Yes', 'No']) === 'Yes', 'time zone');
    ok(await C('Are you comfortable with a salary of 20k in the US time zone?', ['Yes', 'No']) !== 'Yes', 'a salary is not agreed to');
    const U = 'Which university are you currently attending or did you last attend? Please select "Other (School Not Listed)" if your school is not listed.', F = 'ABCDEFGH'.split('').map((x) => x + ' University');
    ok(await C(U, ['Click Here (If you encounter an issue, update your browser)', ...F, 'Sample College', 'Other (School Not Listed)']) === 'Sample College', 'university last attended');
    ok(await C(U, ['Click Here (If you encounter an issue, update your browser)', ...F, 'Other (School Not Listed)']) === 'Other (School Not Listed)', 'school not listed');
    ok(/job board/i.test(await C('Please tell us how you heard about this opportunity.', ['Select...', 'Friend or Family', 'Job Board (Indeed, Monster, etc.)', 'Palantir Event']) || ''), 'how you heard');
    await p.close(); }

  // 2. The page sent to the AI never holds another extension's panel, whatever changed meanwhile.
  { const p = await open('https://job-boards.greenhouse.io/x/jobs/1', '<body><form><label for="a">First Name</label><input id="a"></form><div id="ua-panel"><label>Saved Responses (125)<input id="ua-x"></label></div></body>', stub());
    await p.addScriptTag({ content: `XMLHttpRequest.prototype.send = function (x) { window.__sent = x; };` });
    for (const f of ['foreignGuard.js', 'jobAdGuard.js', 'laAdGuard.js']) await p.addScriptTag({ content: R(f) });
    const sent = await p.evaluate(() => { const html = document.body.outerHTML; document.querySelector('form').insertAdjacentHTML('beforeend', '<i>spinner</i>'); const x = new XMLHttpRequest(); x.open('POST', 'https://backend.lazyapply.com/products/get-questions'); x.send(JSON.stringify({ html })); return window.__sent; });
    ok(/First Name/.test(sent), 'the form is sent'); ok(!/Saved Responses/.test(sent), 'the panel is not sent');
    await p.close(); }

  // 3. An answer for a box that is not on the page never stops the others.
  { const s = R('atsAutomation.bundle.js'); ok(/textInputQuestions:c\.filter\(LQ\)/.test(s) && /checkboxInputQuestions:p\.filter\(LQ\)/.test(s) && /resumeFileInputQuestions:f\.filter\(Boolean\)/.test(s), 'questions without a box are dropped');
    ok(/never the list of the question before/.test(s), 'the open list of the question before is not read'); }

  const M = async (url, html, extra) => { const p = await open(url, html, stub(Object.assign({ automationTabId: 7, applicationState: { isAutomationActive: true, currentIndex: 0, links: [{ url, status: 'pending', title: 'Role', companyName: 'Hooli' }] }, token: 't', resumeMeta: { v2Id: 'x', resumeId: 'x' }, lazyAnswerProfile: { resume_data: RD } }, extra || {})));
    for (const f of ['answerFix.js', 'atsMulti.js']) await p.addScriptTag({ content: R(f) }); return p; };

  // 4. Comeet: the "share" frame is not the form; Apply is pressed.
  { const p = await M('https://www.comeet.com/jobs/hooli/10.000/role/A2.77F', `<body><button id="showApplyForm" data-qa="applyButton" onclick="this.dataset.n=(+this.dataset.n||0)+1;document.getElementById('w').innerHTML='<iframe src=&quot;https://www.comeet.co/jobs/10.000/A2.77F/apply?token=1&quot; width=600 height=400></iframe>'">Apply for this job</button><div id="w"></div><iframe src="https://www.comeet.co/jobs/10.000/A2.77F/social?token=1" width="600" height="90"></iframe></body>`);
    await p.waitForTimeout(6000);
    ok(await p.evaluate(() => document.getElementById('showApplyForm').dataset.n) === '1', 'Comeet: Apply pressed once');
    ok(await p.evaluate(() => !['failed', 'skipped'].includes(window.__S.applicationState.links[0].status)), 'Comeet: the job waits for its form');
    await p.close(); }

  // 5. Traffit: consents one by one, first name beside a surname, Selectize lists.
  { const box = (id, label) => `<div class="form-group"><label for="${id}-selectized">Location (<span>${label}</span>)&nbsp;<span>*</span></label><select id="${id}" style="display:none"><option value="" selected></option></select><div class="selectize-control"><div class="selectize-input"><input type="text" autocomplete="off" id="${id}-selectized"></div><div class="selectize-dropdown" style="display:none"></div></div></div>`;
    const p = await M('https://hooli.traffit.com/public/form/a/1', `<body><form><label for="n">* Name</label><input id="n" name="f1" required><label for="s">* Surname</label><input id="s" name="f2" required><label for="e">E-mail</label><input id="e" type="email" required>${box('c', 'Country')}${box('t', 'City')}
      <div><input type="checkbox" id="markAll" onchange="for(const x of document.querySelectorAll('.k'))x.checked=true"><label for="markAll">Mark all Unmark all</label></div>
      <div><input type="checkbox" class="k" id="k1" required><label for="k1">I consent to the processing of my personal data for this recruitment</label></div>
      <div><input type="checkbox" class="k" id="k2"><label for="k2">Send me news about the market! I consent to receiving marketing by e-mail</label></div>
      <div><input type="checkbox" class="k" id="k3"><label for="k3">I want you to consider me in other recruitments! I consent to the processing of my personal data</label></div>
      <button type="submit" onclick="window.sent=1;return false">Send</button></form>
      <script>for(const [id,list] of [['c',['Ireland','Poland']],['t',['Galway','Dublin']]]){const i=document.getElementById(id+'-selectized'),d=i.closest('.selectize-control').querySelector('.selectize-dropdown');
        i.addEventListener('keyup',()=>{d.style.display='block';d.innerHTML=list.filter(x=>x.toLowerCase().includes(i.value.toLowerCase())).map(x=>'<div class="option" data-selectable data-value="'+x+'">'+x+'</div>').join('')});
        d.addEventListener('mousedown',(e)=>{const v=e.target.dataset.value;const s=document.getElementById(id);s.innerHTML='<option value="'+v+'" selected>'+v+'</option>';s.dataset.v=v;i.value='';d.style.display='none'})}</script></body>`);
    await p.waitForTimeout(16000);
    const o = await p.evaluate(() => ({ n: document.getElementById('n').value, s: document.getElementById('s').value, c: document.getElementById('c').dataset.v, t: document.getElementById('t').dataset.v, a: markAll.checked, k1: k1.checked, k2: k2.checked, k3: k3.checked }));
    ok(o.n === 'Alex' && o.s === 'Example', 'Traffit: name ' + o.n + ' / ' + o.s); ok(o.c === 'Ireland', 'Traffit: country ' + o.c); ok(o.t === 'Galway', 'Traffit: city ' + o.t);
    ok(!o.a && !o.k2 && !o.k3 && o.k1, 'Traffit: only the needed consent ' + JSON.stringify(o));
    await p.close(); }

  // 6. Greenhouse: a long form's quick boxes are filled before its lists.
  { const lists = [1, 2, 3, 4].map((n) => `<div><label for="q${n}">Do you like thing ${n}?*</label><input id="q${n}" role="combobox" required></div>`).join('');
    const p = await open('https://job-boards.greenhouse.io/hooli/jobs/2', `<body><form>${lists}<label for="first_name">First Name*</label><input type="text" id="first_name" required><label for="email">Email*</label><input type="email" id="email" required><button type="button">Submit application</button></form></body>`, stub({ lazyAnswerProfile: { resume_data: RD } }));
    for (const f of ['answerFix.js', 'ghFix.js']) await p.addScriptTag({ content: R(f) });
    await p.evaluate((r) => { globalThis.__lazyAnsProfile = { resume_data: r }; globalThis.__lazyGhFix.assist('test'); }, RD);
    await p.waitForTimeout(1500);
    ok(await p.evaluate(() => first_name.value === 'Alex' && email.value === 'alex@example.com'), 'name and e-mail filled at once');
    await p.close(); }
  // 7. Ashby: typed text that is no suggestion is not a place; a place picked after a refused Submit sends the form again.
  { const url = 'https://jobs.ashbyhq.com/hooli/1/application';
    const p = await open(url, `<body><form onsubmit="return false"><div class="_fieldEntry"><label for="em">Email</label><input type="email" id="em" value="a@b.co"></div>
      <div class="_fieldEntry"><label class="_required">What would be your preferred main location for your contract?</label><input role="combobox" aria-autocomplete="list" placeholder="Start typing..." id="loc" value="Ireland"></div><div id="opts"></div><div id="err" class="_errors"></div>
      <button type="button" id="go">Submit Application</button></form><script>window.n=0;
      loc.addEventListener('input',()=>{const L=['Galway, County Galway, Ireland','Galway, Illinois, United States'].filter(x=>x.startsWith(loc.value));opts.innerHTML=L.map(x=>'<div role="option">'+x+'</div>').join('')});
      opts.addEventListener('click',(e)=>{loc.value=e.target.textContent;opts.innerHTML='';window.picked=1});
      go.addEventListener('click',()=>{window.n++;if(!window.picked||window.late){window.late=0;err.textContent='Missing entry for required field: What would be your preferred main location for your contract?'}else{err.textContent='';window.sent=1}})</script></body>`, stub({ lazyAnswerProfile: { resume_data: RD } }));
    for (const f of ['answerFix.js', 'ghFix.js']) await p.addScriptTag({ content: R(f) });
    await p.evaluate((r) => { globalThis.__lazyAnsProfile = { resume_data: r }; }, RD);
    await p.waitForTimeout(500);
    // The first press gets through (the page's own form check ran first), and is refused.
    await p.evaluate(() => { loc.closest('form').querySelector('#go').click(); });
    for (let i = 0; i < 40 && !(await p.evaluate(() => window.sent)); i++) await p.waitForTimeout(500);
    ok(await p.evaluate(() => /Galway, County Galway/.test(loc.value)), 'Ashby: place picked ' + await p.evaluate(() => loc.value));
    ok(await p.evaluate(() => window.sent === 1), 'Ashby: sent once the place is there');
    // A box that lists countries only.
    await p.evaluate(() => { window.picked = 1; loc.value = 'Dublin'; loc.removeAttribute('data-lazy-place'); const n = loc.cloneNode(true); loc.replaceWith(n); const o2 = opts.cloneNode(false); opts.replaceWith(o2);
      n.addEventListener('input', () => { o2.innerHTML = n.value && 'Ireland'.startsWith(n.value) ? '<div role="option">Ireland</div>' : ''; }); o2.addEventListener('click', (e) => { n.value = e.target.textContent; o2.innerHTML = ''; }); });
    await p.evaluate(() => globalThis.__lazyGhFix.ashbyLocation(true));
    ok(await p.evaluate(() => document.getElementById('loc').value) === 'Ireland', 'Ashby: a list of countries gets the country');
    await p.close(); }
  // 8. Greenhouse's lists: they close only when the box is left, keep a hidden "required" box, and a school list is searched.
  { const url = 'https://job-boards.greenhouse.io/hooli/jobs/3';
    const list = (id, label, opts) => `<div class="field"><label for="${id}">${label}</label><div class="select-shell"><div class="select__control" data-o='${JSON.stringify(opts)}'><div class="select__value-container"><input role="combobox" id="${id}" aria-expanded="false" aria-required="true"></div></div><input required tabindex="-1" aria-hidden="true" style="opacity:0;width:90px;height:4px"></div></div>`;
    const p = await open(url, `<body><form><div class="field"><label for="cor">What is your city of residence?*</label><input type="text" id="cor" aria-required="true" value="Ireland"></div><div class="field"><label for="ctr">What is your country of residence?*</label><input type="text" id="ctr" aria-required="true" value="Ireland"></div>${list('country', 'Country*', [])}${list('degree--0', 'Degree*', ['Bachelors', 'Masters', 'Other'])}${list('q9', 'How did you hear about us?*', ['LinkedIn', 'Hooli Careers Page', 'Other'])}${list('school--0', 'School*', ['Aalto University', 'Aarhus University'])}</form><script>
      const ALL=['Aalto University','Aarhus University','Example University','Example University of Arts','Other'];
      document.querySelectorAll('.select__control').forEach((c)=>{const i=c.querySelector('input'),id=i.id,sh=()=>document.getElementById('react-select-'+id+'-listbox');
        const draw=(o)=>{const l=sh()||c.parentElement.appendChild(Object.assign(document.createElement('div'),{id:'react-select-'+id+'-listbox'}));l.setAttribute('role','listbox');l.innerHTML=o.map(x=>'<div role="option">'+x+'</div>').join('');l.onclick=(e)=>{c.querySelectorAll('.select__single-value').forEach(x=>x.remove());c.querySelector('div').insertAdjacentHTML('afterbegin','<div class="select__single-value">'+e.target.textContent+'</div>');shut()}};
        const shut=()=>{if(sh())sh().remove();i.setAttribute('aria-expanded','false');i.value=''};
        c.addEventListener('mousedown',()=>{if(i.getAttribute('aria-expanded')==='true')return;i.setAttribute('aria-expanded','true');draw(id==='school--0'&&i.value?ALL.filter(x=>x.toLowerCase().includes(i.value.toLowerCase())):JSON.parse(c.dataset.o))});
        i.addEventListener('input',()=>{if(id==='school--0'&&i.getAttribute('aria-expanded')==='true')draw(ALL.filter(x=>x.toLowerCase().includes(i.value.toLowerCase())))});
        i.addEventListener('focusout',shut)})</script></body>`, stub());
    for (const f of ['answerFix.js', 'ghFix.js']) await p.addScriptTag({ content: R(f) });
    const CODES = ['Afghanistan +93', 'Albania +355', 'France +33', 'Ireland +353', 'Isle of Man +44', 'United Kingdom +44'];
    const A = (q) => p.evaluate(([q, o, r]) => self.__lazyAnswers.answerFor({ question: q, options: o }, { resume_data: r }, ''), [q, CODES, RD]);
    ok(await A('Country') === 'Ireland +353', 'phone country list: ' + await A('Country'));
    ok(await A('Which country do you support?') !== 'Ireland +353', 'another question with those choices is not the phone\'s');
    const press = (id) => p.evaluate((id) => document.getElementById(id).dispatchEvent(new MouseEvent('mousedown', { bubbles: true })), id);
    await press('degree--0'); await press('q9');
    const PQ = (q) => p.evaluate((q) => self.__lazyAnswers.placeQ(q), q).catch(() => 'none');
    for (const q of ['Degree', 'Gender', 'How did you hear about us?', 'Discipline']) ok(await PQ(q) === false, q + ' is not a place');
    for (const q of ['Location (City)', 'Where are you based?', 'City & State', 'Country of residence', '']) ok(await PQ(q) === true, q + ' is a place');
    await p.evaluate(() => { document.getElementById('degree--0').value = 'bac'; });
    const n = await p.evaluate(() => { self.__lazyAnswers.shutOthers(document.getElementById('q9')); return [...document.querySelectorAll('[aria-expanded=true]')].map((x) => x.id).join(); }).catch(() => 'no way to shut a list');
    ok(n === 'q9', 'a list left open is shut before the next question: ' + n);
    ok(await p.evaluate(() => { const l = self.__lazyAnswers.ownList(document.getElementById('q9')); return l && l.id; }).catch(() => '') === 'react-select-q9-listbox', 'a question reads its own list');
    const other = (html, id) => p.evaluate(([h, id]) => { const d = document.createElement('div'); d.innerHTML = h; const i = document.createElement('input'); i.id = id; return self.__lazyAnswers.otherList(d.firstChild, i); }, [html, id]).catch(() => 'none');
    ok(await other('<div class="select__menu"><div role="listbox" id="react-select-q8-listbox"></div></div>', 'gender') === true, 'the list of the question before is not this one\'s');
    ok(await other('<div class="select__menu"><div role="listbox" id="react-select-gender-listbox"></div></div>', 'gender') === false, 'its own list is');
    ok(await other('<div role="listbox" id="react-select-3-listbox"></div>', 'react-select-3-input') === false, 'its own list, numbered');
    ok(await other('<ul role="listbox" id="iti-0__country-listbox"></ul>', 'gender') === true, 'the phone\'s flags are not');
    ok(await other('<div role="listbox" class="x"></div>', 'gender') === false, 'a list with no name is read as before');
    { const G = R('ghFix.js'), L = (k) => new RegExp(new RegExp('\\["' + k + '", /(.*)/\\],').exec(G)[1]);
      for (const q of ['linkedin', 'please link your linkedin profile', 'share the link to your linkedin profile', 'linkedin profile url']) ok(L('linkedin').test(q), q + ' is your LinkedIn link');
      for (const q of ['how did you find us on linkedin', 'do you have a linkedin profile', 'linkedin profile of your referrer']) ok(!L('linkedin').test(q), q + ' is not');
      ok(L('github').test('please provide your github profile'), 'and your GitHub'); }
    await press('degree--0');
    await p.evaluate((r) => { globalThis.__lazyAnsProfile = { resume_data: r }; return globalThis.__lazyGhFix.assist('test'); }, RD);
    const got = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.select__control')].map((c) => [c.querySelector('input').id, (c.querySelector('.select__single-value') || {}).textContent || ''])));
    ok(!!got['q9'], 'how did you hear: ' + JSON.stringify(got));
    ok(/Bachelors|Masters/.test(got['degree--0']), 'degree: ' + got['degree--0']);
    ok(await p.evaluate(() => cor.value + '/' + ctr.value) === 'Galway/Ireland', 'the country in the city box becomes the city: ' + await p.evaluate(() => cor.value + '/' + ctr.value));
    ok(got['school--0'] === 'Example University', 'school searched by name: ' + got['school--0']);
    await p.evaluate(async (r) => { r.education[0].institution.name = 'University of Nowhere'; globalThis.__lazyAnsProfile = { resume_data: r };
      document.querySelectorAll('.select__single-value').forEach((x) => x.closest('.select__control').querySelector('input').id === 'school--0' && x.remove());
      const s = document.getElementById('school--0'); let n = 0; s.addEventListener('input', () => { if (s.value === 'Other' && !n++) { s.dispatchEvent(new FocusEvent('focusout')); s.value = 'Other'; } });
      return globalThis.__lazyGhFix.assist('test'); }, JSON.parse(JSON.stringify(RD)));
    const sc = await p.evaluate(() => (document.getElementById('school--0').closest('.select__control').querySelector('.select__single-value') || {}).textContent || '');
    ok(sc === 'Other', 'a school the list does not hold: Other, even when the list has shut: ' + sc);
    ok(await p.evaluate(() => [...document.querySelectorAll('input[aria-hidden]')].every((x) => !x.value)), 'nothing is typed in the hidden box');
    await p.close(); }
  await b.close();
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
