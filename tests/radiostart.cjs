// 9 Dec debug export: Ashby radio questions (start date) and the visa-held box.
const ext = process.argv[2];
global.self = globalThis;
const A = require(ext + '/answerFix.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const prof = { resume_data: { personalInformation: { city: 'Swords', country: 'Ireland', citizenship: 'Irish' }, miscellaneous: { authorisedToWork: ['Ireland', 'United Kingdom', 'United States', 'Canada', 'EU'] } } };
const radio = (question, opts, answer) => { const x = { type: 'radio', question, mainElement: [null, opts], answer }; A.fix([x], prof); return x; };
let x = radio('If you were to receive an offer from us today, how soon can you start?', ['Tomorrow', 'Within 7 days', 'Within 14 days', 'Within 1 month', 'Within 2 months', 'More than 2 months'], 'Within 14 days');
ok(x.answer === 'Within 1 month', 'Rwazi start -> ' + x.answer);
ok(!('options' in x), 'options not left on the question object');
x = radio("What's your availability to start?", ['Available Immediately', '2 weeks notice', '1 months notice', '2 months notice', '3 months notice', '6 months notice'], null);
ok(x.answer === '1 months notice', 'Light start -> ' + x.answer);
x = radio('When could you start?', ['Immediately', 'Within 1 month', 'Within 2 to 3 months', 'More than 3 months'], null);
ok(x.answer === 'Within 1 month', 'Orakl start -> ' + x.answer);
x = radio('How do you weigh cash vs. equity?', ['Cash-heavy', 'Balanced', 'Equity-heavy'], 'Balanced');
ok(x.answer === 'Balanced', 'AI choice kept -> ' + x.answer);
// a lone checkbox (no list) keeps the old path
x = { type: 'checkbox', question: 'I agree', mainElement: [null, ['I agree']], answer: 'I agree' }; A.fix([x], prof);
ok(x.answer === 'I agree', 'lone box untouched');
// free text start question still gets the sentence
const t = A.textAnswer('When could you start?', prof);
ok(t && !/^within/i.test(t), 'free-text start: ' + t);
// visa / permit held
const v = A.textAnswer('What permit/visa do you currently hold?', prof);
ok(/^None needed: I have the right to work in Ireland, the United Kingdom, the United States, Canada and the EU\/EEA without a visa or permit\.$/.test(v), 'permit held: ' + v);
ok(A.textAnswer('What is your current visa status?', prof) === v, 'current visa status');
ok(A.textAnswer('What permit/visa do you currently hold?', { resume_data: {} }) === '', 'no profile rights -> empty');
ok(!/None needed/.test(A.textAnswer('Do you require a visa?', prof) || ''), 'require-visa not caught');
console.log('radiostart: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
