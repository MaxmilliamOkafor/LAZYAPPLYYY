// Workday Degree lists: "Bachelor's (B.A., B.S., B.B.A.)" is picked for a
// "Bachelor of Science in ..." school, per school entry (the school name sits
// in a text box), and the education box filler gives the option, not raw text.
const { JSDOM } = require('jsdom');
const ext = process.argv[2];
const dom = new JSDOM('<!doctype html><body></body>');
global.self = dom.window; global.window = dom.window; global.document = dom.window.document;
const A = require(ext + '/answerFix.js');
dom.window.__lazyAnswers = A;
const S = require(ext + '/wdSections.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('ok   ' + m); } else { fail++; console.log('FAIL ' + m); } };

const WD = ["Select One", "Some College", "Associate's (A.A., A.S., A.A.S.)", "Bachelor's (B.A., B.S., B.B.A.)", "Master's (M.A., M.S., M.B.A.)", "Juris Doctorate (J.D.)", "Doctorate (Ph.D.)", "High School Diploma/GED"];
const prof = { resume_data: { education: [
  { degree: { degreeName: 'Master of Science in Artificial Intelligence and Machine Learning' }, institution: { name: 'Imperial College London' }, startDate: '2020-08', endDate: '2021-06', gpa: '3.9' },
  { degree: { degreeName: 'Bachelor of Science in Computer Science' }, institution: { name: 'University of Derby' }, startDate: '2016-08', endDate: '2020-07', gpa: '3.8' },
] } };

// 1. option matching
ok(A.degreePick('Bachelor of Science in Computer Science', WD) === "Bachelor's (B.A., B.S., B.B.A.)", 'BSc -> Bachelor\'s (B.A., B.S., B.B.A.)');
ok(A.degreePick('Master of Science in Artificial Intelligence and Machine Learning', WD) === "Master's (M.A., M.S., M.B.A.)", 'MSc -> Master\'s (M.A., M.S., M.B.A.)');
ok(A.degreePick('BSc Computer Science', WD) === "Bachelor's (B.A., B.S., B.B.A.)", 'BSc short form');
// unchanged behaviour: a named other kind is never taken
const L2 = ['Master of Business Administration (MBA)', 'Master of Arts', 'Master of Science', 'Bachelor of Arts'];
ok(A.degreePick('Master of Science in AI', L2) === 'Master of Science', 'MSc picks Master of Science, not MBA/MA');
ok(A.degreePick('Master of Science in AI', ['Master of Business Administration (MBA)', 'Master of Arts']) === null, 'MSc: MBA/MA only -> nothing');
ok(A.degreePick('Bachelor of Science', ["Bachelor's Degree", "Master's Degree"]) === "Bachelor's Degree", 'plain Bachelor\'s Degree');
ok(A.degreePick('Bachelor of Science', ['Bachelor of Arts (BA, Hons)']) === null, 'B.A. named outside the bracket stays Arts');

// 2. per entry, the school name typed in a box (Workday)
document.body.innerHTML = `
<div role="group" aria-labelledby="Education-section">
 <div role="group" aria-labelledby="Education-1-panel"><h4>Education 1</h4>
  <label>School or University*</label><input id="education-21--schoolName" value="Imperial College London">
  <label>Degree*</label><button id="education-21--degree" aria-haspopup="listbox">Select One</button></div>
 <div role="group" aria-labelledby="Education-2-panel"><h4>Education 2</h4>
  <label>School or University*</label><input id="education-84--schoolName" value="University of Derby">
  <label>Degree*</label><button id="education-84--degree" aria-haspopup="listbox">Select One</button></div>
</div>`;
const q1 = { question: 'Degree*', options: WD, element: document.getElementById('education-21--degree') };
const q2 = { question: 'Degree*', options: WD, element: document.getElementById('education-84--degree') };
ok(A.answerFor(q1, prof, '') === "Master's (M.A., M.S., M.B.A.)", 'Education 1 (Imperial) -> Master\'s');
ok(A.answerFor(q2, prof, '') === "Bachelor's (B.A., B.S., B.B.A.)", 'Education 2 (Derby) -> Bachelor\'s');

// 3. the education box filler gives the option text
const qs = [
  { question: 'Degree*', options: WD.map((x) => ({ label: x })), element: document.getElementById('education-21--degree'), answer: 'Master of Science in Artificial Intelligence and Machine Learning' },
  { question: 'Degree*', options: WD.map((x) => ({ label: x })), element: document.getElementById('education-84--degree'), answer: null },
];
const out = S.fix(prof, qs);
const a1 = out.find((q) => q.element.id === 'education-21--degree'), a2 = out.find((q) => q.element.id === 'education-84--degree');
ok(a1 && a1.answer === "Master's (M.A., M.S., M.B.A.)", 'entry filler Education 1: ' + (a1 && a1.answer));
ok(a2 && a2.answer === "Bachelor's (B.A., B.S., B.B.A.)", 'entry filler Education 2: ' + (a2 && a2.answer));
// a text box Degree (no list) still gets the profile's words
const qt = [{ question: 'Degree', element: Object.assign(document.createElement('input'), { id: 'education-84--degreeText' }) }];
document.querySelector('[aria-labelledby="Education-2-panel"]').appendChild(qt[0].element);
const ot = S.fix(prof, qt);
ok(ot[0] && ot[0].answer === 'Bachelor of Science in Computer Science', 'free-text Degree box keeps the profile text: ' + (ot[0] && ot[0].answer));
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
