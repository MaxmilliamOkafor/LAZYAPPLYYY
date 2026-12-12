const { chromium } = require('playwright-core'); const { execSync } = require('child_process');
const EXT = process.argv[2]; const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  execSync('rm -rf /tmp/optest/laprof');
  const ctx = await chromium.launchPersistentContext('/tmp/optest/laprof', { headless: false, executablePath: process.env.CHROMIUM_PATH,
    args: ['--disable-extensions-except=' + EXT, '--load-extension=' + EXT] });
  let sw = ctx.serviceWorkers().find(w => /background/.test(w.url())) || await ctx.waitForEvent('serviceworker', { predicate: w => /background/.test(w.url()) });
  await sleep(3000);
  const p = ctx.pages()[0]; await p.goto('https://example.com'); await p.bringToFront();
  const auto = await sw.evaluate(async () => (await chrome.tabs.query({ url: 'https://example.com/*' }))[0].id);
  // the job page opens a pop-up (an Apply button opening a new tab)
  await p.evaluate(() => window.open('https://example.org/apply', '_blank')); await sleep(1500);
  await p.bringToFront(); await sleep(800);
  const w = execSync('xdotool search --onlyvisible --class chrom | head -1').toString().trim();
  execSync('xdotool windowfocus ' + w + '; sleep 0.4; xdotool key ctrl+t'); await sleep(1500);
  const before = await sw.evaluate(async () => (await chrome.tabs.query({})).map(t => ({ id: t.id, opener: t.openerTabId, url: t.pendingUrl || t.url })));
  await sw.evaluate((id) => closeAutomationChildTabs(id), auto); await sleep(1000);
  const after = await sw.evaluate(async () => (await chrome.tabs.query({})).map(t => t.pendingUrl || t.url));
  const ntp = after.some(u => /newtab|new-tab/.test(u)), popup = after.some(u => /example\.org/.test(u));
  console.log(JSON.stringify(before)); console.log('your new tab kept:', ntp, '| job pop-up closed:', !popup);
  await ctx.close();
})().catch(e => { console.error(e.message); process.exit(1); });
