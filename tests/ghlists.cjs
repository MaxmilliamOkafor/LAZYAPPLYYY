// Lever radio questions, the Lever CV name, and Greenhouse lists read too early (21 Dec 2026 run).
const L = require('./_lib.cjs'), { ok } = L; const ext = process.argv[2];
const lever = `<form id="f"><ul>
<li class="application-question resume"><label><div class="application-label">Resume/CV ✱</div><div><span class="filename">Alex_CV.pdf</span><span>ATTACH RESUME/CV</span><input type="file" name="resume" id="resume-upload-input" required></div></label></li>
<li class="application-question"><label><div class="application-label">Email✱</div><input type="email" name="email" value="a@b.test" required></label></li>
<li class="application-question custom-question"><div class="application-label multiple-choice"><div class="text">What is your right to work status in the UK?<span class="required">✱</span></div></div><div class="application-field"><ul data-qa="multiple-choice">
${["I'm a UK or Irish National", 'I have indefinite leave to remain or settled status', 'I will need visa sponsorship to start this role'].map((t) => `<li><label><input type="radio" name="cards[a][field0]" value="${t}" required><span>${t}</span></label></li>`).join('')}</ul></div></li>
<li class="application-question custom-question"><div class="application-label"><div class="text">Do you have a LinkedIn profile?<span class="required">✱</span></div></div><div class="application-field"><select name="cards[a][field1]"><option value="">Select...</option><option>Yes</option><option>No</option></select></div></li>
</ul></form>`;
// A react-select whose list still shows the rows of the text typed before for a while.
const rs = (id, rows, lag, first) => `<div class="field"><label for="${id}">${id === 'country' ? 'Country' : 'Location (City)'}*</label><div class="select-shell"><div class="select__control"><div class="select__value"></div><input id="${id}" role="combobox"></div><div id="react-select-${id}-listbox"></div></div></div>
<script>(() => { const i = document.getElementById('${id}'), l = document.getElementById('react-select-${id}-listbox'), ROWS = ${JSON.stringify(rows)};
 const show = (r) => { l.innerHTML = r.map((t) => '<div role="option" class="select__option">' + t + '</div>').join(''); };
 let n = 0, tm; i.addEventListener('input', () => { n++; clearTimeout(tm); if (n === 1) show(${JSON.stringify(first)}); tm = setTimeout(() => show(ROWS.filter((r) => r.toLowerCase().includes(i.value.toLowerCase()))), ${lag}); });
 l.addEventListener('click', (e) => { document.querySelector('#${id}').closest('.select__control').querySelector('.select__value').innerHTML = '<div class="select__single-value">' + e.target.textContent + '</div>'; l.innerHTML = ''; }); })();</script>`;
(async () => {
  const b = await L.launch(), S = [ext + '/answerFix.js', ext + '/ghFix.js'];
  const a = await L.open(b, 'https://jobs.lever.co/acme/1/apply', lever, S);
  const r = await a.evaluate(async () => { const g = window.__lazyGhFix, cv = g.cvFields()[0]; await g.assist('test'); return { cv: cv && cv.attached, radio: (document.querySelector('input[type=radio]:checked') || {}).value || '', sel: document.querySelector('select').value }; });
  ok(r.cv === true, 'Lever: a CV shown as "Alex_CV.pdfATTACH RESUME/CV" counts as attached');
  ok(r.radio === "I'm a UK or Irish National", 'Lever: required radio question answered: ' + JSON.stringify(r.radio));
  ok(r.sel === 'Yes', 'Lever: dropdown marked with a heavy asterisk answered: ' + JSON.stringify(r.sel));
  const COUNTRIES = ['Iceland', 'India', 'Ireland', 'Israel', 'United Kingdom'];
  const c = await L.open(b, 'https://job-boards.greenhouse.io/acme/jobs/1', '<form>' + rs('country', COUNTRIES, 900, ['Afghanistan', 'Albania']) + rs('candidate-location', ['Galway, County Galway, Ireland', 'Galway, New York, United States'], 1200, ['Paris, France']) + '</form>', S);
  const v = await c.evaluate(async () => { const g = window.__lazyGhFix, C = document.getElementById('country'), P = document.getElementById('candidate-location'); await g.fixCountry(C, 'Ireland'); P.value = 'Galway'; await g.fixLocation(P, 'Ireland'); return [g.picked(C), g.picked(P)]; });
  ok(v[0] === 'Ireland', 'Greenhouse: country picked although the first rows were others: ' + JSON.stringify(v[0]));
  ok(v[1] === 'Galway, County Galway, Ireland', 'Greenhouse: city picked although the first rows were others: ' + JSON.stringify(v[1]));
  await b.close(); L.done('ghlists');
})().catch((e) => { console.error(e); process.exit(1); });
