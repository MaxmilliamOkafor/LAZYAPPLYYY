// Workday Field of Study: a pick that is not the profile's field is emptied;
// a fitting pick and a person's own choice are kept.
const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/wdSource.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const pill = (t) => t ? `<div data-automation-id="selectedItemList"><div data-automation-id="selectedItem" title="${t}"><span>${t}</span><div data-automation-id="DELETE_charm" onclick="this.closest('[data-automation-id=selectedItemList]').remove()">x</div></div></div>` : '';
const edu = (n, school, field) => `<div id="ed${n}"><div data-automation-id="formField-school"><label>School or University*</label><input id="education-${n}--schoolName" value="${school}"></div>
<div data-automation-id="formField-fieldOfStudy" id="fos${n}"><label>Field of Study</label>${pill(field)}<input data-automation-id="searchBox" id="education-${n}--fieldOfStudy"></div></div>`;
const prof = { lazyAnswerProfile: { resume_data: { education: [
  { institution: { name: 'Imperial College London' }, degree: { degreeName: 'Master of Science in Artificial Intelligence and Machine Learning', specialization: [] } },
  { institution: { name: 'University of Derby' }, degree: { degreeName: 'Bachelor of Science in Computer Science', specialization: [] } }] } } };
const stub = `window.chrome={runtime:{lastError:null,sendMessage(m,cb){cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){cb(${JSON.stringify(prof)})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
async function run(b, body, act) {
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: '<html><body>' + body + '</body></html>' }));
  await p.addInitScript(stub);
  await p.goto('https://ntrs.wd1.myworkdayjobs.com/en-US/x/job/y/apply/applyManually');
  await p.addScriptTag({ content: src });
  if (act) await act(p);
  await p.waitForTimeout(9000);
  const r = await p.evaluate(() => [1, 2, 3].map((n) => { const f = document.getElementById('fos' + n); if (!f) return null; const s = f.querySelector('[data-automation-id=selectedItem]'); return s ? s.getAttribute('title') : ''; }));
  await p.close();
  return r;
}
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  let r = await run(b, edu(1, 'Imperial College London', 'Actuarial Science') + edu(2, 'University of Derby', 'Computer and Information Science'));
  ok(r[0] === '', 'A Actuarial Science emptied for AI/ML: ' + r);
  ok(r[1] === 'Computer and Information Science', 'B Computer and Information Science kept for Computer Science: ' + r);
  r = await run(b, edu(1, 'Imperial College London', 'Artificial Intelligence') + edu(2, 'University of Derby', 'Accounting'));
  ok(r[0] === 'Artificial Intelligence', 'C part of the field kept: ' + r);
  ok(r[1] === '', 'D Accounting emptied for Computer Science: ' + r);
  r = await run(b, edu(1, 'Imperial College London', 'Artificial Intelligence and Robotics'));
  ok(r[0] === '', 'E a different subject added (Robotics) emptied: ' + r);
  r = await run(b, edu(1, 'Imperial College London', 'Computer and Information Science'), (p) => p.click('#education-1--fieldOfStudy'));
  ok(r[0] === 'Computer and Information Science', 'F a person\'s choice kept: ' + r);
  // Derby listed first on the page: its "Artificial Intelligence" fits the
  // Imperial AI/ML master's but not Derby's Computer Science, so it is emptied
  // only when the box is matched to its school by name, not by position.
  r = await run(b, edu(2, 'University of Derby', 'Artificial Intelligence') + edu(1, 'Imperial College London', 'Machine Learning'));
  ok(r[0] === 'Machine Learning' && r[1] === '', 'G matched by school name, not order: ' + r);
  await b.close();
  console.log('wdfield: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
