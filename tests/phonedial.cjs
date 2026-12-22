// Follow-up email signature (v0.10.5): the profile's phone with its country code, written once.
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] + '/emailVars.js', 'utf8');
const body = /function dialled\(n, code\) \{[\s\S]*?\n  \}/.exec(src)[0];
const dialled = new Function(body + '; return dialled;')();
let fails = 0;
const ok = (got, want) => { const p = got === want; if (!p) fails++; console.log((p ? 'ok   ' : 'FAIL ') + JSON.stringify(got) + ' (want ' + JSON.stringify(want) + ')'); };
ok(dialled('850000000', 'ireland_353'), '+353 850000000');
ok(dialled('0850000000', 'ireland_353'), '+353 850000000');
ok(dialled('+353 85 000 0000', 'ireland_353'), '+353 85 000 0000');
ok(dialled('353850000000', 'ireland_353'), '+353 850000000');
ok(dialled('2025550100', 'us_1'), '+1 2025550100');
ok(dialled('850000000', ''), '850000000');
ok(dialled('', 'ireland_353'), '');
console.log('phonedial: ' + (7 - fails) + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
