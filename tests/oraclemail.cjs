/* The real extension reads Oracle's code in a background Gmail tab (a stand-in Gmail, no network): the tab opens
   behind, is closed after, the first mail is another company's, ours arrives later. Usage: node tests/oraclemail.cjs <ext> */
const { execFileSync } = require('child_process'), https = require('https');
const { chromium } = require('playwright-core'), fs = require('fs'), os = require('os'), path = require('path'), { ok, done } = require('./_lib.cjs');
const ext = path.resolve(process.argv[2] || path.resolve(__dirname, '../LazyApply-improved'));
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'om-')); let loads = 0, asked = '', out = false;
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', dir + '/k.pem', '-out', dir + '/c.pem', '-days', '2', '-subj', '/CN=mail.google.com'], { stdio: 'ignore' });
  const srv = https.createServer({ key: fs.readFileSync(dir + '/k.pem'), cert: fs.readFileSync(dir + '/c.pem') }, (q, r) => {
    const h = q.headers.host || ''; if (!/^mail\.google/.test(h) || !/^\/mail\//.test(q.url)) { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<h1>Form</h1>'); }
    if (out) { r.writeHead(302, { location: 'https://accounts.google.com/signin' }); return r.end(); }
    loads++; asked = q.url; const T = { t1: ["Let's confirm your identity", 'talent@sainsburys.co.uk', 'pass code : 111222'] }; if (loads > 1) T.t2 = ['Confirm your identity', 'edel.fa.sender@workflow.x.oraclecloud.com', 'one-time pass code : 333444'];
    r.writeHead(200, { 'content-type': 'text/html' }); r.end(`<html><head><title>Inbox - alex@example.com - Gmail</title></head><body><input name="q"><div role="main" id="m"></div><script>const T = ${JSON.stringify(T)};
      const draw = () => { const s = /^#search\\/([^]*?)(?:\\/(t\\d))?$/.exec(decodeURIComponent(location.hash.replace(/\\+/g, ' '))); if (!s) return; document.querySelector('input').value = s[1]; const m = document.getElementById('m'); m.innerHTML = ''; setTimeout(() => { if (s[2]) { const [sub, from, x] = T[s[2]]; m.innerHTML = '<h2 class="hP">' + sub + '</h2><div class="adn"><span email="' + from + '">S</span><div class="a3s">' + x + '</div></div>'; } else m.innerHTML = '<table>' + Object.keys(T).reverse().map((k) => '<tr class="zA"><td><span data-legacy-thread-id="' + k + '">' + T[k][0] + '</span></td></tr>').join('') + '</table>'; }, 300); };
      addEventListener('hashchange', draw); draw();</script></body></html>`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const c = await chromium.launchPersistentContext(dir + '/p', { executablePath: process.env.CHROMIUM_PATH, headless: false, ignoreHTTPSErrors: true, args: ['--no-sandbox', '--ignore-certificate-errors', '--host-resolver-rules=MAP * 127.0.0.1:' + srv.address().port, '--disable-extensions-except=' + ext, '--load-extension=' + ext] });
  const sw = c.serviceWorkers()[0] || (await c.waitForEvent('serviceworker', { timeout: 30000 })); await new Promise((r) => setTimeout(r, 4000));
  const p = await c.newPage(); await p.goto('https://edel.fa.us2.oraclecloud.com/x'); await p.bringToFront();
  const n = () => c.pages().filter((x) => /mail\.google/.test(x.url())).length;
  const r = sw.evaluate(() => self.LazyOracleCode.find({ tenant: 'edel', company: 'Emerson', email: 'alex@example.com', since: Date.now() })); let seen = 0, front = true;
  const t = setInterval(async () => { if (n()) { seen++; try { if ((await p.evaluate(() => document.visibilityState)) !== 'visible') front = false; } catch (e) {} } }, 500);
  const got = await r; clearInterval(t); await new Promise((x) => setTimeout(x, 500));
  ok(got.ok && got.code === '333444', 'the right company\u2019s code, once its e-mail is there: ' + JSON.stringify(got)); ok(loads === 2, 'looked twice: ' + loads);
  ok(/authuser=alex%40example\.com/.test(asked), 'in the applicant\u2019s own mailbox'); ok(seen > 0 && front, 'the job\u2019s tab stays in front'); ok(n() === 0, 'the Gmail tab is closed');
  out = true; const t0 = Date.now(), no = await sw.evaluate(() => self.LazyOracleCode.find({ tenant: 'edel', email: 'alex@example.com', since: Date.now() }));
  ok(!no.ok && /not signed in/.test(no.why) && Date.now() - t0 < 40000, 'Gmail signed out: said at once: ' + JSON.stringify(no) + ' ' + (Date.now() - t0) + ' ms');
  srv.close(); await c.close(); fs.rmSync(dir, { recursive: true, force: true }); done('oraclemail');
})().catch((e) => { console.log('ERROR', e.message); process.exit(1); });
