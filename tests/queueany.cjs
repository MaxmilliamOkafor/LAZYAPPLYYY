// The dashboard's Job Queue takes links from every job site LazyApply applies
// on (Workday, iCIMS, Workable, Wellfound, VivaHR), not only the four
// LazyApply's server queues. Max, 14 Dec 2026: the Fiserv Workday link was
// refused. Usage: node queueany.cjs <extension dir>
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
const axiosSrc = fs.readFileSync(path.join(__dirname, 'fixtures', 'axios.min.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

const WD = 'https://fiserv.wd5.myworkdayjobs.com/EXT/job/Dublin-Ireland/Engineering-Lead--Data-Platform_R-10408258';
const GH = 'https://job-boards.greenhouse.io/wrike/jobs/7556999';
const page1 = `<!doctype html><html><body><div id="root"><p id="hint">Add job URLs from Greenhouse, Lever, Ashby, and Rippling to build your queue, then apply by selecting "Queued Jobs" in the search filters.</p><p id="hint2">Paste a job URL from Greenhouse, Lever, Ashby, or Rippling</p></div><script>${axiosSrc}</script></body></html>`;

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  const server = { posts: [], puts: [], deletes: [], jobs: [{ _id: 's1', jobUrl: 'https://jobs.lever.co/x/11111111-1111-1111-1111-111111111111', jobTitle: 'Lever job', companyName: 'X', platform: 'lever', canonicalJobId: 'lever-1', status: 'pending', createdAt: new Date().toISOString() }] };
  await page.route('https://app.lazyapply.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: page1 }));
  await page.route('https://backend.lazyapply.com/**', async (r) => {
    const req = r.request();
    const u = new URL(req.url());
    const j = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (u.pathname.endsWith('/queued-jobs/count')) return j({ count: u.searchParams.get('status') === 'pending' ? server.jobs.length : 2 });
    if (u.pathname.endsWith('/queued-jobs/bulk-update')) { server.puts.push(req.postData()); return j({ success: true }); }
    if (req.method() === 'POST') {
      const b = JSON.parse(req.postData());
      server.posts.push(b.jobUrl);
      if (!/greenhouse|lever|ashby|rippling/.test(b.jobUrl)) return j({ success: false, message: 'Only Greenhouse, Lever, Ashby and Rippling job URLs are supported' }, 400);
      return j({ success: true }, 201);
    }
    if (req.method() === 'DELETE') { server.deletes.push(u.pathname); return j({ success: true }); }
    if (u.pathname.endsWith('/queued-jobs')) {
      const p = u.searchParams.get('page');
      return j({ jobs: p === '1' ? server.jobs : [], pagination: { hasNext: false, page: Number(p), total: server.jobs.length } });
    }
    return j({}, 404);
  });
  await page.addInitScript({ content: fs.readFileSync(path.join(dir, 'dashTargets.js'), 'utf8') });
  await page.addInitScript({ content: fs.readFileSync(path.join(dir, 'queueAnyAts.js'), 'utf8') });
  await page.addInitScript({ content: fs.readFileSync(path.join(dir, 'searchBoostPage.js'), 'utf8') });
  await page.goto('https://app.lazyapply.com/dashboard');
  await page.waitForTimeout(400);

  const call = (cfg) => page.evaluate(async (c) => {
    try { const r = await axios({ ...c, headers: { Authorization: 'Bearer t' } }); return { s: r.status, d: r.data }; }
    catch (e) { return { s: e.response && e.response.status, d: e.response && e.response.data, err: String(e) }; }
  }, cfg);
  const B = 'https://backend.lazyapply.com/lazyapplyV2/queued-jobs';

  // 1. A Workday link is queued, without being sent to LazyApply's server.
  let r = await call({ method: 'post', url: B, data: { jobUrl: WD, jobTitle: '' } });
  ok(r.s === 201 && r.d && r.d.success, 'Workday link accepted: ' + JSON.stringify(r));
  ok(!server.posts.includes(WD), 'Workday link not sent to the server');
  // 2. The same job again is refused as a duplicate (also with /apply on it).
  r = await call({ method: 'post', url: B, data: { jobUrl: WD + '/apply/applyManually', jobTitle: '' } });
  ok(r.s === 409 && /already in your queue/.test(r.d && r.d.message), 'duplicate refused: ' + JSON.stringify(r));
  // 3. Greenhouse still goes to the server.
  r = await call({ method: 'post', url: B, data: { jobUrl: GH, jobTitle: '' } });
  ok(r.s === 201 && server.posts.includes(GH), 'Greenhouse sent to the server');
  // 4. A site the extension cannot apply on still gets the server's refusal.
  r = await call({ method: 'post', url: B, data: { jobUrl: 'https://example.com/jobs/1', jobTitle: '' } });
  ok(r.s === 400 && server.posts.includes('https://example.com/jobs/1'), 'other sites still refused by the server');
  // 5. iCIMS and Workable links are queued too.
  r = await call({ method: 'post', url: B, data: { jobUrl: 'https://careers-acme.icims.com/jobs/12345/data-engineer/job', jobTitle: 'Data Engineer' } });
  ok(r.s === 201, 'iCIMS accepted');
  r = await call({ method: 'post', url: B, data: { jobUrl: 'https://apply.workable.com/fenergo/j/AD5CAE25B0/', jobTitle: '' } });
  ok(r.s === 201, 'Workable accepted');
  // 6. The list shows them first, with the server's jobs after them.
  r = await call({ method: 'get', url: B, params: { status: 'pending', page: 1, limit: 20 } });
  const jobs = (r.d && r.d.jobs) || [];
  const wd = jobs.find((j) => j.jobUrl === WD);
  ok(jobs.length === 4 && jobs[jobs.length - 1]._id === 's1', 'list = 3 queued here + 1 from the server: ' + jobs.map((j) => j.platform).join(','));
  ok(wd && wd.platform === 'workday' && wd.companyName === 'Fiserv' && wd.jobTitle === 'Engineering Lead Data Platform', 'Workday entry named from the link: ' + JSON.stringify(wd));
  ok(wd && wd.canonicalJobId.split('-').pop() !== '' && !('key' in wd) && !('local' in wd), 'entry looks like a server entry');
  ok((jobs.find((j) => /icims/.test(j.jobUrl)) || {}).jobTitle === 'Data Engineer', 'typed job title kept');
  r = await call({ method: 'get', url: B, params: { status: 'pending', page: 2, limit: 20 } });
  ok(r.d.jobs.length === 0, 'page 2 not padded');
  // 7. Pending count includes them.
  r = await call({ method: 'get', url: B + '/count?status=pending' });
  ok(r.d.count === 4, 'pending count 1 + 3: ' + JSON.stringify(r.d));
  // 8. After a run, LazyApply marks the Workday job applied: it leaves pending.
  r = await call({ method: 'put', url: B + '/bulk-update', data: { updates: [{ jobUrl: WD, status: 'applied' }] } });
  ok(server.puts.length === 1, 'bulk update still reaches the server');
  r = await call({ method: 'get', url: B + '/count?status=pending' });
  ok(r.d.count === 3, 'pending count after the run: ' + JSON.stringify(r.d));
  r = await call({ method: 'get', url: B + '/count?status=applied' });
  ok(r.d.count === 3, 'applied count 2 + 1: ' + JSON.stringify(r.d));
  // 9. Removing a job queued here.
  r = await call({ method: 'get', url: B, params: { status: 'pending', page: 1, limit: 20 } });
  const ic = r.d.jobs.find((j) => /icims/.test(j.jobUrl));
  r = await call({ method: 'delete', url: B + '/' + ic._id });
  ok(r.s === 200 && server.deletes.length === 0, 'removed here, server not asked');
  r = await call({ method: 'get', url: B, params: { status: 'pending', page: 1, limit: 20 } });
  ok(r.d.jobs.length === 2, 'list after removal: ' + r.d.jobs.length);
  // 10. Survives a reload.
  await page.reload();
  await page.waitForTimeout(400);
  r = await call({ method: 'get', url: B + '/count?status=pending' });
  ok(r.d.count === 2, 'queue kept after reload: ' + JSON.stringify(r.d));
  // 11. fetch() requests are handled the same way.
  const f = await page.evaluate(async (u) => { const x = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobUrl: 'https://jobs.vivahr.com/123/data-analyst', jobTitle: '' }) }); return x.status; }, B);
  ok(f === 201, 'fetch POST queued: ' + f);
  // 12. The page names every site its box takes.
  const hint = await page.evaluate(() => [document.getElementById('hint').textContent, document.getElementById('hint2').textContent]);
  ok(/Workday/.test(hint[0]) && /Workday/.test(hint[1]) && /iCIMS/.test(hint[0]), 'wording: ' + hint.join(' | '));

  await browser.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('ERROR', e); process.exit(1); });
