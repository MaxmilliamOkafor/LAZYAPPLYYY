// Same search, old caps vs new caps: how many in-window, on-title jobs each finds.
const { chromium } = require('playwright-core'); const fs = require('fs');
const ext = process.argv[2], budget = Number(process.argv[3]), tf = process.argv[4] || 'qdr:w';
const kws = fs.readFileSync('/tmp/kwt/kw.txt', 'utf8').split(',').map(s => s.trim()).filter(Boolean);
(async () => {
  const prof = '/tmp/la_prof_caps_' + Date.now(); fs.rmSync(prof, { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext(prof, { executablePath: process.env.CHROMIUM_PATH, headless: false, args: ['--headless=new', '--disable-extensions-except=' + ext, '--load-extension=' + ext] });
  let sw = ctx.serviceWorkers()[0]; if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
  await new Promise(r => setTimeout(r, 3000));
  const t0 = Date.now();
  const r = await sw.evaluate(q => self.LazyApplySearchBoost.searchJobs(q), { titles: kws, locations: [], limit: 20000, timeFilter: tf, budgetMs: budget }).catch(e => ({ err: e.message }));
  const jobs = (r && r.jobs) || [];
  const by = {}; for (const j of jobs) { const p = j.platform || j.ats || (String(j.url || j.job_url || '').match(/\/\/([^/]+)/) || [])[1] || '?'; by[p] = (by[p] || 0) + 1; }
  console.log(JSON.stringify({ ext, budget, tf, jobs: jobs.length, secs: Math.round((Date.now() - t0) / 1000), err: r && r.err, notice: r && (r.notice || r.message), by }));
  fs.writeFileSync('/tmp/capscmp_' + (ext.includes('old') ? 'old' : 'new') + '.json', JSON.stringify(jobs.map(j => [j.job_title || j.title, j.company_name || j.company, j.url || j.job_url || j.link])));
  await ctx.close(); fs.rmSync(prof, { recursive: true, force: true });
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
