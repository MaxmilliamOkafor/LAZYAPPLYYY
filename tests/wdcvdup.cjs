// Workday keeps "Upload a file ... is required" on screen while the first
// upload is still being processed: the CV must not be attached a second time
// (Ferrovial JR20374, 14 Dec 2026). A CV really missing is still attached, and
// the same file listed twice in one box loses its second copy.
const { chromium } = require('playwright-core');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/wdSource.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const banner = '<div data-automation-id="errorBanner"><button>Errors Found</button><div>Error-Upload a file (5MB max) The field Upload a file (5MB max) is required and must have a value.</div></div>';
const cvBox = (items) => `<div role="group" aria-labelledby="rc"><h3 id="rc">Resume/CV</h3>
<div data-automation-id="attachments-FileUpload" id="box"><label>Upload a file (5MB max)*</label><button>Select files</button>
<input type="file" id="cv" style="display:none" data-automation-id="file-upload-input-ref"><div id="list">${items || ''}</div></div></div>`;
const item = (n, id) => `<div data-automation-id="file-upload-item" id="${id}"><span data-automation-id="file-upload-item-name">${n}</span><button data-automation-id="delete-file" onclick="this.closest('[data-automation-id=file-upload-item]').remove()">Delete</button></div>`;
// Workday's own handling of a picked file: 6 s of progress, then the file is listed and the input emptied; the error banner stays.
const workday = `<script>document.addEventListener('change',(e)=>{const i=e.target;if(i.id!=='cv'||!i.files.length)return;const n=i.files[0].name;window.__puts=(window.__puts||0)+1;
const pr=document.createElement('div');pr.setAttribute('data-automation-id','file-upload-progress');pr.textContent='Uploading';document.getElementById('box').appendChild(pr);
setTimeout(()=>{pr.remove();const d=document.createElement('div');d.innerHTML=${JSON.stringify(item('NAME', 'x'))}.replace('NAME',n);document.getElementById('list').appendChild(d.firstChild);i.value='';},6000);});</script>`;
const page = (body) => `<html><body>${banner}${body}<button data-automation-id="pageFooterNextButton">Save and Continue</button>${workday}</body></html>`;
const stub = `window.__gets=0;window.chrome={runtime:{lastError:null,sendMessage(m,cb){ if(m.method==='getFile'){window.__gets++;setTimeout(()=>cb({type:'application/pdf',fileName:'Maxmilliam_Okafor_CV.pdf',arrayBuffer:[37,80,68,70]}),5);} else cb&&cb({}); },onMessage:{addListener(){}}},
 storage:{local:{get(k,cb){cb({resumeMeta:{resumeId:'r1'},lazyResumeCache:{r1:{json:{data:{mainFileDetails:{location:'https://s3/x',originalname:'Maxmilliam_Okafor_CV.pdf'}}}}}})},set(o,cb){cb&&cb()},remove(k,cb){cb&&cb()}},onChanged:{addListener(){}}}};`;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const open = async (body) => {
    const p = await b.newPage();
    await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: page(body) }));
    await p.addInitScript(stub);
    await p.goto('https://ferrovial.wd3.myworkdayjobs.com/en-US/x/job/y/apply/applyManually');
    await p.addScriptTag({ content: src });
    return p;
  };
  // 1. LazyApply's first upload is in flight when the error shows.
  {
    const p = await open(cvBox());
    await p.waitForTimeout(800);
    await p.evaluate(() => { const i = document.getElementById('cv'); const dt = new DataTransfer(); dt.items.add(new File(['%PDF'], 'Maxmilliam_Okafor_CV.pdf', { type: 'application/pdf' })); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); });
    await p.waitForTimeout(16000);
    const r = await p.evaluate(() => ({ gets: window.__gets, puts: window.__puts, listed: document.querySelectorAll('[data-automation-id="file-upload-item"]').length }));
    ok(r.gets === 0, 'no second fetch of the CV while the first upload runs ' + JSON.stringify(r));
    ok(r.puts === 1 && r.listed === 1, 'the CV is in the form once ' + JSON.stringify(r));
    await p.close();
  }
  // 2. The CV listed already (upload finished) with the error still shown: nothing added.
  {
    const p = await open(cvBox(item('Maxmilliam_Okafor_CV.pdf', 'a')));
    await p.waitForTimeout(10000);
    const r = await p.evaluate(() => ({ gets: window.__gets, listed: document.querySelectorAll('[data-automation-id="file-upload-item"]').length }));
    ok(r.gets === 0 && r.listed === 1, 'a listed CV is left alone ' + JSON.stringify(r));
    await p.close();
  }
  // 3. Really missing: attached once.
  {
    const p = await open(cvBox());
    await p.waitForTimeout(24000);
    const r = await p.evaluate(() => ({ gets: window.__gets, puts: window.__puts, listed: document.querySelectorAll('[data-automation-id="file-upload-item"]').length }));
    ok(r.puts === 1 && r.listed === 1, 'a missing CV is attached once ' + JSON.stringify(r));
    await p.close();
  }
  // 4. The same CV listed twice: the second copy is deleted; a different file stays.
  {
    const p = await open(cvBox(item('Maxmilliam_Okafor_CV.pdf', 'a') + item('Maxmilliam_Okafor_CV.pdf', 'b') + item('Cover_Letter.pdf', 'c')));
    await p.waitForTimeout(6000);
    const r = await p.evaluate(() => ({ a: !!document.getElementById('a'), b: !!document.getElementById('b'), c: !!document.getElementById('c'), gets: window.__gets }));
    ok(r.a && !r.b && r.c, 'second copy removed, other file kept ' + JSON.stringify(r));
    ok(r.gets === 0, 'nothing re-attached ' + JSON.stringify(r));
    await p.close();
  }
  await b.close();
  console.log('wdcvdup: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
