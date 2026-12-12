const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/workdayStuck.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const pages = {
  link: '<div data-automation-id="errorMessage">Verify your account before you sign in or <a href="#" id="t">request a verification email</a>.</div><input data-automation-id="email"><input data-automation-id="password" type="password">',
  btn: '<div>Verify your account before you sign in.</div><div role="button" id="t" data-automation-id="resendAccountVerificationButton">Resend Account Verification</div><input data-automation-id="email"><input data-automation-id="verifyPassword">',
  none: '<div>Verify your account before you sign in.</div><input data-automation-id="email"><div role="button" id="x">Sign In</div>',
};
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  for (const [k, html] of Object.entries(pages)) {
    const p = await b.newPage();
    await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: '<html><body>' + html + '<script>window.__hit=[];document.addEventListener("click",e=>window.__hit.push(e.target.id||e.target.textContent))</script></body></html>' }));
    await p.addInitScript('window.chrome={runtime:{sendMessage(){},onMessage:{addListener(){}}},storage:{local:{get(k,cb){cb&&cb({})},set(){} ,remove(){}},onChanged:{addListener(){}}}};');
    await p.goto('https://acme.wd1.myworkdayjobs.com/en-US/x/login');
    await p.addScriptTag({ content: src });
    const r = await p.evaluate(() => ({ said: (globalThis.__lazyStuck || window.__lazyStuck).resendVerification(), hit: window.__hit }));
    if (k === 'none') ok(r.said === '' && !r.hit.length, 'none clicked nothing ' + JSON.stringify(r));
    else ok(r.said && r.hit.includes('t'), k + ' clicked ' + JSON.stringify(r));
    await p.close();
  }
  await b.close();
  console.log('wdresend: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
