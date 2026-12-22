// 21 Dec 2026 run: a prefilled Role Description with "from" or "to" in it was
// read as a date box and overwritten with "04/2021".
const { JSDOM } = require('jsdom');
const fs = require('fs'), dir = process.argv[2];
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const D = ["Moved a retail client from a legacy application to microservices", "Designed systems to identify decline early", "Held on-call duty for the platform company"];
const dom = new JSDOM('<body>' + [1, 2, 3].map((n) => `<div role="group" aria-labelledby="Work-Experience-${n}-panel"><input id="workExperience-${n}--jobTitle"><input id="workExperience-${n}--companyName"><input id="workExperience-${n}--startDate-dateSectionMonth-input"><input id="workExperience-${n}--endDate-dateSectionMonth-input"><textarea id="workExperience-${n}--roleDescription"></textarea><textarea id="workExperience-${n}--reasonForLeaving"></textarea></div>`).join('') + '</body>');
global.self = globalThis; global.document = dom.window.document;
const S = require(dir + '/wdSections.js');
const prof = { resume_data: { workExperience: [{ jobTitle: 'A', company: 'X', startDate: '2021-04', endDate: '2022-07', description: D[0] }, { jobTitle: 'B', company: 'Y', startDate: '2022-08', endDate: '2022-12', description: D[1] }, { jobTitle: 'C', company: 'Z', startDate: '2017-08', endDate: '2019-04', description: D[2] }] } };
const at = (n, f) => document.getElementById('workExperience-' + n + '--' + f);
for (const [name, label] of [['prefilled', (i) => D[i]], ['empty', () => 'Role Description']]) {
  const r = S.fix(prof, [0, 1, 2].map((i) => ({ type: 'textarea', question: label(i), element: at(i + 1, 'roleDescription'), answer: 'AI' })));
  r.forEach((q, i) => ok(q.answer === D[i], name + ' description ' + (i + 1) + ' = ' + q.answer));
}
let r = S.fix(prof, [{ question: 'Assistant to the company board', element: at(1, 'jobTitle'), answer: 'AI' }, { question: 'From', element: at(1, 'startDate-dateSectionMonth-input'), answer: 'AI' }, { question: 'To', element: at(1, 'endDate-dateSectionMonth-input'), answer: 'AI' }, { question: 'Company', element: at(1, 'companyName'), answer: 'AI' }]);
ok(r.map((q) => q.answer).join() === 'A,04/2021,07/2022,X', 'title, dates and company as before: ' + r.map((q) => q.answer));
r = S.fix(prof, [{ type: 'textarea', question: 'Why did you move from this job to the next?', element: at(1, 'reasonForLeaving'), answer: 'AI' }]);
ok(r[0].answer === 'AI', 'another text box keeps its own answer: ' + r[0].answer);
const n = (x) => x.replace(/\r\n/g, '\n').trim();
ok(n(fs.readFileSync(dir + '/atsAutomation.bundle.js', 'utf8')).includes(n(fs.readFileSync(dir + '/wdSections.js', 'utf8'))), 'the bundle holds the same copy');
console.log('wddescdates: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
