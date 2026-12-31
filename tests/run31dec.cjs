/* The 31 Dec 2026 run (426 jobs, 323 sent), one check per cause of a lost job or a dead tab:
   a Workable job put back after a pause did nothing when it was handed out again; Workday's "How did you hear" read
   another box's list; Ashby's "Autofill from resume" box was given the CV and emptied the form; Oracle's code e-mail.
   Usage: node tests/run31dec.cjs <ext> */
const L = require('./_lib.cjs'), { ok } = L, path = require('path'), fs = require('fs'); const ext = path.resolve(process.argv[2] || path.resolve(__dirname, '../LazyApply-improved'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- Workable
async function workable(b, link, marks) {
  const p = await b.newPage(), url = 'https://jobs.workable.com/view/oFLcEWzpWdK2LxL318Y41w/x', went = [];
  await p.route('**/*', (r) => { const u = r.request().url(); if (r.request().resourceType() === 'document') { went.push(u); return r.fulfill({ contentType: 'text/html', body: '<h1>Manager</h1><button>Apply now</button>' }); } return r.fulfill({ status: 204, body: '' }); });
  await p.addInitScript(([u, link, marks]) => {
    for (const m of marks) sessionStorage.setItem(m, '1');
    const S = { automationTabId: 7, applicationState: { isAutomationActive: true, currentIndex: 3, links: [{}, {}, {}, { url: u, title: 'Manager', ...link }] } };
    window.__m = [];
    window.chrome = { runtime: { lastError: null, onMessage: { addListener() {} }, sendMessage(m, cb) { window.__m.push(m.type); const a = m.type === 'GET_CURRENT_TAB' ? { tabId: 7 } : m.type === 'LAZY_WORKABLE_RESOLVE' ? { url: 'https://apply.workable.com/jolera/j/805AF78336/apply' } : {}; cb && setTimeout(() => cb(a), 1); } }, storage: { onChanged: { addListener() {} }, local: { get(k, cb) { setTimeout(() => cb(JSON.parse(JSON.stringify(S))), 1); }, set(o, cb) { Object.assign(S, o); cb && cb(); }, remove(k, cb) { cb && cb(); } } } };
  }, [url, link, marks]);
  await p.goto(url); await p.addScriptTag({ path: ext + '/workableAts.js' }).catch(() => {}); await wait(3500); await p.close(); return went;
}

// ---- Workday
const wd = (first, late) => `<html><body><div data-automation-id="formField-source"><label>How Did You Hear About Us?*</label><div id="pills"></div><input data-automation-id="searchBox"></div><div id="other" role="listbox"></div><div id="list" role="listbox"></div><script>
const row = (t) => '<div data-automation-id="promptOption" role="option" data-automation-label="' + t + '">' + t + '</div>';
const other = document.getElementById('other'), list = document.getElementById('list'), q = ${JSON.stringify(first)};
const next = () => { other.innerHTML = ''; if (q.length) { other.innerHTML = q.shift().map(row).join(''); setTimeout(next, ${late}); } }; next();
document.querySelector('input').addEventListener('click', () => { if (list.innerHTML) { list.innerHTML = ''; return; } list.innerHTML = ['Referral', 'Company Website', 'LinkedIn'].map(row).join(''); list.querySelectorAll('[role=option]').forEach((o) => o.addEventListener('click', () => { document.getElementById('pills').innerHTML = '<div data-automation-id="selectedItem" title="' + o.textContent + '">' + o.textContent + '</div>'; list.innerHTML = ''; })); });
</script></body></html>`;
async function heard(b, first, late) {
  const p = await L.open(b, 'https://thales.wd3.myworkdayjobs.com/en-US/Careers/job/x/apply/applyManually', wd(first, late), [ext + '/wdSource.js']);
  let v = ''; for (let i = 0; i < 45 && !v; i++) { await wait(1000); v = await p.evaluate(() => (document.querySelector('[data-automation-id=selectedItem]') || {}).title || ''); }
  await p.close(); return v;
}

// ---- Ashby: autofill from resume rewrites the form 1.5 s after it is given a file
const ashby = `<html><body><div class="ashby-application-form-autofill-input-root"><div><h3>Autofill from resume</h3><p>Upload your resume here to autofill key application fields.</p><input type="file" id="af"></div></div>
<form><div class="_fieldEntry_x"><label class="_required_x" for="_systemfield_name">Name</label><input id="_systemfield_name" type="text"></div><div class="_fieldEntry_x"><label class="_required_x" for="_systemfield_email">Email</label><input id="_systemfield_email" type="email"></div>
<div class="_fieldEntry_x"><label class="_required_x" for="c1">Confirm your email</label><input id="c1" type="text"></div><div class="_fieldEntry_x"><label class="_required_x" for="_systemfield_resume">Resume</label><input type="file" id="_systemfield_resume"></div>
<fieldset class="_fieldEntry_x"><label class="_label_x _required_x">If yes, what is your preferred work arrangement?</label>${['I prefer to work remotely in the UK', 'I prefer to work from your London office', 'A mix / no preference'].map((t, i) => `<div><input type="radio" name="w" id="w${i}"><label for="w${i}">${t}</label></div>`).join('')}</fieldset></form>
<script>window.__af = 0; window.__cv = 0; document.addEventListener('change', (e) => { if (e.target.id === '_systemfield_resume') window.__cv++; if (e.target.id !== 'af') return; window.__af++; setTimeout(() => { document.getElementById('c1').value = ''; }, 1500); });</script></body></html>`;

(async () => {
  const b = await L.launch();
  const old = 'lazyWorkable:3:https://jobs.workable.com/view/oFLcEWzpWdK2LxL318Y41w/x', form = 'https://apply.workable.com/jolera/j/805AF78336/apply';
  let w = await workable(b, { heldCount: 1, wkResolved: form }, [old]); ok(w[w.length - 1] === form, 'Workable: put back after a pause, it goes on to the company form: ' + w.length);
  w = await workable(b, { heldCount: 2 }, [old, old + ':1']); ok(w[w.length - 1] === form, 'Workable: put back twice');
  w = await workable(b, {}, [old]); ok(w.length === 1, 'Workable: the same try never acts twice');

  const county = ['Select One', 'Carlow', 'Cavan', 'Clare'], langs = ['Deutsch (\u200fDeutschland)', 'English', 'Fran\u00e7ais (\u200fCanada)'];
  const [h1, h2] = await Promise.all([heard(b, [county], 3000), heard(b, [langs, ['Select One', 'Mobile', 'Non Mobile'], ['Select One', 'Mr', 'Ms'], county, ['Select One', 'Afghanistan', 'Albania', 'Algeria']], 4500)]);
  ok(h1 === 'Company Website', 'Workday: the county list is not this question\u2019s: ' + h1); ok(h2 === 'Company Website', 'Workday: five other lists open first: ' + h2);

  const p = await L.open(b, 'https://jobs.ashbyhq.com/doit/1/application', ashby, [], { resume_data: { personalInformation: { firstName: 'Alex', lastName: 'Example', email: 'alex@example.com', country: 'Ireland', city: 'Dublin' }, miscellaneous: {} } });
  for (const f of ['answerFix.js', 'pickFix.js', 'ghFix.js']) await p.addScriptTag({ path: ext + '/' + f });
  const a = await p.evaluate(async () => {
    const give = (id) => { const own = window.__lazyPick.own; window.__lazyPick.own = () => true; const e = document.getElementById(id), dt = new DataTransfer(); dt.items.add(new File(['x'], 'cv.pdf')); e.files = dt.files; for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); window.__lazyPick.own = own; };
    give('af'); give('_systemfield_resume');
    const kinds = ['Confirm your email', 'Confirm email address', 'Re-enter your email', 'Email of your manager', 'Confirm your notice period'].map((q) => window.__lazyGhFix.contactKind(q));
    await window.__lazyGhFix.assist('test'); await new Promise((r) => setTimeout(r, 2500));
    return { af: window.__af, cv: window.__cv, kinds, c: document.getElementById('c1').value, w: (document.querySelector('input[name=w]:checked') || {}).id || '' };
  });
  ok(a.af === 0 && a.cv === 1, 'Ashby: the CV goes to Resume only, never to the autofill box ' + JSON.stringify([a.af, a.cv]));
  ok(a.c === 'alex@example.com', 'Ashby: "Confirm your email" is filled and stays: ' + a.c); ok(a.kinds.join() === 'email,email,email,,', 'only your own e-mail: ' + a.kinds);
  ok(a.w === 'w2', 'Ashby: work arrangement, "no preference" ' + a.w);
  const user = await p.evaluate(() => { window.__lazyPick.own = () => false; const e = document.getElementById('af'), dt = new DataTransfer(); dt.items.add(new File(['x'], 'cv.pdf')); e.files = dt.files; e.dispatchEvent(new Event('change', { bubbles: true })); return window.__af; });
  ok(user === 1, 'Ashby: what is not LazyApply\u2019s own is left alone'); await p.close();

  // ---- Oracle: whose code is it
  if (fs.existsSync(ext + '/oracleCode.js')) {
    global.self = {}; global.chrome = { runtime: { id: 'x', onMessage: { addListener() {} } } }; require(ext + '/oracleCode.js');
    const pick = self.LazyOracleCode.pickCode, m = (from, subject, text) => ({ from, subject, text });
    const body = (c) => 'Hello, please confirm your identity using the one-time pass code : ' + c + ' It expires in 10 minutes. Ref 2026.';
    const S = m('Sainsburys.Talent@myhr.sainsburys.co.uk Sainsburys Recruitment', "Let's confirm your identity", body('111222')), E = m('edel.fa.sender@workflow.email.us-phoenix-1.ocs.oraclecloud.com', 'Confirm your identity', body('333444')), H = m('no-reply@myclickh.hermes.com', 'Confirmez votre identit\u00e9', 'Votre code : 555666');
    ok(pick([S, E, H], 'edel', 'Emerson', [], false) === '333444', 'Oracle: by the sender\u2019s site'); ok(pick([E, S, H], 'hdhe', "Sainsbury's", [], false) === '111222', 'Oracle: by the company name'); ok(pick([S, H], 'x', 'Herm\u00e8s', [], false) === '555666', 'Oracle: French, accents');
    ok(pick([S], 'eism', 'Nottingham City Council', [], false) === '', 'Oracle: another company\u2019s code is never typed'); ok(pick([S], 'eism', 'Nottingham City Council', [], true) === '111222', 'Oracle: the only one, and nobody else waits');
    ok(pick([S, E], 'eism', 'Nottingham City Council', [], true) === '', 'Oracle: two that could be it: none'); ok(pick([E], 'edel', '', ['333444'], true) === '', 'Oracle: a used code is not given twice');
    ok(pick([m('no-reply@us.greenhouse-mail.io', 'Security code for your application', 'Copy this code 06692249 into the field'), m('hr@x.com', 'Thanks for applying: Identity Engineer', 'We got it. Job 210814')], 'x', '', [], true) === '', 'Oracle: other e-mails are no code');
    // a stand-in Gmail: a search page, two threads, the newest message last
    const g = await b.newPage();
    await g.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: `<html><head><title>Inbox - alex@example.com - Gmail</title></head><body><input name="q"><div role="main" id="m"></div><script>
      const T = { t1: ['Confirm your identity', 'edel.fa.sender@workflow.x', ['pass code : 999000', 'one-time pass code : 333444']], t2: ["Let's confirm your identity", 'talent@sainsburys.co.uk', ['pass code : 111222']] };
      const draw = () => { const h = decodeURIComponent(location.hash.replace(/\\+/g, ' ')), s = /^#search\\/([^]*?)(?:\\/(t\\d))?$/.exec(h); if (!s) return; document.querySelector('input').value = s[1]; const m = document.getElementById('m'); m.innerHTML = ''; setTimeout(() => { if (s[2]) { const [sub, from, l] = T[s[2]]; m.innerHTML = '<h2 class="hP">' + sub + '</h2>' + l.map((x) => '<div class="adn"><span email="' + from + '">Sender</span><div class="a3s">' + x + '</div></div>').join(''); } else m.innerHTML = '<table>' + Object.keys(T).map((k) => '<tr class="zA"><td><span data-legacy-thread-id="' + k + '">' + T[k][0] + '</span></td></tr>').join('') + '</table>'; }, 400); };
      addEventListener('hashchange', draw);</script></body></html>` }));
    await g.goto('https://mail.google.com/mail/?authuser=alex%40example.com');
    const r = await g.evaluate('(' + self.LazyOracleCode.readGmail.toString() + ')("{subject:identity} after:1798740000")');
    ok(r.state === 'read' && r.mails.length === 2 && pick(r.mails, 'edel', 'Emerson', [], false) === '333444', 'Oracle: read in Gmail, the newest of the conversation');
    await g.close(); const n = await b.newPage(); await n.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: 'Sign in' })); await n.goto('https://accounts.google.com/'); ok((await n.evaluate('(' + self.LazyOracleCode.readGmail.toString() + ')("x")')).state === 'nosign', 'Oracle: Gmail signed out is said so');
    ok(/importScripts\("oracleCode\.js"\)/.test(fs.readFileSync(ext + '/background.js', 'utf8')), 'loaded in the background');
  } else ok(false, 'no reader for Oracle codes');
  await b.close(); L.done('run31dec');
})();
