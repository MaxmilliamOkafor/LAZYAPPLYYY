// The AI's answers are matched to the questions by id. On Max's 14 Dec run
// (Flooid, Workable) it gave one id back as text ("12" for 12): the answer
// was dropped, the required box stayed empty and the job failed.
// Runs the matching lines of workableAts.js and atsMulti.js as they are.
// node aiids.cjs <extension dir>
const fs = require('fs');
const E = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const j = { answers: [{ id: 10, answer: 'Yes. I have supported deployment projects.' }, { id: '12', answer: 'I have supported individual projects across cloud, data and ML.' }, { id: '13', answer: ['Yes'] }] };
for (const f of ['workableAts.js', 'atsMulti.js']) {
  const src = fs.readFileSync(E + '/' + f, 'utf8');
  const m = /(const by = new Map\([^\n]*\n[^\n]*for \(const q of ask\)[^\n]*)/.exec(src);
  if (!m) { ok(false, f + ': matching lines not found'); continue; }
  const ask = [{ id: 10 }, { id: 11 }, { id: 12 }, { id: 13 }];
  new Function('j', 'ask', m[1])(j, ask);
  ok(ask[0].answer === j.answers[0].answer, f + ': number id matched');
  ok(ask[2].answer === j.answers[1].answer, f + ': id "12" given as text matched: ' + JSON.stringify(ask[2].answer));
  ok(JSON.stringify(ask[3].answer) === '["Yes"]', f + ': checkbox id "13" matched');
  ok(ask[1].answer === null, f + ': question with no answer stays empty');
}
console.log('aiids: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
