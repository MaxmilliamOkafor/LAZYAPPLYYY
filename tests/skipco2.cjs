// Job tabs skip companies on the skip list (MongoDB applied 3x on 7 Dec).
const ext = process.argv[2];
global.self = globalThis;
require(ext + '/restrictSkip.js');
const R = globalThis.__lazyRestrict;
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const L = R.SKIP_DEFAULT;
ok(R.skippedCompany(L, 'https://job-boards.greenhouse.io/mongodb/jobs/7212', 'Job Application for Senior Engineer at MongoDB', '') === 'MongoDB', 'greenhouse mongodb');
ok(R.skippedCompany(L, 'https://www.mongodb.com/careers/job?gh_jid=1', 'Careers | MongoDB', '') === 'MongoDB', 'own site');
ok(R.skippedCompany(L, 'https://jobs.lever.co/spotify/abc', 'Spotify - Data Engineer', '') === 'Spotify', 'lever spotify');
ok(R.skippedCompany(L, 'https://apply.workable.com/cartrawler/j/ABC/', 'Data Engineer - CarTrawler', '') === 'CarTrawler', 'workable cartrawler');
ok(R.skippedCompany(L, 'https://twilio.wd5.myworkdayjobs.com/en-US/Twilio/job/x', 'Engineer', '') === 'Twilio', 'workday twilio');
ok(R.skippedCompany(L, 'https://job-boards.greenhouse.io/stripe/jobs/1', 'Job Application for Engineer at Stripe', '') === '', 'stripe kept');
ok(R.skippedCompany(L, 'https://job-boards.greenhouse.io/metaview/jobs/1', 'Job Application for Engineer at Metaview', '') === '', 'metaview kept');
ok(R.skippedCompany(L, 'https://jobs.ashbyhq.com/planetscale/1', 'PlanetScale - Engineer', '') === '', 'PlanetScale not Planet Labs');
ok(R.skippedCompany(['Acme Corp'], 'https://boards.greenhouse.io/acme/jobs/1', 'Job at Acme', '') === 'Acme Corp', 'search list');
ok(R.skippedCompany([], 'https://job-boards.greenhouse.io/mongodb/jobs/1', '', '') === '', 'empty list');
ok(R.restriction('Must be a US citizen.') !== '', 'restriction still works');
console.log(pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
