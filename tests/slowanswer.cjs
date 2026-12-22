// Lever, 21 Dec 2026: judged "No confirmation" 10 s after Submit while the
// site's answer was still on its way.
const L = require('./_lib.cjs'), { ok } = L; const ext = process.argv[2];
const html = '<h1>Engineer</h1><form><input type="email" name="email" value="a@b.test"><input type="file" name="resume"><button>Submit application</button></form>';
(async () => {
  const b = await L.launch();
  const one = async (late, err) => {
    const p = await L.open(b, 'https://jobs.lever.co/acme/1/apply', html, [ext + '/atsControls.js']);
    const r = await p.evaluate(async ([late, err]) => {
      window.__lazySlowMs = 8000;
      const api = Object.values(window).find((v) => v && typeof v === 'object' && typeof v.noConfirm === 'function');
      if (late) setTimeout(() => { document.body.innerHTML = '<h2>Application submitted!</h2><p>Thank you for applying</p>'; }, 4000);
      if (err) document.body.insertAdjacentHTML('beforeend', '<div role="alert">Please enter your phone</div>');
      const t0 = Date.now(); await Promise.race([api.noConfirm(() => {}), new Promise((r) => setTimeout(r, 15000))]);
      return { kinds: window.__sent.filter((m) => m.type === 'LAZY_STUCK_SKIP').map((m) => m.kind), ms: Date.now() - t0 };
    }, [late, err]);
    await p.close(); return r;
  };
  const [a, c, d] = await Promise.all([one(true), one(false), one(false, true)]);
  ok(a.kinds.join() === 'applied', 'confirmation 4 s later is counted as applied: ' + JSON.stringify(a));
  ok(c.kinds.join() === 'unconfirmed' && c.ms > 7000 && c.ms < 12000, 'no answer at all: still reported, after the longer wait: ' + JSON.stringify(c));
  ok(d.kinds.join() === 'unconfirmed' && d.ms < 3000, 'an error on the page is reported at once: ' + JSON.stringify(d));
  await b.close(); L.done('slowanswer');
})().catch((e) => { console.error(e); process.exit(1); });
