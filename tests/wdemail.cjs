// A box asking for the user's email gets a real address (Citi "What was your
// work email?" = "NA" on 9 Dec); a valid answer and other people's emails stay.
const path = require('path');
const dir = path.resolve(process.argv[2]);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
global.self = global; global.location = { href: 'https://citi.wd5.myworkdayjobs.com/en-US/2/job/x' }; global.document = { title: '' };
require(dir + '/answerFix.js'); const A = globalThis.__lazyAnswers;
const P = { resume_data: { personalInformation: { email: 'me@example.com' } } };
const qs = [
  { question: 'What was your work email?*', answer: 'NA', type: 'text' },
  { question: 'Email Address', answer: '', type: 'text' },
  { question: 'Personal e-mail', answer: 'N/A', type: 'text' },
  { question: 'What was your work email?', answer: 'old@citi.com', type: 'text' },
  { question: "Referrer's email", answer: 'NA', type: 'text' },
  { question: 'Can we email you about other roles?', answer: 'Yes', type: 'text' },
  { question: 'Why do you want this job?', answer: 'Because.', type: 'text' },
];
A.fix(qs, P);
const g = qs.map((q) => q.answer);
// 25 Dec 2026: it asks about a past job there, so never your own address, nor one the AI made up.
ok(g[0] === '', 'A past work email: left empty: ' + g[0]);
ok(g[1] === 'me@example.com', 'B empty Email Address -> profile email: ' + g[1]);
ok(g[2] === 'me@example.com', 'C Personal e-mail N/A -> profile email: ' + g[2]);
ok(g[3] === '', 'D a past work address the AI wrote is not kept: ' + g[3]);
ok(g[4] === 'NA', "E referrer's email untouched: " + g[4]);
ok(g[5] === 'Yes', 'F yes/no email question untouched: ' + g[5]);
ok(g[6] === 'Because.', 'G other text untouched: ' + g[6]);
console.log('wdemail: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
