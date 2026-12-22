// Shared by the 21 Dec 2026 tests: an invented applicant and a page with no network.
const { chromium } = require('playwright-core');
let pass = 0, fail = 0;
exports.ok = (c, m) => { if (c) { pass++; console.log('ok   ' + m); } else { fail++; console.log('FAIL ' + m); } };
exports.done = (n) => { console.log(n + ': ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0); };
exports.launch = () => chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
exports.PROFILE = { resume_data: {
  personalInformation: { firstName: 'Alex', lastName: 'Example', country: 'Ireland', city: 'Galway', address: '1 Test Street', zipCode: 'H91 0000', citizenship: 'Ireland' },
  miscellaneous: { authorisedToWork: ['Ireland', 'United Kingdom', 'European Union'], expectedSalaryAmount: '60000', expectedSalaryCurrency: 'EUR', noticePeriod: '1 month', linkedinUrl: 'https://www.linkedin.com/in/alex-example' },
  education: [{ institution: { name: 'Test University' }, degree: { degreeName: 'Master of Science in Physics' }, endDate: '2023-09' }],
  workExperience: [{ jobTitle: 'Software Engineer', company: 'Globex', startDate: '2023-01', currentlyWorkHere: true, endDate: 'Present' }, { jobTitle: 'Analyst', company: 'Initech', startDate: '2019-04', endDate: '2022-07' }] } };
exports.stub = `window.__sent=[];window.chrome={runtime:{lastError:null,sendMessage(m,cb){window.__sent.push(m);cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){cb({})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
exports.open = async (b, url, html, scripts, profile) => {
  const p = await b.newPage();
  await p.route('**/*', (r) => (r.request().resourceType() === 'document' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : r.fulfill({ status: 204, body: '' })));
  await p.addInitScript(exports.stub);
  await p.addInitScript((x) => { window.__lazyAnsProfile = x; window.chrome.storage.local.get = (k, cb) => cb([].concat(k).includes('lazyAnswerProfile') ? { lazyAnswerProfile: x } : {}); }, profile || exports.PROFILE);
  await p.goto(url);
  for (const s of scripts) await p.addScriptTag({ path: s });
  return p;
};
