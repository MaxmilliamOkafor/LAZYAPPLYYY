// pickFix.js: a captcha frame inside a closed shadow root is seen (Cloudflare
// Turnstile does this); busy()/waitSubmitting() wait for a "Submitting..."
// button to change. Same copy embedded in the bundles.
const { chromium } = require('playwright-core');
const fs = require('fs');
const ext = process.argv[2];
const src = fs.readFileSync(ext + '/pickFix.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const shadowStub = `(() => { const roots = new WeakMap(); const a = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (o) { const r = a.call(this, o); roots.set(this, r); return r; };
  window.chrome = { dom: { openOrClosedShadowRoot: (e) => roots.get(e) || null } }; })();`;
const page = `<html><body><form><input name="email"><div id="host"></div><input type="hidden" name="cf-turnstile-response" value="">
<button id="b" type="button">Submit</button></form>
<script>
 const r = document.getElementById('host').attachShadow({ mode: 'closed' });
 r.innerHTML = '<div><iframe src="https://challenges.cloudflare.com/cdn-cgi/challenge-platform/x" style="width:300px;height:65px;border:0"></iframe></div>';
 window.__hide = () => { r.innerHTML = ''; document.querySelector('[name=cf-turnstile-response]').value = 'x'.repeat(40); };
</script></body></html>`;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const ctx = await b.newContext(); const pg = await ctx.newPage();
  await pg.route('**/*', (r) => r.request().url().startsWith('https://site.test/') ? r.fulfill({ contentType: 'text/html', body: page }) : r.fulfill({ status: 204, body: '' }));
  await pg.addInitScript(shadowStub);
  await pg.addInitScript(src);
  await pg.goto('https://site.test/apply');
  ok(await pg.evaluate(() => window.__lazyPick.captcha()) === 'pending', 'Turnstile frame in a closed shadow root is seen as pending');
  await pg.evaluate(() => window.__hide());
  ok(await pg.evaluate(() => window.__lazyPick.captcha()) === 'solved', 'solved once the token is there');
  ok(await pg.evaluate(() => window.__lazyPick.busy()) === false, 'Submit button not busy');
  await pg.evaluate(() => { const b = document.getElementById('b'); b.textContent = 'Submitting...'; setTimeout(() => { b.textContent = 'Submit'; }, 3000); });
  ok(await pg.evaluate(() => window.__lazyPick.busy()) === true, '"Submitting..." button is busy');
  const t = await pg.evaluate(async () => { const t0 = Date.now(); const r = await window.__lazyPick.waitSubmitting(null, 20000); return { r, s: (Date.now() - t0) / 1000 }; });
  ok(t.r === true && t.s >= 3 && t.s < 8, 'waits until the button changes: ' + JSON.stringify(t));
  await pg.evaluate(() => { document.getElementById('b').textContent = 'Sending'; });
  const t2 = await pg.evaluate(async () => { const t0 = Date.now(); const r = await window.__lazyPick.waitSubmitting(null, 2000); return { r, s: (Date.now() - t0) / 1000 }; });
  ok(t2.r === false && t2.s < 4, 'gives up after the limit: ' + JSON.stringify(t2));
  const bundles = ['atsAutomation', 'glassdoor', 'indeed', 'linkedin', 'simplyHired', 'ziprecruiter'].filter((f) => !fs.readFileSync(ext + '/' + f + '.bundle.js', 'utf8').includes(src.trim()));
  ok(!bundles.length, 'bundles carry the same pickFix copy: ' + bundles.join(','));
  const ats = fs.readFileSync(ext + '/atsAutomation.bundle.js', 'utf8');
  ok(/case 991:return e\.next=992,self\.__lazyPick&&self\.__lazyPick\.waitSubmitting\?self\.__lazyPick\.waitSubmitting\(_e\.a\):!0;case 992:return e\.prev=96,e\.next=99,T\(q\);/.test(ats), 'main engine waits on "Submitting..." after the final Submit');
  await b.close();
  console.log('captchashadow: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((x) => { console.error(x); process.exit(1); });
