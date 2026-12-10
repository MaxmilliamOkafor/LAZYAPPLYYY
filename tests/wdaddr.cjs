// Workday "My Information" wrong answers from the NT run (9 Dec) and the
// Regal Rexnord start date: Address Line 2 repeating the address, the phone
// in Phone Extension, Country = France, County empty, "Invalid Date 01/09/".
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const dir = path.resolve(process.argv[2]);
const ans = fs.readFileSync(dir + '/answerFix.js', 'utf8');
const src = fs.readFileSync(dir + '/wdSource.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('ok   ' + m); } else { fail++; console.log('FAIL ' + m); } };
const PROFILE = { resume_data: { personalInformation: { address: '21 Mount Andrew Crescent', city: 'Lucan', country: 'Ireland', countryCode: 'ireland_353', state: 'Dublin', zipCode: 'K78 Y940' } } };
const page = (oneBox) => `<html><body>
<div data-automation-id="formField-country"><label>Country*</label><button id="country--country" aria-haspopup="listbox">France</button></div>
<div data-automation-id="formField-addressLine1"><label>Address Line 1*</label><input id="address--addressLine1" value="21 Mount Andrew Crescent"></div>
<div data-automation-id="formField-addressLine2"><label>Address Line 2</label><input id="address--addressLine2" value="Lucan, Dublin, K78 Y940, Ireland"></div>
<div data-automation-id="formField-addressLine2b"><label>Address Line 2</label><input id="other--addressLine2" value="Apartment 4"></div>
<div data-automation-id="formField-ext"><label>Phone Extension</label><input id="phoneNumber--extension" value="874261508"></div>
<div data-automation-id="formField-start"><label>When are you available to start?*</label>
${oneBox ? '<input type="text" data-automation-id="dateWidgetInputBox" placeholder="MM/DD/YYYY" value="01/09/">' :
'<input data-automation-id="dateSectionMonth-input" value="01"><input data-automation-id="dateSectionDay-input" value="09"><input data-automation-id="dateSectionYear-input" value="">'}
<div data-automation-id="errorMessage">Invalid Date</div></div>
<div id="list" role="listbox"></div>
<script>
 const btn = document.getElementById('country--country'), list = document.getElementById('list');
 btn.addEventListener('click', () => {
   list.innerHTML = ['France', 'Germany', 'Ireland', 'Italy'].map((t) => '<div role="option" data-automation-label="' + t + '">' + t + '</div>').join('');
   list.querySelectorAll('[role=option]').forEach((o) => o.addEventListener('click', () => { btn.textContent = o.textContent; list.innerHTML = ''; }));
 });
</script></body></html>`;
const stub = `window.chrome={runtime:{lastError:null,sendMessage(m,cb){cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){cb({lazyAnswerProfile:${JSON.stringify(PROFILE)}})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
async function run(b, oneBox) {
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: page(oneBox) }));
  await p.addInitScript(stub);
  await p.goto('https://ntrs.wd1.myworkdayjobs.com/en-US/northerntrust/job/x/apply/applyManually');
  await p.addScriptTag({ content: ans });
  await p.addScriptTag({ content: src });
  await p.waitForTimeout(9000);
  const r = await p.evaluate(() => {
    const v = (s) => (document.querySelector(s) || {}).value;
    const s = window.__lazyAnswers.startDate();
    return { country: document.getElementById('country--country').textContent, l1: v('#address--addressLine1'), l2: v('#address--addressLine2'), l2b: v('#other--addressLine2'), ext: v('#phoneNumber--extension'),
      m: v('[data-automation-id=dateSectionMonth-input]'), d: v('[data-automation-id=dateSectionDay-input]'), y: v('[data-automation-id=dateSectionYear-input]'), box: v('[data-automation-id=dateWidgetInputBox]'),
      want: [String(s.getMonth() + 1).padStart(2, '0'), String(s.getDate()).padStart(2, '0'), String(s.getFullYear())] };
  });
  await p.close();
  return r;
}
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const a = await run(b, false);
  ok(a.country === 'Ireland', 'Country France -> Ireland: ' + a.country);
  ok(a.l1 === '21 Mount Andrew Crescent', 'Address Line 1 kept');
  ok(a.l2 === '', 'Address Line 2 repeating the address emptied: ' + JSON.stringify(a.l2));
  ok(a.l2b === 'Apartment 4', 'a real second line kept: ' + JSON.stringify(a.l2b));
  ok(a.ext === '', 'phone emptied from Phone Extension');
  ok(a.m === a.want[0] && a.d === a.want[1] && a.y === a.want[2], 'half-typed start date retyped in full: ' + [a.m, a.d, a.y].join('/') + ' want ' + a.want.join('/'));
  const c = await run(b, true);
  ok(c.box && c.box.replace(/\D/g, '') === c.want.join(''), 'one-box start date typed in full: ' + JSON.stringify(c.box));
  global.self = global; require(dir + '/answerFix.js'); const A = globalThis.__lazyAnswers;
  const qs = [{ question: 'Address Line 2', answer: 'Lucan, Dublin, K78 Y940, Ireland', type: 'text' }, { question: 'Phone Extension', answer: '874261508', type: 'text' },
    { question: 'Country', options: ['France', 'Ireland'], answer: 'France' }, { question: 'Country Phone Code', options: ['France (+33)', 'Ireland (+353)'], answer: 'France (+33)' },
    { question: 'County', options: ['Cork', 'Dublin'], answer: null }, { question: 'Postal Code', answer: 'K78', type: 'text' }, { question: 'Address Line 1', answer: 'Lucan', type: 'text' },
    { question: 'Why do you want this job?', answer: 'Because.', type: 'text' }];
  A.fix(qs, PROFILE);
  const got = Object.fromEntries(qs.map((q) => [q.question, q.answer]));
  ok(got['Address Line 2'] === '', 'answers: Address Line 2 empty');
  ok(got['Phone Extension'] === '', 'answers: extension empty');
  ok(got['Country'] === 'Ireland', 'answers: Country Ireland');
  ok(got['Country Phone Code'] === 'Ireland (+353)', 'answers: phone code Ireland (+353)');
  ok(got['County'] === 'Dublin', 'answers: County Dublin');
  ok(got['Postal Code'] === 'K78 Y940', 'answers: Postal Code');
  ok(got['Address Line 1'] === '21 Mount Andrew Crescent', 'answers: Address Line 1');
  ok(got['Why do you want this job?'] === 'Because.', 'answers: other text untouched');
  await b.close();
  console.log('wdaddr: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
