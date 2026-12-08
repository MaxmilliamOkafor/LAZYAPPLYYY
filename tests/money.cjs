// Salary / currency / unit / current-employee answers, from Max's 7 Dec 2026 run.
const ext = process.argv[2];
global.self = globalThis;
const A = require(ext + '/answerFix.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const prof = { resume_data: {
  personalInformation: { city: 'Lucan', country: 'Ireland' },
  workExperience: [{ jobTitle: 'Senior Software Engineer', company: 'Meta', currentlyWorkHere: true, endDate: '' }, { jobTitle: 'AI Product Manager', company: 'SolimHealth', endDate: '2022-12' }],
  miscellaneous: { expectedSalaryAmount: '60000', expectedSalaryCurrency: 'EUR' } } };
const T = (q, ctx) => A.textAnswer(q, prof, ctx);
const run = (qs) => { const list = qs.map(([question, answer, type]) => ({ question, answer, type, options: [] })); A.fix(list, prof); return list.map((x) => x.answer); };

// Same currency, yearly: the user's own words.
ok(T('What are your salary expectations?') === '60000 EUR', 'plain: ' + T('What are your salary expectations?'));
ok(T('What are your Salary Expectations (Monthly Gross "Μικτά") for the role?') === '5000 EUR', 'monthly EUR');
// Another currency: converted at the ECB rate and named.
ok(T('What are your annual salary expectations in GBP (£)?') === '50000 GBP', 'GBP: ' + T('What are your annual salary expectations in GBP (£)?'));
ok(T('Please share your salary expectation with us. (Kindly state in GBP per year)') === '50000 GBP', 'GBP per year');
ok(T('What are your monthly salary expectations in PLN?') === '22200 PLN', 'PLN monthly: ' + T('What are your monthly salary expectations in PLN?'));
ok(T('What are Your salary expectations? (PLN gross)') === '266000 PLN', 'PLN yearly: ' + T('What are Your salary expectations? (PLN gross)'));
// Hourly rate in USD: was "60000".
ok(T('What is your desired hourly rate in USD?') === '37 USD', 'hourly USD: ' + T('What is your desired hourly rate in USD?'));
ok(T('What is your day rate?') === '270 EUR', 'day rate: ' + T('What is your day rate?'));
ok(T('What are your financial expectations?') === '60000 EUR', 'financial');
// "Please include currency" is an amount, not a currency question.
ok(T('Expected Salary: What are your yearly base salary expectations? Please include currency') === '60000 EUR', 'include currency');
// Current salary is not the expectation.
ok(T('Current Salary') === '', 'current salary untouched');
// Unit and currency questions: a word, never an amount (was "5000 EUR" / "60000 EUR").
const xebia = run([['What is your notice period?', '1 month'], ['What are your financial expectations?', '€60,000'], ['Please specify if the given salary is in net or gross value', 'Gross'], ['Please specify if the salary expectation are provided hourly or monthly', ''], ['Currency of the salary expectations', '']]);
ok(xebia[3] === 'Monthly', 'unit: ' + xebia[3]);
ok(xebia[1] === '5000 EUR', 'amount follows the monthly unit: ' + xebia[1]);
ok(xebia[4] === 'EUR', 'currency: ' + xebia[4]);
ok(xebia[2] === 'Gross', 'gross kept');
const pl = run([['What are your monthly salary expectations in PLN?', '5000 EUR'], ['Which currency?', '']]);
ok(pl[0] === '22200 PLN' && pl[1] === 'PLN', 'PLN form: ' + pl);
// Number box keeps digits only.
const num = run([['What is your desired hourly rate in USD?', '60000', 'number']]);
ok(num[0] === '37', 'number box: ' + num[0]);
// Current employee of the hiring company: N/A (was "Meta").
ok(T('If you are a current employee, state which Company/Subsidiary') === 'N/A', 'cond employee: ' + T('If you are a current employee, state which Company/Subsidiary'));
ok(run([['If you are a current employee, state which Company/Subsidiary', 'Meta']])[0] === 'N/A', 'fix replaces Meta');
ok(T('If you were referred by a current employee, what is their name?') === '', 'referral untouched');
ok(T('Current employer') === 'Meta', 'current employer still Meta');
ok(A.currencyIn('CA$ per year') === 'CAD' && A.currencyIn('in US$') === 'USD' && A.currencyIn('zł') === 'PLN', 'currency symbols');

// Ashby: the help text came as the question; the label holds "salary expectations" (was "9").
try {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<div class="_fieldEntry"><label for="s1">Please confirm your salary expectations</label><p>This additional information helps us to align you to the right level of role</p><input id="s1" type="number"></div>');
  global.document = dom.window.document;
  const el = dom.window.document.getElementById('s1');
  ok(A.labelOf(el) === 'Please confirm your salary expectations', 'label: ' + A.labelOf(el));
  const q = { question: 'This additional information helps us to align you to the right level of role', type: 'number', options: [], answer: '9', element: el };
  A.fix([q], prof);
  ok(q.answer === '60000', 'Ashby salary box: ' + q.answer);
  delete global.document;
} catch (e) { console.log('jsdom part skipped: ' + e.message); fail++; }

// Local currency when the question names none (UK: GBP, Poland: PLN).
ok(A.localCurrency('London, United Kingdom') === 'GBP', 'uk');
ok(A.localCurrency('Belfast') === 'GBP', 'belfast');
ok(A.localCurrency('Warszawa, Polska') === 'PLN', 'warszawa');
ok(A.localCurrency('Poznań') === 'PLN', 'poznan');
ok(A.localCurrency('Dublin, Ireland') === '', 'dublin');
ok(A.localCurrency('London, Ontario, Canada') === '', 'london ontario');
ok(A.localCurrency('New York, NY') === 'USD', 'new york');
ok(A.localCurrency('London; Warsaw') === '', 'mixed');
ok(A.localCurrency('Berlin, Germany') === '', 'berlin');
const L = (place) => A.moneyContext([], place);
ok(T('What are your salary expectations?', L('London, UK')) === '50000 GBP', 'uk bare: ' + T('What are your salary expectations?', L('London, UK')));
ok(T('What are your monthly salary expectations?', L('Kraków, Poland')) === '22200 PLN', 'pl monthly bare: ' + T('What are your monthly salary expectations?', L('Kraków, Poland')));
ok(T('What are your salary expectations in EUR?', L('London, UK')) === '€60,000' || /60000|60,000/.test(T('What are your salary expectations in EUR?', L('London, UK'))), 'uk asks EUR keeps EUR');
ok(T('Which currency?', L('Warsaw')) === 'PLN', 'pl currency q');
ok(T('What are your salary expectations?', L('Dublin, Ireland')) === '60000 EUR', 'ie keeps own: ' + T('What are your salary expectations?', L('Dublin, Ireland')));
ok(T('What are your salary expectations?', L('Paris; London')) === '60000 EUR', 'mixed keeps own');
// Switzerland, the Nordics and the US (8 Dec, second pass).
for (const [p, w] of [['Zurich, Switzerland','CHF'],['Zug','CHF'],['Geneva','CHF'],['Stockholm, Sweden','SEK'],['Oslo, Norway','NOK'],['Copenhagen, Denmark','DKK'],['Reykjavik','ISK'],['Helsinki, Finland',''],['San Francisco, CA','USD'],['Cambridge, MA','USD'],['London, KY','USD'],['Birmingham, AL','USD'],['Dublin, OH','USD'],['Remote - US','USD'],['London, ON',''],['Toronto',''],['London; New York',''],['Zurich; Munich',''],['Copenhagen; Stockholm',''],['Munich, DE','']]) ok(A.localCurrency(p) === w, 'local ' + p + ': ' + A.localCurrency(p));
for (const [p, w] of [['Zurich','56000 CHF'],['Stockholm','673000 SEK'],['Oslo','645000 NOK'],['Copenhagen','448000 DKK'],['New York, NY','65000 USD'],['Helsinki','60000 EUR'],['Toronto','60000 EUR']]) ok(T('What are your salary expectations?', L(p)) === w, 'salary ' + p + ': ' + T('What are your salary expectations?', L(p)));
ok(T('Which currency?', L('Zurich')) === 'CHF', 'ch currency q');
ok(T('What are your salary expectations in EUR?', L('Zurich')) === '60000 EUR', 'ch named EUR kept');
ok(T('What is your expected monthly salary?', L('Stockholm')) === '56100 SEK', 'se monthly: ' + T('What is your expected monthly salary?', L('Stockholm')));
try {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<div class="job__location">Manchester</div><div class="_fieldEntry"><label for="s2">Expected salary</label><input id="s2" type="number"></div>');
  global.document = dom.window.document; global.location = { pathname: '/' };
  const q = { question: 'Expected salary', type: 'number', options: [], answer: '60000', element: dom.window.document.getElementById('s2') };
  A.fix([q], prof);
  ok(q.answer === '50000', 'UK page number box: ' + q.answer);
  delete global.document; delete global.location;
} catch (e) { console.log('jsdom local part: ' + e.message); fail++; }

console.log('money: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
