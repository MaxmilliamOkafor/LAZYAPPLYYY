// Both real extensions in one run (1 Jan 2027): LazyApply fills and sends, Job Genie makes each job's CV. Two Ashby jobs, a
// SmartRecruiters one and a Workday one, in the same tabs one after the other, with another Job Genie page open. What each employer is
// sent is noted by the page itself when Submit is pressed. In the run of 31 Dec: Ashby 1 of 242 tailored, Workday 0 of 7.
// Usage: JG=<Job Genie folder> node tests/jgtogether.cjs <LazyApply folder>      (without JG it is not run)
//        ALSO=<ext>,<ext> loads other extensions beside them
if (!process.env.JG) { console.log('jgtogether: not run (JG=<Job Genie folder> missing)'); process.exit(0); }
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1';
const { chromium } = require('playwright-core'); const os = require('os'), fs = require('fs'), path = require('path');
const L = require('./_lib.cjs'), { ok } = L; const JG = path.resolve(process.env.JG);
const umd = (pkg, file) => fs.readFileSync(path.join(path.dirname(require.resolve(pkg + '/package.json')), 'umd', file));
const JD = (role) => ('We need a ' + role + ' with Python, AWS, Kubernetes and SQL. You will design services, review code and mentor engineers. Requirements: 5 years of Python, REST APIs, CI/CD and cloud platforms. ').repeat(6);
const ASH = { 'f4296e0a-6686-4e5f-97d8-5090a3744963': 'Data Engineer', '98cb0b19-a0a0-4e92-a4d1-943a7df8a895': 'Risk Specialist' };
const ash = (id) => '<!doctype html><title>' + ASH[id] + ' @ Initech</title><script type="application/ld+json">' + JSON.stringify({ '@context': 'https://schema.org/', '@type': 'JobPosting', title: ASH[id], description: JD(ASH[id]), hiringOrganization: { '@type': 'Organization', name: 'Initech' } })
  + '</script><h1 class="ashby-job-posting-heading">' + ASH[id] + '</h1><div id="b"></div><script>const say=(x)=>fetch("https://log.test/?"+new URLSearchParams(x));const B=document.getElementById("b");'
  + 'const form=()=>{history.pushState({}, "", "/initech/' + id + '/application");B.innerHTML=\'<div class="ashby-application-form-container"><div class="ashby-application-form-autofill-input-root"><div>Autofill from resume</div><div>Upload your resume here to autofill key application fields.<input type="file" id="auto"></div></div>'
  + '<div class="ashby-application-form-field-entry"><label for="_systemfield_name" class="_required">Name</label><input id="_systemfield_name" name="_systemfield_name" required></div><div class="ashby-application-form-field-entry"><label for="_systemfield_email" class="_required">Email</label><input id="_systemfield_email" name="_systemfield_email" type="email" required></div>'
  + '<div class="ashby-application-form-field-entry"><label for="_systemfield_resume" class="_required">Resume</label><div class="ashby-application-form-input-file"><button type="button">Upload File</button><span id="shown"></span><input type="file" id="_systemfield_resume" style="display:none"></div></div><button class="ashby-application-form-submit-button" id="go">Submit Application</button></div>\';'
  + 'let cv="";_systemfield_resume.onchange=()=>{const f=_systemfield_resume.files[0];if(f){cv=f.name;shown.textContent=f.name}};auto.onchange=()=>{if(auto.files.length)say({job:"' + ASH[id] + '",auto:1})};'
  + 'go.onclick=()=>{if(!_systemfield_name.value||!_systemfield_email.value)return;say({job:"' + ASH[id] + '",cv});B.innerHTML=\'<div class="ashby-application-form-success-container"><h2>Success</h2><p>Your application was success\'+\'fully submitted. We will contact you if there are next steps.</p></div>\'}};'
  + 'if(/application$/.test(location.pathname))form();else B.innerHTML=\'<div class="ashby-job-posting-description">' + JD(ASH[id]) + '</div><button type="button" id="apply">Apply for this Job</button>\',document.getElementById("apply").onclick=(e)=>{e.preventDefault();form()};</script>';
// SmartRecruiters' form as tests/smartrec.cjs draws it, noting the files it gets.
const srSrc = fs.readFileSync(path.join(__dirname, 'smartrec.cjs'), 'utf8'); let sr = eval('(' + srSrc.slice(srSrc.indexOf('(lang, parsed) =>'), srSrc.indexOf('async function go(')).replace(/;\s*$/, '') + ')')('en', false);
sr = sr.replace(/<div id="autoFillTemplate">.*?<\/div>/s, '').replace('<h1>Client Manager</h1>', '<title>Easy apply - Client Manager - Acme</title><h1>Client Manager</h1>')
  .replace("h.dataset.got = r.querySelector('input').files.length;", "h.dataset.got = r.querySelector('input').files.length; (window.__f = window.__f || []).push(h.id + ':' + (r.querySelector('input').files[0] || {}).name); const inp = r.querySelector('input'), nm = (inp.files[0] || {}).name; if (nm) setTimeout(() => { let d = r.querySelector('.done'); if (!d) { d = document.createElement('div'); d.className = 'done'; r.appendChild(d); } d.textContent = nm; inp.value = ''; }, 400);")
  // The headings the real form has over its two boxes, and the box it empties once the file is in.
  .replace("r.innerHTML = '<label for=\"f' + (++uid) + '\">Choose a file or drop it here</label><input type=\"file\" id=\"f' + uid + '\">'", "r.innerHTML = '<div class=\"c-spl-dropzone\"><label for=\"f' + (++uid) + '\">Choose a file or drop it here</label><input type=\"file\" id=\"f' + uid + '\"></div>'")
  .replace('<spl-dropzone id="parse"></spl-dropzone>', '<div><h3>Easy Apply</h3><p>Choose an option to autocomplete your application.</p><spl-dropzone id="parse" data-test="apply-with-resume"></spl-dropzone></div>').replace('<spl-dropzone id="resume"></spl-dropzone>', '<div><h3>Resume</h3><spl-dropzone id="resume"></spl-dropzone></div>')
  .replace('q.remove(); document.body', "fetch('https://log.test/?' + new URLSearchParams({ job: 'Client Manager', cv: (window.__f || []).filter((x) => /^resume:/.test(x) && !/Letter/.test(x)).pop() || '', all: (window.__f || []).join(' ') })); q.remove(); document.body");
const SRF = 'https://jobs.smartrecruiters.com/oneclick-ui/company/Acme/publication/29540e53-4c5f-47df-b3cd-a081cb906e56', SRU = 'https://jobs.smartrecruiters.com/Acme/744000169514529';
// The ad comes first, marked up in the page itself; its button opens the form.
const srAd = '<!doctype html><title>Acme Client Manager | SmartRecruiters</title><main itemscope itemtype="https://schema.org/JobPosting"><h1 itemprop="title">Client Manager</h1><div itemprop="hiringOrganization" itemscope itemtype="https://schema.org/Organization"><meta itemprop="name" content="Acme"></div><div itemprop="description" class="job-sections">' + JD('Client Manager') + '</div><a id="st-apply" class="js-oneclick" href="' + SRF + '?dcr_ci=Acme">I\'m interested</a></main>';
const prof = { user_id: 'u1', first_name: 'Alex', last_name: 'Example', email: 'alex@example.test', phone: '+353 87 000 1234', city: 'Dublin', country: 'Ireland', skills: ['Python', 'AWS'], education: [], certifications: [], professional_experience: [{ company: 'Globex', title: 'Software Engineer', start_date: '2021-03', end_date: 'Present', bullets: ['Built Python services on AWS handling 2M requests a day.'] }] };
const CV = 'Alex Example\nDublin | alex@example.test\n\nPROFESSIONAL SUMMARY\nSoftware Engineer with 5+ years of experience at Globex.\n\nPROFESSIONAL EXPERIENCE\nGlobex \tMarch 2021 - Present\nSoftware Engineer \tDublin\n•  Built Python services on AWS handling 2M requests a day.\n\nTECHNICAL SKILLS\nProgramming: Python, SQL\nCloud: AWS, Kubernetes';
const CL = 'Alex Example\n\nDear Hiring Team,\n\nI am applying for this role. At Globex, I built Python services on AWS handling 2M requests a day.\n\nKind regards,\n\nAlex Example';
(async () => {
  const dir = fs.mkdtempSync(path.join(os.homedir(), 'jgt-')), ext = path.join(dir, 'la'), jg = path.join(dir, 'jg');
  fs.cpSync(path.resolve(process.argv[2]), ext, { recursive: true }); fs.cpSync(JG, jg, { recursive: true, filter: (s) => !/\/(website|tests|\.git|node_modules|_metadata)(\/|$)/.test(s) });
  const also = (process.env.ALSO || '').split(',').filter(Boolean).map((x) => ',' + path.resolve(x)).join('');
  const c = await chromium.launchPersistentContext(path.join(dir, 'p'), { executablePath: process.env.CHROMIUM_PATH, headless: false, args: ['--headless=new', '--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + ext + ',' + jg + also, '--load-extension=' + ext + ',' + jg + also] });
  const sent = [], t0 = Date.now(); let calls = 0;
  const html = (r, body) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
  const json = (r, o) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(o) });
  await c.route('**/*', async (r) => {
    const q = r.request(), u = new URL(q.url()); if (!/^https?:$/.test(u.protocol)) return r.continue();
    if (u.hostname === 'log.test') { const o = Object.fromEntries(u.searchParams); o.at = Math.round((Date.now() - t0) / 1000); sent.push(o); return json(r, {}); }
    if (/supabase\.co$/.test(u.hostname)) {
      if (/tailor-application/.test(u.pathname)) { calls++; await new Promise((z) => setTimeout(z, 9000)); return json(r, { tailoredResume: CV, tailoredCoverLetter: CL, matchScore: 80, resumeGenerationStatus: 'ok', coverLetterGenerationStatus: 'ok' }); }
      if (/extract-keywords-ai/.test(u.pathname)) return json(r, { all: ['Python', 'AWS', 'Kubernetes', 'SQL'], highPriority: ['Python', 'AWS'], mediumPriority: ['SQL'], lowPriority: [] });
      return json(r, /rest\/v1\/profiles/.test(u.pathname) ? [prof] : /rest\/v1\//.test(u.pathname) ? [] : {});
    }
    if (u.hostname === 'backend.lazyapply.com') {
      if (/saveQuestionsV2/.test(u.pathname) && q.method() === 'POST') return json(r, { answers: JSON.parse(q.postData()).questions.map((x) => ({ id: x.id, answer: /author/i.test(x.question) ? 'Yes' : x.type === 'textarea' ? 'I build cloud systems.' : null })) });
      if (/get-questions/.test(u.pathname)) return json(r, { textInputQuestions: [], textareaQuestions: [], radioInputQuestions: [], checkboxInputQuestions: [], resumeFileInputQuestions: [], coverLetterFileInputQuestions: [], numberInputQuestions: [], selectQuestions: [] });
      if (/\/resume\//.test(u.pathname)) return json(r, { data: { ...L.PROFILE.resume_data, personalInformation: { ...L.PROFILE.resume_data.personalInformation, city: 'Dublin', phoneNumber: '+353 87 000 1234', email: 'alex@example.test' }, resume_data: { ...L.PROFILE.resume_data, personalInformation: { ...L.PROFILE.resume_data.personalInformation, city: 'Dublin', phoneNumber: '+353 87 000 1234', email: 'alex@example.test' } }, resumeId: 'x', resumeName: 'Alex', location: 'https://files.test/cv.pdf', originalname: 'cv.pdf', mainFileDetails: { originalname: 'cv.pdf', location: 'https://files.test/cv.pdf' } } });
      return json(r, { success: true, data: [], answers: [] });
    }
    if (u.hostname === 'files.test') return r.fulfill({ status: 200, contentType: 'application/pdf', headers: { 'access-control-allow-origin': '*' }, body: '%PDF-1.4 general' });
    if (/details$/.test(u.pathname)) return json(r, { user: { v2Id: 'x' } });
    if (u.hostname === 'app.lazyapply.com') return html(r, '<h1>Dashboard</h1>');
    if (u.hostname === 'jobs.ashbyhq.com' && q.resourceType() === 'document') { const id = Object.keys(ASH).find((x) => u.pathname.includes(x)); return html(r, id ? ash(id) : '<h1>Jobs</h1>'); }
    if (u.hostname === 'api.smartrecruiters.com') return json(r, { id: '1', name: 'Client Manager', company: { name: 'Acme' }, location: { city: 'Dublin' }, jobAd: { sections: { jobDescription: { text: JD('Client Manager') } } } });
    if (u.hostname === 'jobs.smartrecruiters.com' && q.resourceType() === 'document') return html(r, /oneclick/.test(u.pathname) ? sr : srAd);
    return r.fulfill({ status: 204, body: '' });
  });
  const mine = (x) => /pgnfaifdbfoiehcndkoeemaifhhbgkmm/.test(x.url()), wait = async (f) => { for (let i = 0; i < 100; i++) { const x = c.serviceWorkers().find(f); if (x) return x; await new Promise((r) => setTimeout(r, 300)); } throw new Error('no background'); };
  const w = await wait(mine), g = await wait((x) => /dadahlhennmkflfekdlbmnomnkphkmhg/.test(x.url())); await new Promise((r) => setTimeout(r, 3000));
  if (also) { const on = c.serviceWorkers().length; ok(on === 2 + also.split(',').length - 1, 'every extension is loaded (' + on + ')'); }
  const gid = g.url().split('/')[2], pop = await c.newPage(); await pop.goto('chrome-extension://' + gid + '/audit.html');
  await pop.evaluate((p) => chrome.storage.local.set({ autoTriggerEnabled: true, autofill_enabled: true, jg_auto_submit: true, followup_enabled: false, ats_session: { access_token: 'tok', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', email: p.email } }, ats_profile: p }), prof);
  await pop.evaluate(() => { chrome.runtime.onMessage.addListener(() => false); });
  await w.evaluate((p) => chrome.storage.local.set({ token: 't', lazyAnswerProfile: p, lazyAutomationSpeed: 3 }), { resume_data: { ...L.PROFILE.resume_data, personalInformation: { ...L.PROFILE.resume_data.personalInformation, email: 'alex@example.test' } } });
  const tab = await c.newPage(); await tab.goto('https://app.lazyapply.com/tab');
  await w.evaluate(async () => { const t = (await chrome.tabs.query({})).find((x) => /\/tab$/.test(x.url || x.pendingUrl || '')); await chrome.storage.local.set({ automationTabId: t.id }); });
  const p = await c.newPage(); await p.goto('https://app.lazyapply.com/dashboard');
  const ids = Object.keys(ASH), jobs = [['Initech', ASH[ids[0]], 'https://jobs.ashbyhq.com/initech/' + ids[0]], ['Acme', 'Client Manager', SRU], ['Initech', ASH[ids[1]], 'https://jobs.ashbyhq.com/initech/' + ids[1]]];
  await p.evaluate(([jobs, id]) => { chrome.runtime.sendMessage(id, { type: 'START_AUTOMATION', data: jobs.map(([companyName, title, link], i) => ({ companyName, title, jobId: String(i), link })), resumeMeta: { v2Id: 'x', resumeId: 'x' }, sessionId: 's' }); }, [jobs, w.url().split('/')[2]]);
  const need = jobs.length; let last = {};
  while (Date.now() - t0 < 300000) { await new Promise((r) => setTimeout(r, 1000)); if (sent.filter((x) => !x.auto).length >= need) break;
    last = await w.evaluate(async () => { const a = await chrome.storage.local.get(null), o = {}; for (const k of Object.keys(a)) { let v = a[k]; try { if (typeof v === 'string' && /"links"/.test(v)) v = JSON.parse(v); } catch (e) {} if (v && Array.isArray(v.links) && v.links[0] && v.links[0].url) for (const l of v.links) if (l.status && l.status !== 'pending') o[l.title] = l.status + ' ' + (l.error || ''); } return o; }).catch(() => last); if (Object.values(last).filter((x) => /failed|skipped|timeout/.test(x)).length + sent.filter((x) => !x.auto).length >= need) break; }
  if (process.env.SHOW) { console.log(JSON.stringify(sent), calls, JSON.stringify(last)); for (const q of c.pages()) { if (process.env.SHOT && /ashby|smartrec/.test(q.url())) await q.screenshot({ path: process.env.SHOT }); console.log(q.url().slice(0, 120)); } }
  await c.close(); fs.rmSync(dir, { recursive: true, force: true });
  for (const [, t] of jobs) { const s = sent.filter((x) => x.job === t && !x.auto); ok(s.length === 1, t + ': sent once (' + s.length + ') ' + (last[t] || '')); ok(s[0] && s[0].cv.includes(t.replace(/ /g, '_') + '_CV'), t + ': with the CV made for it: ' + (s[0] && s[0].cv)); if (s[0] && s[0].all) ok(!/others:/.test(s[0].all), t + ': no second CV beside it: ' + s[0].all); }
  ok(!sent.some((x) => x.auto), 'nothing goes into "Autofill from resume"');
  L.done('jgtogether');
})().catch((e) => { console.error(e); process.exit(1); });
