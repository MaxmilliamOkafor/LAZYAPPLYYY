// Workday "How Did You Hear About Us?" with Northern Trust's real two-level
// list: removing the wrong pick opens the category list, categories open a
// sub-list, and the application script picks a wrong answer again once.
// Expected: Northern Trust Web Site > Careers Web Site, both times.
const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/wdSource.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('ok   ' + m); } else { fail++; console.log('FAIL ' + m); } };
const page = (picked, repick, noWeb, quiet) => `<html><body>
<div data-automation-id="formField-phone"><label>Country Phone Code</label><div data-automation-id="selectedItemList"><div data-automation-id="menuItem"><div data-automation-id="selectedItem"><div data-automation-id="promptOption">Ireland (+353)</div></div></div></div></div>
<div data-automation-id="formField-source"><label>How Did You Hear About Us?*</label>
<div id="pills"></div>
<input data-automation-id="searchBox"></div>
<div id="list" role="listbox"></div>
<script>
 const TREE = { 'Career Fair': ['Dublin Tech Fair'], 'Job Board': ['Indeed', 'Glassdoor', 'IrishJobs'], 'Newspapers': ['Irish Times'],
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
 box.addEventListener('click', () => { if (list.innerHTML) list.innerHTML = ''; else topList(); });
 ${picked ? `pick(${JSON.stringify(picked)});` : ''}
 ${repick ? `setTimeout(() => pick('Arizona State University'), 7000);` : ''}
</script></body></html>`;
const stub = `window.chrome={runtime:{lastError:null,sendMessage(m,cb){cb&&cb({})},onMessage:{addListener(){}}},storage:{local:{get(k,cb){cb({})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
async function run(b, picked, repick, wait, noWeb, quiet) {
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: page(picked, repick, noWeb, quiet) }));
  await p.addInitScript(stub);
  await p.goto('https://ntrs.wd1.myworkdayjobs.com/en-US/northerntrust/job/x/apply/applyManually');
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
  let s = await run(b, 'Arizona State University', false, 8000);
  ok(s[s.length - 1] === 'Careers Web Site', 'Arizona replaced by Careers Web Site: ' + JSON.stringify(s));
  s = await run(b, 'ACCA (Association of Chartered Certified Accountants)', true, 16000);
  ok(s.includes('Careers Web Site') && s[s.length - 1] === 'Careers Web Site', 'wrong pick made again is fixed again: ' + JSON.stringify(s));
  s = await run(b, 'Arizona State University', false, 14000, true);
  ok(s[s.length - 1] === 'Other', 'no web site: Job Board holds only named boards, goes back and picks Other: ' + JSON.stringify(s));
  s = await run(b, 'Arizona State University', false, 10000, false, true);
  ok(s[s.length - 1] === 'Careers Web Site', 'removing does not open the list (phone code pill on the page): list opened and fixed: ' + JSON.stringify(s));
  s = await run(b, 'Careers Web Site', false, 6000);
  ok(s.length === 1 && s[0] === 'Careers Web Site', 'fair pick left alone: ' + JSON.stringify(s));
  await b.close();
  console.log('wdheard2: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
