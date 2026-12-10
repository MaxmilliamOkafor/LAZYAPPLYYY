// Workday "How Did You Hear About Us?": a wrong first search result picked by
// the application script (Northern Trust: ACCA) is removed and replaced by the
// careers-site / job-board option; a fair pick is left alone.
const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/wdSource.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('ok   ' + m); } else { fail++; console.log('FAIL ' + m); } };
const page = (picked) => `<html><body>
<div data-automation-id="formField-source"><label>How Did You Hear About Us?*</label>
<div id="pills">${picked ? `<div data-automation-id="selectedItem" title="${picked}">${picked}<span data-automation-id="DELETE_charm">x</span></div>` : ''}</div>
<input data-automation-id="searchBox"></div>
<div id="list"></div>
<script>
 const pills = document.getElementById('pills'), list = document.getElementById('list');
 const wire = () => { const d = pills.querySelector('[data-automation-id=DELETE_charm]'); if (d) d.addEventListener('click', () => { pills.innerHTML = ''; }); };
 wire();
 document.querySelector('[data-automation-id=searchBox]').addEventListener('click', () => {
   list.innerHTML = ['ACCA (Association of Chartered Certified Accountants)', 'LinkedIn', 'Northern Trust Careers Website', 'Employee Referral']
     .map((t) => '<div data-automation-id="promptOption" data-automation-label="' + t + '">' + t + '</div>').join('');
   list.querySelectorAll('[data-automation-id=promptOption]').forEach((o) => o.addEventListener('click', () => {
     pills.innerHTML = '<div data-automation-id="selectedItem" title="' + o.textContent + '">' + o.textContent + '<span data-automation-id="DELETE_charm">x</span></div>'; wire(); list.innerHTML = '';
   }));
 });
</script></body></html>`;
const stub = `window.chrome={runtime:{lastError:null,sendMessage(m,cb){cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){cb({})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
async function run(b, picked) {
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: page(picked) }));
  await p.addInitScript(stub);
  await p.goto('https://ntrs.wd1.myworkdayjobs.com/en-US/northerntrust/job/x/apply/applyManually');
  await p.addScriptTag({ content: src });
  await p.waitForTimeout(6000);
  const r = await p.evaluate(() => Array.from(document.querySelectorAll('[data-automation-id=selectedItem]')).map((x) => x.getAttribute('title')));
  const fair = await p.evaluate(() => {
    const W = window.__lazyWdSource;
    const a = [W.fairPick('LinkedIn')];
    window.__lazyAnswers = { STD: { heardAbout: 'LinkedIn' } };
    a.push(W.fairPick('LinkedIn'), W.fairPick('Job Board'), W.fairPick('ACCA (Association of Chartered Certified Accountants)'));
    return a;
  });
  await p.close();
  return { r, fair };
}
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const a = await run(b, 'ACCA (Association of Chartered Certified Accountants)');
  ok(a.r.length === 1 && a.r[0] === 'Northern Trust Careers Website', 'ACCA replaced by the careers website: ' + JSON.stringify(a.r));
  const c = await run(b, 'Northern Trust Careers Website');
  ok(c.r.length === 1 && c.r[0] === 'Northern Trust Careers Website', 'fair pick left alone: ' + JSON.stringify(c.r));
  const d = await run(b, 'Other');
  ok(d.r.length === 1 && d.r[0] === 'Other', '"Other" left alone: ' + JSON.stringify(d.r));
  ok(a.fair[0] === false, 'LinkedIn not fair without a standard answer');
  ok(a.fair[1] === true, 'LinkedIn fair when it is the standard answer');
  ok(a.fair[2] === true, 'Job Board fair');
  ok(a.fair[3] === false, 'ACCA not fair');
  await b.close();
  console.log('wdheard: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
