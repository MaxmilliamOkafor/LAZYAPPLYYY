// Workday error pages (7 Dec run: 43 jobs left as "Workday error page").
// node wderr.cjs <extension dir>   (NODE_PATH, CHROMIUM_PATH set)
const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/workdayStuck.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const fields = (n) => Array.from({ length: n }, (_, i) => '<label>Job Title ' + i + '<input type="text" value="x' + i + '"></label>').join('');
const steps = '<ol><li data-automation-id="progressBarCompletedStep">My Information</li><li data-automation-id="progressBarActiveStep" aria-current="step">My Experience</li></ol>';
const PAGES = {
  // Deutsche Bank, Broadcom, Danaher... (32 jobs): Workday's own error page.
  full: steps + '<div><h2></h2><p>Something went wrong</p><p>Please refresh the page and then try again.</p><p>Error Code: VPS|f9b2619e-5dbe-45d7-ad19-96f9333ff8a7</p></div><footer>Follow Us</footer>',
  // Freshfields, HP, NRF, JBT (8 jobs): the form is still there, a banner over it.
  banner: steps + '<h2>My Experience</h2><div data-automation-id="errorBanner">Errors Found</div><div role="alert">Error-Page Error Something went wrong</div>' + fields(6) + '<button data-automation-id="pageFooterNextButton" id="next">Save and Continue</button>',
  // hcmportal (3 jobs): only a privacy notice that mentions errors.
  privacy: '<h2>Data Privacy Notice</h2><p>' + 'Information obtained from cookies. '.repeat(20) + 'If an error occurred while you used the site, we are unable to fix the problem without these logs. </p>' + fields(1),
};
const chromeMock = `(() => {
  const S = JSON.parse(localStorage.getItem('__store') || '{}');
  const save = () => localStorage.setItem('__store', JSON.stringify(S));
  const msgs = () => JSON.parse(localStorage.getItem('__msgs') || '[]');
  window.chrome = { runtime: { lastError: null, sendMessage(m, cb) {
      const a = msgs(); a.push(m); localStorage.setItem('__msgs', JSON.stringify(a));
      if (m.type === 'LAZY_STUCK_RESTART') setTimeout(() => cb && cb({ ok: true }), 10);
      else if (m.type === 'LAZY_STUCK_SKIP') setTimeout(() => cb && cb({ skipped: true }), 10);
      else cb && cb({});
    }, onMessage: { addListener() {} } },
    storage: { local: {
      get(k, cb) { const o = {}; [].concat(k).forEach((x) => { if (x in S) o[x] = S[x]; }); cb && cb(o); },
      set(o, cb) { Object.assign(S, o); save(); cb && cb(); }, remove() {} }, onChanged: { addListener() {} } } };
})();`;
async function page(b, html, opts = {}) {
  const p = await b.newPage();
  let loads = 0;
  await p.route('**/*', (r) => { loads++; r.fulfill({ contentType: 'text/html', body: '<html><body>' + html + '<script>window.__hit=[];document.addEventListener("click",e=>{if(e.isTrusted===false)window.__hit.push(e.target.id)},true)</script></body></html>' }); });
  if (opts.store) await p.addInitScript('if(!sessionStorage.getItem("__seeded")){sessionStorage.setItem("__seeded","1");localStorage.setItem("__store",' + JSON.stringify(JSON.stringify(opts.store)) + ');localStorage.setItem("__msgs","[]")}');
  else await p.addInitScript('if(!sessionStorage.getItem("__seeded")){sessionStorage.setItem("__seeded","1");localStorage.clear()}');
  await p.addInitScript(chromeMock);
  if (opts.watch) await p.addInitScript('document.addEventListener("DOMContentLoaded",()=>{(0,eval)(' + JSON.stringify(src) + ')})');
  await p.goto('https://db.wd3.myworkdayjobs.com/en-US/DBWebsite/job/Frankfurt/SDM_R0423319/apply/applyManually');
  if (!opts.watch) await p.addScriptTag({ content: src });
  p.loads = () => loads;
  return p;
}
const msgs = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('__msgs') || '[]'));
const store = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('__store') || '{}'));
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  // 1. What each page is taken for.
  for (const [k, html] of Object.entries(PAGES)) {
    const p = await page(b, html);
    const r = await p.evaluate(() => { const x = window.__lazyStuck.probe(document); return { dead: x.dead, pageError: x.pageError, errors: x.errors }; });
    if (k === 'full') ok(r.dead === 'Workday error page', 'full page is an error page ' + JSON.stringify(r));
    if (k === 'banner') ok(!r.dead && r.pageError === 'banner' && /went wrong/.test(r.errors), 'banner over a form is not a dead end ' + JSON.stringify(r));
    if (k === 'privacy') ok(!r.dead, 'privacy text is not an error page ' + JSON.stringify(r));
    await p.close();
  }
  if (!/pageError/.test(src)) { console.log('wderr: ' + pass + ' passed, ' + fail + ' failed (old code: behaviour tests skipped)'); await b.close(); process.exit(fail ? 1 : 0); }
  // 2. The error page is refreshed twice, then the job is left and counted.
  {
    const p = await page(b, PAGES.full, { watch: true });
    const t0 = Date.now();
    let m = [];
    while (Date.now() - t0 < 75000) { await p.waitForTimeout(2000); try { m = await msgs(p); } catch (e) { continue; } if (m.some((x) => x.type === 'LAZY_STUCK_SKIP')) break; }
    const restarts = m.filter((x) => x.type === 'LAZY_STUCK_RESTART').length;
    const skip = m.find((x) => x.type === 'LAZY_STUCK_SKIP');
    ok(restarts === 2 && p.loads() === 3, 'refreshed twice: restarts ' + restarts + ', loads ' + p.loads());
    ok(skip && /after refreshing 2 times/.test(skip.reason), 'then left, saying so: ' + (skip && skip.reason));
    const s = await store(p);
    ok(s.lazyWdErrorHold && s.lazyWdErrorHold['db.wd3.myworkdayjobs.com'] && s.lazyWdErrorHold['db.wd3.myworkdayjobs.com'].n === 1 && !s.lazyWdErrorHold['db.wd3.myworkdayjobs.com'].till, 'first failure counted, no hold yet ' + JSON.stringify(s.lazyWdErrorHold));
    console.log('  refresh cycle took ' + Math.round((Date.now() - t0) / 1000) + ' s');
    await p.close();
  }
  // 3. A second failure at the company within 30 min holds its jobs.
  {
    const p = await page(b, '<p>job page</p>');
    await p.evaluate(() => window.__lazyStuck.errorHold.add('acme.wd1.myworkdayjobs.com'));
    await p.evaluate(() => window.__lazyStuck.errorHold.add('acme.wd1.myworkdayjobs.com'));
    await p.waitForTimeout(100);
    const h = (await store(p)).lazyWdErrorHold['acme.wd1.myworkdayjobs.com'];
    ok(h && h.n === 2 && h.till > Date.now() + 29 * 60000, 'two failures hold the company 30 min ' + JSON.stringify(h));
    await p.close();
  }
  // 4. A held company's job is left at once, untried, with no refresh.
  {
    const now = Date.now();
    const p = await page(b, PAGES.banner, { watch: true, store: { lazyWdErrorHold: { 'db.wd3.myworkdayjobs.com': { n: 2, at: now, till: now + 20 * 60000 } } } });
    await p.waitForTimeout(4500);
    const m = await msgs(p);
    const skip = m.find((x) => x.type === 'LAZY_STUCK_SKIP');
    ok(skip && /stays open for a later run/.test(skip.reason) && !m.some((x) => x.type === 'LAZY_STUCK_RESTART') && p.loads() === 1, 'held company skipped untried: ' + JSON.stringify(m));
    await p.close();
  }
  // 5. Banner over a form: Next pressed once more, the job is not left early.
  {
    const p = await page(b, PAGES.banner, { watch: true });
    await p.waitForTimeout(12000);
    const hit = await p.evaluate(() => window.__hit);
    const m = await msgs(p);
    ok(hit.filter((x) => x === 'next').length === 1, 'Next pressed exactly once: ' + JSON.stringify(hit));
    ok(!m.some((x) => x.type === 'LAZY_STUCK_SKIP'), 'not left within 12 s: ' + JSON.stringify(m));
    await p.close();
  }
  // 6. The same banner, "Save and Continue" drawn without Workday's ids.
  {
    const html = PAGES.banner.replace('<button data-automation-id="pageFooterNextButton" id="next">', '<button data-automation-id="wd-CommandButton" id="next2">').replace('</h2>', '</h2><button id="lazy-x">Continue</button>');
    const p = await page(b, html, { watch: true });
    await p.waitForTimeout(12000);
    const hit = await p.evaluate(() => window.__hit);
    ok(hit.filter((x) => x === 'next2').length === 1 && !hit.includes('lazy-x'), 'Save and Continue without the ids pressed once, own panel left alone: ' + JSON.stringify(hit));
    await p.close();
  }
  await b.close();
  console.log('wderr: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
