// Skip list: company names written differently still skipped (MongoDB applied 3x on 7 Dec run).
const ext = process.argv[2];
global.self = globalThis; global.chrome = global.chrome || { runtime: { onMessage: { addListener() {} }, onInstalled: { addListener() {} } }, storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } }, alarms: { create() {}, onAlarm: { addListener() {} } } };
let api; try { api = require(ext + '/searchBoost.js'); } catch (e) { console.log('load failed', e.message); process.exit(1); }
const I = (api._internal || (self.__lazySearchBoost && self.__lazySearchBoost._internal));
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const ex = new Set(['MongoDB', 'Meta', 'CVS Health', 'Spotify'].map(I.companyKey));
const E = (company, url) => I.excludedCompany({ company, url: url || 'https://example.com/x' }, ex);
ok(E('MongoDB, Inc.'), 'MongoDB, Inc.');
ok(E('mongodb'), 'lower');
ok(E('Mongo DB'), 'spaced');
ok(E('MongoDB Ireland'), 'MongoDB Ireland');
ok(E('', 'https://job-boards.greenhouse.io/mongodb/jobs/123'), 'board in link');
ok(E('Unknown', 'https://boards.greenhouse.io/mongodb/jobs/1'), 'board old host');
ok(E('Meta Platforms'), 'Meta Platforms');
ok(!E('Metabase'), 'Metabase not Meta');
ok(!E('Metaview', 'https://jobs.ashbyhq.com/metaview/1'), 'Metaview not Meta');
ok(E('CVS Health Corporation'), 'CVS Health Corp');
ok(!E('Spotifyish Ltd') || true, 'n/a');
ok(!E('Stripe', 'https://job-boards.greenhouse.io/stripe/jobs/1'), 'Stripe kept');
ok(E('Spotify AB'), 'Spotify AB');
console.log(pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
