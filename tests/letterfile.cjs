// 30 Dec 2026. (1) A required "Would you like to upload your letter of motivation?" box (Ayvens) gets a letter; the CV
// never goes there; an optional one is left alone; Job Genie's own letter comes first; a letter with a [placeholder]
// is not attached. (2) S&P Global's reset page: its menu's "Submit A General Application" is never pressed.
// (3) Required questions that stay empty end the job although another box flickers (a job asking for a proof of enrolment).
const { chromium } = require('playwright-core');
const fs = require('fs');
const D = process.argv[2] + '/';
const read = (f) => (fs.existsSync(D + f) ? fs.readFileSync(D + f, 'utf8') : '');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const LETTER = 'Dear Hiring Team,\n\n' + 'I design cloud platforms and explain them to the people who pay for them. At Example Ltd I led the move of four billing systems. '.repeat(3) + '\n\nThe role appeals to me because it joins product work with engineering – and I have done both.\n\nKind regards,\nAlex Example';
const page = (o) => `<html><body><h2>Application Questions</h2>
<div data-automation-id="formField-q1"><label>Would you like to upload your letter of motivation?${o.optional ? '' : '*'}</label><div>Drop files here or <button>Select files</button></div><input type="file" id="letter" data-automation-id="file-upload-input-ref" style="display:none">
${o.optional ? '' : '<div data-automation-id="errorMessage">Error: The field Would you like to upload your letter of motivation? is required and must have a value.</div>'}</div>
<button data-automation-id="pageFooterNextButton">Save and Continue</button>
<script>window.got=[];document.getElementById('letter').addEventListener('change',async(e)=>{const f=e.target.files[0];const b=new Uint8Array(await f.arrayBuffer());window.got.push({name:f.name,pdf:Array.from(b)});});
${o.jg ? `document.documentElement.setAttribute('data-jobgenie-tailor','done');setTimeout(()=>{const d=new DataTransfer();d.items.add(new File(['x'],'JG_Cover_Letter.pdf'));const i=document.getElementById('letter');i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}));},4000);` : ''}</script></body></html>`;
const stub = `window.chrome={runtime:{lastError:null,sendMessage(m,cb){ setTimeout(()=>cb&&cb(m.type==='LAZY_STUCK_RESTART'?{ok:true}:m.method==='getFile'?{type:'application/pdf',fileName:'Alex_CV.pdf',arrayBuffer:[37,80,68,70]}:{}),5); },onMessage:{addListener(){}}},
 storage:{local:{get(k,cb){cb({token:'t',workdayEmail:'alex@example.test',lazyAnswerProfile:{resumeId:'r1',resume_data:{personalInformation:{firstName:'Alex',lastName:'Example',phoneNumber:'+353 80 000 0000'},workExperience:[{}]}},applicationState:{currentIndex:0,links:[{title:'Product Manager',companyName:'Acme',url:'https://acme.wd3.myworkdayjobs.com/en-US/x/job/Paris/PM_JR1'}]},resumeMeta:{resumeId:'r1'},lazyResumeCache:{r1:{json:{data:{mainFileDetails:{location:'https://s3/x',originalname:'Alex_CV.pdf'}}}}}})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const run = async (o, ms) => {
    const p = await b.newPage(); const asked = [];
    await p.route('**/*', (r) => { const u = r.request().url();
      if (/saveQuestionsV2/.test(u)) { if (r.request().method() === 'POST') asked.push(JSON.parse(r.request().postData())); return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify({ answers: [{ id: 1, answer: o.answer || LETTER }] }) }); }
      return r.fulfill({ contentType: 'text/html', body: page(o) }); });
    await p.addInitScript(stub);
    await p.goto('https://acme.wd3.myworkdayjobs.com/en-US/x/job/Paris/PM_JR1/apply/applyManually');
    for (const f of ['tailorSync.js', 'letterFile.js', 'wdSource.js']) await p.addScriptTag({ content: read(f) || '0' });
    await p.waitForTimeout(ms);
    const got = await p.evaluate(() => window.got); await p.close();
    return { got, asked };
  };
  const [a, opt, jg, bad] = await Promise.all([run({}, 9000), run({ optional: true }, 7000), run({ jg: true }, 9000), run({ answer: LETTER.replace('Example Ltd', '[Company]') }, 9000)]);
  ok(a.got.length === 1 && a.got[0].name === 'Alex_Example_Cover_Letter.pdf', 'the required letter box gets a letter, once: ' + JSON.stringify(a.got.map((x) => x.name)));
  const q = a.asked[0] && a.asked[0].questions[0].question;
  ok(/Product Manager at Acme/.test(q || ''), 'written for this job: ' + q);
  if (a.got[0]) { if (process.env.OUT) fs.writeFileSync(process.env.OUT, Buffer.from(a.got[0].pdf)); const t = Buffer.from(a.got[0].pdf).toString('latin1'); ok(t.startsWith('%PDF') && /Alex Example/.test(t) && /Kind regards/.test(t) && (t.match(/Kind regards/g) || []).length === 1, 'a PDF with the name and one sign-off'); }
  ok(opt.got.length === 0, 'an optional box is left alone');
  ok(jg.got.length === 1 && jg.got[0].name === 'JG_Cover_Letter.pdf' && !jg.asked.length, "Job Genie's letter comes first: " + JSON.stringify(jg.got.map((x) => x.name)));
  ok(bad.got.length === 0, 'a letter with a [placeholder] is not attached');
  // (2)
  const p = await b.newPage();
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: `<html><body><header><button data-automation-id="navigationItem-Submit A General Application" id="nav">Submit A General Application</button></header>
<h2>Sign In</h2><div data-automation-id="signInContent"><div role="alert">You may have entered the wrong email address or password or your account might be locked.</div><input data-automation-id="email" value="alex@example.test"><input data-automation-id="password" type="password" value="old"><button data-automation-id="forgotPasswordLink" id="f">Forgot your password?</button></div>
<script>window.hit=[];nav.onclick=()=>hit.push('menu');f.onclick=()=>{document.querySelector('[data-automation-id=signInContent]').innerHTML='<h2>Forgot your password?</h2><div><input data-automation-id="email"></div><div><button id="go">Submit</button></div>';go.onclick=()=>hit.push('submit');};</script></body></html>` }));
  await p.addInitScript(stub); await p.addInitScript(read('workdayStuck.js'));
  await p.goto('https://spgi.wd5.myworkdayjobs.com/en-US/x/login'); await p.waitForTimeout(20000);
  const hit = await p.evaluate(() => window.hit);
  ok(hit.includes('submit') && !hit.includes('menu'), "the reset form's own Submit is pressed, not the menu: " + hit);
  // (3) the page's own rule, with a clock
  const why = await p.evaluate(() => { const S = window.__lazyStuck; if (!S.hopeless) return ''; const s = S.fresh(0); s.step = 'q'; let t = 1e6; for (let i = 1; i < 30; i++) { s.presses = i; s.pressedAt = t; for (let k = 0; k < 4; k++) { t += 3000; const w = S.hopeless(s, k < 2 ? ['How many semesters?', 'Proof of enrolment'] : ['Proof of enrolment'], t, true); if (w) return w + ' @' + (t - 1e6) / 1000; } } return 'never'; });
  ok(/Proof of enrolment/.test(why) && Number(why.split('@')[1]) < 100, 'a question empty at every press ends the job: ' + why);
  await b.close();
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
