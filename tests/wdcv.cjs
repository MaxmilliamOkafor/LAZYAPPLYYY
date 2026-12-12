// Workday "Upload a file (5MB max) is required" with only the Errors Found
// banner: the CV is attached from the Resume/CV section; a cover-letter box is not used.
const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/wdSource.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const html = (withCover) => `<html><body>
<div data-automation-id="errorBanner"><button>Errors Found</button><div>Error-Upload a file (5MB max) The field Upload a file (5MB max) is required and must have a value.</div></div>
<h2>Work Experience</h2><button>Add</button>
${withCover ? '<div role="group" aria-labelledby="cl"><h3 id="cl">Cover Letter</h3><div data-automation-id="formField-coverLetter"><label>Upload a file (5MB max)</label><input type="file" id="cover" data-automation-id="file-upload-input-ref"></div></div>' : ''}
<div role="group" aria-labelledby="rc"><h3 id="rc">Resume/CV</h3><p>Colorado Residents: you may redact age-identifying information.</p>
<div data-automation-id="attachments-FileUpload"><label>Upload a file (5MB max)*</label><span>Drop files here or</span><button>Select files</button>
<input type="file" id="cv" style="display:none" data-automation-id="file-upload-input-ref"></div></div>
<button data-automation-id="pageFooterNextButton">Save and Continue</button></body></html>`;
const stub = `window.chrome={runtime:{lastError:null,sendMessage(m,cb){ if(m.method==='getFile') setTimeout(()=>cb({type:'application/pdf',fileName:'Max_CV.pdf',arrayBuffer:[37,80,68,70]}),5); else cb&&cb({}); },onMessage:{addListener(){}}},
 storage:{local:{get(k,cb){cb({resumeMeta:{resumeId:'r1'},lazyResumeCache:{r1:{json:{data:{mainFileDetails:{location:'https://s3/x',originalname:'Max_CV.pdf'}}}}}})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  for (const cover of [false, true]) {
    const p = await b.newPage();
    await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: html(cover) }));
    await p.addInitScript(stub);
    await p.goto('https://fmr.wd1.myworkdayjobs.com/en-US/targeted/job/x/apply/applyManually');
    await p.addScriptTag({ content: src });
    await p.waitForTimeout(9000);
    const r = await p.evaluate(() => ({ cv: document.getElementById('cv').files.length, name: (document.getElementById('cv').files[0] || {}).name, cover: document.getElementById('cover') ? document.getElementById('cover').files.length : -1 }));
    ok(r.cv === 1 && r.name === 'Max_CV.pdf', 'cv attached ' + JSON.stringify(r));
    if (cover) ok(r.cover === 0, 'cover box left alone ' + JSON.stringify(r));
    await p.close();
  }
  await b.close();
  console.log('wdcv: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
