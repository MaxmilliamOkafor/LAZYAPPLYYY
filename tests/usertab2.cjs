// Link-click tab from a job tab: kept when you are reading it and it is not part of the application.
const fs = require('fs'); const ext = process.argv[2];
const s = fs.readFileSync(ext + '/background.js', 'utf8');
const a = s.indexOf('const JOB_POPUP_HOST'); const b = s.indexOf('// Closes tabs that the job in the automation tab opened');
const f = new Function(s.slice(a, b) + '; return isJobPopupUrl;')();
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
ok(!f('https://www.bbc.co.uk/news', 'job-boards.greenhouse.io'), 'news page is yours');
ok(!f('https://www.mongodb.com/company', 'job-boards.greenhouse.io'), 'company site is yours');
ok(f('https://accounts.google.com/o/oauth2', 'jobs.lever.co'), 'google sign-in is a pop-up');
ok(f('https://acme.wd5.myworkdayjobs.com/x', 'acme.wd5.myworkdayjobs.com'), 'workday is a pop-up');
ok(f('https://careers.acme.com/apply', 'www.acme.com'), 'same site is a pop-up');
ok(f('about:blank', 'x.com'), 'blank is a pop-up');
ok(/looking\.id !== id/.test(s) && /Kept the tab you are reading/.test(s), 'close skips the tab you are reading');
console.log(pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
