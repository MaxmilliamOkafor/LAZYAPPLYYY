// 12 Dec 2026 live run (Clera on Ashby): Name, Email, LinkedIn left empty and
// "work authorization to work in that country?" left without a country.
// Live Ashby form, fill only, never submits.
const ext = process.argv[2];
const { chromium } = require('playwright-core');
const fs = require('fs');
const prof = { resume_data: { personalInformation: { firstName: 'Alexander', lastName: 'Example', email: 'alex.example@example.com', phoneNumber: '850000000', countryCode: 'ireland_353', city: 'Swords', country: 'Ireland', citizenship: 'Ireland' }, miscellaneous: { linkedinUrl: 'https://www.linkedin.com/in/alex-example/', githubUrl: 'https://github.com/AlexExample', portfolioUrl: 'https://alex-example.example.com/', authorisedToWork: ['Ireland', 'United Kingdom', 'United States', 'Germany', 'Canada'], visaRequirement: 'Not Required' } } };
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const pg = await (await b.newContext({ bypassCSP: true })).newPage();
  const src = ['answerFix.js', 'ghFix.js'].map((f) => fs.readFileSync(ext + '/' + f, 'utf8'));
  const stub = 'window.chrome = window.chrome || {}; chrome.storage = { local: { get: (k, cb) => cb({ lazyAnswerProfile: ' + JSON.stringify(prof) + ' }), set: () => {} }, onChanged: { addListener: () => {} } }; chrome.runtime = { sendMessage: (m, cb) => cb && cb(null), onMessage: { addListener: () => {} }, lastError: null };';
  // Ads close, so three open ones are taken from the board: two in a country the
  // profile may work in ("Yes"), one elsewhere (what it says there is not checked).
  const board = (await (await fetch('https://api.ashbyhq.com/posting-api/job-board/Clera')).json()).jobs;
  const eu = board.filter((x) => /^(berlin|munich|london|dublin)\b/i.test(x.location)).slice(0, 2), other = board.find((x) => /san francisco|new york/i.test(x.location));
  if (!eu.length) { console.log('no open ad to try: skipped'); process.exit(0); }
  const jobs = eu.map((x) => [x.id, 'Yes']).concat(other ? [[other.id, undefined]] : []);
  for (const [id, auth] of jobs) {
    await pg.goto('https://jobs.ashbyhq.com/Clera/' + id + '/application', { waitUntil: 'networkidle', timeout: 60000 });
    await pg.waitForSelector('#_systemfield_name', { timeout: 30000 });
    await pg.addScriptTag({ content: stub });
    for (const s of src) await pg.addScriptTag({ content: s });
    const place = await pg.evaluate(() => window.__lazyGhFix.jobPlace());
    console.log(id.slice(0, 8), 'place:', JSON.stringify(place));
    const n = await pg.evaluate(() => window.__lazyGhFix.assist('test'));
    await pg.waitForTimeout(500);
    const v = await pg.evaluate(() => {
      const val = (sel) => (document.querySelector(sel) || {}).value || '';
      const li = Array.from(document.querySelectorAll('input')).find((i) => /linkedin/i.test((document.querySelector('label[for="' + CSS.escape(i.id) + '"]') || {}).textContent || ''));
      const yn = Array.from(document.querySelectorAll('[class*="yesno" i] button')).find((x) => /_active|active|selected/i.test(x.className) || x.getAttribute('aria-pressed') === 'true');
      return { name: val('#_systemfield_name'), email: val('#_systemfield_email'), li: li ? li.value : '(no box)', auth: yn ? yn.textContent.trim() : null, submitted: /application (was )?submitted|thank/i.test(document.body.innerText.slice(0, 400)) };
    });
    console.log(' ', JSON.stringify(v), 'answered', n);
    ok(v.name === 'Alexander Example', 'name ' + v.name);
    ok(v.email === 'alex.example@example.com', 'email ' + v.email);
    ok(v.li === 'https://www.linkedin.com/in/alex-example/', 'linkedin ' + v.li);
    if (auth !== undefined && v.auth !== null) ok(v.auth === auth, id.slice(0, 8) + ' auth ' + v.auth + ' wanted ' + auth);
    ok(!v.submitted, 'never submitted');
  }
  // the rules themselves
  const k = await pg.evaluate(() => ['Name', 'Full Name', 'First name', 'Surname', 'E-mail address', 'LinkedIn Profile URL', 'Phone number', 'Referrer name', 'Reference email', 'Name of current employer', 'GitHub', 'Website'].map((q) => window.__lazyGhFix.contactKind(q)));
  ok(JSON.stringify(k) === JSON.stringify(['name', 'name', 'first', 'last', 'email', 'linkedin', 'phone', '', '', '', 'github', 'website']), 'kinds ' + JSON.stringify(k));
  ok(await pg.evaluate(() => window.__lazyGhFix.contactValue('phone')) === '+353850000000', 'phone value');
  await b.close();
  console.log(fail ? fail + ' failed, ' + pass + ' passed' : 'all ' + pass + ' ashbycontact checks pass');
})().catch((e) => { console.log('ERROR ' + e.message); process.exit(1); });
