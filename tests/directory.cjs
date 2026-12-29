// 29 Dec 2026, Max: "maximise its reach, not limiting itself to only certain specific job company names".
// node directory.cjs <extension dir>
const dir = process.argv[2], fs = require('fs'), path = require('path');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const DAY = 864e5, now = Date.now(), today = Math.floor(now / DAY);
global.LAZYAPPLY_DIRECTORY = { day: today, boards: { ashby: 'seedco:GB:1:Seed Company|kobalt labs:US:2', bamboohr: 'usonly:US:1|irish:IE:1|anywhere:USEU:1', lever: 'BlackCloak:US:1', greenhouse: 'old:GB:60' } };
// A small copy of the browser's database, kept over a "restart".
const store = new Map();
const mkIdb = () => ({ open: () => { const r = {}; setTimeout(() => { r.result = { objectStoreNames: { contains: () => true }, createObjectStore() {}, transaction: () => { const tx = { objectStore: () => ({ get: (k) => { const q = {}; setTimeout(() => { q.result = store.get(k); q.onsuccess && q.onsuccess(); }); return q; }, put: (v, k) => { store.set(k, JSON.parse(JSON.stringify(v))); setTimeout(() => tx.oncomplete && tx.oncomplete()); } }) }; return tx; } }; r.onsuccess && r.onsuccess({ target: r }); }); return r; } });
global.indexedDB = mkIdb();
const asked = [];
global.fetch = async (u) => {
  u = String(u); asked.push(u);
  if (/manifest\.json/.test(u)) return new Response(JSON.stringify({ base_url: 'https://huggingface.co/x', build: 'b1', built_at: new Date(now).toISOString(), chunks: [{ name: 'jobs_0.parquet', rows: 9, newest: new Date(now).toISOString().slice(0, 19), oldest: new Date(now - DAY).toISOString().slice(0, 19) }] }));
  if (/job-board\/brand%20new|job-board\/brand new/.test(u)) return new Response(JSON.stringify({ jobs: [{ id: 'n2', title: 'Data Engineer', location: 'London, UK', publishedAt: new Date(now - 36e5).toISOString(), jobUrl: 'https://jobs.ashbyhq.com/brand%20new/11111111-2222-3333-4444-555555555556', isListed: true }] }));
  return new Response('', { status: 404 });
};
const P = new Date(now - 36e5);
const rows = [
  { url: 'https://jobs.ashbyhq.com/brand%20new/11111111-2222-3333-4444-555555555555', title: 'Data Engineer', company: 'Brand New', location: 'London', country: 'GB', posted_at: P },
  { url: 'https://jobs.lever.co/NewLever/11111111-2222-3333-4444-555555555557', title: 'Nurse', company: 'New Lever', location: 'Dublin, Ireland', country: '', posted_at: P },
  { url: 'https://acme.wd3.myworkdayjobs.com/Jobs/job/London/Cook_R1', title: 'Cook', company: 'Acme', location: 'London', country: 'GB', posted_at: P },
  { url: 'https://www.careers-page.com/alcor-8/job/93VV778Y', title: 'Data Engineer', company: 'Alcor', location: 'London', country: 'GB', posted_at: P },
  { url: 'https://x.softgarden.io/job/69605363', title: 'Data Engineer', company: 'X', location: 'Belfast', country: 'GB', posted_at: P },
  { url: 'https://join.com/companies/iet/jobs/17064978-data-engineer', title: 'Data Engineer', company: 'Iet', location: 'Leeds', country: 'GB', posted_at: P },
  { url: 'https://blue.hire.trakstar.com/jobs/fk0zaay/', title: 'Data Engineer', company: 'Blue', location: 'York', country: 'GB', posted_at: P },
  { url: 'https://career2.successfactors.eu/sfcareer/jobreqcareer?jobId=1&company=a', title: 'Data Engineer', company: 'NeedsAccount', location: 'London', country: 'GB', posted_at: P },
];
global.LazyParquet = { asyncBufferFromUrl: async () => ({}), parquetReadObjects: async () => rows };
(async () => {
  let B = require(dir + '/searchBoost.js'), I = B._internal;
  for (const k of Object.keys(I.BASE_BOARDS)) I.BASE_BOARDS[k].length = 0;
  I.BASE_BOARDS.ashby.push('SeedCo');
  // Links name their company as the site needs it
  const b = (u) => { const x = B.boardFromUrl(u); return x && x.kind + ':' + x.token; };
  ok(b('https://jobs.lever.co/BlackCloak/1') === 'lever:BlackCloak', 'Lever keeps its capitals');
  ok(b('https://jobs.ashbyhq.com/Kobalt%20Labs/x') === 'ashby:kobalt labs' && b('https://jobs.ashbyhq.com/abaka.ai/x') === 'ashby:abaka.ai', 'Ashby names with a space or a dot');
  ok(b('https://jobs.lever.co/%E0%A4%A/1') === null, 'a broken link is no company');
  await I.loadDirectory();
  ok(I.boardsOf('ashby', {}).join() === 'SeedCo,kobalt labs', 'the same company is asked once: ' + I.boardsOf('ashby', {}));
  ok(I.boardsOf('lever', { lever: ['blackcloak'] }).join() === 'BlackCloak', 'a name learned in small letters by an older version gives way to the right one');
  ok(!I.boardsOf('greenhouse', {}).length, 'a company silent for 45 days is not asked');
  const gb = new Set(['GB', 'IE']);
  ok(I.nearRank('bamboohr', 'irish', gb) === 0 && I.nearRank('bamboohr', 'usonly', gb) === 2 && I.nearRank('bamboohr', 'anywhere', gb) === 0, 'companies hiring there come first, "Europe / anywhere" included');
  // A search: any company the database names, listed or not
  const all = []; let r;
  for (let i = 0; i < 30; i++) { r = await B.searchJobs({ titles: ['Data Engineer'], locations: ['United Kingdom', 'ireland'], timeFilter: 'qdr:w', limit: 500, stream: 's', waitMs: 1500, atsOff: ['fulltext', 'aiapply', 'workable', 'icims'] }); all.push(...r.jobs); if (!r.partial) break; }
  const has = (re) => all.some((j) => re.test(j.apply_url));
  ok(has(/careers-page/) && has(/softgarden/) && has(/join\.com/) && has(/trakstar/), 'jobs of Manatal, softgarden, JOIN and Trakstar: ' + all.map((j) => j.apply_url));
  ok(!has(/successfactors/), 'a site that needs an account is left out');
  ok(has(/555555555556/), 'a company met for the first time has its own list read in the same search');
  ok(!asked.some((u) => /usonly/.test(u)) && asked.some((u) => /irish/.test(u)) && asked.some((u) => /anywhere/.test(u)), 'a small site\'s company hiring only elsewhere is left for the background');
  ok(r.sites.moresites && r.sites.moresites.found === 1 && r.sites.manatal.found === 1, 'counted under their tick box');
  ok(r.companiesAdded === 3 && I.boardsOf('lever', {}).includes('NewLever') && I.boardsOf('workday', {}).includes('acme/Jobs/wd3'), 'every company named is kept, whatever its job: ' + r.companiesAdded);
  ok(I.nearRank('lever', 'NewLever', gb) === 0 && !I.isQuiet('lever', 'NewLever'), 'with where it hires and that it just posted');
  // Off switches
  let n = 0; await I.searchDb(7 * DAY, Date.now() + 5000, new Set(['moresites', 'manatal']), (j) => { if (/trakstar|careers-page/.test(j.url)) n++; return false; });
  ok(n === 0, 'an unticked site stays out');
  // After a browser restart
  delete require.cache[require.resolve(path.resolve(dir, 'searchBoost.js'))];
  B = require(path.resolve(dir, 'searchBoost.js')); I = B._internal; await I.loadDirectory();
  ok(I.boardsOf('lever', {}).includes('NewLever') && I.boardsOf('ashby', {}).includes('brand new'), 'kept after a restart');
  // The shipped directory, the tick boxes and the page's own filter
  const D = require(path.resolve(dir, 'searchBoostDirectory.js'));
  const tot = Object.values(D.boards).reduce((s, x) => s + x.split('|').length, 0);
  ok(tot > 26000 && Object.values(D.boards).every((x) => x.split('|').every((y) => /^[^:|]+(:([A-Z]{2})*(:\d*(:[^:|]*)?)?)?$/.test(y))), 'the shipped directory reads well: ' + tot);
  ok(/osv-cci\/CCICareers\/wd1/.test(D.boards.workday) && /menarini\//.test(D.boards.workday) && /kobalt labs/.test(D.boards.ashby), 'the companies Max named are in it');
  ok(/searchBoostDirectory\.js/.test(fs.readFileSync(dir + '/background.js', 'utf8')), 'the extension loads it');
  const page = fs.readFileSync(dir + '/searchBoostPage.js', 'utf8'), re = eval(/const AUTOFILL_HOST_RE = (.*?);\n/.exec(page)[1]);
  const lost = all.map((j) => new URL(j.apply_url).hostname).filter((h) => !re.test(h)); ok(!lost.length, 'none dropped by the dashboard: ' + lost);
  const br = fs.readFileSync(dir + '/searchBoostBridge.js', 'utf8'); for (const k of ['manatal', 'softgarden', 'join', 'zohorecruit', 'moresites']) ok(br.includes('["' + k + '",'), k + ' has a tick box');
  // Each site has a form filler that runs there
  const multi = fs.readFileSync(dir + '/atsMulti.js', 'utf8'); for (const [k] of I.MORE_SITES) ok(multi.includes('{ id: "' + k + '"'), k + ' can be filled');
  console.log('directory: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
