// Isar Aerospace on Greenhouse, 29 Dec 2026: every citizenship, the declaration, "severely disabled".
const L = require('./_lib.cjs'), { ok, PROFILE } = L;
global.self = globalThis;
const A = require(process.argv[2] + '/answerFix.js');
const LAND = ['Afghanistan', 'Germany', 'Ireland', 'United Arab Emirates', 'United Kingdom', 'United States', 'Virgin Islands, U.S.'];
const q = (question, options) => A.answerFor({ question, options }, PROFILE, 'Parsdorf, Bavaria, Germany') || '';
const CZ = 'Select your citizenship(s) (both present and past)';
const DEC = 'I hereby declare that I am legal of age and the information provided about my citizenship(s) is true, correct and complete. I also understand that false statements in this regard may render for refusal of the application or, in case of a successful application, for an immediate termination of employ';
ok(q(CZ, LAND) === 'Ireland', 'citizenship list: ' + q(CZ, LAND));
ok(A.everyCitizenship(CZ, LAND, PROFILE).join() === 'Ireland,United States,United Kingdom', 'all three: ' + A.everyCitizenship(CZ, LAND, PROFILE));
ok(A.everyCitizenship('Second citizenship', LAND, PROFILE).length === 0, 'a second-citizenship box takes one');
ok(q(DEC, ['Yes', 'No']) === 'Yes', 'the declaration: ' + q(DEC, ['Yes', 'No']));
ok(q('Are you severely disabled or equivalent to a severely disabled person?', ['No selection', 'Disabled']) === 'No selection', 'severely disabled: No selection');
ok(q('Country of birth', LAND) === '', 'country of birth is never guessed');
L.done('isar29dec');
