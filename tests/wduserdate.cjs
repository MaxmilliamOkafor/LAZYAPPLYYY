// Workday work-history dates: a date a person typed is never put back from the
// saved profile, wrong dates the script did not get from a person are still
// corrected, and the saved profile is followed when it changes.
const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/wdSource.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const date = (pre, kind, m, y) => `<div data-automation-id="formField-${kind}"><label>${kind === 'startDate' ? 'From' : 'To'}</label>
<div id="${pre}--${kind}" data-automation-id="dateInputWrapper"><input data-automation-id="dateSectionMonth-input" value="${m}"><input data-automation-id="dateSectionYear-input" value="${y}"></div></div>`;
const entry = (n, title, co, sm, sy, em, ey) => `<div><input id="workExperience-${n}--jobTitle" value="${title}"><input id="workExperience-${n}--companyName" value="${co}">${date('workExperience-' + n, 'startDate', sm, sy)}${date('workExperience-' + n, 'endDate', em, ey)}</div>`;
const html = (body) => `<html><body>${body}<button id="away">x</button></body></html>`;
const oldProf = { lazyAnswerProfile: { resume_data: { workExperience: [
  { company: 'Citi', jobTitle: 'Senior Data Analyst', startDate: '2017-08', endDate: '2021-03' },
  { company: 'Accenture', jobTitle: 'Solutions Architect', startDate: '2021-04', endDate: '2022-07' }] } } };
const newProf = { resume_data: { workExperience: [
  { company: 'Citi', jobTitle: 'Data Analyst', startDate: '2019-05', endDate: '2021-03' },
  { company: 'Citi', jobTitle: 'Junior Analyst', startDate: '2017-08', endDate: '2019-04' }] } };
const stub = `window.__onCh=[];window.chrome={runtime:{lastError:null,sendMessage(m,cb){cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){cb(${JSON.stringify(oldProf)})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(f){window.__onCh.push(f)}}}};`;
const vals = (p, pre) => p.evaluate((pre) => [...document.querySelectorAll('[id="' + pre + '"] input')].map((i) => i.value.replace(/^0/, '')).join('/'), pre);
async function page(b, body) {
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: html(body) }));
  await p.addInitScript(stub);
  await p.goto('https://ntrs.wd1.myworkdayjobs.com/en-US/x/job/y/apply/applyManually');
  await p.addScriptTag({ content: src });
  return p;
}
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  // A: a person corrects Citi's start to 05/2019; the old saved profile says 08/2017.
  let p = await page(b, entry(1, 'Data Analyst', 'Citi', '08', '2017', '03', '2021'));
  await p.click('#workExperience-1--startDate input[data-automation-id="dateSectionMonth-input"]', { clickCount: 3 });
  await p.keyboard.type('05');
  await p.click('#workExperience-1--startDate input[data-automation-id="dateSectionYear-input"]', { clickCount: 3 });
  await p.keyboard.type('2019');
  await p.click('#away');
  await p.waitForTimeout(13000);
  ok((await vals(p, 'workExperience-1--startDate')) === '5/2019', 'A person-typed start kept: ' + (await vals(p, 'workExperience-1--startDate')));
  ok(await p.evaluate(() => !!(window.__lazyWdSource.userDates && window.__lazyWdSource.userDates.has('workExperience-1--startDate'))), 'A start box marked as yours');
  ok((await p.evaluate(() => !!window.__lazyWdSource.userDates && !window.__lazyWdSource.userDates.has('workExperience-1--endDate'))), 'A end box not marked');
  await p.close();
  // B: same wrong date set by a script (not a person): still corrected from the profile.
  p = await page(b, entry(1, 'Solutions Architect', 'Accenture', '01', '2023', '07', '2022'));
  await p.evaluate(() => { const i = document.querySelector('#workExperience-1--startDate input'); i.value = '02'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await p.waitForTimeout(13000);
  ok((await vals(p, 'workExperience-1--startDate')) === '4/2021', 'B scripted wrong start corrected: ' + (await vals(p, 'workExperience-1--startDate')));
  await p.close();
  // C: saved profile changes while the page is open: the new dates are used.
  p = await page(b, entry(1, 'Data Analyst', 'Citi', '08', '2017', '03', '2021') + entry(2, 'Junior Analyst', 'Citi', '08', '2017', '04', '2019'));
  await p.evaluate((np) => window.__onCh.forEach((f) => f({ lazyAnswerProfile: { newValue: np } }, 'local')), newProf);
  await p.waitForTimeout(13000);
  ok((await vals(p, 'workExperience-1--startDate')) === '5/2019', 'C Data Analyst start from new profile: ' + (await vals(p, 'workExperience-1--startDate')));
  ok((await vals(p, 'workExperience-2--startDate')) === '8/2017', 'C Junior Analyst start kept: ' + (await vals(p, 'workExperience-2--startDate')));
  ok((await vals(p, 'workExperience-2--endDate')) === '4/2019', 'C Junior Analyst end kept: ' + (await vals(p, 'workExperience-2--endDate')));
  await p.close();
  await b.close();
  console.log('wduserdate: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
