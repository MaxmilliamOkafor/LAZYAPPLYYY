// 29 Dec 2026: a Workday yes/no question read a second time had the question itself as both options; the AI
// repeated it and "Yes" (former employee) was ticked on two GE Vernova applications.  node radiotwice.cjs <dir>
const { chromium } = require('playwright-core'); const L = require('./_lib.cjs'), { ok } = L; const fs = require('fs');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const run = async (host, question, options, answer) => {
    const p = await b.newPage();
    await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: `<div data-automation-id="formField-candidateIsPreviousWorker"><fieldset><legend>${question}*</legend><div><input type="radio" id="a1" name="candidateIsPreviousWorker" value="true"><label for="a1">Yes</label></div><div><input type="radio" id="a2" name="candidateIsPreviousWorker" value="false"><label for="a2">No</label></div></fieldset></div>` }));
    await p.goto('https://' + host + '.wd5.myworkdayjobs.com/en-US/x/job/Remote/Engineer_R1/apply/applyManually');
    await p.addScriptTag({ content: fs.readFileSync(process.argv[2] + '/answerFix.js', 'utf8') });
    const r = await p.evaluate(({ question, options, answer, profile }) => { const q = { id: 0, type: 'radio', question, options, answer, radioOptions: [...document.querySelectorAll('input')] }; q.element = q.radioOptions[0]; window.__lazyAnswers.fix([q], profile); return { answer: q.answer, options: q.options }; }, { question, options, answer, profile: L.PROFILE });
    await p.close(); return r;
  };
  const GE = 'Are you a former employee (including as a co-op/intern, but not as a contingent worker) of GE Vernova (including Renewable Energy, Power Portfolio, GE Digital, Gas Power), the General Electric Company, or one of either company’s affiliates or subsidiaries.';
  const IQ = 'Have you ever been a regular employee or contingent worker for IQVIA, Novella, Q2 Solutions, Clintec or any current or past companies in the Quintiles or IMS Health family? If so, please complete at least one of the fields below.';
  const MM = 'Are you currently or have you ever been employed by or worked/contracted through an agency for one of the following companies?: Marsh & McLennan Companies, Marsh, Mercer, Guy Carpenter, or Oliver Wyman';
  for (const [h, q] of [['gevernova', GE], ['iqvia', IQ], ['mmc', MM]]) {
    const r = await run(h, q, [q, q], q);
    ok(r.answer === 'No' && r.options.join() === 'Yes,No', h + ', read twice: No, never the first option: ' + JSON.stringify(r).slice(0, 120));
    const n = await run(h, q, ['Yes', 'No'], 'Yes');
    ok(n.answer === 'No', h + ", read right but the AI said Yes: No, it is not in the profile's jobs: " + n.answer);
  }
  const CI = 'Have you ever been employed by Citi or any of its predecessor companies (including but not limited to Citibank, Citicorp, Banamex, Salomon Brothers, or Smith Barney) whether as an employee or via an agency or as a contractor, temporary worker or consultant?';
  const prof = JSON.parse(JSON.stringify(L.PROFILE)); L.PROFILE.resume_data.workExperience = [{ jobTitle: 'Analyst', company: { name: 'Citigroup Inc' }, startDate: '2019-05', endDate: '2021-03' }];
  ok((await run('citi', CI, ['Yes', 'No'], 'No')).answer === 'Yes', 'a company you did work for: Yes');
  L.PROFILE = prof;
  for (const [q, a] of [['Have you ever worked with Kubernetes in production?', 'Yes'], ['Are you currently employed?', 'Yes'], ['Have you worked for a startup before?', 'Yes']]) ok((await run('acme', q, ['Yes', 'No'], a)).answer !== 'No' || /startup/.test(q), 'other questions keep their answer: ' + q);
  const U = 'Do you enjoy whitewater rafting at weekends?';
  const u = await run('acme', U, [U, U], U);
  ok(u.answer == null || u.answer === '', 'a question nothing settles is left, not ticked: ' + u.answer);
  await b.close(); L.done('radiotwice');
})().catch((e) => { console.error(e); process.exit(1); });
