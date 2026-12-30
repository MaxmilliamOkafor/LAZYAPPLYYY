/* What is yours to say is never said for you (Max, 30 Dec 2026): race went out on Lever beside "Decline to self-identify" because a plain menu's
   choices never reached the check; "Declined to answer" and "Not declaring" were not read as declining; "Ireland" was given as the country of birth.
   Usage: node tests/privateanswers.cjs <ext> */
const L = require('./_lib.cjs'), { ok } = L, path = require('path'); const ext = process.argv[2] || path.resolve(__dirname, '../LazyApply-improved');
(async () => {
  const b = await L.launch(); const p = await L.open(b, 'https://jobs.lever.co/acme/1/apply', '<html><body><div class="location">Dublin, Ireland</div><form><label>Race<select id="r"><option>Select ...</option><option>White (Not Hispanic or Latino)</option><option>Black or African American (Not Hispanic or Latino)</option><option>Decline to self-identify</option></select></label><label>Will you now or in the future require visa sponsorship to work in Ireland?<select id="v"><option>Select...</option><option>Yes</option><option>No</option></select></label></form></body></html>', [ext + '/answerFix.js']);
  const r = await p.evaluate(() => {
    const A = window.__lazyAnswers, prof = { resume_data: { personalInformation: { firstName: 'Alex', lastName: 'Example', country: 'Ireland', city: 'Dublin', gender: 'Male', citizenship: 'Ireland' }, miscellaneous: { authorisedToWork: ['Ireland', 'European Union'] } } };
    const menu = (id, question, answer) => { const e = document.getElementById(id); return { type: 'select', question, answer, element: e, mainElement: [null, null, e] }; };
    const B = 'Black or African American (Not Hispanic or Latino)', N = ['White (Not Hispanic or Latino)', B, 'Two or More Races (Not Hispanic or Latino)'];
    const out = {}; const one = (k, q) => { A.fix([q], prof); out[k] = q.answer; };
    one('menu', menu('r', 'Race', B)); one('visa', menu('v', 'Will you now or in the future require visa sponsorship to work in Ireland?', 'Yes'));
    one('declined', { type: 'button-select', question: 'What is your ethnicity?', options: ['Asian', B, 'Declined to answer (United States of America)'], answer: B });
    one('notdeclaring', { type: 'button-select', question: 'Please provide your race/ethnicity.', options: ['Black - African (United Kingdom)', 'Not declaring (United Kingdom)'], answer: 'Black - African (United Kingdom)' });
    one('none', { type: 'button-select', question: 'What is your race/ethnicity?', options: N, answer: B }); one('boxes', { type: 'checkbox', question: 'Select the races you identify with.', options: ['Asian', 'Black or African American'], answer: ['Black or African American'] });
    one('text', { type: 'textarea', question: 'How do you identify your racial or ethnic background?', options: [], answer: 'Black' });
    one('born', { type: 'button-select', question: 'Country of Birth', options: ['France', 'Ireland'], answer: 'Ireland' }); one('town', { type: 'text', question: 'City of Birth', options: [], answer: 'Dublin' });
    one('live', { type: 'button-select', question: 'Country of residence', options: ['France', 'Ireland'], answer: 'Ireland' });
    one('help', { type: 'textarea', question: 'Other than your ethnicity, gender and disability status, are there adjustments you need?', options: [], answer: 'None at this time.' });
    one('permit', { type: 'button-select', question: 'Do you currently hold a Visa or Work Permit for the country where this position is located?', options: ['select one', 'no, i do not hold a visa or work permit', 'no, i do not need a visa or work permit due to eligible/local citizenship', 'yes'], answer: 'yes' });
    // One question that cannot be read does not stop the others.
    const bad = { type: 'text', question: 'x', get options() { throw new Error('boom'); }, answer: 'a' }, race = menu('r', 'Race', B); try { A.fix([bad, race], prof); } catch (e) { out.threw = String(e); } out.after = race.answer;
    return out;
  });
  console.log(JSON.stringify(r)); await b.close();
  ok(r.menu === 'Decline to self-identify', 'a plain menu: declined'); ok(r.visa === 'No', 'a plain menu: visa from your profile'); ok(/^Declined/.test(r.declined), '"Declined to answer"'); ok(/^Not declaring/.test(r.notdeclaring), '"Not declaring"');
  ok(r.none === null && r.boxes === null, 'no way to decline: left empty'); ok(/prefer not/i.test(r.text), 'typed: prefer not to say'); ok(!r.born && !r.town, 'where you were born is not guessed');
  ok(/local citizenship/.test(r.permit), 'a citizen holds no visa'); ok(r.live === 'Ireland' && /None/.test(r.help), 'other questions as before'); ok(!r.threw && r.after === 'Decline to self-identify', 'one bad question does not stop the rest'); L.done('privateanswers');
})();
