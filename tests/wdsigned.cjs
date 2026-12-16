// Workday dates with Month / Day / Year boxes (9 Dec):
//  - Marsh Self Identify "Date" (id ...dateSignedOn): "Invalid Date: 09//2026"
//    and "Enter today's date" after a start date was typed there -> today.
//  - JLL / Pfizer start date "07 / DD / 2027" (no day) -> one month from today.
//  - Ferrovial "earliest availability date" 07//2027 (15 Dec run) -> one month from today.
//  - A date nobody can know (GSK "contract end date") is left alone.
const { chromium } = require('playwright-core');
const fs = require('fs');
const E = process.argv[2];
const af = fs.readFileSync(E + '/answerFix.js', 'utf8'), src = fs.readFileSync(E + '/wdSource.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const field = (id, label, m, d, y, err) => `<div data-automation-id="formField-${id}"><label>${label}</label>
<div id="${id}" data-automation-id="dateInputWrapper"><input id="${id}-dateSectionMonth-input" data-automation-id="dateSectionMonth-input" value="${m}"><input id="${id}-dateSectionDay-input" data-automation-id="dateSectionDay-input" value="${d}"><input id="${id}-dateSectionYear-input" data-automation-id="dateSectionYear-input" value="${y}"></div>
${err ? '<div data-automation-id="errorMessage">Error: ' + err + '</div>' : ''}</div>`;
const html = `<html><body>
${field('selfIdentifiedDisabilityData--dateSignedOn', 'Date*', '09', '', '2026', 'Invalid Date: 09//2026')}
${field('selfIdentifiedVeteranData--dateSignedOn', 'Date*', '01', '07', '2027', "Enter today's date")}
${field('primaryQuestionnaire--4d81', 'What would be your earliest possible start date if you were offered the position?*', '07', '', '2027', 'Invalid Date: 07//2027')}
${field('primaryQuestionnaire--fer1', 'What is your earliest availability date?*', '07', '', '2027', 'Invalid Date: 07//2027')}
${field('primaryQuestionnaire--gsk2', 'What is the contract end date?*', '07', '', '2028', 'Invalid Date: 07//2028')}
</body></html>`;
const stub = `window.chrome={runtime:{lastError:null,sendMessage(m,cb){cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){cb({lazyStdAnswers:{},lazyAnswerProfile:{}})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await p.addInitScript(stub);
  await p.goto('https://mmc.wd1.myworkdayjobs.com/en-US/MMC/job/London/x/apply/applyManually');
  await p.addScriptTag({ content: af }); await p.addScriptTag({ content: src });
  await p.waitForTimeout(16000);
  const v = await p.evaluate(() => [...document.querySelectorAll('[data-automation-id=dateInputWrapper]')].map((w) => [...w.querySelectorAll('input')].map((i) => +i.value || i.value)));
  const t = await p.evaluate(() => { const n = new Date(); const s = window.__lazyAnswers.startDate(); return [[n.getMonth() + 1, n.getDate(), n.getFullYear()], [s.getMonth() + 1, s.getDate(), s.getFullYear()]]; });
  ok(JSON.stringify(v[0]) === JSON.stringify(t[0]), 'Marsh disability Date = today ' + JSON.stringify(v[0]) + ' want ' + t[0]);
  ok(JSON.stringify(v[1]) === JSON.stringify(t[0]), 'Marsh veteran Date with a start date in it = today ' + JSON.stringify(v[1]));
  ok(JSON.stringify(v[2]) === JSON.stringify(t[1]), 'JLL start date = one month from today, day filled ' + JSON.stringify(v[2]) + ' want ' + t[1]);
  ok(JSON.stringify(v[3]) === JSON.stringify(t[1]), 'Ferrovial earliest availability date = one month from today ' + JSON.stringify(v[3]));
  ok(JSON.stringify(v[4]) === JSON.stringify([7, '', 2028]), 'GSK contract end date untouched ' + JSON.stringify(v[4]));
  await b.close();
  console.log('wdsigned: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
