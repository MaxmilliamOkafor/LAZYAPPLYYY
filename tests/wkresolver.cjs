// workableResolve.js matching rules, offline (fake Workable answers).
globalThis.chrome = { runtime: { onMessage: { addListener() {} } } };
require(process.argv[2] + '/workableResolve.js');
const R = globalThis.__lazyWorkableResolve;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const board = {
  JOBAAAAAAA1: { title: 'Data Engineer', location: { city: 'Dublin' }, company: { title: 'Acme Ltd', website: 'https://acme.io' } },
  JOBBBBBBBB2: { title: 'Risk Manager', location: { city: 'Glasgow' }, company: { title: 'Beta Group' } },
  JOBCCCCCCC3: { title: 'Analyst', linkoutUrl: 'https://careers.gamma.com/1', company: { title: 'Gamma' } },
  JOBDDDDDDD4: { title: 'PM', location: { city: 'Athens' }, company: { title: 'Delta' } },
  JOBEEEEEEE5: { title: 'Engineer', location: { city: 'Riga' }, company: { title: 'Eps' } },
  JOBFFFFFFF6: { title: 'Engineer', location: { city: 'Riga' }, company: { title: 'Zed' } },
};
let throttle = true, calls = 0;
const accts = {
  'acme': { name: 'Acme Ltd', jobs: [{ title: 'Data Engineer', city: 'Cork', shortcode: 'AAA111' }, { title: 'Data Engineer', city: 'Dublin', shortcode: 'BBB222' }] },
  'beta': { name: 'Beta Group', jobs: [{ title: 'Risk Manager', city: 'Glasgow', shortcode: 'CCC333' }] },
  'delta': { name: 'Delta', jobs: [] },
  'eps': { name: 'Eps', jobs: [{ title: 'Engineer', city: 'Riga', shortcode: 'EEE555' }] },
  'zed': { name: 'Someone Else', jobs: [{ title: 'Engineer', city: 'Riga', shortcode: 'ZZZ999' }] },
};
const fake = async (u) => {
  calls++;
  let m = /api\/v1\/jobs\/(\w+)$/.exec(u);
  if (m) { if (!board[m[1]]) throw new Error('404 ' + u); return board[m[1]]; }
  m = /accounts\/([\w-]+)$/.exec(u);
  if (m && m[1] === 'eps' && throttle) throw new Error('429 ' + u);
  if (m && accts[m[1]]) return accts[m[1]];
  throw new Error('404 ' + u);
};
(async () => {
  let r = await R('JOBAAAAAAA1', fake);
  ok(r.url === 'https://apply.workable.com/j/BBB222/apply', 'two same titles -> the city picks: ' + JSON.stringify(r));
  r = await R('JOBBBBBBBB2', fake);
  ok(r.url === 'https://apply.workable.com/j/CCC333/apply', '"Group" dropped from the name: ' + JSON.stringify(r));
  r = await R('JOBCCCCCCC3', fake);
  ok(!r.url && /company site/.test(r.why), 'link-out job -> no url');
  r = await R('JOBDDDDDDD4', fake);
  ok(!r.url && /only on Workable/.test(r.why), 'empty company page -> board only');
  r = await R('JOBEEEEEEE5', fake);
  ok(!r.url, 'throttled -> no url this time');
  throttle = false;
  r = await R('JOBEEEEEEE5', fake);
  ok(r.url === 'https://apply.workable.com/j/EEE555/apply', 'throttled result not kept: asked again and found');
  r = await R('JOBFFFFFFF6', fake);
  ok(!r.url, 'account with another company name is not used');
  r = await R('bad id!', fake);
  ok(!r.url && r.why === 'bad id', 'bad id refused');
  const before = calls; await R('JOBAAAAAAA1', fake);
  ok(calls === before, 'a found job is kept (no second lookup)');
  console.log('wkresolver: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
