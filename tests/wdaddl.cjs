// Answer rules from the 9 Dec Workday run:
//  - NGC "Are you also a citizen of another country?" got "yes" (then a
//    "Please provide details" box with a sales paragraph). The Yes is right
//    since 28 Dec 2026: two citizenships.
//  - JLL / Pfizer start-date questions naming "the position" were not taken as
//    availability questions; a past job's start date still is not.
const fs = require('fs');
const E = process.argv[2];
global.window = global; global.self = global;
global.document = { querySelector: () => null, querySelectorAll: () => [], body: { innerText: '' } };
global.location = { hostname: 'ngc.wd1.myworkdayjobs.com', href: '' };
eval(fs.readFileSync(E + '/answerFix.js', 'utf8'));
const A = global.__lazyAnswers;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const prof = { resume_data: { personalInformation: { citizenship: 'Irish', country: 'Ireland' } } };
const yn = ['select one', 'yes', 'no'];
ok(A.answerFor({ question: 'Are you also a citizen of another country?', options: yn }, prof, 'London') === 'yes', 'NGC another country -> yes');
ok(A.answerFor({ question: 'Are you a citizen of more than one country?', options: yn }, prof, 'London') === 'yes', 'more than one country -> yes');
ok(A.answerFor({ question: 'Do you hold dual citizenship?', options: yn }, prof, 'London') === 'yes', 'dual -> yes');
ok(A.isStartQuestion('What would be your earliest possible start date if you were offered the position?'), 'JLL start question');
ok(A.isStartQuestion('When is your earliest availability to start this new position?'), 'Pfizer start question');
ok(!A.isStartQuestion('Start date in your current position'), 'current position start date is not availability');
ok(!A.isStartQuestion('Position held - start date'), 'position held is not availability');
ok(!A.isStartQuestion('Work Experience Start Date in MM/YYYY format'), 'work experience start date is not availability');
// UPS (14 Dec 2026): "employment" in the question is the job applied for.
ok(A.isStartQuestion('When are you available to start employment?'), 'UPS start employment question');
ok(!A.isStartQuestion('Start date of your previous employment'), 'previous employment start date is not availability');
ok(!A.isStartQuestion('Employment history - start date'), 'employment history start date is not availability');
ok(A.isStartQuestion('Incorporation date'), 'Air Liquide "Incorporation date" = when you can join');
ok(!A.isStartQuestion('Company incorporation date'), 'a company incorporation date is not availability');
const yp = { resume_data: { workExperience: [{ startDate: '2017-08' }, { startDate: '2023-01', currentlyWorkHere: true }] } };
const yrs = A.careerYears(yp, '2026-12-11');
const ranges = ['Select One', '0-1 years', '1-4 years', '4-7 years', '7-10 years', '10+ years'];
ok(yrs === 9, 'career years from Aug 2017 = 9: ' + yrs);
ok(A.yearsOption(9, ranges.slice(1)) === '7-10 years' && A.yearsOption(10, ranges.slice(1)) === '10+ years' && A.yearsOption(4, ranges.slice(1)) === '4-7 years', 'range picks');
ok(A.yearsOption(12, ['Less than 2 years', '2 to 5 years', 'More than 5 years']) === 'More than 5 years' && A.yearsOption(1, ['Less than 2 years', '2 to 5 years']) === 'Less than 2 years', 'worded ranges');
ok(A.answerFor({ question: 'How many years of relevant experience do you have?', options: ranges }, { resume_data: { workExperience: [{ startDate: '2017-08' }] } }, 'York') === '7-10 years', 'Medtronic question -> 7-10 years');
ok(A.answerFor({ question: 'How many years of Python experience do you have?', options: ranges }, yp, 'York') == null, 'a named skill is not answered from total years');
const hp = { resume_data: { personalInformation: { country: 'Ireland' }, workExperience: ['Meta Platforms Inc', 'Accenture plc', 'Citigroup Inc'].map((company) => ({ company })) } };
for (const q of ['Have you ever worked for Citi?', 'Have you previously been employed by Citigroup?', 'Have you ever worked for Citibank?', 'Have you ever worked for Meta?', 'Have you ever worked for Accenture?']) ok(A.answerFor({ question: q, options: yn }, hp, 'York') === 'yes', q + ' -> yes');
for (const q of ['Have you ever worked for Citizens Bank?', 'Have you ever worked for Stripe?']) ok(A.answerFor({ question: q, options: yn }, hp, 'York') === 'no', q + ' -> no');
const st = (place) => A.answerFor({ question: 'What is your work authorization status?', options: ['No answer', 'U.S. Citizen/Permanent Resident', 'I have an ongoing application for a permit', 'Irish citizen'] }, { resume_data: { personalInformation: { country: 'Ireland', citizenship: 'Ireland' } } }, place);
ok(st('Dublin, Ireland') === 'Irish citizen' && st('Berlin, Germany') === 'Irish citizen' && st('London, United Kingdom') === 'Irish citizen', 'two citizenships on one list, Europe: Irish');
ok(st('New York, United States') === 'U.S. Citizen/Permanent Resident', 'two citizenships on one list, US job: US');
console.log('wdaddl: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
