// 12 Dec 2026 (Clera on Ashby): Submit pressed again 0.4 s after the second
// pass filled the form was ignored by Ashby (its answers were still being
// saved). Live form; headless stops at Ashby's captcha, so nothing is sent.
const ext = process.argv[2], cvPath = process.argv[3];
// It pressed Submit on a real employer's form with invented details, trusting a
// captcha to stop it. Only run by hand, on a form of your own: ASHBY_PRESS=1.
if (!process.env.ASHBY_PRESS) { console.log('ashbypress: not run (presses Submit on a live form)'); process.exit(0); }
const { chromium } = require('playwright-core');
const fs = require('fs');
const src0 = fs.readFileSync(__dirname + '/ashbycontact.cjs', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const prof = eval('(' + /const prof = (\{.*\});/.exec(src0)[1] + ')');
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const pg = await (await b.newContext({ bypassCSP: true })).newPage();
  let sent = 0;
  pg.on('request', (r) => { if (/recaptcha\/enterprise\/(reload|userverify)|ApiSubmit/i.test(r.url())) sent++; });
  await pg.goto('https://jobs.ashbyhq.com/Clera/276e2cd0-c637-4cb4-b217-2cd6b50c80ec/application', { waitUntil: 'networkidle', timeout: 60000 });
  await pg.waitForSelector('#_systemfield_name', { timeout: 30000 });
  const stub = eval(/const stub = (.*);\n/.exec(src0)[1]);
  await pg.addScriptTag({ content: stub });
  for (const f of ['answerFix.js', 'ghFix.js']) await pg.addScriptTag({ content: fs.readFileSync(ext + '/' + f, 'utf8') });
  await pg.setInputFiles('#_systemfield_resume', cvPath);
  await pg.waitForTimeout(3000);
  // LazyApply presses Submit on the half-filled form (untrusted click)
  await pg.evaluate(() => { Array.from(document.querySelectorAll('button')).find((y) => /submit application/i.test(y.textContent)).click(); });
  await pg.waitForTimeout(2000);
  ok(await pg.evaluate(() => !!(window.__lazyGhFix.submitPending && window.__lazyGhFix.submitPending())), 'run told a Submit is pending');
  for (let t = 0; t < 30 && !sent; t++) await pg.waitForTimeout(500);
  ok(sent > 0, 'Ashby went on to send the application (captcha / submit request seen)');
  const v = await pg.evaluate(() => ({ name: document.querySelector('#_systemfield_name').value, email: document.querySelector('#_systemfield_email').value }));
  ok(v.name === 'Alexander Example' && v.email === 'alex.example@example.com', 'filled ' + JSON.stringify(v));
  ok(!/thank you|application (was )?submitted/i.test(await pg.evaluate(() => document.body.innerText.slice(0, 600))), 'headless never completes (captcha)');
  await b.close();
  console.log(fail ? 'ashbypress: ' + pass + ' passed, ' + fail + ' failed' : 'ashbypress: ' + pass + ' passed, 0 failed');
})().catch((e) => { console.log('ERROR ' + e.message); process.exit(1); });
