// Greenhouse, 14-15 Dec: with Jobright's "Ultimate Autofill" panel (#ua-*) on
// the page, the HTML sent to LazyApply's question reader held the panel's
// boxes, the numbering no longer matched the form, and 22 of 24 jobs were
// skipped with "Location (City)" empty. Expected: the panel (and other
// extensions' panels) is left out of the copy; the form, its labels, and the
// live page are untouched.
const { chromium } = require('playwright-core');
const fs = require('fs');
const E = process.argv[2];
const src = fs.readFileSync(E + '/jobAdGuard.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const html = `<html><body>
<div id="ua-root"><div class="ua-sec"><h3>Ultimate Autofill AI-Powered Job Applications</h3><input id="ua-resp-search" placeholder="Saved Responses (152)"><label><input type="checkbox" id="ua-selall">Select all</label><select id="ua-delay"><option>Delay between jobs:</option></select></div></div>
<div id="jg-panel"><input id="jg-x" value="Job Genie box"></div>
<form id="application-form"><label for="first_name">First Name*</label><input id="first_name">
<label for="candidate-location">Location (City)*</label><input id="candidate-location">
<label for="country">Country*</label><input id="country"></form>
<div class="uax-not-a-panel"><p>Real ad text that stays</p></div>
</body></html>`;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await p.goto('https://job-boards.greenhouse.io/capitalontap/jobs/8944354002');
  await p.addScriptTag({ content: src });
  const r = await p.evaluate(() => { const x = window.JobAdGuard.cleanOuterHTML(document.body); return { html: x.html, removed: x.removed, live: document.querySelectorAll('[id^=ua-]').length }; });
  ok(!/ua-resp-search|Saved Responses|Ultimate Autofill|Delay between jobs/.test(r.html), 'Jobright panel left out of the copy');
  ok(!/jg-x|Job Genie box/.test(r.html), 'Job Genie panel left out of the copy');
  ok(/id="first_name"/.test(r.html) && /id="candidate-location"/.test(r.html) && /Location \(City\)/.test(r.html) && /id="country"/.test(r.html), 'form fields and labels kept');
  ok(/Real ad text that stays/.test(r.html), 'ordinary content kept');
  ok(r.live >= 3, 'live page untouched (' + r.live + ' #ua- elements still there)');
  ok(r.removed.some((x) => /other extension panel/.test(x)), 'noted in the removed list: ' + JSON.stringify(r.removed));
  await b.close();
  console.log('adguardpanel: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
