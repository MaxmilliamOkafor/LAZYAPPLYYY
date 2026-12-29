// 29 Dec 2026, Max's run on 0.10.18: 9 of 51 Workday jobs applied. Workday took longer to save My Experience than
// the script waited, and it typed the page again over the running save. Here a save takes 12 s and typing cancels it.
// DEAD=1: the first press does nothing at all.
// 28 Dec 2026, Max: "so much delay before autofilling ... random pauses". The real extension over a
// pretend Workday application whose answer server is slow (his 21 Dec run: 1 in 10 over 11 s, up to 5 min).
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1';
const { chromium } = require('playwright-core'); const os = require('os'), fs = require('fs'), path = require('path');
const L = require('./_lib.cjs'), { ok } = L;
const SLOW = Number(process.env.SLOW || 1500);
const PROFILE = JSON.parse(JSON.stringify(L.PROFILE));
PROFILE.resume_data.education = [{ institution: { name: 'Test University' }, degree: { degreeName: 'Master of Science in Physics', specialization: 'Physics' }, endDate: '2023-09' }];
const site = `<!doctype html><html><head><title>Engineer</title></head><body>
<ol data-automation-id="progressBar"><li data-automation-id="progressBarActiveStep"></li></ol><h2 id="h"></h2><div id="f"></div>
<button data-automation-id="pageFooterNextButton" id="n">Save and Continue</button>
<script>
history.replaceState(null,'',location.pathname.replace(/\\/apply.*$/,'')+'/apply/applyManually');
const say=(x)=>fetch('https://log.test/'+encodeURIComponent(x));
const F=(id,l,type)=>'<div data-automation-id="formField-'+id+'"><label for="'+id+'">'+l+'</label>'+(type==='area'?'<textarea id="'+id+'"></textarea>':'<input type="text" id="'+id+'" name="'+id.split('--').pop()+'">')+'</div>';
const steps=['My Information','My Experience','Application Questions','Review'];let k=0,t0=Date.now(),first=0;
const f=document.getElementById('f'),n=document.getElementById('n'),st=document.querySelector('[data-automation-id=progressBarActiveStep]');
const entry={work:(i)=>'<div role="group" aria-labelledby="Work-Experience-'+i+'-panel"><h4 id="Work-Experience-'+i+'-panel">Work Experience '+i+'</h4>'+F('workExperience-'+i+'--jobTitle','Job Title*')+F('workExperience-'+i+'--companyName','Company*')+F('workExperience-'+i+'--location','Location')+F('workExperience-'+i+'--roleDescription','Role Description','area')+'</div>',
edu:(i)=>'<div role="group" aria-labelledby="Education-'+i+'-panel"><h4 id="Education-'+i+'-panel">Education '+i+'</h4>'+F('education-'+i+'--schoolName','School or University*')+F('education-'+i+'--gradeAverage','Overall Result (GPA)')+'</div>'};
function sect(kind,name){return '<div role="group" aria-labelledby="'+name+'-section"><h3 id="'+name+'-section">'+name.replace('-',' ')+'</h3><div class="es"></div><button data-automation-id="add-button" data-k="'+kind+'">Add</button></div>';}
function draw(){st.textContent=steps[k];document.getElementById('h').textContent=steps[k];t0=Date.now();first=0;n.textContent=k===3?'Submit':'Save and Continue';
 f.innerHTML=k===0?F('name--legalName--firstName','First Name*')+F('name--legalName--lastName','Last Name*')+F('address--addressLine1','Address Line 1*')+F('address--city','City*')
 :k===1?sect('work','Work-Experience')+sect('edu','Education')
 :k===2?F('q1','Why do you want to work here?*'):'<p>Check your application.</p>';
 let c={work:0,edu:0};f.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{const d=document.createElement('div');d.innerHTML=entry[b.dataset.k](++c[b.dataset.k]);b.previousElementSibling.append(d.firstChild);});}
document.addEventListener('input',()=>{if(!first){first=Date.now();say('first|'+steps[k]+'|'+(first-t0));}},true);
n.onclick=()=>{const miss=[...f.querySelectorAll('.formField, [data-automation-id^=formField]')].filter(x=>/\\*/.test(x.querySelector('label').textContent)&&!x.querySelector('input,textarea').value);
 if(k===1&&!f.querySelector('input'))return;
 if(miss.length){say('missing|'+steps[k]+'|'+miss.length);return;}
 const vals=[...f.querySelectorAll('input,textarea')].map(x=>x.value).join(' ~ ');say('done|'+steps[k]+'|'+(Date.now()-t0)+'|'+vals);
 if(k===3){location.href='/x/jobTasks/completed/application?ok=1';return;}
 presses++;say('press|'+steps[k]+'|'+presses);if(saving)return;
 // Workday keeps the page on screen while it saves; anything typed meanwhile starts it over.
 const ms=k===1?SAVE_MS:600;const my=saving=Symbol();if(k===1&&DEAD&&presses===1){saving=null;return;}
 setTimeout(()=>{if(saving!==my)return;saving=null;f.innerHTML='';n.disabled=true;k++;n.disabled=false;presses=0;draw();},ms);};
let saving=null,presses=0;const SAVE_MS=${process.env.SAVE_MS || 12000},DEAD=${process.env.DEAD ? 1 : 0};
document.addEventListener('input',()=>{if(saving&&k===1){saving=null;say('cancelled|'+steps[k]);}},true);
draw();</script></body></html>`;
(async () => {
  const src = path.resolve(process.argv[2]), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lz-')), ext = path.join(dir, 'ext');
  fs.cpSync(src, ext, { recursive: true });
  const c = await chromium.launchPersistentContext(path.join(dir, 'p'), { executablePath: process.env.CHROMIUM_PATH, headless: false, args: ['--headless=new', '--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + ext, '--load-extension=' + ext] });
  const seen = [], asked = [];
  const html = (r, body) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
  const json = (r, o) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(o) }).catch(() => {});
  await c.route('**/*', async (r) => {
    const q = r.request(), u = new URL(q.url());
    if (!/^https?:$/.test(u.protocol)) return r.continue();
    if (u.hostname === 'log.test') { seen.push(decodeURIComponent(u.pathname.slice(1))); return json(r, {}); }
    if (u.hostname === 'backend.lazyapply.com') {
      if (/saveQuestionsV2/.test(u.pathname) && q.method() === 'POST') {
        const b = JSON.parse(q.postData()); asked.push(b.questions.map((x) => x.question));
        await new Promise((y) => setTimeout(y, SLOW * (b.questions.length > 7 ? 1 : 0.05)));
        return json(r, { answers: b.questions.map((x) => ({ id: x.id, answer: /first name/i.test(x.question) ? 'Alex' : /last name/i.test(x.question) ? 'Example' : /address/i.test(x.question) ? '1 Test Street' : /city/i.test(x.question) ? 'Galway' : /why do you/i.test(x.question) ? 'I like the work.' : null })) });
      }
      if (/\/resume\//.test(u.pathname)) return json(r, { data: { ...PROFILE.resume_data, personalInformation: { ...PROFILE.resume_data.personalInformation, email: 'alex@example.test' }, resumeId: 'x', resumeName: 'Alex', mainFileDetails: { originalname: 'cv.pdf', location: 'https://files.test/cv.pdf' } } });
      return json(r, { success: true, data: [], answers: [], hasCredentials: false });
    }
    if (/details$/.test(u.pathname)) return json(r, { user: { v2Id: 'x' } });
    if (u.hostname === 'app.lazyapply.com') return html(r, '<h1>Dashboard</h1>');
    if (/myworkdayjobs/.test(u.hostname) && q.resourceType() === 'document') return html(r, /completed/.test(u.pathname) ? '<h1>Thank you for applying</h1>' : site);
    return r.fulfill({ status: 204, body: '' });
  });
  const w = c.serviceWorkers()[0] || (await c.waitForEvent('serviceworker', { timeout: 20000 }));
  for (let i = 0; i < 40 && !(await w.evaluate(() => !!(self.chrome && chrome.storage && chrome.storage.local)).catch(() => false)); i++) await new Promise((r) => setTimeout(r, 250));
  await w.evaluate((prof) => chrome.storage.local.set({ token: 't', lazyAnswerProfile: prof, workdayEmail: 'alex@example.test' }), PROFILE);
  const tab = await c.newPage(); await tab.goto('https://app.lazyapply.com/tab');
  await w.evaluate(async () => { const t = (await chrome.tabs.query({})).find((x) => /\/tab$/.test(x.url || x.pendingUrl || '')); await chrome.storage.local.set({ automationTabId: t.id }); });
  const p = await c.newPage(); await p.goto('https://app.lazyapply.com/dashboard');
  const t0 = Date.now();
  await p.evaluate((id) => { chrome.runtime.sendMessage(id, { type: 'START_AUTOMATION', data: [{ companyName: 'wdco', title: 'Engineer', jobId: 'R1', link: 'https://wdco.wd3.myworkdayjobs.com/en-US/x/job/Dublin/Engineer_R1' }], resumeMeta: { v2Id: 'x', resumeId: 'x' }, sessionId: 's' }); }, w.url().split('/')[2]);
  while (Date.now() - t0 < 240000 && !seen.some((x) => x.startsWith('done|Review'))) await new Promise((r) => setTimeout(r, 300));
  const total = Math.round((Date.now() - t0) / 1000);
  await c.close().catch(() => {}); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
  if (process.env.SHOW) { console.log(total + 's'); seen.forEach((x) => console.log('  ' + x.slice(0, 260))); console.log('asked', asked.map((x) => x.length).join(), JSON.stringify(asked).slice(0, 900)); }
  const at = (kind, step) => { const x = seen.find((y) => y.startsWith(kind + '|' + step + '|')); return x ? Number(x.split('|')[2]) : 1e9; };
  ok(seen.some((x) => x.startsWith('done|Review')), 'the application is sent: ' + total + ' s');
  ok(at('first', 'My Information') < 12000 && at('first', 'Application Questions') < 60000, 'typing starts soon after a page opens: ' + at('first', 'My Information') + ', ' + at('first', 'Application Questions') + ' ms');
  ok(at('done', 'My Experience') < 60000, 'My Experience does not wait for the slow answer server: ' + at('done', 'My Experience') + ' ms');
  const v = (seen.find((x) => x.startsWith('done|My Experience')) || '');
  ok(/Software Engineer ~ Globex/.test(v) && /Analyst ~ Initech/.test(v) && /Test University/.test(v), 'its entries come from the profile: ' + v.slice(0, 160));
  ok(/I like the work/.test(seen.find((x) => x.startsWith('done|Application')) || ''), 'questions only the server can answer are still asked');
  const n = (k) => seen.filter((x) => x.startsWith(k + '|My Experience')).length;
  ok(n('cancelled') === 0, 'nothing is typed over a running save: ' + n('cancelled') + ' times');
  ok(n('press') <= (process.env.DEAD ? 3 : 2), 'Save pressed ' + n('press') + ' times');
  L.done('wdsave');
})().catch((e) => { console.error(e); process.exit(1); });
