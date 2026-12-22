// Workday lists of the 21 Dec 2026 run: a long list that draws only the rows in
// view ("How Did You Hear"), and a dropdown read while another list was open.
const L = require('./_lib.cjs'), { ok } = L; const ext = process.argv[2];
const row = (t) => `<div role="option" data-automation-id="promptOption" data-automation-label="${t}" style="height:30px">${t}</div>`;
const page = (tree, extra) => `<div data-automation-id="formField-source"><label>How Did You Hear About Us?*</label><div id="pills"></div><input data-automation-id="searchBox" aria-invalid="true"><div data-automation-id="errorMessage">Error: The field How Did You Hear About Us? is required and must have a value.</div></div>
<div data-automation-id="formField-county"><label>County*</label><button id="cty" aria-haspopup="listbox" aria-invalid="true">Select One</button><div data-automation-id="errorMessage">Error: The field County is required.</div></div>
<div id="list" role="listbox" style="height:120px;overflow:auto"></div><div id="other"></div>
<script>
 const TREE = ${JSON.stringify(tree)}, list = document.getElementById('list'), pills = document.getElementById('pills'), box = document.querySelector('[data-automation-id=searchBox]');
 const row = ${row.toString()}; let rows = [], leaf = false;
 const draw = () => { const a = Math.floor(list.scrollTop / 30); list.innerHTML = '<div style="height:' + (rows.length * 30) + 'px;position:relative"><div style="position:absolute;top:' + a * 30 + 'px">' + rows.slice(a, a + 5).map(row).join('') + '</div></div>'; };
 list.addEventListener('scroll', draw);
 const show = (r, l) => { rows = r; leaf = l; list.scrollTop = 0; draw(); };
 list.addEventListener('click', (e) => { const t = e.target.getAttribute('data-automation-label'); if (!t) return; if (!leaf && TREE[t].length) { rows = []; list.innerHTML = '<div role="option" data-automation-id="promptOption">No Items.</div>'; setTimeout(() => show(TREE[t], true), 700); } else { pills.innerHTML = '<div data-automation-id="selectedItem" title="' + t + '">' + t + '</div>'; rows = []; list.innerHTML = ''; document.querySelectorAll('[data-automation-id=formField-source] [data-automation-id=errorMessage]').forEach((x) => x.remove()); box.removeAttribute('aria-invalid'); } });
 box.addEventListener('click', () => show(Object.keys(TREE), false));
 document.getElementById('cty').addEventListener('click', () => { if (document.getElementById('cl')) return; const o = document.getElementById('other');
   o.innerHTML = ${JSON.stringify(extra ? `<div role="listbox">${['Deutsch (Deutschland)', 'English', 'Español', 'Polski (Polska)'].map(row).join('')}</div>` : '')} + '<div id="cl" role="listbox">' + ['Select One', 'Carlow', 'Cork', 'Dublin', 'Galway'].map(row).join('') + '</div>';
   document.getElementById('cl').addEventListener('click', (e) => { const b = document.getElementById('cty'); b.textContent = e.target.textContent; b.removeAttribute('aria-invalid'); b.parentElement.querySelector('[data-automation-id=errorMessage]').remove(); o.innerHTML = ''; }); });
</script>`;
async function run(b, tree, ms) {
  const prof = JSON.parse(JSON.stringify(L.PROFILE)); prof.resume_data.personalInformation.state = 'Galway';
  const p = await L.open(b, 'https://acme.wd3.myworkdayjobs.com/en-US/careers/job/Dublin/x/apply/applyManually', page(tree, true), [ext + '/answerFix.js', ext + '/wdSource.js'], prof);
  let r;
  for (let t = 0; t < ms; t += 500) { await p.waitForTimeout(500); r = await p.evaluate(() => ({ src: (document.querySelector('[data-automation-id=selectedItem]') || { textContent: '' }).textContent, county: document.getElementById('cty').textContent })); if (r.src && r.county !== 'Select One') break; }
  await p.close(); return r;
}
(async () => {
  const b = await L.launch();
  const jobs = ['51 Jobs', 'AlertaEmprego', 'AMS Office', 'Arbetsformidlingen', 'Ausbildung.de', 'Azubiyo', 'Bestjobs', 'BOSS Zhipin', 'Bumeran AR', 'CareerBuilder', 'Indeed', 'LinkedIn', 'Naukri', 'Pracuj', 'Other Job Board'];
  const [a, c] = await Promise.all([
    run(b, { 'Career Fair': ['Fair'], 'Direct Sourcing': ['Recruiter'], 'Early Careers': ['Campus'], 'Job Board': jobs, Referral: ['Employee'] }, 45000),
    run(b, { 'Agency': [], 'Career Fair': [], 'Contacted by us': [], 'Current Employee': [], 'Datathon': [], 'Magazine': [], 'Referral': [], 'Social Media': [], 'Company Website': [] }, 45000)]);
  ok(a.src === 'Other Job Board', 'the right row lies below the rows in view: scrolled to and picked: ' + JSON.stringify(a.src));
  ok(c.src === 'Company Website', 'one-level list, right row below the fold: ' + JSON.stringify(c.src));
  ok(a.county === 'Galway' && c.county === 'Galway', 'County read from its own list, not the language menu open beside it: ' + JSON.stringify([a.county, c.county]));
  await b.close(); L.done('wdlists');
})().catch((e) => { console.error(e); process.exit(1); });
