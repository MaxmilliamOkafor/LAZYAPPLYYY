/* The run pauses only when you press Pause (Max, 30 Dec 2026: "randomly pauses requiring me to keep
   clicking Resume"). Real extension, three job windows, real mouse clicks. No site is contacted.
   Usage: node tests/pauseonlyyou.cjs <ext> */
const { chromium } = require('playwright-core'); const fs = require('fs'), os = require('os'), path = require('path');
const EXT = path.resolve(process.argv[2] || path.resolve(__dirname, '../LazyApply-improved'));
let pass = 0, fail = 0; const ok = (c, m, x) => { c ? pass++ : fail++; console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + JSON.stringify(x))); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const dir = fs.mkdtempSync(path.join(os.homedir(), 'pause-')), ext = path.join(dir, 'ext');
  fs.cpSync(EXT, ext, { recursive: true, filter: (s) => !/_metadata/.test(s) });
  fs.writeFileSync(path.join(ext, 'atsAutomation.bundle.js'), ''); // the jobs stay where they are: only the pausing is tested
  const c = await chromium.launchPersistentContext(path.join(dir, 'p'), { executablePath: process.env.CHROMIUM_PATH, headless: false, args: ['--headless=new', '--no-sandbox', '--disable-extensions-except=' + ext, '--load-extension=' + ext] });
  try {
    await c.route('**/*', (r) => { const u = new URL(r.request().url()); if (!/^https?:$/.test(u.protocol)) return r.continue();
      if (/greenhouse/.test(u.hostname)) return r.fulfill({ contentType: 'text/html', body: '<title>Job</title><h1>Role</h1><p>Loading the form</p>' });
      return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' }); });
    let w = c.serviceWorkers()[0] || await c.waitForEvent('serviceworker', { timeout: 30000 }); await sleep(2500); w = c.serviceWorkers()[0] || w;
    await w.evaluate(async () => {
      await chrome.storage.local.set({ lazyParallelTabs: 3 });
      const links = Array.from({ length: 450 }, (_, i) => ({ url: 'https://job-boards.greenhouse.io/co' + i + '/jobs/' + i, title: 'Role ' + i, companyName: 'Co ' + i }));
      await self.LazyParallel.start({}, links, {});
    });
    // The panel is put in as a run does it.
    const tabs = async () => c.pages().filter((p) => /greenhouse/.test(p.url()));
    for (let i = 0; i < 30 && (await tabs()).length < 3; i++) await sleep(500);
    const inject = () => w.evaluate(async () => { for (const id of self.LazyParallel.workerTabs()) for (const file of ['jquery.min.js', 'inject-autofill-template.js', 'autoFillTemplate.bundle.js']) await chrome.scripting.executeScript({ target: { tabId: id }, files: [file] }).catch(() => {}); });
    const B = '#control-pause-button-automation'; let P = await tabs(); ok(P.length === 3, 'three job windows', P.length);
    for (const p of P) { if (!(await p.waitForSelector(B, { timeout: 6000 }).catch(() => null))) { await inject(); await p.waitForSelector(B, { timeout: 8000 }).catch(() => null); } }
    const says = () => Promise.all(P.map((p) => p.textContent(B, { timeout: 2000 }).catch(() => '?')));
    const paused = () => w.evaluate(() => self.LazyParallel._internal.run.master.isPaused);
    const own = () => w.evaluate(async () => { const o = await chrome.storage.local.get(null); return Object.keys(o).filter((k) => /^applicationState@w/.test(k)).map((k) => !!o[k].isPaused); });
    const until = async (f) => { for (let i = 0; i < 25 && !(await f()); i++) await sleep(200); };
    const all = (t) => until(async () => (await says()).every((x) => x === t));
    const press = async (p) => { await p.bringToFront(); await p.click(B); await sleep(900); };
    ok((await says()).every((t) => t === 'Pause'), 'the run is going in all three', await says());
    await P[0].evaluate((s) => document.querySelector(s).click(), B); await sleep(700);
    ok(!(await paused()), 'a script that presses Pause does not pause the run', await says());
    if (await paused()) { await w.evaluate(() => self.LazyParallel._internal.setPaused(false)); await sleep(500); }
    await press(P[0]); await all('Resume');
    ok(await paused() && (await says()).every((t) => t === 'Resume'), 'your click on Pause pauses all three', await says());
    // Resume in the first window, then the same spot in the other two, as you do.
    for (const p of P) await press(p);
    await sleep(1500);
    ok(!(await paused()) && (await says()).every((t) => t === 'Pause'), 'Resume pressed in window after window: the run goes on', [await paused(), await says()]);
    if (await paused()) { await w.evaluate(() => self.LazyParallel._internal.setPaused(false)); await sleep(500); }
    await sleep(8500);
    await P[1].bringToFront(); await P[1].focus(B); await P[1].keyboard.press('Space'); await sleep(700);
    ok(!(await paused()), 'Space on the button left focused does not pause the run', await says());
    if (await paused()) { await w.evaluate(() => self.LazyParallel._internal.setPaused(false)); await sleep(500); }
    // A page saves the copy it read while the run was paused.
    await w.evaluate(async () => { const id = self.LazyParallel.workerTabs()[2], k = 'applicationState@w' + id, o = await chrome.storage.local.get(k); await chrome.storage.local.set({ [k]: { ...o[k], isPaused: true } }); });
    await sleep(3000);
    ok((await own()).every((x) => !x) && (await says()).every((t) => t === 'Pause'), 'an old copy saved as paused is put right by itself', [await own(), await says()]);
    await sleep(8500); await press(P[2]); await all('Resume');
    ok(await paused() && (await own()).every((x) => x), 'Pause still works after all this', [await paused(), await own()]);
    await sleep(3000); ok(await paused(), 'and the run stays paused until you resume it');
    await press(P[2]); await all('Pause'); ok(!(await paused()) && (await own()).every((x) => !x), 'Resume starts all three again', await own());
  } finally { await c.close().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); }
  console.log(`pauseonlyyou: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
