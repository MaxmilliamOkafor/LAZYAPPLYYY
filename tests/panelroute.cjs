/* The panel keeps its route to itself: writing it to the page's address set off an endless loop with the
   router of Jobvite, until the browser ran out of memory (29 Dec 2026). Usage: node tests/panelroute.cjs <ext> */
const fs = require('fs'), path = require('path');
const EXT = process.argv[2] || path.resolve(__dirname, '../LazyApply-improved');
let pass = 0, fail = 0; const ok = (n, c, x) => { c ? pass++ : fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(x))); };
const s = fs.readFileSync(path.join(EXT, 'autoFillTemplate.bundle.js'), 'utf8');
const a = s.indexOf('var _="hashchange",x={'), z = s.indexOf('function d(e,t,n)', a), src = s.slice(a, z);
ok('the hash router of the panel is found', a > 0 && z > a);
ok('it never writes the address of the page', !/window\.location\.(hash=|replace\()/.test(src));
// Run beside a page whose own router turns "#/x" into "#%2Fx", as Jobvite's does.
const L = { writes: 0, h: '', get href() { return 'https://jobs.test/apply' + this.h; }, replace(u) { this.writes++; const i = u.indexOf('#'); this.h = i < 0 ? '' : u.slice(i); }, set hash(v) { this.writes++; this.h = '#' + v; }, get hash() { return this.h; } };
const on = []; const win = { location: L, history: { length: 1, go() {} }, navigator: { userAgent: 'x' }, addEventListener: (t, f) => on.push(f), removeEventListener() {} };
const loc = (e) => (typeof e === 'object' ? e : { pathname: e || '/', search: '', hash: '' });
const make = new Function('window', 'document', 'A', 'T', 'I', 'P', 'C', 'O', 'o', 'j', 'z', 'S', 'N', src + ';return p;');
let made = null; try {
  made = make(win, { querySelector: () => null }, true, { a() {} }, () => {}, (x) => x, (x) => (x[0] === '/' ? x : '/' + x), (x) => x, (x) => (x[0] === '/' ? x.slice(1) : x), loc,
    () => ({ notifyListeners() {}, confirmTransitionTo: (l, a2, g, cb) => cb(true), appendListener: () => () => {} }), { a: Object.assign }, (l) => l.pathname)();
} catch (e) { console.log(e.message); }
ok('the panel starts', !!made); if (made) { made.listen(() => {});
  for (let i = 0; i < 50; i++) { const w = L.writes; L.h = L.h && '#' + L.h.slice(1).replace(/\//g, '%2F'); on.forEach((f) => f()); if (L.writes === w) break; }
  ok('the address of the page is left as it was', L.writes === 0 && L.h.length < 5, [L.writes, L.h.length]);
  ok('the panel is on its first page', made.location.pathname === '/', made.location); }
globalThis.self = globalThis; new Function(fs.readFileSync(path.join(EXT, 'answerFix.js'), 'utf8')).call(globalThis);
const ask = (country, options) => { const q = [{ id: '1', type: 'select', question: 'Location of Residence and Language', options, answer: null, required: true }]; globalThis.__lazyAnswers.fix(q, { resume_data: { personalInformation: { country } } }); return q[0].answer; };
const AREAS = ['US', 'Canadian-French', 'European Economic Area', 'Other Areas'];
ok('Ireland is in the European Economic Area', ask('Ireland', AREAS) === 'European Economic Area', ask('Ireland', AREAS));
ok('the United Kingdom is not', ask('United Kingdom', AREAS) === 'Other Areas', ask('United Kingdom', AREAS));
ok('the United States is named', ask('United States', AREAS) === 'US', ask('United States', AREAS));
console.log(`panelroute: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
