// 29 Dec 2026, Ashby (Tillster): "What is your current address?" and "Where are you previously employed? (Company Name)"
// went out with a paragraph about NDAs, "What city and country do you currently reside in?" with a name and an e-mail
// address. These are facts of the profile and are never left to the AI.
global.self = globalThis;
const A = require(process.argv[2] + '/answerFix.js');
let pass = 0, fail = 0;
const P = { resume_data: { personalInformation: { firstName: 'Alex', lastName: 'Example', country: 'Ireland', city: 'Galway', state: 'Galway', address: '1 Test Street', zipCode: 'H91 0000', email: 'alex@example.test' },
  workExperience: [{ jobTitle: 'Engineer', company: 'Acme', startDate: '2023-01', currentlyWorkHere: true, endDate: 'Present' }, { jobTitle: 'Junior', company: 'Old Co', startDate: '2017-01', endDate: '2018-12' }, { jobTitle: 'Analyst', company: 'Beta Ltd', startDate: '2019-01', endDate: '2022-12' }] } };
const ask = (question) => { const q = [{ id: 1, type: 'text', question, options: [], answer: 'I am available to sign NDAs.', required: true }]; A.fix(q, P); return String(q[0].answer); };
for (const [q, re] of [['What city and country do you currently reside in?', /^Galway, Ireland$/], ['What is your current address?', /^1 Test Street, .*H91 0000, Ireland$/], ['Where are you previously employed? (Company Name)', /^Beta Ltd$/],
  ['Name of your previous employer', /^Beta Ltd$/], ['Current company', /^Acme$/], ['If your answer is no, please specify your availability in the field below', /^I can start from \d+ \w+ 20\d\d/],
  ['What is the address of your current employer?', /^I am available/], ['Where have you previously worked with Python?', /^I am available/]]) {
  const a = ask(q);
  if (re.test(a)) pass++; else { fail++; console.log('FAIL', q, '=>', a); }
}
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
