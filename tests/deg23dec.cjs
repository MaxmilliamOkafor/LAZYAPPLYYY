// Degree lists and the J&J salary question of the 22 Dec 2026 run.
global.self = globalThis; const ext = require('path').resolve(process.argv[2]);
const A = require(ext + '/answerFix.js') && self.__lazyAnswers || require(ext + '/answerFix.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const M = 'Master of Science in Data Science', B = 'Bachelor of Science in Physics';
const eq = (w, o, x) => { const g = A.degreePick(w, o, ''); ok((g || null) === x, w + ' -> ' + g + ', expected ' + x); };
eq(M, ['Select One', 'Master of Business Administration (MBA)', 'Master of Medical Science (MMSc, MMedSc)', "Master's Degree", 'Other'], "Master's Degree");
eq(M, ['Master of Medical Science (MMSc, MMedSc)', 'Master of Science (MS, MSc)', 'Master of Arts'], 'Master of Science (MS, MSc)');
eq(M, ['Master of Medical Science (MMSc, MMedSc)', 'Other'], 'Other');
eq(M, ['Select One', 'High School or GED (±11 years of education)', 'Bachelors (±16 years of education)', 'Masters (±18 years of education)', 'PhD (±21 years of education)'], 'Masters (±18 years of education)');
eq(B, ['Select One', 'High School or GED (±11 years of education)', 'Bachelors (±16 years of education)', 'Masters (±18 years of education)'], 'Bachelors (±16 years of education)');
eq(B, ['Bachelor of Applied Science', 'Bachelor of Science'], 'Bachelor of Science');
const prof = { resume_data: { personalInformation: { country: 'Ireland' }, miscellaneous: { expectedSalaryAmount: '60000', expectedSalaryCurrency: 'EUR' } } };
const s = A.textAnswer('What is your base salary expectation (annual or monthly)?', prof);
ok(/60000 EUR/.test(s), 'base salary: ' + s);
console.log('deg23dec: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
