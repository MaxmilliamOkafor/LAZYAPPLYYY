// 29 Dec 2026, Max: "I am not seeing all the ATS like iCIMS, Workable etc". Every supported job site is
// read, its jobs are matched and none is thrown away by the dashboard's own list of sites.
// node allsites.cjs <extension dir>
const dir = process.argv[2], fs = require('fs');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const now = Date.now(), iso = (h) => new Date(now - h * 3600000).toISOString(), day = (h) => iso(h).slice(0, 10);
const J = (o, s = 200, h = {}) => new Response(typeof o === 'string' ? o : JSON.stringify(o), { status: s, headers: h });
let wk = 0, wkTimes = [], wkOk = 0, ic = 0;
const seen = {};
global.fetch = async (u) => {
  u = String(u); const h = new URL(u).hostname; seen[h] = (seen[h] || 0) + 1;
  if (h === 'jobs.workable.com') { wk++; wkTimes.push(Date.now()); if (wk === 2) return J('', 429, { 'retry-after': '0' }); wkOk++; return J({ jobs: [{ id: 'w' + wk, state: 'published', title: 'Data Engineer', url: 'https://jobs.workable.com/view/w' + wk, created: iso(2), company: { title: 'Wk ' + wk }, locations: ['Dublin, Ireland'] }] }); }
  if (/icims\.com$/.test(h)) { ic++; throw new TypeError('Failed to fetch'); }
  if (h === 'api.smartrecruiters.com') return /AccorHotel\//.test(u) ? J({ totalFound: 1, content: [{ id: '1', name: 'Data Engineer', releasedDate: iso(3), company: { name: 'Accor' }, location: { city: 'London', country: 'gb' } }] }) : J({ content: [] });
  if (/teamtailor\.com$/.test(h)) return J(/^aqemia/.test(h) ? '<rss><channel><title>Aqemia</title><item><title>Data Engineer</title><link>https://aqemia.teamtailor.com/jobs/77-data</link><pubDate>' + new Date(now - 3600000).toUTCString() + '</pubDate><tt:location><tt:city>Dublin</tt:city><tt:country>Ireland</tt:country></tt:location></item></channel></rss>' : '<rss><channel></channel></rss>');
  if (/recruitee\.com$/.test(h)) return J({ offers: /^hostaway/.test(h) ? [{ id: 5, title: 'Data Engineer', careers_url: 'https://hostaway.recruitee.com/o/de', published_at: iso(4), location: 'Dublin, Ireland' }] : [] });
  if (/personio\.(de|com)$/.test(h)) return /search\.json/.test(u) ? J(/^actief-personalmanagement\./.test(h) ? [{ id: 9, name: 'Data Engineer', office: 'Dublin', subcompany: 'Actief' }, { id: 10, name: 'Data Engineer II', office: 'Dublin' }, { id: 11, name: 'Koch', office: 'Dublin' }] : []) : J('<script>x="{\\"published_at\\":\\"' + iso(/job\/9$/.test(u) ? 5 : 900) + '\\"}"</script>');
  if (/pinpointhq\.com$/.test(h)) return /postings\.json/.test(u) ? J({ data: /^abdynamics\./.test(h) ? [{ id: '3', title: 'Data Engineer', url: 'https://abdynamics.pinpointhq.com/en/postings/3', location: { city: 'London', name: 'HQ' } }] : [] }) : J('{"datePosted":"' + iso(6) + '"}');
  if (/breezy\.hr$/.test(h)) return J(/^gecko\./.test(h) ? [{ id: 'b', name: 'Data Engineer', url: 'https://gecko.breezy.hr/p/b', published_date: iso(2), location: { city: 'Dublin', country: { id: 'IE' } } }, { id: 'p', name: 'Data Engineer', url: 'https://gecko.breezy.hr/p/p', published_date: iso(2), location: { city: 'Lahore', is_remote: true, country: { id: 'PK' } } }] : []);
  if (/oraclecloud\.com$/.test(h)) return J({ items: [{ requisitionList: /^dnn\./.test(h) && /CX_1,/.test(u) ? [{ Id: '8', Title: 'Data Engineer', PostedDate: day(1), PrimaryLocation: 'Swindon, United Kingdom' }, { Id: '7', Title: 'Data Engineer', PostedDate: day(24 * 9), PrimaryLocation: 'Dublin, Ireland' }] : [] }] });
  if (h === 'apply.workable.com') return J({ name: 'Runware', jobs: /accounts\/runware$/.test(u) ? [{ shortcode: 'AA', title: 'Data Engineer', url: 'https://apply.workable.com/j/AA', published_on: day(1), city: 'Dublin', country: 'Ireland' }] : [] });
  return J('', 404);
};
(async () => {
  // Quick clock for the pauses the sites ask for.
  const st = global.setTimeout; global.setTimeout = (f, ms, ...a) => st(f, ms > 900 ? Math.min(ms / 200, 400) : ms, ...a);
  const B = require(dir + '/searchBoost.js'), I = B._internal;
  for (const k of ['smartrecruiters', 'teamtailor', 'recruitee', 'personio', 'pinpoint', 'breezy', 'bamboohr', 'oracle', 'comeet', 'workableco']) ok((I.BASE_BOARDS[k] || []).length > 100 && I.LOADERS[k], k + ' has a real company list: ' + (I.BASE_BOARDS[k] || []).length);
  // The first companies are enough here.
  const first = { smartrecruiters: ['AccorHotel'], teamtailor: ['aqemia'], recruitee: ['hostaway'], personio: ['actief-personalmanagement.com'], pinpoint: ['abdynamics'], breezy: ['gecko'], oracle: ['dnn.fa.em2.oraclecloud.com/CX_1'], workableco: ['runware'], comeet: [], bamboohr: [], greenhouse: [], lever: [], ashby: [], workday: [], rippling: [] };
  for (const k of Object.keys(first)) if (I.BASE_BOARDS[k]) { ok(!first[k].length || I.BASE_BOARDS[k].includes(first[k][0]), k + ' list holds ' + first[k][0]); I.BASE_BOARDS[k].length = 0; I.BASE_BOARDS[k].push(...first[k]); }
  const got = []; let r;
  for (let i = 0; i < 60; i++) { r = await B.searchJobs({ titles: ['Data Engineer'], locations: ['ireland', 'United Kingdom', 'Remote'], timeFilter: 'qdr:d', limit: 500, stream: 's', waitMs: 2000, atsOff: ['fulltext', 'aihawkdb', 'aiapply'] }); got.push(...r.jobs); if (!r.partial) break; }
  const url = (j) => j.apply_url || j.link, has = (re) => got.some((j) => re.test(url(j)));
  ok(has(/smartrecruiters/), 'SmartRecruiters'); ok(has(/teamtailor/), 'Teamtailor'); ok(has(/recruitee/), 'Recruitee');
  ok(has(/personio.*job\/9$/) && !has(/job\/10$/), 'Personio, dated from its page: ' + got.map(url).filter((u) => /personio/.test(u)));
  ok(has(/pinpointhq/), 'Pinpoint'); ok(has(/breezy\.hr\/p\/b$/), 'Breezy'); ok(!has(/breezy\.hr\/p\/p$/), 'remote in Pakistan is left out of an Ireland and UK search');
  ok(has(/oraclecloud.*job\/8$/) && !has(/job\/7$/), 'Oracle, only the last day'); ok(has(/apply\.workable\.com\/j\/AA/), "a company's Workable list");
  ok(has(/jobs\.workable\.com/), 'Workable'); ok(wkOk >= 2 && wk <= 8, 'Workable is asked per place, not per keyword, and asked again after a refusal: ' + wk + ' requests, ' + wkOk + ' answered');
  ok(wkTimes.every((t, i) => !i || t - wkTimes[i - 1] >= 10), 'one Workable request at a time');
  ok(r.sites && r.sites.icims && r.sites.icims.state === 'offline' && ic <= 3, 'iCIMS offline is found out with ' + ic + ' tries and said');
  ok(r.sites.smartrecruiters.found === 1, 'each site is counted');
  // The dashboard's own filter
  const page = fs.readFileSync(dir + '/searchBoostPage.js', 'utf8');
  const re = eval(/const AUTOFILL_HOST_RE = (.*?);\n/.exec(page)[1]);
  const lost = [...new Set(got.map((j) => new URL(url(j)).hostname))].filter((h) => !re.test(h));
  ok(!lost.length, 'no site is dropped by the dashboard filter: ' + lost);
  const br = fs.readFileSync(dir + '/searchBoostBridge.js', 'utf8');
  for (const k of ['workable', 'icims', 'smartrecruiters', 'teamtailor', 'recruitee', 'personio', 'pinpoint', 'bamboohr', 'breezy', 'oracle', 'comeet']) ok(br.includes('["' + k + '",'), k + ' has its own tick box');
  const perms = JSON.parse(fs.readFileSync(dir + '/manifest.json')).host_permissions.join(' ');
  for (const h of ['personio.de', 'personio.com', 'pinpointhq.com', 'breezy.hr', 'oraclecloud.com', 'smartrecruiters.com', 'teamtailor.com', 'recruitee.com', 'bamboohr.com', 'workable.com', 'icims.com']) ok(perms.includes(h), 'allowed to read ' + h);
  // Links of these sites teach the search their company
  const b = (u) => { const x = B.boardFromUrl(u); return x && x.kind + ':' + x.token; };
  ok(b('https://acme.jobs.personio.de/job/1') === 'personio:acme.de' && b('https://acme.breezy.hr/p/1') === 'breezy:acme' && b('https://x.fa.em2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/2') === 'oracle:x.fa.em2.oraclecloud.com/CX_1', 'companies are learned from links');
  console.log('allsites: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
