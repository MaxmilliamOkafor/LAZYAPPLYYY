// Workday "How Did You Hear About Us?" with Northern Trust's real two-level
// list: removing the wrong pick opens the category list, categories open a
// sub-list, and the application script picks a wrong answer again once.
// wdheard3 (14 Dec 2026 live run): Coca-Cola's top level ends in "Websites"
// (plural, was never opened), and on Genesys the Country list the application
// script had open was read as this question's list.
const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/wdSource.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('ok   ' + m); } else { fail++; console.log('FAIL ' + m); } };
const page = (picked, repick, noWeb, quiet, coke, country) => `<html><body>
<div data-automation-id="formField-phone"><label>Country Phone Code</label><div data-automation-id="selectedItemList"><div data-automation-id="menuItem"><div data-automation-id="selectedItem"><div data-automation-id="promptOption">Ireland (+353)</div></div></div></div></div>
<div data-automation-id="formField-source"><label>How Did You Hear About Us?*</label>
<div id="pills"></div>
<input data-automation-id="searchBox"></div>
<div id="list" role="listbox"></div>
<script>
 const TREE = ${coke ? "{ 'Advertising': ['Digital Ad', 'Billboard'], 'Career Events ': ['Career Fair'], 'Coca-Cola System': ['Bottler'], 'Placement Agency': ['Agency'], 'Prior Employee': ['Prior Employee'], 'Websites': ['Coca-Cola Careers Site', 'LinkedIn', 'Indeed'] }; const X = " : ""}{ 'Career Fair': ['Dublin Tech Fair'], 'Job Board': ['Indeed', 'Glassdoor', 'IrishJobs'], 'Newspapers': ['Irish Times'],
   ${noWeb ? '' : "'Northern Trust Web Site': ['Careers Web Site'],"} 'Professional Associations': ['ACCA (Association of Chartered Certified Accountants)'],
   'Referral': ['Employee Referral'], ${noWeb ? "'Other': ['Other']," : ''} 'Social Network': ['LinkedIn'], 'University Recruiting': ['Arizona State University'] };
 const pills = document.getElementById('pills'), list = document.getElementById('list'), box = document.querySelector('[data-automation-id=searchBox]');
 const item = (t, leaf) => '<div data-automation-id="menuItem" role="option"><div data-automation-id="promptLeafNode"><div data-automation-id="promptOption" data-automation-label="' + t + '">' + t + '</div></div></div>';
 function pick(t) { pills.innerHTML = '<div data-automation-id="selectedItem" title="' + t + '">' + t + '<span data-automation-id="DELETE_charm">x</span></div>'; list.innerHTML = '';
   pills.querySelector('[data-automation-id=DELETE_charm]').addEventListener('click', () => { pills.innerHTML = ''; ${quiet ? '' : 'topList();'} }); }
 function topList() { list.innerHTML = Object.keys(TREE).map((t) => item(t)).join('');
   list.querySelectorAll('[data-automation-id=promptOption]').forEach((o) => o.addEventListener('click', () => sub(o.textContent))); }
 function sub(c) { list.innerHTML = ''; setTimeout(() => sub2(c), 1500); }
 function sub2(c) { list.innerHTML = TREE[c].map((t) => item(t)).join('');
   list.querySelectorAll('[data-automation-id=promptOption]').forEach((o) => o.addEventListener('click', () => pick(o.textContent))); }
 // Like Workday: clicking the box toggles the list; Escape does not close it.
 box.addEventListener('click', () => { if (list.innerHTML && !list.dataset.country) list.innerHTML = ''; else { delete list.dataset.country; topList(); } });
 ${country ? "list.dataset.country='1'; list.innerHTML = ['Select One','Afghanistan','Aland Islands','Albania','Algeria'].map((t) => item(t)).join(''); setTimeout(() => { if (list.dataset.country) { list.innerHTML=''; delete list.dataset.country; } }, 2500);" : ''}
 ${picked ? `pick(${JSON.stringify(picked)});` : ''}
 ${repick ? `setTimeout(() => pick('Arizona State University'), 7000);` : ''}
</script></body></html>`;
const stub = `window.chrome={runtime:{lastError:null,sendMessage(m,cb){cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){cb({})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
async function run(b, picked, wait, coke, country) {
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: page(picked, false, false, false, coke, country) }));
  await p.addInitScript(stub);
  await p.goto('https://coke.wd1.myworkdayjobs.com/en-US/coca-cola-careers/job/x/apply/applyManually');
  await p.addScriptTag({ content: src });
  const seen = [];
  for (let t = 0; t < wait; t += 1000) {
    await p.waitForTimeout(1000);
    const v = await p.evaluate(() => Array.from(document.querySelectorAll('[data-automation-id=formField-source] [data-automation-id=selectedItem]')).map((x) => x.getAttribute('title')).join('|'));
    if (seen[seen.length - 1] !== v) seen.push(v);
  }
  await p.close();
  return seen;
}
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  let s = await run(b, 'Digital Ad', 12000, true, false);
  ok(s[s.length - 1] === 'Coca-Cola Careers Site', 'Coca-Cola: Websites opened, careers site picked: ' + JSON.stringify(s));
  s = await run(b, 'Arizona State University', 16000, false, true);
  ok(s[s.length - 1] === 'Careers Web Site', 'Country list open at first: not read as this list, picked once it closed: ' + JSON.stringify(s));
  s = await run(b, 'Clark Atlanta University', 16000, true, true);
  ok(s[s.length - 1] === 'Coca-Cola Careers Site', 'both at once: ' + JSON.stringify(s));
  await b.close();
  console.log('wdheard3: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
