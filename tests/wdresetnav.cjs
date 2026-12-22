// 9 Dec 2026 run (799 jobs): two Workday reset faults.
// (1) Workday's reset link /<site>/passwordreset/<token> was treated as a stray
//     page and the job dropped a second after it opened (34 of 55 resets).
// (2) The Gmail check opened only the newest Workday email; with three tabs,
//     a "thank you for applying" email often sat on top of the reset email
//     (Trend Micro, Wellington).
// Usage: node wdresetnav.cjs <extension folder>
const { chromium } = require('playwright-core');
const fs = require('fs');
const dir = process.argv[2];
const bg = fs.readFileSync(dir + '/background.js', 'utf8');
const ver = fs.readFileSync(dir + '/wdVerify.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

// --- (1) the address gate, lifted out of background.js
const a = bg.indexOf('function isUrlInAllowedPatterns(url)');
let pre = '';
const m = bg.match(/const WD_RESET_PAGE = [^\n]+\n/);
if (m) pre = m[0];
let depth = 0, i = bg.indexOf('{', a), end = i;
for (; end < bg.length; end++) { if (bg[end] === '{') depth++; else if (bg[end] === '}') { depth--; if (!depth) break; } }
const allowed = new Function('userAtsCredsSet', 'workdayEmailSet', pre + bg.slice(a, end + 1) + '; return isUrlInAllowedPatterns;')(false, true);
const RESETS = [
  'https://stryker.wd1.myworkdayjobs.com/StrykerCareers/passwordreset/c5o4sig9c2ktvvafuycy4kvqo15ih4an7nd2rdeugvbcgotv80gcnobd8qbrwwsrdgbj1cvpaa37hajpex8ay1xro0',
  'https://iqvia.wd1.myworkdayjobs.com/iqvia/passwordreset/14kiq5xla6k3lzm6286ls5o9nkedaq4jjg76j5cyzgj28e6f6zbqvsm5v11pf4aezlzhtqlp1uzy1cy5yi48vj6g52eika8tq28s/?redirect=%2Fen-US%2Fiqvia%2Fjob%2FLeipzig',
  'https://paypal.wd1.myworkdayjobs.com/jobs/passwordreset/hc2dyyzw6d1gvwdloq164epa3u7cwqjxocqse2qn3lb4s6vr4zioh579bxucbdf9xxxcvtrpkmty50zdiokqtedvwr23577uai9/?',
  'https://theaccessgroup.wd103.myworkdayjobs.com/Access_Group_External_Careers/passwordreset/r82qouajcw1fhy1snnp',
  'https://acme.wd3.myworkdayjobs.com/fr-FR/site/passwordreset/abc123',
];
for (const u of RESETS) ok(allowed(u), 'reset page kept with the job: ' + u.slice(8, 60));
ok(!allowed('https://stryker.wd1.myworkdayjobs.com/StrykerCareers/userHome'), 'account home page still counts as stray');
ok(!allowed('https://example.com/passwordreset/abc'), 'other sites unchanged');
ok(allowed('https://pwc.wd3.myworkdayjobs.com/en-US/global_experienced_careers/job/Dublin/Senior-Manager_772856WD/apply/applyManually'), 'job pages still allowed');

// --- (2) the Gmail reader, run in a page shaped like Gmail
const fa = ver.indexOf('async function readGmail(');
depth = 0; i = ver.indexOf('{', fa); end = i;
for (; end < ver.length; end++) { if (ver[end] === '{') depth++; else if (ver[end] === '}') { depth--; if (!depth) break; } }
const readGmail = ver.slice(fa, end + 1);
const q = /const query = (.+);/.exec(ver);
ok(/subject:\\"candidate account\\"/.test(q ? q[1] : ''), 'search also finds "candidate account" emails sent from a company domain');

const gmail = (threads) => `<html><head><title>Search results - alex.example@example.com - Gmail</title></head><body>
<input name="q" value="from:(myworkday.com OR otp.workday.com)"><div role="main"><table><tbody id="list"></tbody></table><div id="view"></div></div>
<script>
const T = ${JSON.stringify(threads)};
function draw(){ const h = decodeURIComponent(location.hash); const tid = (h.match(/\\/([0-9a-f]{6,})$/)||[])[1];
  const list = document.getElementById('list'), view = document.getElementById('view');
  if (tid) { list.innerHTML=''; const t = T.find(x=>x.tid===tid); view.innerHTML = t ? '<div class="a3s">'+t.body+'</div>' : ''; }
  else { view.innerHTML=''; list.innerHTML = T.map(t=>'<tr class="zA"><td><span data-legacy-thread-id="'+t.tid+'">'+t.from+'</span> '+t.subject+'</td></tr>').join(''); }
}
window.addEventListener('hashchange', ()=>setTimeout(draw,150)); draw();
</script></body></html>`;

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/home/rerun/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const tryIt = async (threads, tenant, used) => {
    const p = await b.newPage();
    await p.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: gmail(threads) }));
    await p.goto('https://mail.google.com/mail/u/0/');
    const r = await p.evaluate(`(${readGmail})("from:(myworkday.com OR otp.workday.com) after:1", ${JSON.stringify(tenant)}, ${JSON.stringify(used || [])})`);
    await p.close();
    return r;
  };
  const GSK = { tid: 'a1b2c3d4e5', from: 'Workday GSK', subject: 'CV/Resume Received, D&amp;T Enablement Manager', body: 'Thank you for applying. <a href="https://gsk.wd5.myworkdayjobs.com/en-US/GSKCareers/userHome">Candidate home</a>' };
  const TM = { tid: 'f0e1d2c3b4', from: 'Trend Micro HR', subject: 'Reset your password for your candidate account', body: 'Click to reset: <a href="https://trendmicro.wd3.myworkdayjobs.com/External/passwordreset/tok777abc">Reset Password</a>' };
  const r1 = await tryIt([GSK, TM], 'trendmicro');
  ok(r1 && r1.state === 'found' && /trendmicro.*passwordreset\/tok777abc/.test(r1.link || ''), 'reset email under a newer confirmation is found (got ' + JSON.stringify(r1) + ')');
  const r2 = await tryIt([GSK], 'trendmicro');
  ok(r2 && r2.state === 'wait', 'only a confirmation email: keeps waiting');
  const r3 = await tryIt([GSK, TM], 'trendmicro', ['https://trendmicro.wd3.myworkdayjobs.com/External/passwordreset/tok777abc']);
  ok(r3 && r3.state === 'wait', 'a link already used is not opened again');
  const WB = { tid: '99aa88bb77', from: 'webtravelgroup', subject: 'Thank You for Applying to WebBeds', body: 'Received. <a href="https://webtravelgroup.wd3.myworkdayjobs.com/en-US/careers">Careers</a>' };
  const WE = { tid: '11cc22dd33', from: 'Workday Wellington', subject: 'Reset your password for your candidate account', body: '<a href="https://wellington.wd5.myworkdayjobs.com/Wellington/passwordreset/wtok555">Reset Password</a>' };
  const r4 = await tryIt([WB, GSK, WE], 'wellington');
  ok(r4 && r4.state === 'found' && /wellington/.test(r4.link || ''), 'third email down is still read');
  await b.close();
  console.log('wdresetnav: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('wdresetnav: crashed ' + e.message); process.exit(1); });
