// wdfos2 (14 Dec: Regeneron, Coca-Cola, Genesys): no AI/ML row and no "Other":
// the broader "Computer Science" is picked and kept, never Robotics.
// Workday "Field of Study" search box (9 Dec: MSD, Pfizer, webtravelgroup):
// the application script typed the field + Enter and moved on, nothing picked,
// "Field of Study is required". wdSource must pick the profile's field, or a
// row that is a named part of it, or the list's "Other"; never another field.
const { chromium } = require('playwright-core');
const fs = require('fs');
const E = process.argv[2];
const R = '/tmp/testdeps/node_modules/';
const react = fs.readFileSync(R + 'react/umd/react.development.js', 'utf8');
const rdom = fs.readFileSync(R + 'react-dom/umd/react-dom.development.js', 'utf8');
const src = fs.readFileSync(E + '/wdSource.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const app = (entries) => `
const e = React.createElement, ENTRIES = ${JSON.stringify(entries)};
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function Fos({ f }) {
  const [q, setQ] = React.useState(''); const [rows, setRows] = React.useState(null); const [sel, setSel] = React.useState('');
  window['__sel_' + f.id] = sel;
  return e('div', { 'data-automation-id': 'formField-fieldOfStudy' },
    e('label', { htmlFor: f.id }, 'Field of Study', e('abbr', null, '*')),
    sel ? e('div', { 'data-automation-id': 'selectedItem', title: sel }, sel) : null,
    e('input', { id: f.id, 'data-automation-id': 'searchBox', type: 'text', value: q, autoComplete: 'off',
      onChange: (ev) => { setQ(ev.target.value); setRows(f.list.slice(0, 3)); },
      onClick: () => setRows(rows || f.list.slice(0, 3)),
      onKeyDown: (ev) => {
        if (ev.key === 'Escape') { setRows(null); return; }
        if (ev.key !== 'Enter') return;
        const w = norm(ev.target.value).split(' ').filter(Boolean);
        setTimeout(() => setRows(f.list.filter((x) => w.every((y) => norm(x).includes(y)))), 900);
      } }),
    rows && !sel ? e('div', { role: 'listbox' },
      rows.length ? rows.map((x, i) => e('div', { key: i, role: 'option' }, e('div', { 'data-automation-id': 'promptOption', 'data-automation-label': x, onClick: () => { setSel(x); setQ(''); setRows(null); } }, x)))
        : e('div', { 'data-automation-id': 'noItemsMessage' }, 'No Items.')) : null);
}
function Entry({ en }) {
  return e('div', { role: 'group' },
    e('div', { 'data-automation-id': 'formField-school' }, e('label', null, 'School or University*'), e('div', { 'data-automation-id': 'selectedItem', title: en.school }, en.school), e('input', { id: en.id + '--school', 'data-automation-id': 'searchBox' })),
    e(Fos, { f: { id: en.id + '--fieldOfStudy', list: en.list } }));
}
function App() { return e('div', null, e('div', { 'data-automation-id': 'progressBarActiveStep' }, 'My Experience'), ENTRIES.map((en) => e(Entry, { key: en.id, en })), e('input', { id: 'other', type: 'text' })); }
ReactDOM.createRoot(document.getElementById('root')).render(e(App));`;
const prof = { lazyAnswerProfile: { resume_data: { education: [
  { institution: { name: 'Imperial College London' }, degree: { degreeName: 'Master of Science in Artificial Intelligence and Machine Learning' } },
  { institution: { name: 'University of Derby' }, degree: { degreeName: 'Bachelor of Science in Computer Science' } }] } } };
const stub = `window.chrome={runtime:{lastError:null,sendMessage(m,cb){cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){cb(${JSON.stringify(prof)})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
const script = (pairs) => `(async () => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  for (const [id, v] of ${JSON.stringify(pairs)}) { const b = document.getElementById(id); b.click(); b.focus(); d.set.call(b, v); b.dispatchEvent(new Event('input', { bubbles: true }));
    b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true })); await new Promise((r) => setTimeout(r, 400)); }
  document.getElementById('other').focus(); })();`;
async function run(b, entries, pairs, wait) {
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: '<html><body><div id="root"></div></body></html>' }));
  await p.addInitScript(stub);
  await p.goto('https://msd.wd5.myworkdayjobs.com/en-US/SearchJobs/job/x/apply/applyManually');
  await p.addScriptTag({ content: react }); await p.addScriptTag({ content: rdom }); await p.addScriptTag({ content: app(entries) });
  await p.waitForTimeout(300);
  await p.addScriptTag({ content: src }); await p.addScriptTag({ content: script(pairs) });
  await p.waitForTimeout(wait || 30000);
  const r = await p.evaluate((ids) => ids.map((id) => [window['__sel_' + id] || '', document.getElementById(id).value]), entries.map((en) => en.id + '--fieldOfStudy'));
  await p.close(); return r;
}
const LIST = ['Accounting', 'Actuarial Science', 'Artificial Intelligence and Robotics', 'Computer Science', 'Economics', 'Mathematics'];
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  let r = await run(b, [{ id: 'education-4', school: 'Imperial College London', list: LIST }, { id: 'education-92', school: 'University of Derby', list: LIST }],
    [['education-4--fieldOfStudy', 'Artificial Intelligence and Machine Learning'], ['education-92--fieldOfStudy', 'Computer Science']], 45000);
  ok(r[0][0] === 'Computer Science', 'Imperial AI/ML, no AI/ML row and no Other: broader "Computer Science" ' + JSON.stringify(r));
  ok(r[1][0] === 'Computer Science', 'Derby: "Computer Science" ' + JSON.stringify(r));
  r = await run(b, [{ id: 'education-4', school: 'Imperial College London', list: ['Accounting', 'Artificial Intelligence and Robotics', 'Economics'] }], [['education-4--fieldOfStudy', 'Artificial Intelligence and Machine Learning']], 30000);
  ok(r[0][0] === '', 'no broader field either: left empty, never Robotics ' + JSON.stringify(r));
  await b.close();
  console.log('wdfos2: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
