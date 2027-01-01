/* Job Genie makes this job's CV while SmartRecruiters' form is filled (Max's run, 31 Dec 2026: of 26 sent, 12 had the tailored CV; on
   several the general one was sent beside it as another document). Next and Submit wait for the tailored CV, and once it is on the form
   the general one is not put in again. Usage: node tests/tailorstays.cjs <ext> */
const L = require('./_lib.cjs'), { ok } = L, path = require('path'); const ext = process.argv[2] || path.resolve(__dirname, '../LazyApply-improved');
const html = (lang, parsed) => `<html lang="${lang}"><body><h1>Client Manager</h1>
<div id="autoFillTemplate"><button id="control-pause-button-automation" onclick="window.__paused=(window.__paused||0)+1">Pause</button><button>Skip</button><button>Quit</button></div>
<oc-oneclick-form></oc-oneclick-form>
<script>
window.__n = [];
// Job Genie: the mark from the start, the tailored CV after JG_MS, the mark down.
const beat = setInterval(() => document.documentElement.setAttribute('data-jobgenie-tailor', 'working|' + Date.now()), 300);
setTimeout(() => { const z = document.querySelector('#resume') || document.querySelector('#file'); const i = z && (z.shadowRoot ? z.shadowRoot.querySelector('input') : z); if (i) { const d = new DataTransfer(); d.items.add(new File(['%PDF'], 'Alex_Client_Manager_CV.pdf', { type: 'application/pdf' })); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true, composed: true })); window.__tailoredAt = Date.now(); } setTimeout(() => { clearInterval(beat); document.documentElement.setAttribute('data-jobgenie-tailor', 'done|' + Date.now()); }, 400); }, 45000);
const W = ${JSON.stringify(lang === 'de' ? { next: 'Weiter', send: 'Bewerbung absenden', land: 'Land / Region', city: 'Stadt', code: 'Ländercode', ie: 'Irland' } : { next: 'Next', send: 'Submit', land: 'Country/Region', city: 'City', code: 'Country code', ie: 'Ireland' })};
const comp = (tag, fn) => customElements.define(tag, class extends HTMLElement { connectedCallback() { if (this.shadowRoot) return; const r = this.attachShadow({ mode: 'open' }); fn(this, r); } });
let uid = 0;
comp('spl-button', (h, r) => { r.innerHTML = '<style>:host{display:inline-block}</style><button><span><slot></slot></span></button>'; });
comp('spl-select-option', (h, r) => { r.innerHTML = '<style>:host{display:block}</style><div class="opt"><slot></slot></div>'; r.querySelector('.opt').addEventListener('click', () => h.dispatchEvent(new CustomEvent('pick', { bubbles: true, composed: true }))); });
comp('spl-input', (h, r) => { const id = h.id || 'spl-form-element_' + (++uid); r.innerHTML = '<style>:host{display:block}</style><label for="' + id + '">' + h.getAttribute('label') + (h.hasAttribute('required') ? '*' : '') + '</label><input id="' + id + '" type="' + (h.getAttribute('type') || 'text') + '"' + (h.hasAttribute('required') ? ' required' : '') + '>'; });
comp('spl-textarea', (h, r) => { const id = h.id; r.innerHTML = '<label for="' + id + '">' + h.getAttribute('label') + '</label><textarea id="' + id + '"></textarea>'; });
comp('spl-dropzone', (h, r) => { r.innerHTML = '<label for="f' + (++uid) + '">Choose a file or drop it here</label><input type="file" id="f' + uid + '">'; const wire = (x) => x.addEventListener('change', () => { const i = r.querySelector('input'); if (!i.files.length) return; (window.__files = window.__files || []).push(h.id + ':' + i.files[0].name); h.dataset.got = i.files.length; if (h.id === 'resume' && !document.getElementById('others')) { const o = document.createElement('spl-dropzone'); o.id = 'others'; h.after(o); } setTimeout(() => { const n = r.querySelector('input').cloneNode(); r.querySelector('input').replaceWith(n); wire(n); }, 300); }); wire(r.querySelector('input')); });
// A list you search in: rows come from the server; only a pick counts.
comp('spl-autocomplete', (h, r) => {
  const id = 'spl-form-element_' + (++uid), rows = JSON.parse(h.dataset.rows);
  r.innerHTML = '<style>:host{display:block}</style><spl-internal-form-field></spl-internal-form-field><div slot="menu" hidden></div>';
  const f = r.querySelector('spl-internal-form-field'), si = document.createElement('div'); f.appendChild(si); const sr = si.attachShadow({ mode: 'open' });
  sr.innerHTML = '<label for="' + id + '">' + h.getAttribute('label') + '*</label><input id="' + id + '" type="text" role="combobox" aria-haspopup="listbox" aria-expanded="false" required>';
  const i = sr.querySelector('input'), m = r.querySelector('div[slot=menu]'); if (h.dataset.value) i.value = h.dataset.value; let t;
  const close = () => { m.hidden = true; i.setAttribute('aria-expanded', 'false'); };
  const draw = () => { clearTimeout(t); t = setTimeout(() => { const q = i.value.toLowerCase().split(/[ ,]+/).filter(Boolean); const l = rows.filter((x) => q.every((w) => x.toLowerCase().includes(w))); m.innerHTML = ''; for (const x of l) { const o = document.createElement('spl-select-option'); o.innerHTML = '<div class="c-spl-autocomplete-default-option"><b>' + x.split(',')[0] + '</b>' + x.slice(x.split(',')[0].length) + '</div>'; o.addEventListener('pick', () => { i.value = x; h.dataset.picked = x; close(); }); m.appendChild(o); } if (h.id === 'place') { const o = document.createElement('spl-select-option'); o.setAttribute('value', 'goToManualLocationMode'); o.innerHTML = '<div>Dublin not listed? Enter it by hand</div>'; o.addEventListener('pick', () => { window.__manual = true; }); m.insertBefore(o, m.firstChild); } m.hidden = false; i.setAttribute('aria-expanded', 'true'); }, 700); };
  i.addEventListener('input', () => { delete h.dataset.picked; draw(); }); i.addEventListener('click', () => { if (h.id !== 'place') draw(); }); i.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  i.addEventListener('change', () => { if (!h.dataset.picked && h.id === 'place') h.dataset.free = i.value; });
});
comp('spl-phone-field', (h, r) => {
  r.innerHTML = '<button id="spl-form-element_99" aria-label="' + W.code + '"><svg width="10" height="10"></svg></button><div id="m" hidden><label for="s1">Search by country/region or code</label><input id="s1" class="c-spl-dropdown-search__input" type="text"></div><label for="ph">Phone number*</label><input id="ph" type="tel" required>';
  const m = r.querySelector('#m'), b = r.querySelector('button'); b.setAttribute('aria-haspopup', 'listbox'); b.setAttribute('aria-expanded', 'false');
  for (const [n, c] of [['Iceland', '+354'], [W.ie, '+353'], ['Northern ' + W.ie, '+44']]) { const o = document.createElement('spl-select-option'); o.setAttribute('label', n); o.innerHTML = '<div><span>' + n + '</span> <span class="container-code">' + c + '</span></div>'; o.addEventListener('pick', () => { h.dataset.code = c; b.setAttribute('aria-label', W.code + ' ' + n); m.hidden = true; b.setAttribute('aria-expanded', 'false'); }); m.appendChild(o); }
  b.addEventListener('click', () => { window.__n.push('code'); m.hidden = !m.hidden; b.setAttribute('aria-expanded', String(!m.hidden)); });
});
const F = document.querySelector('oc-oneclick-form'), val = (s) => { const h = document.querySelector(s); const i = h && [...(h.shadowRoot || h).querySelectorAll('input,textarea')][0]; return i ? i.value : ''; };
const place = ${parsed} ? '<spl-autocomplete id="land" label="' + W.land + '" data-value="' + W.ie + '" data-picked="1" data-rows=\\'["' + W.ie + '","Italy"]\\'></spl-autocomplete><spl-input id="town" label="' + W.city + '" required></spl-input>' : '<spl-autocomplete id="place" label="' + W.city + '" data-rows=\\'["Dublin, OH, United States","Dublin, County Dublin, ' + W.ie + '","Dublin, CA, United States"]\\'></spl-autocomplete>';
F.innerHTML = '<spl-dropzone id="parse"></spl-dropzone><spl-input id="first-name-input" label="First name" required></spl-input><spl-input id="last-name-input" label="Last name" required></spl-input><spl-input id="email-input" type="email" label="Email" required></spl-input><spl-input id="confirm-email-input" type="email" label="Confirm your email" required></spl-input><div data-test="personal-info-location">' + place + '</div><spl-phone-field></spl-phone-field><spl-input id="linkedin-input" label="LinkedIn"></spl-input><spl-dropzone id="resume"></spl-dropzone><spl-textarea id="hiring-manager-message-input" label="Let the company know about your interest working there"></spl-textarea><spl-button data-test="footer-next">' + W.next + '</spl-button>';
const alertIt = (t) => { let e = document.querySelector('[role=alert]'); if (!e) { e = document.createElement('div'); e.setAttribute('role', 'alert'); F.appendChild(e); } e.textContent = t; };
F.addEventListener('click', (ev) => {
  const b = ev.target.closest && ev.target.closest('spl-button'); if (!b) return; window.__n.push(b.dataset.test); if (b.dataset.test === 'footer-next' && !window.__nextAt) window.__nextAt = Date.now();
  if (b.dataset.test === 'footer-next') {
    const pl = document.querySelector('#place'), msg = val('#hiring-manager-message-input'), ph = document.querySelector('spl-phone-field');
    window.__got = { first: val('#first-name-input'), last: val('#last-name-input'), mail: val('#confirm-email-input'), place: pl && pl.dataset.picked, town: val('#town'), code: ph.dataset.code, phone: ph.shadowRoot.querySelector('#ph').value, msg, cv: document.querySelector('#resume').dataset.got };
    if (/;/.test(msg)) return alertIt('This field cannot contain following characters: ;');
    if (pl && !pl.dataset.picked) return alertIt('City is required.');
    F.remove(); setTimeout(() => { const q = document.createElement('sr-screening-questions-form'); q.style.display = 'block'; q.innerHTML = '<fieldset><legend>Are you authorised to work in Ireland?*</legend><label><input type="radio" name="q1" value="y">Yes</label><label><input type="radio" name="q1" value="n">No</label></fieldset><label><input type="checkbox" id="c1" required> You declare that you have read and agree to the privacy notice of Acme.*</label><spl-button data-test="footer-submit">' + W.send + '</spl-button>'; document.body.appendChild(q);
      q.addEventListener('click', (e) => { const s = e.target.closest('spl-button'); if (!s) return; window.__n.push(s.dataset.test); window.__p2 = { q1: (q.querySelector('input[name=q1]:checked') || {}).value, c: q.querySelector('#c1').checked }; if (!window.__p2.q1 || !window.__p2.c) return; q.remove(); document.body.insertAdjacentHTML('beforeend', '<oc-success-page-content style="display:block"><h2>Thanks for applying</h2></oc-success-page-content>'); }); }, 3500);
  }
});
</script></body></html>`;
async function go(b, lang, parsed) {
  const url = 'https://jobs.smartrecruiters.com/oneclick-ui/company/Acme/publication/29540e53-4c5f-47df-b3cd-a081cb906e56', p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.route('**/*', (r) => {
    if (r.request().resourceType() === 'document') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: html(lang, parsed) });
    let body = '{}';
    if (/saveQuestionsV2/.test(r.request().url()) && r.request().method() === 'POST') { const q = JSON.parse(r.request().postData()).questions; body = JSON.stringify({ answers: q.map((x) => ({ id: x.id, answer: /author/i.test(x.question) ? 'Yes' : x.type === 'textarea' ? 'I build cloud systems; I lead teams; I ship.' : null })) }); }
    return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body });
  });
  await p.addInitScript((u) => {
    const S = { automationTabId: 7, token: 't', resumeMeta: { resumeId: 'r1' }, applicationSessionId: 's1', applicationState: { isAutomationActive: true, currentIndex: 0, links: [{ url: u, title: 'Client Manager', companyName: 'Acme' }, { url: 'https://example.com/next' }] } }; window.__S = S;
    window.chrome = { runtime: { id: 'x', lastError: null, onMessage: { addListener() {} }, sendMessage(m, cb) { const a = m.type === 'GET_CURRENT_TAB' ? { tabId: 7 } : m.method === 'getFile' ? { arrayBuffer: [1, 2, 3], fileName: 'cv.pdf', type: 'application/pdf' } : { success: true }; if (cb) setTimeout(() => cb(a), 1); return Promise.resolve(a); } }, storage: { onChanged: { addListener() {} }, local: { get(k, cb) { const r = JSON.parse(JSON.stringify(S)); if (cb) { cb(r); return; } return Promise.resolve(r); }, set(o, cb) { Object.assign(S, JSON.parse(JSON.stringify(o))); cb && cb(); return Promise.resolve(); }, remove(k, cb) { cb && cb(); return Promise.resolve(); } } } };
    globalThis.__lazyResumeFetch = async () => ({ ok: true, json: async () => ({ data: { resumeId: 'r1', resumeName: 'P', location: 'https://x.test/cv.pdf', originalname: 'cv.pdf', resume_data: { personalInformation: { firstName: 'Alex', lastName: 'Example', email: 'alex@example.com', country: 'Ireland', city: 'Dublin', phoneNumber: '+353 87 000 1234' }, miscellaneous: { linkedinUrl: 'https://www.linkedin.com/in/alex' } } } }) });
  }, url);
  await p.goto(url); await p.addScriptTag({ path: ext + '/answerFix.js' }); await p.addScriptTag({ path: ext + '/tailorSync.js' }); await p.addScriptTag({ path: ext + '/atsMulti.js' });
  let st; for (let i = 0; i < 220; i++) { await p.waitForTimeout(500); st = await p.evaluate(() => ({ s: window.__S.applicationState.links[0].status, e: window.__S.applicationState.links[0].error, n: window.__n, got: window.__got, files: window.__files, waited: (window.__nextAt || 0) - (window.__tailoredAt || Infinity), p2: window.__p2, paused: window.__paused || 0, manual: window.__manual })); if (/completed|failed|skipped/.test(st.s)) break; }
  await p.close(); st.errs = errs; return st;
}
(async () => {
  const b = await L.launch(); const a = await go(b, 'en', false); console.log(JSON.stringify(a));
  ok(a.s === 'completed', 'sent'); ok(a.waited > 0, 'Next waits until the tailored CV is on the form');
  const resume = (a.files || []).filter((f) => /^resume:/.test(f)); ok(/Client_Manager_CV/.test(resume[resume.length - 1] || ''), 'the tailored CV is the last in the Resume box');
  ok(!(a.files || []).some((f) => /^others:/.test(f)), 'the general CV never goes in as another document');
  ok(!(a.errs || []).length, 'no page error');
  // Nothing to wait for without Job Genie's script: the manifest must load it on these sites.
  const m = require(ext + '/manifest.json').content_scripts.find((c) => c.js.includes('atsMulti.js')); ok(m.js.indexOf('tailorSync.js') >= 0 && m.js.indexOf('tailorSync.js') < m.js.indexOf('atsMulti.js'), 'the wait is loaded on all ' + m.matches.length + ' sites filled here');
  await b.close(); L.done('tailorstays');
})();
