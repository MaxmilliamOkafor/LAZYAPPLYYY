// Run report: reason lines end on a whole sentence; the chart's "Failed (N)" is relabelled.
const fs = require('fs'), vm = require('vm');
const dir = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const src = fs.readFileSync(dir + '/runReport.js', 'utf8');
const m = /function shortReason\(r\) \{[\s\S]*?\n  \}/.exec(src);
ok(!!m, 'shortReason present');
const shortReason = m ? vm.runInNewContext('(' + m[0] + ')') : () => '';
const long = 'Workable refused the application with its own error ("please try again later"), twice. It usually does this after many applications in a short time; LazyApply waits and tries later.';
ok(shortReason(long) === 'Workable refused the application with its own error ("please try again later"), twice.', 'whole first sentence: ' + shortReason(long));
const noStop = 'Submit did not go through: We couldn\'t submit your application Please Note we have set up limits for applications across roles Candidates may not apply more than five times in any period';
const r = shortReason(noStop);
ok(r.length <= 138 && r.endsWith('…') && !/\s…$/.test(r) && noStop.startsWith(r.slice(0, -1)), 'no sentence end: cut on a word with …: ' + r);
ok(shortReason('Apply button not found') === 'Apply button not found', 'short reason unchanged');
console.log('reportwords: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
