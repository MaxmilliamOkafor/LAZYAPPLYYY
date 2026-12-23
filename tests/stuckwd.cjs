// Workday: jobs already applied to are left at once; a tab at work says so; a date of birth that is not saved ends the job naming it.
const L = require('./_lib.cjs'); const path = require('path'); const ext = path.resolve(process.argv[2]);
const URL0 = 'https://acme.wd1.myworkdayjobs.com/en-US/Careers/job/Dublin/Data-Engineer_R-1';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await L.launch();
  const run = async (url, html, ms, prep) => {
    const p = await L.open(b, url, html, [], undefined);
    await p.evaluate(() => { const g = window.chrome.storage.local.get; window.chrome.storage.local.get = (k, cb) => g(k, (r) => cb(Object.assign({}, r, { isAutomationActive: true }))); });
    if (prep) await p.evaluate(prep);
    await p.addScriptTag({ path: ext + '/workdayStuck.js' });
    await p.evaluate(() => { if (window.__lazyStuckStart) window.__lazyStuckStart(); });
    await wait(ms);
    const sent = await p.evaluate(() => window.__sent);
    await p.close();
    return sent;
  };
  const [a, a2, c, d, d2, h] = await Promise.all([
    run(URL0, '<h2>Data Engineer</h2><p>You applied for this job on December 1, 2026</p>', 14000),
    run(URL0 + '/apply', "<h2>You've already applied for this job.</h2><button>View my applications</button>", 14000),
    run(URL0, '<h2>Data Engineer</h2><a data-automation-id="adventureButton" href="#">Apply</a><p>Our guide: "You applied for this job on" explained</p>', 14000),
    run(URL0 + '/apply/applyManually', '<h2>My Information</h2><input id="n" value="x"><div role="alert" data-automation-id="errorMessage">Error: The field Date of Birth is required and must have a value.</div><button data-automation-id="pageFooterNextButton">Save and Continue</button>', 24000),
    run(URL0 + '/apply/applyManually', '<h2>My Information</h2><input id="n" value="x"><div role="alert" data-automation-id="errorMessage">Error: The field Date of Birth is required and must have a value.</div><button data-automation-id="pageFooterNextButton">Save and Continue</button>', 24000, () => { window.__lazyAnswers = { dobDate: () => '1990-01-02' }; }),
    run(URL0 + '/apply/applyManually', '<h2>My Experience</h2><input id="n"><button data-automation-id="pageFooterNextButton">Next</button>', 12000, () => { setInterval(() => { const i = document.getElementById('n'); i.value += 'a'; i.dispatchEvent(new Event('input', { bubbles: true })); }, 500); }),
  ]);
  const skip = (s) => s.filter((m) => m && m.type === 'LAZY_STUCK_SKIP');
  L.ok(skip(a)[0] && skip(a)[0].kind === 'already', 'job page "You applied for this job on": left as already applied ' + JSON.stringify(skip(a)[0] || null));
  L.ok(skip(a2)[0] && skip(a2)[0].kind === 'already', 'apply page "already applied": left');
  L.ok(!skip(c).length, 'page with an Apply button stays');
  L.ok(skip(d)[0] && skip(d)[0].kind === 'answer' && /date of birth/i.test(skip(d)[0].reason), 'date of birth not saved: left naming it ' + JSON.stringify(skip(d)[0] || null));
  L.ok(!skip(d2).length, 'date of birth saved: not left');
  L.ok(h.some((m) => m && m.type === 'LAZY_ALIVE'), 'a tab that is typing says so');
  await b.close(); L.done('stuckwd');
})();
