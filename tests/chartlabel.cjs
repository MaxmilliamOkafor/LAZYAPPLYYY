// Dashboard chart: "Failed (108)" -> "Not applied (108)" when 108 is every job not applied.
const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/runReportCard.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const page = await b.newPage();
  const run = async (failed) => {
    await page.setContent('<div id="c"><h3>Application Results</h3><div>Total Jobs Applied: 79/187</div><div>42% Success Rate</div><span id="l1">Successful (79)</span><span id="l2">Failed (' + failed + ')</span></div>');
    const rep = { at: 1, total: 187, counts: { applied: 79, failed: 3, timeout: 3, skipped: 102 }, rows: [], labels: {} };
    await page.addScriptTag({ content: 'window.chrome={runtime:{getURL:(x)=>x,id:"x"},storage:{local:{get(k,c){c({lazyLastRun:' + JSON.stringify(rep) + '})}},onChanged:{addListener(){}}}};' });
    await page.addScriptTag({ content: src });
    await new Promise((z) => setTimeout(z, 1800));
    return page.evaluate(() => [document.getElementById('l1').textContent, document.getElementById('l2').textContent, !!document.getElementById('lazy-run-report')]);
  };
  let r = await run(108);
  ok(r[1] === 'Not applied (108)' && r[0] === 'Successful (79)' && r[2], 'relabelled: ' + r.join(' | '));
  r = await run(3);
  ok(r[1] === 'Failed (3)', 'a real failure count stays: ' + r[1]);
  await b.close();
  console.log('chartlabel: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
