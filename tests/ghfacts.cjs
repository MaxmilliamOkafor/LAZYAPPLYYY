// Facts about the user that were answered wrongly in the 22 Dec 2026 run.
const L = require('./_lib.cjs'), { ok } = L; const ext = process.argv[2];
const US = ['Alabama', 'Alaska', 'Arizona', 'California', 'Colorado', 'New York', 'Texas'], YN = ['Yes', 'No'];
const CASES = [
  ['What US state do you reside in?', US, null], ['State*', US.concat('N/A'), 'N/A'], ['Which state or province do you live in?', US.concat('Ontario', 'Other'), 'Other'],
  ['What US state do you currently live in?', ['AL - Alabama', 'AZ - Arizona', 'CA - California', 'TX - Texas', 'NY - New York', 'Outside the US'], 'Outside the US'],
  ['Please confirm your current state of residency', US, null], ['What state will you be working in?', US, null], ['Place of residence province/state', ['Alberta', 'British Columbia', 'Manitoba', 'Ontario', 'Quebec'], null],
  ['Are you currently based in any of these countries? Please note these are the only countries we hire in', ['United Kingdom', 'Germany', 'None of these'], 'None of these'],
  ['Where are you currently based?', ['United Kingdom', 'Germany', 'Spain'], null], ['Where are you currently based?', ['United Kingdom', 'Ireland', 'Spain'], 'Ireland'],
  ['How many years have you lived in the Continental United States in the last 5 years?', ['1 - 2 years', '3 - 5 years'], null],
  ['Do you, now or in the future, require a work permit, visa, or additional right to work support?', YN, 'No'],
  ['Do you need a work permit to work in the United Kingdom?', YN, 'No'],
  ['Will you now or in the future require employer-sponsored work authorization, or can you work without sponsorship?', YN, 'No'],
  ['Are you able to work in Ireland without visa sponsorship?', YN, 'Yes'], ['Do you have the right to work in the United Kingdom?', YN, 'Yes'],
];
(async () => {
  const b = await L.launch(), prof = JSON.parse(JSON.stringify(L.PROFILE));
  prof.resume_data.miscellaneous.requireVisaSponsorship = 'No'; prof.resume_data.miscellaneous.visaSponsorship = 'No';
  prof.resume_data.education = [{ institution: { name: 'Test University' }, startDate: '2022-10', endDate: '2023-09' }, { institution: { name: 'Old College' }, endDate: '2019-06' }];
  prof.resume_data.personalInformation.countryCode = 'Ireland_353';
  const p = await L.open(b, 'https://job-boards.greenhouse.io/acme/jobs/1', '<div id="start-year--0"></div><input id="end-year--1">', [ext + '/answerFix.js', ext + '/pickFix.js'], prof);
  const got = await p.evaluate(([cs, prof]) => cs.map(([q, o]) => { const A = window.__lazyAnswers; const r = A.answerFor({ question: q, options: o }, prof, 'Dublin, Ireland'); return r === undefined ? null : r; }), [CASES, prof]);
  CASES.forEach(([q, , want], i) => ok(got[i] === want, q + ' → ' + JSON.stringify(got[i])));
  // The AI's own answers: a place it made up is taken back, "Referral" too.
  const ai = await p.evaluate(([US, prof]) => {
    const qs = [{ question: 'What US state do you reside in?', options: US, answer: 'Alabama' }, { question: 'Where are you currently based?', options: ['United Kingdom', 'Germany'], answer: 'United Kingdom' }, { question: 'How did you hear about this job?', options: ['Referral', 'Company website'], answer: 'Referral' }, { question: 'Which US state would you be willing to relocate to?', options: US, answer: 'Texas' }, { question: 'Which office location are you applying for?', options: US, answer: 'New York' }];
    window.__lazyAnswers.fix(qs, prof); return qs.map((q) => q.answer);
  }, [US, prof]).catch((e) => [e.message]);
  ok(ai[0] === null && ai[1] === null, 'a made-up home is not sent: ' + JSON.stringify(ai));
  ok(ai[2] === 'Company website', 'never "Referral": ' + ai[2]); ok(ai[3] === 'Texas' && ai[4] === 'New York', 'where you would move to, or an office, is not where you live: ' + ai.slice(3));
  const t = await p.evaluate((prof) => { const A = window.__lazyAnswers, d = A.schoolDate || (() => undefined), c = window.__lazyPick.cityOk || (() => undefined); return {
    essay: A.textAnswer('Describe a system you built that broke in production. How did you find out? What did you change?', prof) || '', hear: A.textAnswer('How did you hear about us?', prof), find: A.textAnswer('How did you find out about this role?', prof),
    dates: [d('start-year--0', prof), d('start-month--0', prof), d('end-year--1', prof), d('start-year--1', prof), d('end-year--5', prof), d('question_1', prof)],
    city: [c('National University of Ireland, Galway, Ireland', 'Tuam', 'Mayo', 'Ireland'), c('Tuam, Mayo, Ireland', 'Tuam', 'Mayo', 'Ireland'), c('Tuam, Ohio, United States', 'Tuam', 'Mayo', 'Ireland'), c('County Mayo, Ireland', 'Tuam', 'Mayo', 'Ireland')] }; }, prof);
  ok(t.essay !== 'Job board', 'an essay question is not "where did you hear of us": ' + JSON.stringify(t.essay));
  ok(!!t.hear && !!t.find, '"how did you hear / find out about this role" still answered: ' + t.hear + ', ' + t.find);
  ok(JSON.stringify(t.dates) === JSON.stringify(['2022', 'October', '2019', '', '', null]), 'school dates come from the profile only: ' + JSON.stringify(t.dates));
  ok(JSON.stringify(t.city) === '[false,true,false,true]', 'only your own town or county is taken as your city: ' + JSON.stringify(t.city));
  // The phone country box shows only a code once chosen, or nothing while text is typed in it.
  const box = (inner) => `<form><div class="select-shell"><div class="select__control"><div class="select__value-container select__value-container--has-value">${inner}<input id="country" role="combobox" value="Ireland"></div></div></div></form>`;
  for (const [n, inner] of [['hidden', ''], ['+353', '<div class="select__single-value">+353</div>']]) {
    const g = await L.open(b, 'https://job-boards.greenhouse.io/acme/jobs/1', box(inner), [ext + '/answerFix.js', ext + '/ghFix.js'], prof);
    const v = await g.evaluate(async () => { const i = document.getElementById('country'); let typed = 0; i.addEventListener('input', () => i.value && typed++); const r = await window.__lazyGhFix.fixCountry(i, 'Ireland'); return { typed, val: i.value, r }; });
    ok(v.typed === 0 && v.val === '', 'phone country already chosen (' + n + '): not typed over again, search text removed: ' + JSON.stringify(v));
  }
  await b.close(); L.done('ghfacts');
})().catch((e) => { console.error(e); process.exit(1); });
