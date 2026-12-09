// "No confirmation after Submit": a captcha challenge after Submit is named (Lever, 9 Dec export).
const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/atsControls.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const page = await b.newPage();
  const run = async (html) => { await page.setContent(html); await page.addScriptTag({ content: 'window.chrome={runtime:{sendMessage(){} ,onMessage:{addListener(){}}},storage:{local:{get(k,c){c&&c({})},set(o,c){c&&c()}},onChanged:{addListener(){}}}};' }); await page.addScriptTag({ content: src }); return page.evaluate(() => globalThis.__lazyAts.noConfirmReason(document)); };
  const form = '<form><label>Name<input required value="Max"></label><button>Submit application</button></form>';
  let r = await run(form + '<iframe src="about:blank#hcaptcha-challenge" title="Main content of the hCaptcha challenge" style="width:400px;height:580px"></iframe>');
  ok(/captcha challenge/.test(r), 'hCaptcha challenge named: ' + r);
  r = await run(form + '<iframe src="https://newassets.hcaptcha.com/x#frame=checkbox" style="width:300px;height:78px"></iframe>');
  ok(/^No confirmation after Submit/.test(r), 'checkbox frame alone is not a challenge: ' + r);
  r = await run(form + '<iframe title="recaptcha challenge expires in two minutes" style="width:400px;height:580px;visibility:hidden"></iframe>');
  ok(/^No confirmation after Submit/.test(r), 'hidden challenge ignored: ' + r);
  r = await run(form);
  ok(/^No confirmation after Submit/.test(r), 'plain page unchanged');
  await b.close();
  console.log('nocaptcha: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
