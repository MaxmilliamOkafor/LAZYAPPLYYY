// The debugger records everything that decides an application: every question
// with its answer (past 60 fields, dropdown buttons, web components), who did
// what, answers the page threw away, presses that did nothing or were stopped,
// errors that come back; and it finds typing mistakes and leftovers.
// node debugall.cjs <extension dir>
const { chromium } = require('playwright-core');
const fs = require('fs'), dir = process.argv[2];
const rd = (f) => fs.readFileSync(dir + '/' + f, 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const many = Array.from({ length: 90 }, (_, i) => `<div class="field"><label for="m${i}">Question number ${i}</label><input id="m${i}" value="answer ${i}"></div>`).join('');
const html = `<html><body><h1>My Experience</h1><form onsubmit="return false">
<div class="field"><label for="a">Why do you want this job?*</label><textarea id="a" maxlength="400"></textarea></div>
<div class="field"><label for="b">Postal Code*</label><input id="b"></div>
<div class="field"><label for="sel">Country</label><select id="sel"><option>Select One</option><option>Ireland</option></select></div>
<div data-automation-id="formField-degree"><label for="deg">Degree*</label><button type="button" id="deg" aria-haspopup="listbox">Select One</button></div>
<fieldset><legend>Do you need a visa?*</legend><label><input type="radio" name="v" value="1">Yes</label><label><input type="radio" name="v" value="2" id="no">No</label></fieldset>
<div class="field"><label for="cv">Resume*</label><input type="file" id="cv"></div>
<div class="field"><label for="pw">Password</label><input type="password" id="pw"></div>
<x-form></x-form>${many}
<div id="err" role="alert"></div><button type="button" id="save">Save and Continue</button></form></body></html>`;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await p.addInitScript(`window.__ev=[];window.chrome={runtime:{lastError:null,sendMessage(m,cb){ if(m.type==='LAZY_DBG') window.__ev.push(...JSON.parse(JSON.stringify(m.events))); cb&&cb(m.type==='LAZY_DBG_HELLO'?{on:true,full:true,level:'full'}:{ok:true}); },onMessage:{addListener(){}}}};`);
  await p.addInitScript(rd('debugCore.js')); await p.addInitScript(rd('debugHook.js'));
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('https://acme.wd1.myworkdayjobs.com/en-US/x/job/Dublin/Engineer_R1/apply');
  await p.evaluate(() => {
    const x = document.querySelector('x-form').attachShadow({ mode: 'open' });
    x.innerHTML = '<label for="s1">Notice period</label><input id="s1" value="One month">';
    const T = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value'), I = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    const set = (el, v) => { (el.tagName === 'TEXTAREA' ? T : I).set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
    set(document.getElementById('a'), 'I have recieved offers but the the role at {{company}} fits my experiance best.');
    set(document.getElementById('b'), 'K78 Y940');
    set(document.getElementById('pw'), 'hunter2secret');
    setTimeout(() => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); document.getElementById('b').setAttribute('value', ''); document.getElementById('b').form && document.getElementById('b').value !== '' && d.set.call(document.getElementById('b'), ''); }, 300);
    const s = document.getElementById('sel'); s.selectedIndex = 1; s.dispatchEvent(new Event('change', { bubbles: true }));
    document.getElementById('no').click();
  });
  await p.setInputFiles('#cv', { name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x'.repeat(5000)) });
  await p.waitForTimeout(2500);
  // 1: refused with an error; 2: the same error again; 3: nothing at all; 4: stopped by another extension; 5: moves on
  await p.evaluate(() => { let n = 0; document.getElementById('save').addEventListener('click', () => { n++; const e = document.getElementById('err'); e.textContent = ''; if (n <= 2) setTimeout(() => (e.textContent = 'The field Degree is required and must have a value.'), 300); if (n === 4) setTimeout(() => (document.querySelector('h1').textContent = 'Review'), 300); });
    window.addEventListener('click', (e) => { if (window.__stop && e.target.id === 'save') { e.preventDefault(); e.stopImmediatePropagation(); } }, true); });
  for (const k of [1, 2]) { await p.evaluate(() => document.getElementById('save').click()); await p.waitForTimeout(2500); }
  await p.evaluate(() => { document.getElementById('err').textContent = ''; document.getElementById('save').click(); }); await p.waitForTimeout(9000);
  await p.evaluate(() => { window.__stop = true; document.getElementById('save').click(); }); await p.waitForTimeout(9000);
  await p.evaluate(() => { window.__stop = false; document.getElementById('deg').textContent = "Master's"; }); 
  await p.click('#save'); await p.waitForTimeout(2500);
  const ev = (await p.evaluate(() => { window.__lazyDbg.flush(); return window.__ev; })).map((e, i) => Object.assign({ id: i, job: 0 }, e));
  await b.close();
  ok(!errs.length, 'no page error: ' + errs.slice(0, 2));
  const press = ev.filter((e) => e.cat === 'press').map((e) => e.msg);
  ok(press.length === 5, 'five presses written down: ' + press.length);
  ok(/refused it: .*Degree is required/.test(press[0] || ''), '1 refused, with the reason: ' + press[0]);
  ok(/refused it: .*Degree is required/.test(press[1] || ''), '2 the same error again is written again: ' + press[1]);
  ok(/nothing happened/.test(press[2] || ''), '3 nothing happened: ' + press[2]);
  ok(/never reached the button/.test(press[3] || ''), '4 stopped by another extension: ' + press[3]);
  ok(/moved on to "Review"/.test(press[4] || '') && /pressed by you/.test(press[4] || ''), '5 moved on, pressed by you: ' + press[4]);
  const sheets = ev.filter((e) => e.cat === 'sheet');
  ok(sheets.length >= 2, 'answer sheets: ' + sheets.length);
  const F = sheets.length ? sheets[0].data.fields : [];
  const f = (q) => F.find((x) => x.label.startsWith(q));
  ok(F.length >= 97, 'every field, past 60: ' + F.length);
  ok(f('Degree') && f('Degree').required && f('Degree').empty, 'dropdown button read, empty and required: ' + JSON.stringify(f('Degree')));
  ok(f('Do you need a visa') && f('Do you need a visa').value === 'No' && (f('Do you need a visa').options || []).length === 2, 'radio group: question, answer, options: ' + JSON.stringify(f('Do you need a visa')));
  ok(f('Notice period') && f('Notice period').value === 'One month', 'field in a web component');
  ok(f('Resume') && /cv\.pdf/.test(f('Resume').value), 'file: ' + JSON.stringify(f('Resume')));
  ok(f('Country') && f('Country').value === 'Ireland', 'select');
  ok(!JSON.stringify(ev).includes('hunter2secret'), 'password never recorded');
  ok(ev.some((e) => e.cat === 'field' && e.lvl === 'warn' && /emptied "Postal Code/.test(e.msg)), 'the page emptied an answer');
  ok(ev.some((e) => e.cat === 'field' && /attached to "Resume/.test(e.msg)), 'a file you attached: ' + ev.filter((e) => /Resume/.test(e.msg)).map((e) => e.msg).slice(0, 2));
  // ---- the page that shows it
  const AN = require(dir + '/debugAnswers.js');
  await AN.loadWords(rd('spellWords.txt'));
  const R = AN.review([{ idx: 0, ats: 'Workday', title: 'Engineer', url: 'u', events: ev, d: { outcome: 'stuck' } }], new Set());
  const has = (k, t) => R.faults.some((x) => x.kind === k && (!t || (x.text + ' ' + x.hint + ' ' + x.qs).includes(t)));
  ok(has('Check spelling', 'recieved') && R.faults.find((x) => x.text === 'recieved').hint === 'received', 'typing mistake with its correction');
  ok(has('Check spelling', 'experiance'), 'second typing mistake');
  ok(has('Word written twice', 'the the'), 'word twice');
  ok(has('Leftover placeholder', '{{company}}'), 'placeholder');
  ok(has('Press did nothing') && has('Press stopped before the button') && has('The page refused the press'), 'presses that failed');
  ok(R.all.length >= 97 && AN.csv(R.all).split('\r\n').length === R.all.length + 1, 'all answers as a table: ' + R.all.length);
  const clean = ['I led the migration of a monolith to AWS microservices on EKS, using Terraform and Kubernetes.', 'My salary expectation is negotiable, in line with the market rate for this role.', 'Dublin, Ireland', 'https://github.com/MaxmilliamOkafor', '• Built backend services in Python and C++ for the ads platform.'];
  for (const c of clean) ok(!AN.textFaults(c, new Set(['okafor', 'maxmilliam'])).length, 'no false alarm: ' + JSON.stringify(AN.textFaults(c, new Set())) + ' ' + c.slice(0, 40));
  console.log('debugall: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
