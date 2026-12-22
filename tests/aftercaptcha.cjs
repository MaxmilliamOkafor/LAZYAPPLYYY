// 12 Dec 2026 (Clera on Ashby): the reCAPTCHA picture challenge opens only
// after Submit; the job was dropped as "no confirmation" while it waited.
const ext = process.argv[2];
const { chromium } = require('playwright-core');
const fs = require('fs');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const html = '<html><body><form><input type="email" value="a@b.c"><button type="button" id="s">Submit Application</button></form><textarea name="g-recaptcha-response" style="display:none"></textarea></body></html>';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const pg = await b.newPage();
  await pg.route('https://example.test/**', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await pg.goto('https://example.test/job');
  await pg.evaluate(() => {
    window.__sent = [];
    window.chrome = { storage: { local: { get: (k, cb) => cb({ automationTabId: 7 }), set: () => {} }, onChanged: { addListener: () => {} } }, runtime: { sendMessage: (m, cb) => { window.__sent.push(m); cb && cb({ skipped: true, ok: true }); }, onMessage: { addListener: () => {} }, getURL: (x) => x, lastError: null } };
  });
  for (const f of ['pickFix.js', 'atsControls.js']) await pg.addScriptTag({ content: fs.readFileSync(ext + '/' + f, 'utf8') });
  // the challenge opens after Submit
  await pg.evaluate(() => { const f = document.createElement('iframe'); f.id = 'cap'; f.src = 'about:blank#recaptcha/enterprise/bframe'; f.setAttribute('src', 'https://www.recaptcha.net/recaptcha/enterprise/bframe?k=x'); f.style.cssText = 'width:400px;height:580px;display:block'; document.body.appendChild(f); });
  ok(await pg.evaluate(() => self.__lazyPick.captcha()) === 'pending', 'challenge seen as pending');
  await pg.evaluate(() => { window.__done = false; self.__lazyAts.noConfirm(() => {}).then(() => { window.__done = true; }); });
  await pg.waitForTimeout(3000);
  ok(!(await pg.evaluate(() => window.__done)), 'still waiting while the captcha is open');
  const s1 = await pg.evaluate(() => window.__sent.map((m) => m.type + ':' + (m.kind || '') + ':' + ((m.message && m.message.automationControlMessageMain) || '')));
  ok(s1.some((x) => /AUTOMATION_CONTROL_TAB::Please solve the captcha/.test(x)), 'asks you to solve it ' + JSON.stringify(s1));
  ok(s1.some((x) => /^LAZY_TAILOR_HOLD/.test(x)), 'job clock held');
  ok(!s1.some((x) => /LAZY_STUCK_SKIP/.test(x)), 'not skipped while waiting');
  // you solve it; the site shows its confirmation
  await pg.evaluate(() => { document.querySelector('textarea[name="g-recaptcha-response"]').value = 'x'.repeat(40); document.getElementById('cap').remove(); document.querySelector('form').remove(); const p = document.createElement('p'); p.textContent = 'Thank you for applying! Your application was successfully submitted.'; document.body.appendChild(p); });
  for (let t = 0; t < 20 && !(await pg.evaluate(() => window.__done)); t++) await pg.waitForTimeout(500);
  ok(await pg.evaluate(() => window.__done), 'run goes on after it is solved');
  const s2 = await pg.evaluate(() => window.__sent.filter((m) => m.type === 'LAZY_STUCK_SKIP').map((m) => m.kind));
  ok(JSON.stringify(s2) === '["applied"]', 'recorded as applied ' + JSON.stringify(s2));
  // no captcha: the old path at once
  await pg.goto('https://example.test/job2');
  await pg.evaluate(() => { window.__sent = []; window.chrome = { storage: { local: { get: (k, cb) => cb({}), set: () => {} }, onChanged: { addListener: () => {} } }, runtime: { sendMessage: (m, cb) => { window.__sent.push(m); cb && cb({ skipped: true }); }, onMessage: { addListener: () => {} }, getURL: (x) => x } }; });
  for (const f of ['pickFix.js', 'atsControls.js']) await pg.addScriptTag({ content: fs.readFileSync(ext + '/' + f, 'utf8') });
  // v0.10.5 gives a quiet page up to 40 s more for the site's answer; the
  // wait is cut short here (slowanswer.cjs tests the wait itself).
  await pg.evaluate(() => { self.__lazySlowMs = 500; });
  const t0 = Date.now();
  await pg.evaluate(() => self.__lazyAts.noConfirm(() => {}));
  const k = await pg.evaluate(() => window.__sent.filter((m) => m.type === 'LAZY_STUCK_SKIP').map((m) => m.kind));
  ok(Date.now() - t0 < 3000 && JSON.stringify(k) === '["unconfirmed"]', 'no captcha: unconfirmed at once ' + JSON.stringify(k));
  // a Submit held by the second pass and pressed again: wait for the site's answer
  await pg.goto('https://example.test/job3');
  await pg.evaluate(() => { window.__sent = []; window.chrome = { storage: { local: { get: (k, cb) => cb({}), set: () => {} }, onChanged: { addListener: () => {} } }, runtime: { sendMessage: (m, cb) => { window.__sent.push(m); cb && cb({ skipped: true }); }, onMessage: { addListener: () => {} }, getURL: (x) => x } }; });
  for (const f of ['pickFix.js', 'atsControls.js']) await pg.addScriptTag({ content: fs.readFileSync(ext + '/' + f, 'utf8') });
  await pg.evaluate(() => { let p = true; self.__lazyGhFix = { submitPending: () => p }; setTimeout(() => { document.querySelector('form').remove(); const x = document.createElement('p'); x.textContent = 'Thank you for applying! Your application was successfully submitted.'; document.body.appendChild(x); p = false; }, 3000); });
  await pg.evaluate(() => self.__lazyAts.noConfirm(() => {}));
  const k3 = await pg.evaluate(() => window.__sent.filter((m) => m.type === 'LAZY_STUCK_SKIP').map((m) => m.kind));
  ok(JSON.stringify(k3) === '["applied"]', 'held Submit: waits and records applied ' + JSON.stringify(k3));
  await b.close();
  console.log(fail ? 'aftercaptcha: ' + pass + ' passed, ' + fail + ' failed' : 'aftercaptcha: ' + pass + ' passed, 0 failed');
})().catch((e) => { console.log('ERROR ' + e.message); process.exit(1); });
