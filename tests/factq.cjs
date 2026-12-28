// Questions of the 21 Dec 2026 run the profile settles, and the declarations it must not.
const L = require('./_lib.cjs'), { ok, PROFILE } = L;
global.self = globalThis;
const A = require(process.argv[2] + '/answerFix.js');
const q = (question, options, place) => A.answerFor({ question, options: options || ['Select One', 'Yes', 'No'] }, PROFILE, place || 'Dublin, Ireland') || '';
const is = (question, want, options, place) => { const g = q(question, options, place); ok(g === want, question.slice(0, 90) + ' -> ' + JSON.stringify(g) + (g === want ? '' : ' (wanted ' + JSON.stringify(want) + ')')); };
is('Have you ever worked for Nasdaq or any of its subsidiaries or affiliates?', 'N/A', ['Former Employee', 'Former Intern', 'Current Contingent Worker', 'Former Contingent Worker', 'N/A']);
is('Have you worked for Vertex, Inc. as an employee, contractor or consultant?', 'No');
is('Have you worked for Initech as an employee, contractor or consultant?', 'Yes');
is('Do you have a high school diploma, GED or equivalent?', 'Yes');
is("Do you have Bachelor's/University Professional Degree?", 'Yes');
is('Do you have a LinkedIn profile?', 'Yes');
is('Are you a U.S. Citizen?', 'Yes'); // two citizenships, confirmed 28 Dec 2026
for (const x of ['Are you a British Citizen?', 'Are you a UK citizen?', 'Are you a British national?']) is(x, 'Yes'); // confirmed 28 Dec 2026
is('Are you a German Citizen?', 'No');
is('US Export Control laws 2026: Do you hold an ADDITIONAL citizenship, nationality, or permanent residency of any other country that is NOT Iran, Cuba, Syria or North Korea?', 'N/A', ['Select', 'N/A', 'Yes', 'No']);
is('Do you hold an ADDITIONAL citizenship, nationality, or permanent residency of any other country that is NOT Iran, Cuba, Syria or North Korea?', 'Yes');
is('Are you a citizen, national or permanent resident of Iran, Cuba, North Korea or Syria?', 'No');
is('Do you hold citizenship or nationality in more than one country?', 'Yes');
is('Do you require an Employer Sponsored Visa now or in the future?', 'No');
is('Please select the currency :', 'EUR', ['Select One', 'AUD', 'CAD', 'EUR', 'USD']);
is('Sind Sie zum Zeitpunkt Ihrer Bewerbung 18 Jahre oder älter?', 'Ja', ['Ja', 'Nein']);
is('Haben Sie jemals für Lonza gearbeitet?', 'Nein', ['Ja', 'Nein']);
is('What is your right to work status in the UK?', "I'm a UK or Irish National", ["I'm a UK or Irish National", 'I have indefinite leave to remain or settled status', 'I have a visa that gives me permanent right to work in the UK', 'I will need visa sponsorship to start this role'], 'London, United Kingdom');
is("We’re proud to be a registered visa sponsor at Octopus Energy. We consider sponsorship on a case by case basis and while we're sorry we are not able to offer it for every role, understanding your right to work status helps us explore what options might be open for you. Could you please tell us what’s your current right to work status?✱", "I'm a UK or Irish National", ["I'm a UK or Irish National", 'I have indefinite leave to remain or settled status', 'I have a visa that gives me permanent right to work in the UK', 'I will need visa sponsorship to start this role'], 'London, United Kingdom');
// Declarations and things the profile does not say stay with the user.
for (const x of ['Do you have a close personal relationship with a current Mastercard employee?', 'Have you ever been convicted of a Criminal Offence?', 'Have you ever been declared bankrupt?', 'Are you related to any current Healthfirst employee?', 'Do you have any relatives employed by MHS Holdings, Inc. or its affiliates?', 'Are you restricted by a non-competition clause?', 'Are you currently working for a client or partner of Vertex, Inc.?', 'Do you have a degree in accounting?', 'Do you have 5 years of experience and a degree?']) is(x, '');
is('Please review the Arbitration and Mediation Agreement and agree to be bound.', '', ['Select One', 'I acknowledge that I have read the Agreement and agree to be bound']);
// ... until they are set on the Credentials page.
A.STD.relatives = 'no'; A.STD.record = 'no';
is('Are you related to any current Healthfirst employee?', 'No');
is('Do you have any relatives employed by MHS Holdings, Inc. or its affiliates?', 'No');
is('Do you have a close personal relationship with a current Mastercard employee?', 'No');
is('Have you ever been convicted of a Criminal Offence?', 'No');
is('Have you ever been declared bankrupt?', 'No');
is('I confirm that I have never been convicted of a criminal offence', '');
// Boxes
const T = (x) => A.textAnswer(x, PROFILE, {}) || '';
ok(T('Current/Most Recent Company Name') === 'Globex', 'Ashby current/most recent company: ' + T('Current/Most Recent Company Name'));
ok(T('Current/Most Recent Job Title') === 'Software Engineer', 'Ashby current/most recent title: ' + T('Current/Most Recent Job Title'));
ok(T('Link to your LinkedIn profile') === 'https://www.linkedin.com/in/alex-example', 'LinkedIn link: ' + T('Link to your LinkedIn profile'));
ok(/Galway/.test(T('What is your home address?')), 'home address: ' + T('What is your home address?'));
ok(T('Why do you want to connect on LinkedIn?') === '', 'an open question about LinkedIn is not given the link');
L.done('factq');
