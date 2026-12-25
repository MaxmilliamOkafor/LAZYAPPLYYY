// 25 Dec 2026: where the job is, from the ad's own job data. SmartRecruiters
// marks it in the page (no JSON-LD) and its form page names no place at all.
const L = require('./_lib.cjs'), fs = require('fs'), path = require('path');
const ext = path.resolve(process.argv[2]);
const SR = 'https://jobs.smartrecruiters.com/', U = '57bc06da-39b2-4f3a-8200-3f090b02abe6', V = '11111111-39b2-4f3a-8200-3f090b02abe6';
const place = (city, land) => '<li itemprop="jobLocation" itemscope itemtype="http://schema.org/Place"><span itemprop="address" itemscope itemtype="http://schema.org/PostalAddress"><meta itemprop="addressCountry" content="' + land + '"><meta itemprop="addressLocality" content="' + city + '"><meta itemprop="addressRegion"></span></li>';
const ad = (...p) => '<main itemscope itemtype="http://schema.org/JobPosting"><h1 itemprop="title">Engineer</h1><ul>' + p.join('') + '</ul><a class="js-oneclick" id="st-apply">Apply</a><a href="' + SR + 'external-referrals/company/Umbrella/publication/' + U + '?x=1">Refer a friend</a></main>';
const ld = (...l) => '<h1>Engineer</h1><script type="application/ld+json">' + JSON.stringify({ '@type': 'JobPosting', jobLocation: l.map((a) => ({ '@type': 'Place', address: { addressLocality: a[0], addressCountry: a[1] } })) }) + '</script>';
const AT = SR + 'Umbrella/744000161113082', FORM = SR + 'oneclick-ui/company/Umbrella/publication/';
const Q = 'Are you legally authorized to work in the country where this job is located?', S = 'Will you require sponsorship to work in the country where the job is located?';
(async () => {
  const b = await L.launch();
  for (const file of ['answerFix.js', 'atsAutomation.bundle.js']) {
    let code = fs.readFileSync(ext + '/' + file, 'utf8');
    if (file !== 'answerFix.js') { const at = code.lastIndexOf('(function', code.indexOf('if (g.__lazyAnswers) return;')); code = code.slice(at, code.indexOf('!function(n){var r={}', at)); }
    // The pages of one tab, one after another; the place read on the last.
    const visit = async (...pages) => {
      const c = await b.newContext(), p = await c.newPage(); let html = '';
      await p.route('**/*', (r) => r.fulfill(r.request().resourceType() === 'document' ? { contentType: 'text/html; charset=utf-8', body: html } : { status: 204, body: '' }));
      await p.addInitScript(L.stub);
      for (const [url, h] of pages) { html = h; await p.goto(url); await p.addScriptTag({ content: code }); }
      const r = await p.evaluate(([q, s, pr]) => {
        const A = window.__lazyAnswers, at = A.jobPlaceOnPage(), one = (x) => A.answerFor({ question: x, options: ['Yes', 'No'] }, pr, at) || null;
        return { at, work: one(q), sponsor: one(s) };
      }, [Q, S, L.PROFILE]);
      await c.close();
      return r;
    };
    // (The country is said once more after the place, in small letters.)
    const bare = (v) => v.replace(/ (united kingdom|united states|ireland)$/, '');
    const is = (r, want, m) => L.ok(bare(r.at) === want, file + ': ' + m + ' => ' + JSON.stringify(r.at));
    const london = ad(place('London', 'United Kingdom')), form = '<form><label>Email</label><input></form>';
    is(await visit([AT, london]), 'London, United Kingdom', 'SmartRecruiters ad');
    const f = await visit([AT, london], [FORM + U, form]);
    is(f, 'London, United Kingdom', 'its form, a page of its own');
    L.ok(f.work === 'Yes' && f.sponsor === 'No', file + ': right to work there answered: ' + f.work + ' / ' + f.sponsor);
    const us = await visit([AT, ad(place('Austin', 'United States'))], [FORM + U, form]);
    L.ok(bare(us.at) === 'Austin, United States' && us.work !== 'Yes', file + ': no right to work claimed where the profile has none: ' + us.at + ' ' + us.work);
    is(await visit([AT, london], [FORM + V, form]), '', "another job's form does not get it");
    is(await visit([SR + 'Umbrella', london + ad(place('Paris', 'France'))]), '', 'a list of jobs is not one ad');
    is(await visit([AT, ad(place('London', 'United Kingdom'), place('Paris', 'France'))]), '', 'an ad in two countries names none');
    is(await visit(['https://umbrella.example/o/engineer', ld(['Dublin', 'IE'])], ['https://umbrella.example/o/engineer/c/new', form]), 'Dublin, Ireland', 'JSON-LD, country code, form under the ad');
    is(await visit(['https://umbrella.example/o/engineer', ld(['Dublin', 'IE'])], ['https://umbrella.example/o/engineer-2/c/new', form]), '', 'a job whose address only starts alike');
    is(await visit([AT, '<div class="job__location">Cork, Ireland</div>' + london]), 'Cork, Ireland', 'the place shown on the page still comes first');
  }
  await b.close();
  L.done('adplace25dec');
})().catch((e) => { console.error(e); process.exit(1); });
