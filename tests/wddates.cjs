// Workday "To: Must end after start date": both dates retyped from the profile.
const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/wdSource.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const date = (pre, kind, m, y, err) => `<div data-automation-id="formField-${kind}"><label>${kind === 'startDate' ? 'From' : 'To'}</label>
<div id="${pre}--${kind}" data-automation-id="dateInputWrapper"><input data-automation-id="dateSectionMonth-input" value="${m}"><input data-automation-id="dateSectionYear-input" value="${y}"></div>${err ? '<div data-automation-id="errorMessage">Error: Must end after start date</div>' : ''}</div>`;
const html = `<html><body><div>
<input id="workExperience-1--jobTitle" value="Senior Data Engineer"><input id="workExperience-1--companyName" value="Accenture">
${date('workExperience-1', 'startDate', '01', '2023')}${date('workExperience-1', 'endDate', '07', '2022', true)}
</div></body></html>`;
const prof = { lazyAnswerProfile: { resume_data: { workExperience: [{ company: 'Accenture', jobTitle: 'Senior Data Engineer', startDate: '2021-04', endDate: '2022-07' }] } } };
const stub = `window.chrome={runtime:{lastError:null,sendMessage(m,cb){cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){cb(${JSON.stringify(prof)})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await p.addInitScript(stub);
  await p.goto('https://hastingsdirect.wd3.myworkdayjobs.com/en-US/x/job/y/apply/applyManually');
  await p.addScriptTag({ content: src });
  await p.waitForTimeout(14000);
  const r = await p.evaluate(() => [...document.querySelectorAll('input[data-automation-id^="dateSection"]')].map((i) => i.value));
  ok(r[0].replace(/^0/, '') === '4' && r[1] === '2021', 'start retyped to 4/2021: ' + r);
  ok(r[2].replace(/^0/, '') === '7' && r[3] === '2022', 'end kept 7/2022: ' + r);
  await b.close();
  console.log('wddates: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
