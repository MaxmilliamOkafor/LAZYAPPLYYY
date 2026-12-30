/* Oracle: "Uploading..." is the CV going up, not a refusal (Max's 30 Dec run: American Express was left with
   "oracle did not accept the form: Uploading..."). Usage: node tests/oracleupload.cjs <ext> */
const L = require('./_lib.cjs'), { ok } = L, path = require('path'); const ext = process.argv[2] || path.resolve(__dirname, '../LazyApply-improved');
const html = (mode) => `<html><body><h1>Credit Risk Manager</h1><div class="apply-flow"><form onsubmit="return false">
 <label for="fn">First name*</label><input id="fn" required><label for="ln">Last name*</label><input id="ln" required><label for="em">Email*</label><input id="em" type="email" required>
 <div class="file-upload"><div role="alert" id="up">Uploading...</div></div></form>
 <button class="apply-flow-pagination__submit-button" type="button">Submit</button></div>
<script>window.__n=[];const up=document.getElementById('up');setTimeout(()=>{up.textContent='${mode === 'bad' ? 'The file is too large.' : ''}'},16000);
document.querySelector('button').addEventListener('click',()=>{window.__n.push(up.textContent);if(up.textContent)return;setTimeout(()=>{document.querySelector('.apply-flow').remove();document.body.insertAdjacentHTML('beforeend','<p>Thank you for applying</p>')},800)});</script></body></html>`;
async function go(b, mode) {
  const url = 'https://egug.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/1/apply/section/1', p = await b.newPage();
  await p.route('**/*', (r) => (r.request().resourceType() === 'document' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html(mode) }) : r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' })));
  await p.addInitScript((u) => {
    const S = { automationTabId: 7, token: 't', resumeMeta: { resumeId: 'r1' }, applicationSessionId: 's1', applicationState: { isAutomationActive: true, currentIndex: 0, links: [{ url: u, title: 'Credit Risk Manager', companyName: 'Acme' }, { url: 'https://example.com/next' }] } }; window.__S = S;
    window.chrome = { runtime: { id: 'x', lastError: null, onMessage: { addListener() {} }, sendMessage(m, cb) { const a = m.type === 'GET_CURRENT_TAB' ? { tabId: 7 } : { success: true }; if (cb) setTimeout(() => cb(a), 1); return Promise.resolve(a); } }, storage: { onChanged: { addListener() {} }, local: { get(k, cb) { const o = {}; [].concat(k).forEach((x) => { if (x in S) o[x] = JSON.parse(JSON.stringify(S[x])); }); if (cb) setTimeout(() => cb(o), 1); return Promise.resolve(o); }, set(o, cb) { Object.assign(S, JSON.parse(JSON.stringify(o))); if (cb) setTimeout(cb, 1); return Promise.resolve(); }, remove(k, cb) { [].concat(k).forEach((x) => delete S[x]); if (cb) setTimeout(cb, 1); return Promise.resolve(); } } } };
    globalThis.__lazyResumeFetch = async () => ({ ok: true, json: async () => ({ data: { resumeId: 'r1', resumeName: 'P', resume_data: { personalInformation: { firstName: 'Alex', lastName: 'Example', email: 'alex@example.com', country: 'Ireland', city: 'Galway' } } } }) });
  }, url);
  await p.goto(url); await p.addScriptTag({ path: ext + '/answerFix.js' }); await p.addScriptTag({ path: ext + '/atsMulti.js' });
  let st; for (let i = 0; i < 150; i++) { await p.waitForTimeout(500); st = await p.evaluate(() => ({ s: window.__S.applicationState.links[0].status, e: window.__S.applicationState.links[0].error || window.__S.applicationState.links[0].failedReason, n: window.__n })); if (/completed|failed|skipped/.test(st.s)) break; }
  await p.close(); return st;
}
(async () => {
  const b = await L.launch(); const [a, z] = await Promise.all([go(b, 'good'), go(b, 'bad')]);
  ok(a.s === 'completed', 'the form is sent once the CV is up', a); console.log(JSON.stringify(a));
  ok(a.n.length === 1 && a.n[0] === '', 'Submit is pressed after the upload, once');
  ok(z.s === 'failed', 'a real upload error still ends the job'); console.log(JSON.stringify(z));
  await b.close(); L.done('oracleupload');
})();
