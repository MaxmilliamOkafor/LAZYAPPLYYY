// Jobs already applied to and companies at their limit are remembered and left out of the search.
const ext = require('path').resolve(process.argv[2]);
global.self = globalThis; const mem = {};
const get = async (k) => { const o = {}; for (const x of [].concat(k)) if (x in mem) o[x] = JSON.parse(JSON.stringify(mem[x])); return o; };
global.chrome = { runtime: { onMessage: { addListener() {} }, getManifest: () => ({ version: '0' }) }, storage: { local: { get, set: async (o) => { Object.assign(mem, JSON.parse(JSON.stringify(o))); }, remove: async () => {} }, session: { get: async () => ({}), set: async () => {} } } };
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const S = require(ext + '/searchBoost.js'); let A;
  try { A = require(ext + '/appliedMemory.js'); } catch (e) { console.log('FAIL no applied-jobs memory'); process.exit(1); }
  const wd = 'https://acme.wd1.myworkdayjobs.com/en-US/Careers/job/Dublin/Data-Engineer_R-1234';
  mem.lazyLastRun = { at: 5, rows: [{ outcome: 'applied', url: 'https://jobs.lever.co/zeta/11111111-1111-1111-1111-111111111111' }, { outcome: 'stuck', url: 'https://jobs.lever.co/zeta/22222222-2222-2222-2222-222222222222' }] };
  await A.add(wd + '/apply/applyManually', 'already');
  await A.add('https://job-boards.greenhouse.io/foo/jobs/777', 'applied');
  let m = await A.read();
  ok(A.leftOut(m, 'https://acme.wd1.myworkdayjobs.com/Careers/job/Dublin/Data-Engineer_R-1234') === 'applied', 'Workday job known without the language part');
  ok(!A.leftOut(m, 'https://acme.wd1.myworkdayjobs.com/en-US/Careers/job/Dublin/Data-Engineer_R-1235'), 'another Workday job stays');
  ok(A.leftOut(m, 'https://foo.com/careers?gh_jid=777') === 'applied', 'Greenhouse job known by its number');
  ok(A.leftOut(m, 'https://jobs.lever.co/zeta/11111111-1111-1111-1111-111111111111') === 'applied', "last run's applied job known");
  ok(!A.leftOut(m, 'https://jobs.lever.co/zeta/22222222-2222-2222-2222-222222222222'), "last run's stuck job stays");
  const FR = "Submit did not go through: We couldn't submit your application Nous sommes désolés, nous n'autorisons qu'un maximum de 2 candidatures tous les 90 jours ! We're sorry, we only allow a maximum of 2 appl";
  ok(A.limitDays(FR) === 90, 'Hopper: 90 days, got ' + A.limitDays(FR));
  const NE = "Submit did not go through: We couldn't submit your application Candidates may not apply more than 2 times in any 60 day span";
  ok(A.limitDays(NE) === 60, 'Neura: 60 days, got ' + A.limitDays(NE));
  ok(A.limitDays('This job has application limits. Candidates may not apply more than 2 times in any 60 day span') === 0, 'a stated limit is not a refusal');
  ok(A.limitDays('Submit did not go through: Please fill in How many days notice do you need, 30 days') === 0, 'other refusals are not limits');
  const u = 'https://jobs.ashbyhq.com/hopper/33333333-3333-3333-3333-333333333333';
  ok((await A.hold(u, 'Hopper', FR)) === 'ashby:hopper', 'company held');
  m = await A.read();
  ok(A.leftOut(m, 'https://jobs.ashbyhq.com/hopper/44444444-4444-4444-4444-444444444444', 'Hopper') === 'limit', 'other Hopper jobs left out');
  ok(!A.leftOut(m, 'https://jobs.ashbyhq.com/ramp/44444444-4444-4444-4444-444444444444', 'Ramp'), 'other companies stay');
  mem.lazyCompanyHold['ashby:hopper'].till = 1; m = await A.read();
  ok(!A.leftOut(m, 'https://jobs.ashbyhq.com/hopper/44444444-4444-4444-4444-444444444444', 'Hopper'), 'over once the time has passed');
  // The search itself, on one invented Greenhouse board.
  mem.lazyAtsSites = Object.fromEntries(['workday', 'lever', 'ashby', 'icims', 'workable', 'rippling', 'other', 'aihawkdb', 'aiapply', 'fulltext'].map((k) => [k, false]));
  const B = S._internal.BASE_BOARDS; for (const k of Object.keys(B)) B[k] = [];
  B.greenhouse = ['foo'];
  const now = new Date().toISOString();
  global.fetch = async (url) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ jobs: [777, 778].map((id) => ({ id, title: 'Data Engineer ' + (id - 776), company_name: 'Foo', location: { name: 'Dublin, Ireland' }, first_published: now, updated_at: now, absolute_url: 'https://job-boards.greenhouse.io/foo/jobs/' + id })) }), text: async () => '' });
  let r = await S.searchJobs({ titles: ['Data Engineer'], locations: ['Ireland'], limit: 50, budgetMs: 8000 });
  ok(r.jobs.length === 1 && /778/.test(JSON.stringify(r.jobs[0])), 'search leaves the applied job out: ' + r.jobs.length);
  ok(r.leftOut && r.leftOut.applied === 1, 'and says so');
  mem.lazyAtsSites.skipapplied = false;
  r = await S.searchJobs({ titles: ['Data Engineer'], locations: ['Ireland'], limit: 50, budgetMs: 8000 });
  ok(r.jobs.length === 2, 'choice off: both shown, got ' + r.jobs.length);
  // Companies hiring where you search are read first.
  const I = S._internal;
  ok([...I.searchedCountries(['Dublin, Ireland'])].join() === 'IE', 'Dublin is Ireland');
  ok(I.searchedCountries(['Europe']).has('IE') && I.searchedCountries(['London, UK']).has('GB'), 'Europe and UK');
  // One run's report: each new outcome has its own line.
  const R = require(ext + '/runReport.js');
  const rep = R.build({ links: [{ url: 'a', status: 'skipped' }, { url: 'b', status: 'skipped' }, { url: 'c', status: 'skipped' }], skippedLinks: [{ url: 'a', reason: 'Already applied: you already applied to this job (Workday says so)' }, { url: 'b', reason: 'Needs you: asks for your date of birth, which is not saved: add it' }, { url: 'c', reason: 'Company limit reached: it refused' }] });
  ok(rep.counts.already === 1 && rep.counts.needs_you === 1 && rep.counts.limit === 1, 'report outcomes ' + JSON.stringify(rep.counts));
  console.log(pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
})();
