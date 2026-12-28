// "How long is your current work authorization valid for?" (PriceLabs,
// Workable, France remote; Max's 14 Dec run, job 175 failed with it
// unanswered). An EU citizen applying in the EU picks the citizen option;
// its "do not require a work permit" is not a "not a citizen".
// node workauthlen.cjs <extension dir>
const fs = require('fs');
const E = process.argv[2];
globalThis.window = globalThis; globalThis.self = globalThis;
globalThis.chrome = { runtime: { lastError: null, sendMessage() {}, onMessage: { addListener() {} } }, storage: { local: { get(k, cb) { cb && cb({}); }, set() {} }, onChanged: { addListener() {} } } };
globalThis.document = { querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, body: null, documentElement: { getAttribute() { return ''; } } };
globalThis.location = { href: 'https://apply.workable.com/pricelabs/j/59EB5402B9/apply', hostname: 'apply.workable.com', pathname: '/' };
(0, eval)(fs.readFileSync(E + '/answerFix.js', 'utf8'));
const A = globalThis.__lazyAnswers;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const opts = ['I am a citizen (country of citizenship) and do not require a work permit', '0 - 1 Year', '1 - 2 Years', '2 - 3 Years', '3 + Years', 'I do not currently have valid work authorization'];
const prof = (cit) => ({ resume_data: { personalInformation: { citizenship: cit, country: 'Ireland' }, miscellaneous: {} } });
const q = { question: 'How long is your current work authorization valid for?', options: opts };
ok(A.answerFor(q, prof('Ireland'), 'France') === opts[0], 'EU citizen, job in France -> citizen option: ' + A.answerFor(q, prof('Ireland'), 'France'));
ok(A.answerFor(q, prof('Ireland'), 'Portugal') === opts[0], 'EU citizen, job in Portugal -> citizen option');
ok(A.answerFor(q, prof('Ireland'), 'Austin, TX, United States') === opts[0], 'also a US citizen (28 Dec 2026), US job -> citizen option: ' + A.answerFor(q, prof('Ireland'), 'Austin, TX, United States'));
ok(A.answerFor(q, prof('Ireland'), 'Toronto, Canada') == null, 'no Canadian citizenship, job in Canada -> left for the user');
ok(A.answerFor(q, prof('India'), 'France') == null, 'non-EU citizen, job in France -> left for the user');
// A real "not a citizen" option is still never taken.
const q2 = { question: 'What is your work authorization status?', options: ['Not a citizen, need a visa', 'Citizen', 'Work permit holder'] };
ok(A.answerFor(q2, prof('Ireland'), 'Germany') === 'Citizen', '"Not a citizen" option still refused: ' + A.answerFor(q2, prof('Ireland'), 'Germany'));
console.log('workauthlen: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
