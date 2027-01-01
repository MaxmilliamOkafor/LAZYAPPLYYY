/* Three real windows, one site with most of the jobs left (Max, 31 Dec 2026: "one tab behind", "the one
   behind just crash and stopped"). Real extension; no site is contacted.
   Usage: node tests/threewin.cjs <ext>   ALSO=<ext>,<ext> loads other extensions beside it. */
const { chromium } = require('playwright-core'); const fs = require('fs'), os = require('os'), path = require('path');
const EXT = path.resolve(process.argv[2] || path.resolve(__dirname, '../LazyApply-improved'));
let pass = 0, fail = 0; const ok = (c, m, x) => { c ? pass++ : fail++; console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + JSON.stringify(x))); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const dir = fs.mkdtempSync(path.join(os.homedir(), 'threewin-')), ext = path.join(dir, 'ext');
  fs.cpSync(EXT, ext, { recursive: true, filter: (s) => !/_metadata/.test(s) });
  fs.writeFileSync(path.join(ext, 'atsAutomation.bundle.js'), ''); // the test says when a job is done
  // the background's own requests are not seen by route(): answered here, nothing leaves the machine
  fs.writeFileSync(path.join(ext, 'liveness.js'), "self.fetch = async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });");
  const exts = [ext].concat((process.env.ALSO || '').split(',').filter(Boolean)).join(',');
  const c = await chromium.launchPersistentContext(path.join(dir, 'p'), { executablePath: process.env.CHROMIUM_PATH, headless: false, args: ['--headless=new', '--no-sandbox', '--disable-extensions-except=' + exts, '--load-extension=' + exts] });
  try {
    const opened = {};
    await c.route('**/*', async (r) => { const u = new URL(r.request().url()); if (!/^https?:$/.test(u.protocol)) return r.continue();
      if (/greenhouse/.test(u.hostname) && r.request().resourceType() === 'document') { opened[u.pathname] = (opened[u.pathname] || 0) + 1; await sleep(400); return r.fulfill({ contentType: 'text/html', body: '<title>Job</title><h1>Role ' + u.pathname + '</h1><p>Loading the form</p>' }); }
      return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' }); });
    const mine = (x) => /pgnfaifdbfoiehcndkoeemaifhhbgkmm/.test(x.url());
    const sw = async () => { for (let i = 0; i < 100; i++) { const x = c.serviceWorkers().filter(mine).pop(); if (x) return x; await sleep(300); } throw new Error('no background'); };
    await sw(); await sleep(4000);
    const ev = async (f, a) => (await sw()).evaluate(f, a);
    await ev(async () => {
      await chrome.storage.local.set({ lazyParallelTabs: 3 });
      const L = (s, i) => ({ url: 'https://job-boards.greenhouse.io/' + s + '/jobs/' + i, title: s + ' ' + i, companyName: s });
      const links = [];
      for (let i = 0; i < 6; i++) links.push(L('small' + i, i));
      for (let i = 0; i < 9; i++) links.push(L('doit', i));
      for (let i = 0; i < 420; i++) links.push({ url: 'https://jobs.lever.co/d' + i + '/1', status: 'completed' });
      await self.LazyParallel.start({}, links, {});
    });
    const state = () => ev(async () => { await self.LazyParallel.ready; const R = self.LazyParallel._internal.run; if (!R) return null; return { left: R.master.links.filter((l) => !/completed|skipped|failed|timeout/.test(l.status || '')).length, why: R.master.skippedLinks.slice(0,3), lost: R.master.links.filter((l) => /skipped|failed|timeout/.test(l.status || '')).length, w: await Promise.all(Object.keys(R.workers).map(async (id) => ({ id: +id, slot: R.workers[id].slot, idx: R.workers[id].idx, why: R.workers[id].why || '', opened: !!R.workers[id].openedAt, want: R.workers[id].idx == null ? '' : R.master.links[R.workers[id].idx].url, url: (await chrome.tabs.get(+id).catch(() => ({}))).url }))) }; });
    const settle = async () => { let s; for (let i = 0; i < 50; i++) { s = await state(); if (!s || s.w.every((x) => (x.idx == null ? /waiting\.html/.test(x.url) : x.url === x.want && x.opened))) return s; await sleep(300); } return s; };
    const done = (id, wander) => ev(async ({ id, wander }) => { const I = self.LazyParallel._internal, k = 'applicationState@w' + id, s = (await chrome.storage.local.get(k))[k]; Object.assign(s.links[I.run.workers[id].idx], { status: 'completed', currentState: 'completed' }); await chrome.storage.local.set({ [k]: s });
      if (wander) await chrome.scripting.executeScript({ target: { tabId: id }, func: () => { setTimeout(() => { location.href = location.pathname + '/next-step'; }, 150); } });
      await I.finishJob(id); }, { id, wander });
    { const p = await c.newPage(); await p.goto('chrome://extensions'); await sleep(800); const on = await p.evaluate(() => new Promise((r) => chrome.developerPrivate.getExtensionsInfo({}, (x) => r(x.filter((y) => y.state === 'ENABLED').map((y) => y.name + ' ' + y.version))))); await p.close(); ok(on.length === exts.split(',').length, 'every extension asked for is loaded', on); console.log('     ' + on.join(' | ')); }
    let s = await settle(); ok(s.w.length === 3 && s.w.every((x) => x.opened), 'three windows, each on its own job', s);
    ok(s.w.filter((x) => /\/doit\//.test(x.want)).length === 1, 'one window starts on the big site at once', s.w.map((x) => x.want));
    // the page of the finished job goes on moving by itself
    const a = s.w.find((x) => !/doit/.test(x.want)); await done(a.id, true); await sleep(1500); s = await settle(); const b = s.w.find((x) => x.id === a.id);
    ok(b.url === b.want && b.url !== a.want, 'the next job opens although the old page moved by itself', b);
    // finish the small ones first
    let idle = null, rounds = 0;
    while (rounds++ < 30 && s && !idle) { const x = s.w.find((y) => y.idx != null && !/doit/.test(y.want)); if (x) await done(x.id); else break; s = await settle(); if (s.w.filter((y) => y.idx == null).length === 2) idle = s.w.filter((y) => y.idx == null); }
    ok(idle && idle.every((x) => /waiting\.html/.test(x.url) && /doit/.test(x.why)), 'the two windows with nothing to do show the waiting page and why', s.w);
    const page = c.pages().find((p) => /waiting\.html/.test(p.url())); const text = page ? await page.innerText('body') : '';
    ok(/waiting for its next job/i.test(text) && /still going/i.test(text), 'the page says the run is still going', text);
    // Chrome stops the extension's background; from here everything goes the way a real job page does it:
    // the run is read from storage, and the job's own tab sends its "done", which wakes the background again
    const id0 = s.w.find((x) => x.idx != null).id;
    const ctl = await c.newPage(); await ctl.goto('chrome-extension://pgnfaifdbfoiehcndkoeemaifhhbgkmm/debugger.html');
    const si = await c.newPage(); await si.goto('chrome://serviceworker-internals/'); await sleep(1500);
    await si.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /^stop$/i.test(b.textContent.trim()) && b.offsetParent), null, { timeout: 15000, polling: 200 }).catch(() => {}); // drawn a moment later on a busy machine
    const stopped = await si.evaluate(async () => { const all = [...document.querySelectorAll('button')].filter((b) => /^stop$/i.test(b.textContent.trim()) && b.offsetParent); const seen = []; const look = () => { const m = /Running Status: (\w+)/.exec(document.body.innerText.replace(/\s+/g, ' ')); if (m && seen[seen.length - 1] !== m[1]) seen.push(m[1]); }; look(); all.forEach((b) => b.click()); for (let i = 0; i < 400; i++) { look(); await new Promise((r) => setTimeout(r, 10)); } return { seen, pressed: all.length, html: all.length ? '' : [...document.querySelectorAll('button')].map((b) => b.outerHTML).join('').slice(0, 600), text: (document.body.innerText.replace(/\s+/g, ' ').match(/pgnfaif.{0,300}/) || [''])[0] }; });
    const gone = stopped.seen.includes('STOPPED') // the waiting page asks every 3 s, so it is soon started again;
    ok(gone, 'the background was stopped in the middle of a job', stopped);
    const st2 = () => ctl.evaluate(async () => { const R = (await chrome.storage.local.get('lazyParallelRun')).lazyParallelRun; if (!R || !R.active) return null; return { lost: R.master.links.filter((l) => /skipped|failed|timeout/.test(l.status || '')).length, done: R.master.links.filter((l) => l.status === 'completed').length, w: await Promise.all(Object.keys(R.workers).map(async (id) => ({ id: +id, idx: R.workers[id].idx, opened: !!R.workers[id].openedAt, want: R.workers[id].idx == null ? '' : R.master.links[R.workers[id].idx].url, url: (await chrome.tabs.get(+id).catch(() => ({}))).url }))) }; });
    const settle2 = async (before) => { let x; for (let i = 0; i < 60; i++) { x = await st2(); if (!x || (x.done > before && x.w.every((y) => (y.idx == null ? /waiting\.html/.test(y.url) : y.url === y.want && y.opened)))) return x; await sleep(300); } return x; };
    const done2 = (id, idx) => ctl.evaluate(async ({ id, idx }) => { const k = 'applicationState@w' + id, s = (await chrome.storage.local.get(k))[k]; Object.assign(s.links[idx], { status: 'completed', currentState: 'completed' }); await chrome.storage.local.set({ [k]: s });
      await chrome.scripting.executeScript({ target: { tabId: id }, func: () => { chrome.runtime.sendMessage({ type: 'OPEN_NEXT_LINK' }, () => void chrome.runtime.lastError); } }); }, { id, idx });
    let t = await st2(); ok(t && t.w.length === 3 && t.w.some((x) => x.id === id0 && x.idx != null), 'the run and its job are kept while the background is off', t);
    let first = true, last = t;
    for (rounds = 0; rounds < 20 && t; rounds++) { const x = t.w.find((y) => y.idx != null); if (!x) break; last = t; await done2(x.id, x.idx); t = await settle2(t.done);
      if (first) { first = false; ok(!t || t.done === last.done + 1, 'the background comes back and the next job opens', t); } if (t && (t.lost || t.done === last.done)) break; }
    ok(t === null, 'the run ends by itself', t); ok(last.lost === 0 && last.done === 420 + 14, 'all 15 jobs done, none lost', last);
    ok(Object.keys(opened).filter((k) => !/next-step/.test(k)).length === 15, 'all 15 were opened', opened);
    await sleep(1500); ok(!c.pages().some((p) => /waiting\.html/.test(p.url())), 'no waiting page is left behind', c.pages().map((p) => p.url()));
  } finally { await c.close().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); }
  console.log(`threewin: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('ERR', e.stack); process.exit(1); });
