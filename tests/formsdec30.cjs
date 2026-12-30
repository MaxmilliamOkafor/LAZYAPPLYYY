/* Max's run of 30 Dec 2026 (456 jobs): SmartRecruiters' drawn Yes / No buttons were not seen (21 jobs), Oracle's e-mail page keeps Next
   outside its form, its "Continue" can lead back to the ad, a limit of 150 characters is told only after typing, Breezy says you applied
   before, date boxes refused "30 January 2027", and a US citizen was said to need sponsorship. Usage: node tests/formsdec30.cjs <ext> */
const L = require('./_lib.cjs'), { ok } = L, path = require('path'); const ext = process.argv[2] || path.resolve(__dirname, '../LazyApply-improved');
const PANEL = '<div id="autoFillTemplate"><button>Pause</button><button>Skip</button></div>';
const spark = (role) => `<html lang="en"><body><h1>Analyst</h1>${PANEL}<sr-screening-questions-form style="display:block">
<spl-radio-group id="g1" ${role ? 'required' : ''}><span slot="label-content">Are you authorised to work in Ireland?${role ? '' : ' *'}</span><spl-radio label="Yes"></spl-radio><spl-radio label="No"></spl-radio></spl-radio-group>
<spl-radio-group id="g2" required><span slot="label-content">Do you have experience with stakeholder management?</span><spl-radio></spl-radio><spl-radio></spl-radio></spl-radio-group>
<label><input type="checkbox" id="c1" required> You declare that you have read and agree to the privacy notice of Acme.*</label><input type="email" id="em" value="alex@example.com"><button data-test="footer-submit" type="button">Submit</button></sr-screening-questions-form>
<script>window.__n=[];const W=['Yes','No'];
customElements.define('spl-radio-group',class extends HTMLElement{connectedCallback(){const r=this.attachShadow({mode:'open'});r.innerHTML='<style>:host{display:block}</style><fieldset role="radiogroup"><legend><slot name="label-content"></slot><span aria-hidden="true">*</span></legend><slot></slot></fieldset>';}});
customElements.define('spl-radio',class extends HTMLElement{connectedCallback(){if(this.shadowRoot)return;const r=this.attachShadow({mode:'open'});${role ? "this.setAttribute('role','radio');this.setAttribute('aria-checked','false');" : ''}const w=this.getAttribute('label')||W[[...this.parentNode.querySelectorAll('spl-radio')].indexOf(this)];
r.innerHTML='<style>:host{display:block}</style><label><input type="radio" style="opacity:0;position:absolute"><span class="c-spl-form-field-label-wrapper">'+w+'</span></label>';
r.querySelector('input').addEventListener('change',()=>{for(const x of this.parentNode.querySelectorAll('spl-radio')){const on=x===this;x.shadowRoot.querySelector('input').checked=on;if(x.hasAttribute('role'))x.setAttribute('aria-checked',String(on));}this.parentNode.dataset.v=w;});}});
document.querySelector('[data-test=footer-submit]').onclick=()=>{window.__n.push('submit');window.__got={g1:g1.dataset.v,g2:g2.dataset.v,c:c1.checked};if(!g1.dataset.v||!g2.dataset.v||!c1.checked)return;document.querySelector('sr-screening-questions-form').remove();document.body.insertAdjacentHTML('beforeend','<oc-success-page-content style="display:block"><h2>Thanks for applying</h2></oc-success-page-content>');};
</script></body></html>`;
const oracle = `<html lang="en"><body><h1>FinOps Analyst</h1>${PANEL}<div id="app"></div><script>window.__n=[];const app=document.getElementById('app');
const last=()=>{app.innerHTML='<div class="apply-flow"><form onsubmit="return false"><label for="ln">Last Name</label><input id="ln" required><label for="why">How do they know you?</label><textarea id="why" name="why" required></textarea><p id="er"></p></form><button type="button" class="apply-flow-pagination__submit-button" id="sb">SUBMIT</button></div>';
why.addEventListener('input',()=>{er.textContent=why.value.length>150?'Enter a maximum of 150 characters.':'';});sb.onclick=()=>{window.__n.push('SUBMIT');window.__got={ln:ln.value,why:why.value};if(!ln.value||!why.value||why.value.length>150)return;app.innerHTML='<p>Thank you for applying</p>';};};
const mail=(second)=>{app.innerHTML='<form onsubmit="return false"><label for="em">What\\'s your email?</label><input id="em" name="primary-email" type="email" required><label><input type="checkbox" id="legal" required>I agree with the terms and conditions</label></form><div class="foot"><button type="button" id="nx">Next</button></div>';
nx.onclick=()=>{if(!em.value||!legal.checked)return;window.__n.push('Next');app.innerHTML='';setTimeout(()=>{if(second)return last();app.innerHTML='<div role="dialog"><p>This job is on another of our sites.</p><button type="button" id="ct">CONTINUE</button></div>';ct.onclick=()=>{window.__n.push('CONTINUE');history.pushState(null,'','/hcmUI/CandidateExperience/en/sites/CX_2001/job/9');ad();};},1200);};};
const ad=()=>{app.innerHTML='<p>Acme is hiring an analyst.</p><button type="button" class="apply-now-button" id="ap">APPLY NOW</button>';ap.onclick=()=>{window.__n.push('APPLY');history.pushState(null,'',location.pathname+'/easy-apply/email');mail(true);};};
mail(false);</script></body></html>`;
const breezy = `<html lang="en"><body><h1>Product Manager</h1>${PANEL}<form name="form" onsubmit="return false"><h3>Full Name*</h3><input name="cName" type="text" required><h3>Email Address*</h3><input name="cEmail" type="email" required><button class="button apply" type="submit" id="sb">Submit Application</button><p id="m"></p></form>
<script>window.__n=[];sb.onclick=()=>{window.__n.push('submit');m.textContent="It looks like maybe you've already applied to this job?";};</script></body></html>`;
async function go(b, url, html) {
  const p = await b.newPage(), errs = [], asked = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.route('**/*', (r) => {
    if (r.request().resourceType() === 'document') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
    let body = '{}';
    if (/saveQuestionsV2/.test(r.request().url()) && r.request().method() === 'POST') { const q = JSON.parse(r.request().postData()).questions; asked.push(...q); body = JSON.stringify({ answers: q.map((x) => ({ id: x.id, answer: (x.options || []).includes('Yes') ? 'Yes' : 'Professional colleague from roles across software engineering, data and AI projects. Collaborated on architecture, product delivery and operationalising ML systems for years.' })) }); }
    return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body });
  });
  await p.addInitScript((u) => {
    const S = { automationTabId: 7, token: 't', resumeMeta: { resumeId: 'r1' }, applicationSessionId: 's1', applicationState: { isAutomationActive: true, currentIndex: 0, links: [{ url: u, title: 'Analyst', companyName: 'Acme' }, { url: 'https://example.com/next' }] } }; window.__S = S;
    window.chrome = { runtime: { id: 'x', lastError: null, onMessage: { addListener() {} }, sendMessage(m, cb) { const a = m.type === 'GET_CURRENT_TAB' ? { tabId: 7 } : m.method === 'getFile' ? { arrayBuffer: [1, 2, 3], fileName: 'cv.pdf', type: 'application/pdf' } : { success: true }; if (cb) setTimeout(() => cb(a), 1); return Promise.resolve(a); } }, storage: { onChanged: { addListener() {} }, local: { get(k, cb) { const r = JSON.parse(JSON.stringify(S)); if (cb) { cb(r); return; } return Promise.resolve(r); }, set(o, cb) { Object.assign(S, JSON.parse(JSON.stringify(o))); cb && cb(); return Promise.resolve(); }, remove(k, cb) { cb && cb(); return Promise.resolve(); } } } };
    globalThis.__lazyResumeFetch = async () => ({ ok: true, json: async () => ({ data: { resumeId: 'r1', resumeName: 'P', location: 'https://x.test/cv.pdf', originalname: 'cv.pdf', resume_data: { personalInformation: { firstName: 'Alex', lastName: 'Example', email: 'alex@example.com', country: 'Ireland', city: 'Dublin', citizenship: 'Ireland' }, miscellaneous: { authorisedToWork: ['Ireland', 'European Union'] } } } }) });
  }, url);
  await p.goto(url); await p.addScriptTag({ path: ext + '/answerFix.js' }); await p.addScriptTag({ path: ext + '/atsMulti.js' });
  let st; for (let i = 0; i < 160; i++) { await p.waitForTimeout(500); st = await p.evaluate(() => ({ s: window.__S.applicationState.links[0].status, e: window.__S.applicationState.links[0].error, n: window.__n, got: window.__got })); if (/completed|failed|skipped/.test(st.s)) break; }
  await p.close(); st.errs = errs; st.asked = asked; return st;
}
(async () => {
  const b = await L.launch(), SR = 'https://jobs.smartrecruiters.com/oneclick-ui/company/Acme/publication/1/screening';
  const [a, r, o, z] = await Promise.all([go(b, SR, spark(false)), go(b, SR, spark(true)), go(b, 'https://fa-x.fa.ocs.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/9/easy-apply/email', oracle), go(b, 'https://acme.breezy.hr/p/1-product-manager/apply', breezy)]);
  for (const [k, x] of [['SmartRecruiters', a], ['SmartRecruiters, role=radio', r]]) {
    console.log(k, JSON.stringify({ ...x, asked: x.asked.map((q) => [q.question, q.options]) }));
    ok(x.s === 'completed' && x.n.length === 1, k + ': sent, Submit pressed once'); ok((x.got || {}).g1 === 'Yes' && (x.got || {}).g2 === 'Yes', k + ': the drawn Yes / No questions are answered');
    const q = x.asked.find((y) => /stakeholder/.test(y.question)); ok(q && q.options.join() === 'Yes,No', k + ': asked with its own words and choices'); ok(!x.errs.length, k + ': no page error');
  }
  console.log('Oracle', JSON.stringify({ ...o, asked: 0 })); ok(o.s === 'completed', 'Oracle: sent'); ok((o.n || []).join() === 'Next,CONTINUE,APPLY,Next,SUBMIT', 'Oracle: Next outside the form, the ad opened again, Submit once');
  ok((o.got || {}).why && o.got.why.length <= 150 && /\.$/.test(o.got.why), 'Oracle: shortened to 150 characters at a sentence');
  console.log('Breezy', JSON.stringify({ ...z, asked: 0 })); ok(z.s === 'skipped' && /already applied/i.test(z.e || ''), 'Breezy: counted as already applied');
  const p = await L.open(b, 'https://jobs.lever.co/acme/1/apply', '<html><body><form><input id="d" type="date"></form></body></html>', [ext + '/answerFix.js']);
  const x = await p.evaluate(() => {
    const A = window.__lazyAnswers, prof = { resume_data: { personalInformation: { firstName: 'Alex', country: 'Ireland', city: 'Dublin', citizenship: 'Ireland' }, miscellaneous: { authorisedToWork: ['Ireland', 'European Union'], noticePeriod: '1 month' } } }, out = { w: A.startDate().getTime() };
    const one = (k, q) => { A.fix([q], prof); out[k] = q.answer; };
    one('de', { type: 'date', question: 'Wann könntest du unter Berücksichtigung deiner aktuellen Kündigungsfrist frühestens bei uns starten?', answer: '01/07/2027' });
    one('iso', { type: 'date', question: 'Frühestmöglicher Starttermin', answer: '2027-01-07', element: document.getElementById('d') });
    one('ph', { type: 'text', question: 'Earliest Start Date', placeholder: 'MM/DD/YYYY', answer: '01/07/2027' }); one('txt', { type: 'text', question: 'Earliest Start Date', answer: 'x' });
    one('fr', { type: 'text', question: 'Quelles sont vos dates de disponibilité pour débuter le poste ?', answer: '' });
    out.start = A.isStartQuestion('Quelles sont vos dates de disponibilité pour débuter le poste ?'); out.not = A.isStartQuestion('Startdatum Ihrer letzten Ausbildung education') || A.isStartQuestion('Quelle est votre date de naissance ?');
    one('permit', { type: 'textarea', question: "Êtes-vous actuellement déjà autorisé(e) à travailler en France, ou aurez-vous besoin d'obtenir une autorisation de travail ?", answer: 'Autorisation de travail à obtenir' });
    one('permitUS', { type: 'textarea', question: 'Êtes-vous déjà autorisé(e) à travailler au Brésil ?', answer: 'Non' });
    one('egen', { type: 'radio', question: 'Are you a US citizen, permanent resident, on OPT, or do you require sponsorship to work in the US? ✱', options: ['US Citizen', 'Permanent Resident', 'OPT', 'Require Sponsorship'], answer: 'Require Sponsorship' });
    return out;
  });
  const w = new Date(x.w), P = (n) => String(n).padStart(2, '0'), mdy = P(w.getMonth() + 1) + '/' + P(w.getDate()) + '/' + w.getFullYear(), iso = w.getFullYear() + '-' + P(w.getMonth() + 1) + '-' + P(w.getDate());
  console.log(JSON.stringify(x)); ok(x.de === mdy, 'German start date: ' + mdy); ok(x.iso === iso, 'a real date box: ' + iso); ok(x.ph === mdy, 'a box that shows MM/DD/YYYY'); ok(/^\d+ \w+ \d{4}$/.test(x.txt), 'a plain text box keeps the written date');
  ok(x.start && !x.not, 'French start question known, others not mistaken'); ok(/déjà autorisé/.test(x.permit) && !/obtenir/.test(x.permit), 'free to work in France: said so'); ok(!/autorisé à y/.test(x.permitUS || ''), 'not claimed for a country it is not true of');
  out(x); await b.close(); L.done('formsdec30');
  function out(v) { ok(v.egen === (process.env.US === '0' ? 'Require Sponsorship' : 'US Citizen'), 'a US citizen is a US citizen: ' + v.egen); }
})();
