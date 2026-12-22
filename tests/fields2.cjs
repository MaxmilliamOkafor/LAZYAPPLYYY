// Free-text fields left empty in Max's runs: years, city/country, visa status, salary min/max/explain.
const ext = process.argv[2]; global.self = globalThis;
const A = require(ext + '/answerFix.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const prof = { resume_data: { personalInformation: { city: 'Swords', country: 'Ireland' },
  workExperience: [{ jobTitle: 'Software Engineer', company: 'Meta', currentlyWorkHere: true, startDate: '2023-01' }, { jobTitle: 'Junior Analyst', company: 'Citi', startDate: '2017-08', endDate: '2019-04' }],
  miscellaneous: { expectedSalaryAmount: '60000', expectedSalaryCurrency: 'EUR', citizenship: 'Ireland' } } };
const T = (q) => A.textAnswer(q, prof, {});
ok(A.careerYears(prof, '2026-12-08') === 9, 'years 9');
ok(T('How many years of experience do you have?') === String(A.careerYears(prof)), 'years text');
ok(T('Years of professional experience') !== '', 'years pro');
ok(T('How many years of experience do you have with Kubernetes?') === '', 'skill years left to AI');
ok(T('City') === 'Swords' && T('Country') === 'Ireland' && T('Current location') === 'Swords, Ireland', 'city/country');
ok(/^Citizen of Ireland: free to work in the EU and the UK/.test(T('What is your visa status?')), 'visa status');
ok(T('Minimum salary expectation') === '60000 EUR', 'min');
ok(T('Maximum salary expectation') === "60000 EUR", 'max');
ok(T('Salary range - to') === "60000 EUR", "to");
ok(/^My expectation is 60,000 EUR gross per year/.test(T('Please explain your salary expectations')), 'explain');
ok(T('What are your salary expectations?') === '60000 EUR', 'plain unchanged');
ok(T('Current Salary') === '', 'current untouched');
const noCit = { resume_data: { personalInformation: {}, miscellaneous: {} } };
ok(A.textAnswer('What is your visa status?', noCit, {}) === '', 'no citizenship -> empty');
const n = [{ question: 'Maximum salary expectation', answer: '', type: 'number', options: [] }]; A.fix(n, prof);
ok(n[0].answer === "60000", 'max number box digits: ' + n[0].answer);
console.log(pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
