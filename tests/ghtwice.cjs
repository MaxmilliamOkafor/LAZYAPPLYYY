// The company's page reports "loaded" twice while Greenhouse's form is being opened: the job is not skipped.
const fs = require('fs'); const src = fs.readFileSync(require('path').resolve(process.argv[2]) + '/background.js', 'utf8').replace(/\r/g, '');
const a = src.indexOf('const ghFormTried'), z = src.indexOf('const GH_GONE', a);
let url = 'https://www.jumpco.example/jobs?gh_jid=55', opened = 0; global.self = globalThis;
global.fetch = async () => { await new Promise((r) => setTimeout(r, 300)); return { status: 200 }; };
global.chrome = { storage: {}, tabs: { get: async () => ({ url }), update: async (t, o) => { opened++; setTimeout(() => { url = o.url; }, 400); } } };
(0, eval)(src.slice(a, z) + ';globalThis.O=openGreenhouseForm');
(async () => {
  const link = { url: 'https://job-boards.greenhouse.io/jumpco/jobs/55' }; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const one = O(1, link, 0); await wait(100); const two = O(1, link, 0); await wait(400); const three = O(1, link, 0);
  const r = await Promise.all([one, two, three]); await wait(900);
  const later = await O(1, link, 0); // the form itself jumped back to the company: not tried for ever
  const ok = r.join() === 'opened,opened,opened' && opened === 1 && later === '';
  console.log(ok ? '1/1' : 'FAIL ' + r + ' opened ' + opened + ' later "' + later + '"'); process.exit(ok ? 0 : 1);
})();
