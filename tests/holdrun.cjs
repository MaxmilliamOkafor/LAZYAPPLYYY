// A company that refuses for its application limit: its other jobs waiting in the run are skipped, other companies' are not.
const path = require('path').resolve(process.argv[2]); const fs = require('fs');
global.self = globalThis; const S = require(path + '/searchBoost.js'); require(path + '/appliedMemory.js');
const src = fs.readFileSync(path + '/background.js', 'utf8'); const a = src.indexOf('function lazyHoldCompany'); const z = src.indexOf('self.lazyHoldCompany', a);
(0, eval)(src.slice(a, z) + ';globalThis.H=lazyHoldCompany');
const u = (c, n) => 'https://jobs.ashbyhq.com/' + c + '/' + String(n).repeat(8) + '-1111-1111-1111-111111111111';
const st = { links: [{ url: u('hopper', 1), status: 'pending' }, { url: u('hopper', 2), status: 'pending' }, { url: u('ramp', 3) }, { url: u('hopper', 4), status: 'completed' }, { url: u('Hopper', 5) }] };
const n = H(st, 'ashby:hopper', 0);
const got = st.links.map((l) => l.status || '-').join();
const ok = n === 2 && got === 'pending,skipped,-,completed,skipped' && st.skippedLinks.length === 2;
console.log(ok ? '1/1' : 'FAIL ' + n + ' ' + got); process.exit(ok ? 0 : 1);
