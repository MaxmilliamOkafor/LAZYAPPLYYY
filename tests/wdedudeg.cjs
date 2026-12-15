// Sharecare (15 Dec): the first fill read the Degree list before it opened and
// typed the profile's own words, so both school entries stayed on "Select One"
// until Workday refused the page. Expected: each entry's Degree is set from the
// real list ~8 s after its school is filled, with no error on the page; an
// entry with no school yet, and a non-degree list, are left alone.
const { chromium } = require('playwright-core');
const fs = require('fs');
const E = process.argv[2];
const af = fs.readFileSync(E + '/answerFix.js', 'utf8'), src = fs.readFileSync(E + '/wdSource.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const OPTS = ['Select One', 'Master of Science (M.S)', 'Master of Business Administration (MBA)', 'Master of Arts (M.A)', 'Juris Doctor (J.D)', 'Doctor of Philosophy (Ph.D)', 'Bachelor of Science (B.S)', 'Bachelor of Arts (B.A)', 'Associates of Science (A.S)', 'GED', 'High School'];
const entry = (n, school) => `<div role="group" aria-labelledby="Education-${n}-panel" data-automation-id="education-${n}">
<div data-automation-id="formField-schoolName"><label>School or University*</label><input id="education-${n}--schoolName" name="schoolName" value="${school}"></div>
<div data-automation-id="formField-degree"><label for="education-${n}--degree">Degree*</label><button id="education-${n}--degree" name="degree" aria-haspopup="listbox">Select One</button></div></div>`;
const html = `<html><body>
${entry(95, 'Imperial College London')}
${entry(96, 'University of Derby')}
${entry(97, '')}
<div data-automation-id="formField-q1"><label>Are you willing to relocate?*</label><button id="primaryQuestionnaire--q1" aria-haspopup="listbox">Select One</button></div>
<div id="lb"></div>
<script>
 const OPTS = ${JSON.stringify(OPTS)};
 document.querySelectorAll('button[aria-haspopup=listbox]').forEach((b) => b.addEventListener('click', () => {
   window.__opened = (window.__opened || []).concat(b.id);
   const lb = document.getElementById('lb');
   if (lb.innerHTML) { lb.innerHTML = ''; return; }
   const list = /degree/.test(b.id) ? OPTS : ['Select One', 'Yes', 'No'];
   lb.innerHTML = '<ul role="listbox">' + list.map((t) => '<li role="option"><div data-automation-id="promptOption" data-automation-label="' + t + '">' + t + '</div></li>').join('') + '</ul>';
   lb.querySelectorAll('[data-automation-id=promptOption]').forEach((o) => o.addEventListener('click', () => { b.textContent = o.textContent; lb.innerHTML = ''; }));
 }));
</script></body></html>`;
const profile = { resume_data: { education: [
  { institution: { name: 'Imperial College London' }, degree: { degreeName: 'Master of Science in Artificial Intelligence and Machine Learning' }, startDate: '2021-09', endDate: '2022-09' },
  { institution: { name: 'University of Derby' }, degree: { degreeName: 'Bachelor of Science in Computer Science' }, startDate: '2013-09', endDate: '2016-06' } ] } };
const stub = `window.chrome={runtime:{lastError:null,sendMessage(m,cb){cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){cb({lazyStdAnswers:{},lazyAnswerProfile:${JSON.stringify(profile)}})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await p.addInitScript(stub);
  await p.goto('https://sharecare.wd1.myworkdayjobs.com/en-US/sharecare_careers/job/Remote/x/apply/applyManually');
  await p.addScriptTag({ content: af }); await p.addScriptTag({ content: src });
  await p.waitForTimeout(5000);
  const early = await p.evaluate(() => [...document.querySelectorAll('button')].map((x) => x.textContent));
  ok(early[0] === 'Select One' && early[1] === 'Select One', 'nothing picked in the first 5 s (the first fill still has its turn) ' + JSON.stringify(early));
  await p.waitForTimeout(19000);
  const v = await p.evaluate(() => [...document.querySelectorAll('button')].map((x) => x.textContent));
  const opened = await p.evaluate(() => window.__opened || []);
  ok(v[0] === 'Master of Science (M.S)', 'Imperial MSc -> Master of Science (M.S): ' + v[0]);
  ok(v[1] === 'Bachelor of Science (B.S)', 'Derby BSc -> Bachelor of Science (B.S): ' + v[1]);
  ok(v[2] === 'Select One' && !opened.includes('education-97--degree'), 'entry with no school yet left alone: ' + v[2]);
  ok(v[3] === 'Select One' && !opened.includes('primaryQuestionnaire--q1'), 'unflagged non-degree question not opened: ' + v[3]);
  await b.close();
  console.log('wdedudeg: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
