/* Oracle, from the e-mail page on (Max, 30 Dec 2026: 1 of 38 marked sent, 13 pauses of the whole run). The next step takes 6 s to draw and
   LazyApply's own Pause is on the page; long answers are drawn twice; a code e-mailed to you ends the job; "manually" opens the short form.
   Usage: node tests/oracleflow.cjs <ext> */
const L = require('./_lib.cjs'), { ok } = L, path = require('path'); const ext = process.argv[2] || path.resolve(__dirname, '../LazyApply-improved');
const twin = (id, q) => `<div class="input-row"><label for="${id}">${q}</label><div class="w"><textarea id="${id}" name="${id}" required></textarea><textarea></textarea></div></div>`;
const html = (mode) => `<html lang="en"><body><h1>Job application form</h1>
<div id="autoFillTemplate"><button id="control-pause-button-automation" onclick="window.__paused=(window.__paused||0)+1">Pause</button><button>Skip</button><button>Quit</button></div>
<div class="apply-flow"><form id="f1" onsubmit="return false"><p>Thank you for your interest in Acme.</p><label for="em">Email Address</label><input id="em" name="primary-email" type="email" required><label><input type="checkbox" id="legal" required>I agree with the terms and conditions</label>
${mode === 'short' ? '<button type="submit" class="apply-flow-pagination__submit-button" id="nx">Next</button>' : '<button type="submit" class="apply-flow-pagination__button--primary" id="nx">NEXT</button>'}</form></div>
<script>window.__n = [];
const flow = document.querySelector('.apply-flow');
const main = () => { flow.innerHTML = \`<p>You have applied filters</p><form id="f2" onsubmit="return false"><label for="im">Import your profile from resume</label><input type="file" id="im"><label for="ln">Last Name</label><input id="ln" required><label for="fn">First Name</label><input id="fn" required><label for="up">Upload Resume</label><input type="file" id="up" required>
${twin('q1', 'What are your compensation expectations?')}${twin('q2', 'Tell us why you want this job')}
<div class="dob"><span>Date of Birth</span><label for="dm">Month</label><input id="dm"><label for="dy">Year</label><input id="dy"></div>
<fieldset><legend>Select the races you identify with.</legend><label><input type="checkbox" name="r" value="a">Asian</label><label><input type="checkbox" name="r" value="b">Black or African American</label></fieldset>
<div role="alert">The form Address form loaded</div></form><button class="apply-flow-pagination__submit-button" type="button" id="sb">SUBMIT</button>\`;
  document.querySelectorAll('.w').forEach((w) => { const [a, b] = w.querySelectorAll('textarea'); a.addEventListener('input', () => (b.value = a.value)); b.addEventListener('input', () => (a.value = b.value)); });
  document.getElementById('im').addEventListener('change', () => (window.__imported = true));
  document.getElementById('sb').addEventListener('click', () => { window.__n.push('SUBMIT'); const v = (i) => document.getElementById(i).value; window.__got = { ln: v('ln'), fn: v('fn'), up: document.getElementById('up').files.length, q1: v('q1'), q2: v('q2'), dm: v('dm'), dy: v('dy'), race: document.querySelectorAll('input[name=r]:checked').length }; if (!v('ln') || !v('q1')) return; flow.innerHTML = ''; setTimeout(() => (flow.innerHTML = '<p>Thank you for applying</p>'), 900); }); };
document.getElementById('nx').addEventListener('click', () => { if (!em.value || !legal.checked) return; window.__n.push('NEXT'); flow.innerHTML = '';
  if (${JSON.stringify(mode)} === 'code') return setTimeout(() => (flow.innerHTML = '<form><p>We sent a code</p>' + [1,2,3,4,5,6].map((i) => '<input id="c' + i + '" aria-label="Enter verification code digit ' + i + ' of six." type="text" maxlength="1" required>').join('') + '</form><button type="submit" class="apply-flow-pagination__button--primary">VERIFY</button>'), 3000);
  if (${JSON.stringify(mode)} === 'short') return setTimeout(() => { flow.innerHTML = '<p>Choose how you would like to fill out your application form.</p><p>You can also <a href="#" id="man">manually fill out your application</a>.</p>'; document.getElementById('man').addEventListener('click', (e) => { e.preventDefault(); window.__n.push('manual'); flow.innerHTML = ''; setTimeout(main, 1500); }); }, 2500);
  setTimeout(main, 6000); });
</script></body></html>`;
async function go(b, mode) {
  const url = 'https://egug.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/1/apply/email', p = await b.newPage(), errs = [], asked = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.route('**/*', (r) => {
    if (r.request().resourceType() === 'document') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: html(mode) });
    let body = '{}';
    if (/saveQuestionsV2/.test(r.request().url()) && r.request().method() === 'POST') { const q = JSON.parse(r.request().postData()).questions; asked.push(...q.map((x) => x.question)); body = JSON.stringify({ answers: q.map((x) => ({ id: x.id, answer: /month/i.test(x.question) ? 'January' : /year/i.test(x.question) ? '2026' : /race/i.test(x.question) ? ['Black or African American'] : 'I am a software engineer.' })) }); }
    return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body });
  });
  await p.addInitScript((u) => {
    const S = { automationTabId: 7, token: 't', resumeMeta: { resumeId: 'r1' }, applicationSessionId: 's1', applicationState: { isAutomationActive: true, currentIndex: 0, links: [{ url: u, title: 'Risk Manager', companyName: 'Acme' }, { url: 'https://example.com/next' }] } }; window.__S = S;
    window.chrome = { runtime: { id: 'x', lastError: null, onMessage: { addListener() {} }, sendMessage(m, cb) { const a = m.type === 'GET_CURRENT_TAB' ? { tabId: 7 } : m.method === 'getFile' ? { arrayBuffer: [1, 2, 3], fileName: 'cv.pdf', type: 'application/pdf' } : { success: true }; if (cb) setTimeout(() => cb(a), 1); return Promise.resolve(a); } }, storage: { onChanged: { addListener() {} }, local: { get(k, cb) { const r = JSON.parse(JSON.stringify(S)); if (cb) { cb(r); return; } return Promise.resolve(r); }, set(o, cb) { Object.assign(S, JSON.parse(JSON.stringify(o))); cb && cb(); return Promise.resolve(); }, remove(k, cb) { cb && cb(); return Promise.resolve(); } } } };
    globalThis.__lazyResumeFetch = async () => ({ ok: true, json: async () => ({ data: { resumeId: 'r1', resumeName: 'P', location: 'https://x.test/cv.pdf', originalname: 'cv.pdf', resume_data: { personalInformation: { firstName: 'Alex', lastName: 'Example', email: 'alex@example.com', country: 'Ireland', city: 'Dublin' }, miscellaneous: { expectedSalaryAmount: '60000', expectedSalaryCurrency: 'EUR' } } } }) });
  }, url);
  await p.goto(url); await p.addScriptTag({ path: ext + '/answerFix.js' }); await p.addScriptTag({ path: ext + '/atsMulti.js' });
  let st; for (let i = 0; i < 190; i++) { await p.waitForTimeout(500); st = await p.evaluate(() => ({ s: window.__S.applicationState.links[0].status, e: window.__S.applicationState.links[0].error, n: window.__n, got: window.__got, paused: window.__paused || 0, imported: !!window.__imported })); if (/completed|failed|skipped/.test(st.s)) break; }
  await p.close(); st.errs = errs; st.asked = asked; return st;
}
(async () => {
  const b = await L.launch(); const [a, c, s] = await Promise.all([go(b, 'long'), go(b, 'code'), go(b, 'short')]);
  for (const x of [a, c, s]) { console.log(JSON.stringify(x)); ok(!x.paused, 'its own Pause is never pressed'); ok(!x.errs.length, 'no page error'); }
  for (const [k, x] of [['long form', a], ['short form', s]]) {
    const g = x.got || {};
    ok(x.s === 'completed' && x.n.filter((y) => y === 'SUBMIT').length === 1, k + ': waited for, filled, sent once');
    ok(g.ln === 'Example' && g.fn === 'Alex' && g.up === 1, k + ': your name and CV'); ok(!x.imported, k + ': the CV is not given to the box that redraws the form');
    ok(/60.?000/.test(g.q1 || '') && !/software/.test(g.q1), k + ': the salary stays the salary'); ok(!x.asked.includes(''), k + ': the copy without a name is no question');
    ok(g.dm === '' && g.dy === '', k + ': no invented date of birth'); ok(g.race === 0, k + ': race left empty');
  }
  ok(s.n.includes('manual'), 'short form: "manually" chosen');
  ok(c.s === 'skipped' && /code/.test(c.e || ''), 'an e-mailed code: skipped, with the reason'); ok(c.n.length === 1, 'nothing pressed after it');
  await b.close(); L.done('oracleflow');
})();
