// 9 Dec 2026 run: on Workday "My Experience" the AI pass typed the current
// job (Meta, 01/2023) over every entry, so Workday refused the page with
// "Must end after start date" (18 jobs) and Accenture / Citi got Meta's text.
// Usage: node wdentries.cjs <extension folder>
const fs = require('fs');
const { JSDOM } = (() => { try { return require('jsdom'); } catch (e) { return {}; } })();
const dir = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

function load(file) {
  const src = fs.readFileSync(dir + '/' + file, 'utf8');
  const box = (id, value, tag) => ({ id, value, tagName: tag || 'INPUT', type: 'text', closest: () => null });
  const g = { document: { querySelector: () => null, querySelectorAll: () => [], body: { innerText: '' } }, location: { hostname: 'cw.wd1.myworkdayjobs.com', href: 'https://cw.wd1.myworkdayjobs.com/en-US/external/job/x' } };
  g.self = g; g.window = g; g.globalThis = g;
  let api;
  if (file === 'answerFix.js') {
    const m = { exports: {} };
    new Function('module', 'self', 'window', 'globalThis', 'document', 'location', src)(m, g, g, g, g.document, g.location);
    api = m.exports && m.exports.fix ? m.exports : g.__lazyAnswers;
  } else {
    // the copy inside the bundle: lift the answerFix block out of it
    const a = src.indexOf('if (g.__lazyAnswers) return;');
    const start = src.lastIndexOf('(function', a);
    const end = src.indexOf('})(', src.indexOf('g.__lazyAnswers = {', a));
    const block = src.slice(start, src.indexOf(';', end) + 1);
    new Function('self', 'window', 'globalThis', 'document', 'location', 'module', block)(g, g, g, g.document, g.location, undefined);
    api = g.__lazyAnswers;
  }
  return { api, box };
}

const profile = { resume_data: { workExperience: [
  { jobTitle: 'Software Engineer', company: 'Meta', startDate: '2023-01', endDate: 'Present', currentlyWorkHere: true },
  { jobTitle: 'AI Product Manager', company: 'Solim Health', startDate: '2022-08', endDate: '2022-12' },
] } };

for (const file of ['answerFix.js', 'atsAutomation.bundle.js']) {
  let L;
  try { L = load(file); } catch (e) { ok(false, file + ' did not load: ' + e.message); continue; }
  const { api, box } = L;
  ok(api && typeof api.fix === 'function', file + ': answer layer loaded');
  if (!api) continue;
  const qs = [
    { question: 'Job Title*', type: 'text', element: box('workExperience-15--jobTitle', 'AI Product Manager'), answer: 'Senior Software Engineer' },
    { question: 'Company*', type: 'text', element: box('workExperience-15--companyName', 'Solim Health'), answer: 'Meta' },
    { question: 'Role Description', type: 'textarea', element: box('workExperience-28--roleDescription', 'Designed the payments platform for a retail bank.', 'TEXTAREA'), answer: "Held primary on-call responsibility... for Meta's ads" },
    { question: 'Month', type: 'text', element: box('workExperience-15--startDate-dateSectionMonth-input', '8'), answer: '1' },
    { question: 'Year', type: 'text', element: box('workExperience-15--startDate-dateSectionYear-input', '2022'), answer: '2023' },
    { question: 'Location', type: 'text', element: box('workExperience-45--location', ''), answer: 'Swords, Ireland' },
    { question: 'School or University*', type: 'text', element: box('education-160--school', 'Imperial College London'), answer: 'University of Derby' },
    { question: 'What is your current job title?', type: 'text', element: box('input-77', ''), answer: 'Engineer' },
  ];
  api.fix(qs, profile);
  ok(qs[0].answer === 'AI Product Manager', file + ': job title of an older entry kept (got ' + qs[0].answer + ')');
  ok(qs[1].answer === 'Solim Health', file + ': company kept (got ' + qs[1].answer + ')');
  ok(/payments platform/.test(qs[2].answer), file + ': role description of that job kept');
  ok(qs[3].answer === '8' && qs[4].answer === '2022', file + ': start date of that job kept (got ' + qs[3].answer + '/' + qs[4].answer + ')');
  ok(qs[5].answer === null, file + ': empty entry box left to the entry filler, not the current job');
  ok(qs[6].answer === 'Imperial College London', file + ': school kept');
  ok(qs[7].answer === 'Software Engineer', file + ': a real "current job title" question still answered from the profile (got ' + qs[7].answer + ')');
}
console.log('wdentries: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
