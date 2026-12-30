/*
 * Answers for dropdown / yes-no questions the AI left unanswered or answered
 * with text that matches none of the options (the field then stayed empty and
 * the run waited on that job until its timeout).
 *
 * Only answers that follow from the user's own profile, or that apply the
 * application itself:
 *  - a privacy / data notice whose only option is "Acknowledge" / "Confirm";
 *  - work permit / passport / "authorised to work in X": from the profile's
 *    "Authorised to work" list, citizenship and visa requirement. If those do
 *    not settle it, nothing is picked (never guessed);
 *  - visa sponsorship needed: from the profile's visa requirement;
 *  - willing to relocate: from the profile;
 *  - available for the job's hybrid / office days: Yes (the job states it and
 *    the user chose to apply);
 *  - "have you worked at / are you an employee of <company>?": from the
 *    profile's work history (Yes only if that company is in it);
 *  - "are you a national / citizen of the country you are applying in?": from
 *    the profile's citizenship and the job's country;
 *  - English level: from the level saved with English in the profile, else
 *    the profile's own fluency wording (never "native" unless the profile says so);
 *  - a privacy / data / AI-use notice with several options: the option that
 *    acknowledges it ("I have read and agree", "Yes, I confirm");
 *  - voluntary diversity questions: Gender from the profile; race, ethnicity,
 *    veteran, disability, sexual orientation, transgender: the "I don't wish
 *    to answer" option (nothing about them is in the profile);
 *  - free-text salary expectation, notice period and start date: the user's
 *    own "Standard answers" (Credentials page), never invented; current
 *    employer: the current job in the profile.
 * Every answer is then matched to the exact option text ("Yes" -> "Yes, I am").
 *
 * Copied into atsAutomation.bundle.js (LAZY_ANSWER_FIX markers); loaded on its
 * own by the tests.
 */
(function (g) {
  "use strict";
  if (g.__lazyAnswers) return;

  const norm = (s) =>
    String(s == null ? "" : s)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9+ ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const EU = ["austria", "belgium", "bulgaria", "croatia", "cyprus", "czechia", "czech republic", "denmark", "estonia", "finland", "france", "germany", "greece", "hungary", "ireland", "italy", "latvia", "lithuania", "luxembourg", "malta", "netherlands", "poland", "portugal", "romania", "slovakia", "slovenia", "spain", "sweden"];
  const EEA_EXTRA = ["norway", "iceland", "liechtenstein"];
  const EU_WORDS = /\b(eu|e u|european union|eea|european economic area|europe)\b/;
  const DEMONYM = { irish: "ireland", german: "germany", french: "france", spanish: "spain", italian: "italy", dutch: "netherlands", polish: "poland", portuguese: "portugal", austrian: "austria", belgian: "belgium", swedish: "sweden", danish: "denmark", finnish: "finland", greek: "greece", czech: "czechia", hungarian: "hungary", romanian: "romania", bulgarian: "bulgaria", croatian: "croatia", slovak: "slovakia", slovenian: "slovenia", estonian: "estonia", latvian: "latvia", lithuanian: "lithuania", maltese: "malta", cypriot: "cyprus", luxembourgish: "luxembourg", british: "united kingdom", american: "united states", canadian: "canada" };
  const OTHER = ["united kingdom", "uk", "united states", "usa", "us", "canada", "switzerland", "australia", "new zealand", "india", "singapore", "united arab emirates", "uae"];
  const ALIAS = { uk: "united kingdom", "great britain": "united kingdom", britain: "united kingdom", england: "united kingdom", usa: "united states", us: "united states", america: "united states", "czech republic": "czechia", holland: "netherlands", uae: "united arab emirates", deutschland: "germany", eire: "ireland" };
  const canon = (c) => {
    c = norm(c);
    return ALIAS[c] || DEMONYM[c] || c;
  };

  function misc(profile) {
    return (profile && profile.resume_data && profile.resume_data.miscellaneous) || {};
  }
  function personal(profile) {
    return (profile && profile.resume_data && profile.resume_data.personalInformation) || {};
  }
  // The city a location question means: Dublin for a home in Lucan, Co. Dublin
  // (28 Dec 2026). The postal town stays for a postal address only.
  const IE_CITY = /^(dublin|cork|galway|limerick|waterford)$/;
  function homeCity(who) {
    const p = (who && who.resume_data && who.resume_data.personalInformation) || who || {};
    const town = String(p.city || "").trim();
    const county = String(p.state || p.county || "").replace(/^\s*(co\.?|county)\s+/i, "").trim();
    return town && /^(ireland|ie|republic of ireland)$/.test(norm(p.country)) && IE_CITY.test(norm(county)) ? county : town;
  }
  const POST_BOX = /\b(post ?code|postal( ?code)?|zip( ?code)?|eircode)\b/, STREET_BOX = /\b(street|address ?(line ?)?1|addressline1|address)\b/;
  /** Does this page ask for a postal address in boxes of its own? */
  function addressForm() {
    try {
      let post = false, street = false;
      for (const e of document.querySelectorAll("input, textarea")) {
        if (/^(hidden|file|checkbox|radio|submit|button)$/i.test(e.type || "") || !e.getClientRects().length) continue;
        const lab = e.labels && e.labels[0];
        const t = norm([lab && lab.textContent, e.getAttribute("aria-label"), e.name, e.id, e.placeholder].filter(Boolean).join(" ").replace(/([a-z])([A-Z0-9])/g, "$1 $2"));
        if (/e ?mail/.test(t)) continue;
        if (POST_BOX.test(t)) post = true; else if (STREET_BOX.test(t)) street = true;
        if (post && street) return true;
      }
    } catch (e) {}
    return false;
  }
  /** A box that asks for the city alone. */
  const cityBox = (who) => (addressForm() ? String(((who && who.resume_data && who.resume_data.personalInformation) || who || {}).city || "").trim() : homeCity(who));
  // "Lucan", "Lucan, Ireland", "Lucan, County Dublin, Ireland": your home and nothing else.
  function townOnly(text, me) {
    const home = homeCity(me), town = norm(me && me.city);
    if (!town || town === norm(home)) return false;
    const parts = String(text || "").split(",").map((x) => norm(x).replace(/^(county|co) /, "")).filter(Boolean);
    return parts.length > 0 && parts.length < 4 && parts[0] === town && parts.slice(1).every((x) => x === norm(home) || x === "leinster" || x === "munster" || x === "connacht" || canon(x) === canon(me.country));
  }
  // Where the profile says the user may work: {countries:Set, euWide:bool}
  function rights(profile) {
    const m = misc(profile);
    const list = Array.isArray(m.authorisedToWork) ? m.authorisedToWork : m.authorisedToWork ? String(m.authorisedToWork).split(/[,;/]+/) : [];
    const countries = new Set();
    let euWide = false;
    for (const x of list) {
      const v = typeof x === "object" && x ? x.label || x.value || x.name : x;
      const n = norm(v);
      if (!n) continue;
      if (EU_WORDS.test(n)) euWide = true;
      countries.add(canon(n));
    }
    const cit = canon(personal(profile).citizenship || m.citizenship || "");
    if (cit) {
      countries.add(cit);
      if (EU.includes(cit) || EEA_EXTRA.includes(cit)) euWide = true; // an EU/EEA passport
    }
    return { countries, euWide, citizenEU: EU.includes(cit) || EEA_EXTRA.includes(cit), visa: norm(m.visaRequirement), known: countries.size > 0 || euWide };
  }

  const YES = (opts) => pick(opts, "yes");
  const NO = (opts) => pick(opts, "no");
  // The option that means yes / no / the given text, or "".
  function pick(opts, want) {
    const w = norm(want);
    const list = (opts || []).map((o) => String(o == null ? "" : o));
    const first = (o) => norm(o).split(" ")[0];
    if (w === "yes" || w === "no") {
      const hit = list.find((o) => first(o) === w) || list.find((o) => norm(o) === (w === "yes" ? "true" : "false"));
      return hit || "";
    }
    return list.find((o) => norm(o) === w) || list.find((o) => norm(o).startsWith(w + " ")) || list.find((o) => w.startsWith(norm(o) + " ")) || "";
  }
  function matches(opts, ans) {
    if (!ans || !Array.isArray(opts) || !opts.length) return false;
    const a = norm(ans);
    return opts.some((o) => norm(o) === a);
  }

  // The country a question asks about ("authorised to work in Germany"), or
  // "eu", or the job's own location ("the specified hiring location").
  function placeAsked(q, jobPlace) {
    // "The UK (England, Wales, Northern Ireland)" is not Ireland.
    const t = (" " + norm(q) + " ").replace(/ northern ireland /g, " united kingdom ");
    if (EU_WORDS.test(t)) return { eu: true };
    const all = EU.concat(EEA_EXTRA, OTHER, Object.keys(ALIAS));
    for (const c of all) if (t.includes(" " + c + " ")) return { country: canon(c) };
    const jp = " " + norm(placeWithCountry(jobPlace || "")) + " ";
    for (const c of all) if (jp.includes(" " + c + " ")) return { country: canon(c), fromJob: true };
    return {};
  }

  let SENSITIVE = null; // set below
  const WORK_RIGHT = /\b(passport|work permit|right to work|authori[sz]ed to work|authori[sz]ation to work|authori[sz]es you to work|eligible to work|legally (allowed|able|permitted|entitled) to work|legal right|permission to work|work authori[sz]ation|working rights|rights to work)\b/;
  const SPONSOR = /\b(sponsor|sponsorship|require a visa|need a visa|visa support)\b/;
  // "Do you hold an ADDITIONAL / dual / second citizenship, nationality or
  // permanent residency (of any other country)?"
  const ADDL_CIT = /\b(additional|dual|second|another|other|multiple|more than one)\b.{0,60}\b(citizenships?|nationalit(y|ies)|permanent residen(cy|ce|t))\b|\b(citizenships?|nationalit(y|ies)|permanent residen(cy|ce))\b.{0,40}\b(of|in) (any )?(an)?other country\b|\b(citizen|national) (of|in) (any )?(an ?other|more than one|a second|another) (country|nation|state)\b/;
  // Answers the user confirmed themselves (23 Nov 2026). They win over the
  // AI and over the profile's visa setting.
  const CONFIRMED = {
    sponsorship: "no", // "Will you now or in the future require sponsorship...?" -> No
    // 28 Dec 2026, correcting the "no" of 23 Nov: three citizenships. The
    // profile has room for one, so the others are added to it.
    additionalCitizenship: "yes",
    citizenships: ["ireland", "united states", "united kingdom"],
  };
  // Citizenships listed in the profile ("Irish, British" = two).
  function citizenships(profile) {
    const raw = personal(profile).citizenship || misc(profile).citizenship || "";
    const list = Array.isArray(raw) ? raw : String(raw).split(/[,;/&]+|\band\b/);
    const mine = [...new Set(list.map((x) => canon(typeof x === "object" && x ? x.label || x.value : x)).filter(Boolean))];
    return mine.length === 1 && mine[0] === CONFIRMED.citizenships[0] ? CONFIRMED.citizenships.slice() : mine;
  }
  // Two of your citizenships on one list: the one for the job's country, else the EU one in Europe.
  function citizenshipFor(options, mine, at) {
    const names = (o) => norm(o).split(/\bor\b/).map(countryNamed).filter((c) => mine.includes(c)), eu = EU.concat(EEA_EXTRA);
    return options.find((o) => names(o).includes(at)) || (!at || eu.includes(at) || at === "united kingdom" ? options.find((o) => names(o).some((c) => eu.includes(c))) : null) || null;
  }
  const RELOCATE = /\b(relocat)/;
  const ARRANGEMENT = /\b(hybrid|in office|in the office|on ?site|onsite|days (a|per) week in|office days|days in (the )?office|commute|work from (our|the) office)\b/;
  const WILLING = /\b(happy|willing|able|available|comfortable|open|okay|ok|agree)\b/;
  const NOTICE = /\b(privacy|personal data|data protection|gdpr|your data|data policy|acknowledge|confirm|consent|terms|notice)\b/;
  const ACK_OPT = /^(i )?(acknowledge|confirm|agree|accept|consent|understand|yes|ok)\b|acknowledge|confirm/;

  // "County" / "State" / "Province" / "Region" of the user's address, from the
  // profile's state / city / address ("Swords, County Dublin, Ireland" → Dublin).
  const REGION = /^(county|state|province|region|state province|state or province|province or state|county or region|state region|prefecture|canton)( of residence)?$/;
  const regionKey = (x) => norm(x).replace(/^(county|co|state of|province of)\s+/, "").replace(/\s+(county|province|state)$/, "").trim();
  function regionAnswer(profile, opts) {
    const p = personal(profile);
    const parts = [];
    for (const v of [p.state, p.county, p.region, p.province, p.city, p.address, p.location, misc(profile).location]) {
      if (v && typeof v === "string") for (const x of v.split(/[,|]+/)) if (x.trim()) parts.push(x.trim());
    }
    const keys = Array.from(new Set(parts.map(regionKey).filter((k) => k && k.length > 1)));
    if (!keys.length) return "";
    for (const k of keys) {
      const hit = opts.find((o) => regionKey(o) === k);
      if (hit) return hit;
    }
    return "";
  }

  // "Prefix" / "Title" before the name: from the profile's gender only
  // (Mr for male, Ms for female, which says nothing about marriage).
  const PREFIX = /^(name )?(prefix|title|salutation|honorific)$/;
  function prefixAnswer(profile, opts) {
    const g = norm(personal(profile).gender);
    const want = /^(male|man|m)$/.test(g) ? ["mr"] : /^(female|woman|f)$/.test(g) ? ["ms"] : [];
    for (const w of want) {
      const hit = opts.find((o) => norm(o) === w);
      if (hit) return hit;
    }
    return "";
  }

  // "Have you previously worked for X?" / "Are you currently an employee of X?"
  const THERE_Q = /\b(?:have|are|were) you\b.{0,60}\b(?:(?:been )?employed(?: by| at| with)?\b|(?:former|regular|previous|past|current|contingent|contract|temporary)\b.{0,60}\b(?:employee|worker|contractor)\b|worked (?:for|at)\b)/;
  const THERE_NOT = /\b(relatives?|family member|spouse|partner of|government|public (?:sector|official|body)|auditors?|competitors?|big (?:4|four)|clients? of|dismissed|terminated|redundant|non compete|years? of experience|industry|sector|remotely|shifts?)\b/;
  const THERE_NAME = /\b(?:for|by|at|of|companies\??:|entities\??:)\s+(?:[a-z(]+[ ,]+){0,10}[A-Z][\w&.'’-]+/;
  const PREV_EMP = /\b(previously|ever|before|formerly|in the past|prior)\b.{0,40}\b(worked|been employed|employed|work)\b|\b(worked|been employed)\b.{0,40}\b(before|previously|in the past)\b|\b(former|ex) (employee|staff)\b/;
  const CUR_EMP = /\b(are you|currently)\b.{0,25}\b(an? )?(current )?(employee|employed|working)\b.{0,12}\b(of|at|by|with|for)\b/;
  /* An employer under every name a form uses (28 Dec 2026): "Citigroup Inc" on the CV was
     compared letter for letter, so "Have you ever worked for Citi?" came out No. */
  function employerNames(company) {
    const n = String(company || '').toLowerCase().replace(/[^a-z0-9&]+/g, ' ').replace(/\b(incorporated|inc|ltd|limited|llc|plc|gmbh|corp|corporation|co|company|group|holdings?|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
    const same = [['citi', 'citigroup', 'citibank'], ['meta', 'meta platforms', 'facebook']].find((g) => g.includes(n));
    return !n ? [] : same || [n];
  }
  function workHistory(profile) {
    const list = (profile && profile.resume_data && profile.resume_data.workExperience) || [];
    return (Array.isArray(list) ? list : []).map((w) => {
      const c = w && w.company;
      const name = norm(c && typeof c === "object" ? c.name || c.title : c);
      const current = !!w && (w.currentlyWorkHere === true || /^(present|current|now)$/i.test(String(w.endDate || "").trim()));
      return { name, current };
    }).filter((w) => w.name)
      // The name on file first, then the other names of the same employer.
      .flatMap((w) => [w].concat(employerNames(w.name).filter((n) => n !== w.name).map((n) => ({ name: n, current: w.current }))));
  }
  // The company a question names: "worked at Hootsuite", "employee of Dataiku".
  function companyAsked(question) {
    const q = String(question || "");
    let m = /\b(?:for|at|by|with|of)\s+([A-Z0-9][\w&.'’-]*(?:\s+(?:\([^)]{1,40}\)|[A-Z0-9][\w&.'’-]*)){0,4})/.exec(q);
    if (!m && q === q.toLowerCase()) {
      m = /\b(?:for|at|by|with|of)\s+([a-z0-9][\w&.'’-]*(?:\s+(?:\([^)]{1,40}\)|[a-z0-9][\w&.'’-]*)){0,3})\s*(?:\?|$|\(|,)/.exec(q);
      if (m && /^(a|an|the|any|our|us|this|that|your|one|another|other|some|which|what|company|organi[sz]ation)\b/.test(m[1])) m = null;
    }
    if (!m) return "";
    return norm(m[1].replace(/\([^)]*\)/g, " ")).replace(/\b(inc|ltd|llc|plc|gmbh|corp|corporation|company|limited|group)\b/g, "").trim();
  }
  function employerAnswer(question, profile, opts) {
    const t = norm(question);
    const current = CUR_EMP.test(t) && !PREV_EMP.test(t);
    if (!PREV_EMP.test(t) && !current) return null;
    if (toolAsked(t) || RELATIVES_Q.test(t)) return null;
    // "an agency of / a subsidiary of / any of our affiliates": the history cannot tell.
    if (/\b(agency|agencies|subsidiar|affiliate|partner|client|customer|any of)\b/.test(t)) return null;
    const co = companyAsked(question);
    const hist = workHistory(profile);
    if (!co || co.length < 2 || !hist.length) return null;
    const words = (x) => x.split(" ").filter((w) => w.length > 1);
    const same = (a) => a === co || (words(co).length && words(co).every((w) => words(a).includes(w))) || (words(a).length && words(a).every((w) => words(co).includes(w)));
    const hit = hist.some((w) => (!current || w.current) && same(w.name));
    return hit ? YES(opts) || null : NO(opts) || null;
  }

  // "Are you a national / citizen of the country where you are applying?"
  const NATIONAL = /\b(national|citizen)\b.{0,50}\b(country|countries)\b.{0,50}\b(apply|applying|position|role|job|located|based|work)\b/;
  function nationalAnswer(question, profile, jobPlace, opts) {
    const mine = citizenships(profile);
    if (!mine.length) return null;
    const where = placeAsked(question, jobPlace).country || placeAsked("", jobPlace).country;
    if (!where) return null;
    return mine.includes(where) ? YES(opts) || null : NO(opts) || null;
  }

  // English level, from the profile's languages.
  const ENGLISH = /\benglish\b.{0,50}\b(level|proficien|rate|fluen|skill|command|abilit)|\b(level|proficien|rate|fluen|command)\w*\b.{0,50}\benglish\b/;
  const LEVELS = [
    ["native", /\b(native|mother tongue|bilingual|first language)\b/],
    ["fluent", /\b(fluent|full professional|c2|c1|advanced|proficient|excellent|expert)\b/],
    ["professional", /\b(professional working|professional|upper intermediate|b2|good|very good)\b/],
    ["intermediate", /\b(intermediate|limited working|b1|conversational|fair)\b/],
    ["basic", /\b(basic|elementary|beginner|a1|a2|limited)\b/],
  ];
  const levelOf = (x) => { const n = norm(x); const l = LEVELS.find(([, re]) => re.test(n)); return l ? l[0] : ""; };
  function englishAnswer(profile, opts) {
    const list = (profile && profile.resume_data && profile.resume_data.languages) || [];
    const en = (Array.isArray(list) ? list : []).find((x) => /^english\b/i.test(String(x && typeof x === "object" ? x.language || x.name : x).trim()));
    if (!en) return null;
    const saved = levelOf(typeof en === "object" ? en.level || en.proficiency || en.fluency : "");
    if (!saved) return null; // listed with no level: left
    const want = saved;
    const order = LEVELS.map(([k]) => k);
    for (let i = order.indexOf(want); i < order.length; i++) {
      const hit = opts.find((o) => levelOf(o) === order[i]);
      if (hit) return hit;
    }
    return null;
  }

  // Notices: privacy / data / AI-use / recruitment statements to acknowledge.
  const NOTICE_Q = /\b(privacy|personal data|data protection|gdpr|your data|data policy|privacy (notice|policy|statement)|recruitment (privacy|statement|notice)|ai (use )?policy|policy for application|have read|acknowledge|terms and conditions|candidate (notice|statement))\b/;
  const ACK_STRONG = /\b(acknowledge|i confirm|confirm|agree|accept|consent|i have read|i understand|understood|read and)\b/;
  const NOT_ACK = /\b(not|don t|do not|disagree|decline|withdraw|no)\b/;
  function noticeAnswer(t, opts) {
    if (!NOTICE_Q.test(t) || SENSITIVE.test(t) || /\b(future|other (roles|positions|opportunities)|talent (pool|community)|marketing|newsletter|contact you about)\b/.test(t)) return null;
    const strong = opts.find((o) => ACK_STRONG.test(norm(o)) && !NOT_ACK.test(norm(o)));
    if (strong) return strong;
    if (/\b(confirm|acknowledge|have read|agree|accept|understand)\b/.test(t)) return YES(opts) || null;
    return null;
  }

  // Voluntary diversity (EEO) questions.
  const EEO = /\b(gender|race|racial|ethnic|ethnicity|hispanic|latin[oax]|latine|veteran|disabilit|disabled|sexual orientation|transgender|lgbt|under ?represented (group|minorit)|colou?r race)/;
  const DECLINE = /\b(declin(e|es|ed|ing)|not declar\w*|undeclared|not (specified|stated|provided)|no answer|prefer (not|to not)|don t wish|do not wish|not wish|choose not|rather not|not to (say|answer|disclose|self identify)|wish not|not disclose|undisclosed|do not want|don t want)\b/;
  // "I am a protected veteran, but I choose not to say which kind" says the user
  // IS one: only a choice that claims nothing is a way of not answering.
  const CLAIMS = /^(yes|i am an? |i m an? |i have |i identify as|i belong)/;
  const declineOf = (opts) => { const all = opts.filter((o) => DECLINE.test(norm(o))); return all.find((o) => !CLAIMS.test(norm(o) + " ")) || null; };
  function eeoAnswer(t, profile, opts) {
    if (!EEO.test(t) || !opts.length) return null;
    const decline = declineOf(opts);
    // Gender (not "transgender" / "gender identity... mark all"): the profile's own.
    if (/\bgender\b|\bsex\b/.test(t) && !/\btransgender|trans\b|identity.*(apply|all)|pronoun/.test(t)) {
      const gnd = norm(personal(profile).gender);
      const want = /^(male|man|m)$/.test(gnd) ? /^(male|man|cis ?gender male|cis ?male|he him)\b/ : /^(female|woman|f)$/.test(gnd) ? /^(female|woman|cis ?gender female|cis ?female|she her)\b/ : null;
      const hit = want && opts.find((o) => want.test(norm(o)));
      if (hit) return hit;
    }
    return decline || null;
  }

  // The user's own standard answers (Credentials page → "Standard answers"):
  // {salary, notice, start}. Read once from storage; the tests set them directly.
  const STD = {
    salary: "", notice: "", start: "", nonCompete: "", government: "", governmentFamily: "", driving: "",
    relatives: "", record: "",
    // Per region (EU/EEA, UK, US, Canada): "yes" / "no" / "" (not set).
    authEU: "", authUK: "", authUS: "", authCA: "", sponsorEU: "", sponsorUK: "", sponsorUS: "", sponsorCA: "",
    relocate: "", remote: "", onsite: "", assessments: "", background: "", drugTest: "",
    heardAbout: "", dob: "", birthCountry: "",
    appliedBefore: "", accommodation: "", travel: "", futureRoles: "",
    sponsorAny: "", otherCitizenship: "",
  };
  // Knock-out questions a recruiter filter rejects when left blank or answered
  // "No": the answer nearly every applicant gives, used only while the user's
  // own Standard answers leave them empty (theirs always win). Facts about the
  // user (work rights, sponsorship, citizenship, notice, salary) never come
  // from here: they come from the profile.
  const KNOCKOUT_DEFAULTS = { remote: "yes", onsite: "yes", assessments: "yes", background: "yes", drugTest: "yes", travel: "yes", futureRoles: "yes", accommodation: "no" };
  function knockoutDefaults() { for (const k of Object.keys(KNOCKOUT_DEFAULTS)) if (!STD[k]) STD[k] = KNOCKOUT_DEFAULTS[k]; }
  knockoutDefaults();
  try {
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      const load = (v) => { v = v && typeof v === "object" ? v : {}; for (const k of Object.keys(STD)) STD[k] = typeof v[k] === "string" ? v[k].trim() : ""; knockoutDefaults(); };
      chrome.storage.local.get("lazyStdAnswers", (r) => load(r && r.lazyStdAnswers));
      chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch.lazyStdAnswers) load(ch.lazyStdAnswers.newValue); });
    }
  } catch (e) {}
  const SALARY_Q = /\b(salary|compensation|remuneration|pay|rate|financial|earnings?|wage|package)\b.{0,40}\b(expect|requirement|range|desired|looking for|targeting)|\b(expected|desired|target|preferred)\b.{0,25}\b(salary|compensation|remuneration|pay|base|rate|wage|package)\b|\b(hourly|daily|day) rate\b|\brate per (hour|day)\b/;
  // ---- Money: the currency and the unit a salary question asks for.
  // ECB euro reference rates of 7 Dec 2026 (units of each currency per 1 EUR).
  const RATES = { EUR: 1, USD: 1.0865, GBP: 0.8367, PLN: 4.43, CHF: 0.9259, SEK: 11.214, NOK: 10.744, DKK: 7.4734, CZK: 24.387, HUF: 369.35, RON: 5.3491, ISK: 137, CAD: 1.5447, AUD: 1.6482, NZD: 2.0119, SGD: 1.4051, INR: 100.751, JPY: 174.31, ILS: 3.582, TRY: 55.4345, ZAR: 18.9007, HKD: 8.5116 };
  const CUR_NAMES = [
    ["EUR", /(\beur\b|€|\beuros?\b)/i], ["GBP", /(\bgbp\b|£|\bpounds?( sterling)?\b|\bsterling\b)/i], ["PLN", /(\bpln\b|\bzł|\bzl\b|\bzlot[yi]|\bzłot[yi])/i],
    ["USD", /(\busd\b|us\$|\bus dollars?\b|\$)/i], ["CHF", /(\bchf\b|\bswiss francs?\b)/i], ["SEK", /\bsek\b|\bswedish kron/i], ["NOK", /\bnok\b|\bnorwegian kron/i],
    ["DKK", /\bdkk\b|\bdanish kron/i], ["CZK", /\bczk\b|\bkč\b|\bczech kor/i], ["HUF", /\bhuf\b|\bforint/i], ["RON", /\bron\b|\blei\b|\bleu\b/i], ["CAD", /\bcad\b|\bcanadian dollars?\b|(?<![a-z])ca?\$/i],
    ["AUD", /\baud\b|\baustralian dollars?\b|(?<![a-z])a\$/i], ["ISK", /\bisk\b/i], ["NZD", /\bnzd\b/i], ["SGD", /\bsgd\b/i], ["INR", /\binr\b|₹/i], ["JPY", /\bjpy\b|¥/i], ["ILS", /\bils\b|₪/i], ["TRY", /\btry\b|₺/i], ["ZAR", /\bzar\b/i], ["HKD", /\bhkd\b/i],
  ];
  // The currency a text names, else "". Read on the raw text (symbols count).
  function currencyIn(text) {
    const raw = String(text || "");
    const hits = CUR_NAMES.filter(([, re]) => re.test(raw)).map(([c]) => c);
    // "$" inside "CA$" / "A$" / "US$" is that currency, not USD.
    const own = hits.filter((c) => c !== "USD" || !/(c|a|nz|s|hk)\$/i.test(raw) || /\busd\b|us\$/i.test(raw));
    if (own.length <= 1) return own[0] || "";
    return own.find((c) => c !== "EUR") || own[0]; // "in PLN (not EUR)": the one that is not the default
  }
  // The unit a question asks for: "hour" / "day" / "month" / "year" / "".
  function unitIn(t) {
    const hour = /\b(hourly|per hour|an hour|hour rate|rate per hour|per hr|\/ ?h(ou)?r)\b/.test(t);
    const day = /\b(daily|per day|a day|day rate|rate per day|daily rate)\b/.test(t);
    const month = /\b(monthly|per month|a month|month|miesi\w*|mensuel\w*|monatlich\w*|mensual\w*)\b/.test(t);
    const year = /\b(annual\w*|yearly|per year|a year|per annum|p a|year|annum|jaehrlich|anual)\b/.test(t);
    if ([hour, day, month, year].filter(Boolean).length !== 1) return "";
    return hour ? "hour" : day ? "day" : month ? "month" : "year";
  }
  // "Please specify if the salary expectation is provided hourly or monthly":
  // asks for the unit, not for an amount.
  const UNIT_Q = /\b(hourly|monthly|annual\w*|yearly|daily|per (hour|month|year|annum|day))\s*(or|\/)\s*(hourly|monthly|annual\w*|yearly|daily|per (hour|month|year|annum|day))\b/;
  const unitsOffered = (t) => ({ year: /\b(annual\w*|yearly|per year|per annum)\b/.test(t), month: /\b(monthly|per month)\b/.test(t), hour: /\b(hourly|per hour)\b/.test(t), day: /\b(daily|per day)\b/.test(t) });
  // "Currency of the salary expectations" / "Which currency?": the currency only.
  const CURRENCY_Q = /^(please )?(specify |indicate |state |select |choose )?(the |your )?(preferred |salary |payment )?currency\b|\bcurrency (of|for) (the |your )?(salary|expect\w*|compensation|pay|remuneration|rate)\b|\b(which|what) currency\b/;
  const UNIT_WORD = { year: "Annual", month: "Monthly", hour: "Hourly", day: "Daily" };
  // The user's own figure: { amount (per year unless it says otherwise), code, unit }.
  function ownMoney(profile) {
    const own = STD.salary || ownSalary(profile);
    const m = /\d[\d,. ]*\s*k?\b/i.exec(own || "");
    if (!m) return null;
    let n = Number(m[0].replace(/k/i, "").replace(/[,. ](?=\d{3}\b)/g, "").replace(/[^\d.]/g, ""));
    if (/k\s*$/i.test(m[0].trim())) n *= 1000;
    if (!n) return null;
    const unit = unitIn(norm(own)) || (n < 300 ? "hour" : n < 12000 ? "month" : "year");
    return { amount: n, code: currencyIn(own), unit, text: own };
  }
  // Working time used to turn a yearly figure into another unit: 220 days of 8 hours.
  const PER_YEAR = { year: 1, month: 12, day: 220, hour: 1760 };
  const ROUND = { year: 1000, month: 100, day: 10, hour: 1 };
  /** The user's salary for a question, in the unit and currency it asks for (else theirs). */
  function moneyAnswer(t, rawQuestion, profile, ctx) {
    const me = ownMoney(profile);
    if (!me) return STD.salary || ownSalary(profile) || "";
    ctx = ctx || {};
    const unit = unitIn(t) || ctx.unit || me.unit;
    const asked = currencyIn(rawQuestion) || ctx.currency || ctx.local || "";
    const code = asked || me.code;
    if (code === "USD") {
      const u = usPay(rawQuestion, ctx);
      if (u) {
        const r0 = ROUND[unit];
        let v = Math.max(r0, (u.range ? Math.ceil(u.year / PER_YEAR[unit] / r0) : Math.round(u.year / PER_YEAR[unit] / r0)) * r0);
        if (u.range) v = Math.min(Math.floor(u.range.hi / PER_YEAR[unit]), Math.max(Math.ceil(u.range.lo / PER_YEAR[unit]), v));
        ctx.why = u.range ? "the bottom of the job's posted range (the safest figure), $" + Math.round(u.range.lo / PER_YEAR[unit]).toLocaleString("en-US") + " to $" + Math.round(u.range.hi / PER_YEAR[unit]).toLocaleString("en-US") : "a safe US figure, below every senior range seen, as the job posts no range";
        return v + " USD";
      }
    }
    let n = me.amount * PER_YEAR[me.unit] / PER_YEAR[unit];
    if (asked && me.code && asked !== me.code) {
      if (!RATES[asked] || !RATES[me.code]) return "";
      n = n / RATES[me.code] * RATES[asked];
    }
    const r = ROUND[unit] * (asked === "HUF" || asked === "JPY" || asked === "ISK" || asked === "INR" ? (unit === "hour" ? 100 : 10) : 1);
    n = Math.max(r, Math.round(n / r) * r);
    if (unit === me.unit && (!asked || asked === me.code)) return me.text; // the user's own words
    return (n + " " + (code || "")).trim();
  }
  // A question naming no currency follows the job's country when it has its own
  // money (UK: GBP, Poland: PLN, Switzerland: CHF, Sweden: SEK, Norway: NOK,
  // Denmark: DKK, Iceland: ISK, United States: USD). A job placed in several
  // countries, or in Canada, keeps the user's own.
  const LOCAL_CUR = [
    ["GBP", /\b(united kingdom|great britain|england|scotland|wales|northern ireland|uk|gb|london|manchester|edinburgh|glasgow|belfast|birmingham|leeds|bristol|cambridge|oxford|reading|milton keynes|newcastle|sheffield|nottingham|liverpool|cardiff|southampton|aberdeen|leicester|coventry|brighton|york|bath|guildford|swindon|basingstoke)\b/],
    ["PLN", /\b(poland|polska|warsaw|warszawa|krakow|cracow|wroclaw|poznan|gdansk|gdynia|lodz|katowice|lublin|szczecin|bydgoszcz|bialystok|rzeszow|torun|sopot)\b/],
    ["CHF", /\b(switzerland|schweiz|suisse|svizzera|liechtenstein|vaduz|zurich|geneva|geneve|genf|ginevra|basel|bale|bern|berne|lausanne|lugano|zug|baar|lucerne|luzern|winterthur|st gallen|sankt gallen|schaffhausen|neuchatel|fribourg|rotkreuz|aarau|baden ch|biel|bienne|sion|chur|thalwil|schlieren|wallisellen|opfikon|kloten)\b/],
    ["SEK", /\b(sweden|sverige|stockholm|gothenburg|goteborg|malmo|uppsala|linkoping|lund|vasteras|orebro|umea|helsingborg|jonkoping|norrkoping|solna|kista|sundbyberg|lulea)\b/],
    ["NOK", /\b(norway|norge|oslo|bergen|trondheim|stavanger|kristiansand|tromso|drammen|fredrikstad|lysaker|fornebu|sandvika)\b/],
    ["DKK", /\b(denmark|danmark|copenhagen|kobenhavn|aarhus|odense|aalborg|esbjerg|lyngby|kongens lyngby|ballerup|billund|bagsvaerd|hellerup|kastrup|soborg)\b/],
    ["ISK", /\b(iceland|island is|reykjavik)\b/],
  ];
  const CUR_COUNTRY = { GBP: "united kingdom", PLN: "poland", CHF: "switzerland", SEK: "sweden", NOK: "norway", DKK: "denmark", ISK: "iceland", USD: "united states" };
  const US_STATES = "alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|west virginia|wisconsin|wyoming|washington state|washington dc|washington d c|district of columbia";
  const US_PLACES = "united states|united states of america|usa|u s a|u s|us|america|nyc|new york|san francisco|bay area|sf bay area|silicon valley|seattle|austin|boston|chicago|los angeles|san jose|san diego|palo alto|mountain view|menlo park|sunnyvale|santa clara|cupertino|redmond|bellevue|denver|boulder|atlanta|miami|dallas|houston|phoenix|philadelphia|pittsburgh|detroit|minneapolis|salt lake city|raleigh|durham|charlotte|nashville|portland|jersey city|brooklyn|manhattan|irvine|columbus|indianapolis|st louis|kansas city|tampa|orlando";
  // Two-letter state codes after a comma ("Cambridge, MA"). Left out: DE (Germany),
  // IN (India), MT (Malta), which more often mean the country.
  const US_CODE = /([a-z .'-]*),\s*(al|ak|az|ar|ca|co|ct|dc|fl|ga|hi|id|il|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy)\b(?!\s*[a-z])/g;
  const CANADA = /\b(canada|ontario|quebec|british columbia|alberta|manitoba|saskatchewan|nova scotia|new brunswick|toronto|vancouver|montreal|ottawa|calgary|edmonton|waterloo|kitchener|mississauga|winnipeg)\b|,\s*(on|bc|qc|ab|mb|sk|ns|nb)\b(?!\s*[a-z])/;
  function localCurrency(place) {
    let raw = String(place == null ? "" : place).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    if (!raw.trim() || CANADA.test(raw)) return "";
    // The US first: its place names would otherwise read as English cities
    // (New York, Cambridge MA, London KY, Birmingham AL).
    let us = false;
    raw = raw.replace(US_CODE, () => { us = true; return " ; "; });
    let p = " " + norm(raw) + " ";
    const usRe = new RegExp("\\b(" + US_STATES + "|" + US_PLACES + ")\\b", "g");
    p = p.replace(usRe, () => { us = true; return " "; });
    const hits = LOCAL_CUR.filter(([, re]) => re.test(p)).map(([c]) => c);
    if (us) hits.push("USD");
    if (hits.length !== 1) return "";
    // Also placed in another country ("Paris; London"): keep the user's own currency.
    const rest = " " + p.replace(/\bnorthern ireland\b/g, " ").replace(/\s+/g, " ").trim() + " ";
    const other = new Set(Object.entries(CITY_COUNTRY).filter(([city]) => rest.includes(" " + city + " ")).map(([, c]) => c).concat(Object.values(CITY_COUNTRY).filter((c) => rest.includes(" " + c + " "))));
    for (const c of other) if (c !== CUR_COUNTRY[hits[0]]) return "";
    return hits[0];
  }
  // ---- US jobs: a salary answer inside the job's posted pay range, so a
  // "higher than our range" knockout never rejects it: the bottom of the range. With no range posted,
  // a US-market figure for the user's level (Standard answer salaryUSD wins).
  // Safest: 134 US senior-engineer postings (Dec 2026) all topped out at 170,200 or more.
  const US_SALARY = 130000; // USD per year
  const PAY_RANGE = /(?:usd|us\$|\$)\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\s*(k)?\s*(?:usd)?\s*(?:-|–|—|to|and)\s*(?:usd|us\$|\$)?\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\s*(k)?([^.;\n$]{0,40})/gi;
  const UNIT_LIMIT = { year: [20000, 1000000], month: [1500, 80000], hour: [10, 500] };
  /** Pay ranges in US dollars a text states, per year: [{lo, hi, unit}]. */
  function payRanges(text) {
    const out = [];
    const raw = String(text || "");
    PAY_RANGE.lastIndex = 0;
    let m;
    while ((m = PAY_RANGE.exec(raw))) {
      let lo = Number(m[1].replace(/,/g, "")), hi = Number(m[3].replace(/,/g, ""));
      const k = m[2] || m[4]; // "$150-200k" and "$150k-200" are both thousands
      if (k && lo < 1000) lo *= 1000;
      if (k && hi < 1000) hi *= 1000;
      const tail = String(m[5] || "").toLowerCase();
      const unit = /\b(hour|hourly|hr)\b|\/\s*h/.test(tail) ? "hour" : /\bmonth/.test(tail) ? "month" : /\b(year|annual\w*|annum|yr)\b/.test(tail) ? "year" : hi < 500 ? "hour" : hi < 20000 ? "month" : "year";
      const [a, b] = UNIT_LIMIT[unit];
      if (!(lo >= a && hi <= b && hi >= lo && hi <= lo * 3.5)) continue;
      out.push({ lo: lo * PER_YEAR[unit], hi: hi * PER_YEAR[unit], unit });
    }
    return out;
  }
  /** One range for the job: where several (by city) overlap, the overlap; else the first. */
  function postedRange(text) {
    const r = payRanges(text);
    if (!r.length) return null;
    const lo = Math.max(...r.map((x) => x.lo)), hi = Math.min(...r.map((x) => x.hi));
    return lo <= hi ? { lo, hi } : { lo: r[0].lo, hi: r[0].hi };
  }
  let payCache = { href: null, range: null };
  /** The pay range the job page posts, else null. */
  function jobPayOnPage() {
    try {
      if (payCache.href === location.href) return payCache.range;
      const el = document.querySelector('.pay-range, [class*="pay-range" i], [class*="payRange" i], [data-ui="job-salary"], [class*="salary" i], [class*="compensation" i]');
      let range = el ? postedRange(el.textContent) : null;
      if (!range && document.body) range = postedRange(String(document.body.innerText || document.body.textContent || "").slice(0, 300000));
      payCache = { href: location.href, range };
      return range;
    } catch (e) { return null; }
  }
  /** The yearly USD figure to give: the bottom of a posted range (safest), else the US-market figure for a US job. */
  function usPay(rawQuestion, ctx) {
    ctx = ctx || {};
    const r = postedRange(rawQuestion) || ctx.range || null;
    if (r) return { year: r.lo, range: r };
    if (ctx.local === "USD") return { year: Number(String(STD.salaryUSD || "").replace(/[^\d.]/g, "")) || US_SALARY, range: null };
    return null;
  }
  // "The range for this role is $150,000 - $190,000. Is that acceptable?" -> Yes.
  const RANGE_OK_Q = /\b(salary|compensation|pay|base|range|rate|remuneration|package|ote)\b.{0,200}\b(acceptable|accept|aligns?|aligned|in line|within|comfortable|okay|ok with|agree|work(s)? for you|meets?|fit|suits?)\b|\b(acceptable|aligns?|aligned|comfortable|okay|ok with|agree)\b.{0,200}\b(salary|compensation|pay|range|rate)\b/;
  const RANGE_NOT = /\b(above|exceed\w*|higher than|more than|below|less than|lower than|outside|negotiat\w*|current)\b/;
  function rangeOkAnswer(question, opts, place) {
    const t = norm(question);
    if (!RANGE_OK_Q.test(t) || RANGE_NOT.test(t) || !/\b(range|salary|compensation|pay|rate|base)\b/.test(t)) return null;
    if (localCurrency(place) !== "USD" && !payRanges(question).length) return null;
    return YES(opts) || null;
  }
  /** Unit and currency a whole form settles on: a "hourly or monthly?" question, a currency named on an amount, the job's country. */
  function moneyContext(questions, place) {
    const ctx = { unit: "", currency: "", local: localCurrency(place), range: null };
    for (const q of questions || []) {
      const raw = String((q && (q.question || q.label)) || "");
      const t = norm(raw);
      if (UNIT_Q.test(t) && !ctx.unit) { const u = unitsOffered(t); ctx.unit = u.year ? "year" : u.month ? "month" : u.day ? "day" : u.hour ? "hour" : ""; }
      else if (SALARY_Q.test(t) && !CURRENCY_Q.test(t) && !ctx.currency) ctx.currency = currencyIn(raw);
      if (!ctx.range) ctx.range = postedRange(raw);
    }
    if (!ctx.range && (ctx.local === "USD" || ctx.currency === "USD")) ctx.range = jobPayOnPage();
    return ctx;
  }
  const NOTICE_PERIOD_Q = /\bnotice period\b|\bhow much notice\b|\bhow (soon|quickly) (can|could) you (start|join)\b/;
  // "Incorporation date" alone is the Spanish "fecha de incorporación": the
  // day you can join (Air Liquide, 9 Dec, after the notice period question).
  // "What is your earliest availability date?" (Ferrovial, 15 Dec run: not
  // read as a start date, so an AI guess 07//2027 with no day stopped the job).
  const START_Q = /\b(start date|starting date|earliest (possible )?(date|start|availability)|availability date|date of availability|date available|available from date|^available from$|^available (from|as of)( \d.*)?$|when (can|could|would) you (be able to )?start|how soon (can|could|would) you (be able to |be available to )?(start|join|begin)|when (would|will|could) you be available\b|available to (start|begin)|availability to start|date of joining|joining date|available start|^incorporation date|incorporation date (to|with|in) (the|our|this) (company|position|role|team))\b/;
  // "Start date" of a past job, a course, a school: a date from the profile,
  // never the availability answer.
  // A past position only ("position held", "your current position"): a
  // question about the job applied for ("if you were offered the position",
  // JLL / Pfizer 9 Dec) is still an availability question.
  const NOT_AVAIL = /\b(work experience|experience|employment|employer|job history|work history|position held|(current|present|previous|last|former|most recent) (position|role|job)|role held|previous|education|school|university|college|degree|course|study|studies|graduat\w*|attended|internship dates|mm yyyy|from to|(start|end) date (month|year))\b/;
  // "When are you available to start employment?" (UPS, 14 Dec 2026): the
  // job applied for, not a past one; "employment" there is no history word.
  const NEW_EMPLOYMENT = /\b(start|starting|begin|beginning|commence|commencing|take up|join(ing)?)( your| the| this| new| our)? (employment|work(ing)?|position|role|job)\b|\bemployment start\b/g;
  // The same question in other languages (Zeiss, Erste, inovex, 30 Dec 2026).
  const START_Q2 = /\b(dates? de disponibilite|date (de|d) (debut|entree|prise de poste|embauche)( souhaitee| possible)?|quand (pouvez|pourriez) vous (commencer|debuter|nous rejoindre)|disponible a partir du|(fruhest\w*|moglich\w*) (start|eintritt|beginn)\w*|(start|eintritts)(termin|datum)|wann (kannst|konntest|konnen|konnten) (du|sie)\b.{0,90}\b(starten|anfangen|beginnen|eintreten)|fecha de (inicio|incorporacion|disponibilidad)|cuando (puedes|podrias|puede|podria) (empezar|incorporarte|incorporarse)|data di (inizio|disponibilita)|startdatum|vanaf wanneer|data de (inicio|disponibilidade))\b/;
  const availQ = (t) => (START_Q.test(t) || START_Q2.test(t)) && !NOT_AVAIL.test(String(t).replace(NEW_EMPLOYMENT, " "));
  const CUR_TITLE_Q = /^(what is )?(your )?(current|present|most recent|latest) (job title|title|position|role|designation|job)( title)?$/;
  // ---- Questions answered from the user's own Standard answers (Yes / No).
  const NONCOMPETE_Q = /\b(non ?compete|non ?competition|non ?solicitation|restrictive covenant|garden leave)\b|\b(restrict\w*|prevent\w*|limit\w*)\b.{0,80}\b(agreement|covenant|contract)\b.{0,80}\b(employer|perform|work|job|role)\b|\bsubject to\b.{0,60}\bagreement\b.{0,80}\b(employer|restrict)|\b(agreements?|covenants?|contracts?)\b.{0,80}\b(employers?|party|company)\b.{0,120}\b(restrict\w*|limit\w*|prevent\w*|prohibit\w*)\b|\b(commitments?|obligations?)\b.{0,30}\b(another|other|any other|a different) (organi[sz]ation|company|employer)\b.{0,80}\b(affect|impact|interfere|conflict|limit)/;
  const GOV_FAMILY_Q = /\b(family|relative|spouse|partner|parent|sibling|child|children|household|in laws?)\b.{0,160}\b(government|public official|civil serv\w*|state owned|politically exposed|public sector official)\b|\b(government|public official|politically exposed)\b.{0,160}\b(family|relative|spouse|household)\b/;
  const RELATIVES_Q = /\b(are you|you are|if you re) related to\b|\brelatives? \d? ?or (any )?(persons?|individuals?)\b.{0,60}\b(relationship|covered)|\b(do|does|have) you (currently )?(have )?(any |a )?(close )?(friends? )?(or )?(relatives?|family members?)\b.{0,160}\b(work|works|working|employed|employees?|part of)\b|\bemployees?\b.{0,40}\b(your|a) (family member|relative|romantic partner)\b|\bdo you know,? (or are you related to )?any ?one (who (currently )?works?|at)\b|\bconnected persons?\b|\b(do|does) (you|any)\b.{0,60}\b(relatives?|family members?|close personal relationships?|personal relationships?)\b.{0,120}\b(work|works|working|employed|employees?|current)\b/;
  const RECORD_Q = /^(have you|are you|do you|please indicate if you|has|were you|during|in the)\b.{0,160}\b(convict\w*|criminal (offen[cs]es?|proceedings|record)|bankrupt\w*|county court judge?ments?|debarred|dismissed (from|for)|discharged,? suspended|asked to resign)\b/;
  const GOV_SELF_Q = /\b(government|public official|civil servant|state owned|politically exposed|public sector official|government (entity|agency|body|official))\b/;
  const DRIVING_Q = /\b(driv(ing|er s?|ers) licen[cs]e|driving license|licen[cs]e to drive|prawo jazdy|f[uü]hrerschein|permis de conduire|carnet de conducir|patente di guida|rijbewijs|k[oö]rkort)\b/;
  // ---- "Is the country of your citizenship one of: Cuba, Iran, North Korea...?"
  const EMBARGOED = ["cuba", "iran", "north korea", "syria", "sudan", "crimea", "russia", "belarus", "venezuela", "myanmar", "donetsk", "luhansk"];
  function embargoAnswer(t, profile, opts) {
    // "an ADDITIONAL citizenship that is NOT Iran, Cuba..." is the additional-citizenship rule.
    if (!/\b(citizen|citizenship|nationality|national)\b/.test(t) || ADDL_CIT.test(t)) return null;
    const named = EMBARGOED.filter((c) => (" " + t + " ").includes(" " + c + " "));
    if (named.length < 2) return null;
    const mine = citizenships(profile);
    if (!mine.length) return null;
    return mine.some((c) => named.includes(norm(c))) ? YES(opts) || null : NO(opts) || null;
  }
  // ---- Notice period / start as a list of durations ("2 Weeks", "1-3 months").
  function daysOf(x) {
    const t = norm(x);
    if (!t) return null;
    if (/\b(immediate\w*|asap|now|none|no notice|0 days?)\b/.test(t)) return 0;
    const m = /(\d+(?:\.\d+)?)\s*(?:to\s*)?(\d+)?\s*(day|week|month|year)/.exec(t);
    if (!m) { const w = /\b(one|two|three|four|six)\s+(day|week|month)/.exec(t); if (!w) return null; return { one: 1, two: 2, three: 3, four: 4, six: 6 }[w[1]] * { day: 1, week: 7, month: 30 }[w[2]]; }
    const n = parseFloat(m[2] || m[1]) * { day: 1, week: 7, month: 30, year: 365 }[m[3]];
    return /\b(more than|over|longer than)\b/.test(t) || /\+/.test(String(x)) ? n + 1 : n;
  }
  // The lowest and highest number of days an option stands for.
  function spanOf(o) {
    const hi = daysOf(o);
    if (hi == null) return null;
    const t = norm(o);
    if (/\b(more than|over|longer than)\b/.test(t) || /\+/.test(String(o))) return [hi, Infinity];
    if (/\b(less than|under|up to|within)\b/.test(t)) return [0, hi];
    const U = { day: 1, week: 7, month: 30, year: 365 };
    const r = /(\d+(?:\.\d+)?)\s*(day|week|month|year)?s?\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)\s*(day|week|month|year)/.exec(String(o).toLowerCase());
    return r ? [parseFloat(r[1]) * U[r[2] || r[4]], parseFloat(r[3]) * U[r[4]]] : [hi, hi];
  }
  // Only an option that says the user's own period (4 weeks = 1 month), or a
  // range holding it. Another period is never given in its place.
  function durationOption(days, opts) {
    const ds = opts.map((o) => ({ o, s: spanOf(o) })).filter((x) => x.s);
    const same = (a) => Math.abs(a - days) <= (days >= 28 ? 3 : 0);
    // "30 days" and "1 month" both listed: the one in your own words.
    const hit = ds.find((x) => x.s[0] === x.s[1] && x.s[0] === days && days === 30 && /\bmonth\b/.test(norm(x.o))) || ds.find((x) => x.s[0] === x.s[1] && same(x.s[0])) || ds.find((x) => days >= x.s[0] && days <= x.s[1]);
    if (hit) return hit.o;
    // "Within 4 weeks" is the longest one offered: it is the month's notice.
    const top = ds.reduce((a, x) => (!a || x.s[1] > a.s[1] ? x : a), null);
    return top && days >= 28 && days <= 31 && top.s[1] >= 28 && top.s[1] < days ? top.o : null;
  }
  // ---- Salary as ranges ("60,000 - 70,000"): the range holding the user's figure.
  function amountsOf(x) {
    return (String(x || "").toLowerCase().replace(/,/g, "").match(/\d+(?:\.\d+)?\s*k?\b/g) || []).map((v) => parseFloat(v) * (/k/.test(v) ? 1000 : 1));
  }
  function salaryOption(opts, target) {
    let want = target || amountsOf(STD.salary || PROFILE_STD.salary)[0];
    if (target && opts.every((o) => amountsOf(o).every((a) => a < 500))) want = target / PER_YEAR.hour; // hourly options
    if (!want) return null;
    for (const o of opts) {
      const a = amountsOf(o);
      if (a.length >= 2 && want >= Math.min(a[0], a[1]) && want <= Math.max(a[0], a[1])) return o;
      if (a.length === 1 && (/\b(more than|over|above)\b/.test(norm(o)) || /\+/.test(String(o))) && want >= a[0]) return o;
      if (a.length === 1 && /\b(less than|under|below|up to)\b/.test(norm(o)) && want <= a[0]) return o;
    }
    return null;
  }
  // A statement is agreed to only when it is about the application itself
  // (privacy, terms, truth of the answers, confidentiality). One that claims
  // something about the user ("I certify that I have 5 years of ...") never is.
  const AGREE_TO = /\b(privacy|polic(y|ies)|terms|conditions|notice|statement|data|information|answers?|details|application|accurate|true|complete|correct|confidential\w*|proprietary|disclos\w*|read|gdpr|cookies?)\b/;
  const CLAIM = /\b(experience|years?|degree|certifi(ed|cations?)|licen[cs]e|qualif\w*|skills?|proficien\w*|fluent|able to|have worked|employed|hold|possess|reside|based|located|available|relocat\w*|salary|notice period|non ?compet\w*|at least|over 18|18 years)\b/;
  const yn = (v, opts) => (norm(v) === "yes" ? YES(opts) || null : norm(v) === "no" ? NO(opts) || null : null);
  // EU/EEA, UK, US or CA for a country (canonical name), else "".
  function regionOf(c) {
    if (!c) return "";
    if (EU.includes(c) || EEA_EXTRA.includes(c)) return "EU";
    return c === "united kingdom" ? "UK" : c === "united states" ? "US" : c === "canada" ? "CA" : "";
  }
  function regionAsked(question, jobPlace) {
    const w = placeAsked(question, jobPlace);
    return w.eu ? "EU" : regionOf(w.country);
  }
  // Edit distance, for the option closest to a typed answer (as AIHawk's
  // find_best_match). Only a close one counts: never a far-off guess.
  function lev(a, b) {
    const m = a.length, n = b.length;
    if (!m || !n) return m || n;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }
  function closest(opts, want) {
    const w = norm(want);
    if (!w) return "";
    const exact = pick(opts, want);
    if (exact) return exact;
    const list = (opts || []).map((o) => String(o == null ? "" : o)).filter((o) => norm(o));
    const inside = list.filter((o) => norm(o).includes(w) || w.includes(norm(o)));
    if (inside.length) return inside.sort((x, y) => norm(x).length - norm(y).length)[0];
    let best = "", bd = Infinity;
    for (const o of list) { const d = lev(norm(o), w); if (d < bd) { bd = d; best = o; } }
    return best && bd <= Math.max(2, Math.floor(w.length * 0.34)) ? best : "";
  }
  // Questions answered from the extra standard answers.
  const PERMIT_HELD_Q = /\b(what|which) (type of |kind of )?(work |residence |residency )?(permit|visa|work authori[sz]ation)s?( (or |and )?(work |residence )?(permit|visa)s?)?( type)? (do|did) you (currently )?(hold|have)\b|\b(current|present) (visa|permit|immigration|residency|residence) (status|type)\b|^(visa|permit|immigration) status$/;
  const HEARD_Q = /\b(?:tell us|share|indicate|state|let us know|describe|select|specify) (?:where|how) you (?:first |initially |originally )?(?:heard|found out|learned|learnt|found)\b(?! .{0,30}\bto\b)|\bhow (did|do) you (first |initially |originally )?(hear\b|(find|learn) (out )?(about|of) (us|this|the|our|your)\b|find (us|this|the|our)\b|come across\b|discover (us|this|the|our)\b)|^how did you (find out|learn)( about it)?$|\bwhere did you (hear|find|see|learn)\b|\b(referral|candidate|application|recruitment) source\b|^source$|\bhow did you get to know\b/;
  const DOB_Q = /\bdate of birth\b|\bbirth ?date\b|\bbirthday\b|^dob$|\bdob\b/;
  const BIRTH_COUNTRY_Q = /\b(country|place) of birth\b|\bbirth ?(country|place)\b|\bborn in\b.{0,20}\bcountry\b/;
  // Not where the job was found: a school's or community's board, the press, a
  // person. "104 Job Board (Taiwan)" is another country's (Citi, 25 Dec 2026).
  const HEARD_NOT = /\b(university|universities|campus|college|career fairs?|job fairs?|events?|press|news\w*|magazine|recruit(er|ers|ing)|agency|agencies|referr\w*|employee|friends?|alumni|hispanic|women|african|asian|diversity|veterans?|military|disab\w*|clearance|social|handshake)\b/;
  const JOB_BOARD_ANY = /^((an?|other|online|external|internet|general|web|third party|3rd party|the) )*(job ?(boards?|sites?|portals?|search( engines?)?|platforms?)|jobs? websites?)( (other|online|external|job ?(sites?|boards?|portals?)|website|posting|please specify|e g .*|such as .*|or .*))*$/;
  // "Naukri Job Portal", "Hispanic Jobsite.com": one named board, which nothing says was used.
  const NAMED_BOARD = /^(?!(other|online|external|internet|general|web|third|3rd|job|jobs|an?|the|workable|via|through|on|from|found|i|found on)\b)[a-z0-9]+ .*\bjob ?(boards?|sites?|portals?|bank)\b/;
  const elsewhere = (o) => { const m = /\(([^()]{3,30})\)\s*$/.exec(String(o)); const c = m && countryNamed(norm(m[1])); return !!m && (!!c || /^(taiwan|china|india|japan|korea|brazil|mexico|apac|latam)$/i.test(m[1].trim())) && c !== "ireland"; };
  const REMOTE_Q = /\b(work(ing)?|role|position|job)\b.{0,30}\b(remote(ly)?|from home)\b|\bremote(ly)?\b.{0,40}\b(work|role|position|basis)\b/;
  const ONSITE_Q = /\b(on ?site|in ?person|in the office|office based|from (our|the) office|relocat\w* to the office)\b/;
  const ASSESS_Q = /\b(assessments?|aptitude test|skills? test|technical (test|exercise|assessment|challenge)|coding (test|challenge|exercise)|psychometric|take[a-z ]{0,20}\btests?\b)\b/;
  const BACKGROUND_Q = /\bbackground (check|checks|screening|investigation|verification)\b|\b(criminal|credit) (record|history)? ?checks?\b|\bpre ?employment (screening|checks?)\b|\bvetting\b/;
  const DRUG_Q = /\b(drug|alcohol|substance) (test|testing|screen|screening)\b/;
  const COND_EMP_Q = /\bif (you are|you re|you have been|you were|currently)\b.{0,12}\b(an? )?(current|former|existing|previous|past)? ?(employee|staff( member)?|worker|associate)\b(?!.{0,20}\breferr)/;
  const CUR_EMPLOYER_Q = /^(name of )?(your )?(current|present|most recent|latest) (employer|company|organi[sz]ation|workplace)( (or )?(organi[sz]ation|company|employer))?( name)?$|^(company|employer) name current$/;
  function dateText(v) {
    const d = new Date(v);
    if (!v || isNaN(d)) return "";
    if (d.getTime() < Date.now()) return "";
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  }
  // Start date for date pickers: one month from the day of applying (the
  // user's choice: never stale, and leaves room for a notice period).
  function startDate(now) {
    const d = now ? new Date(now) : new Date();
    const day = d.getDate();
    const out = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    const last = new Date(out.getFullYear(), out.getMonth() + 1, 0).getDate();
    out.setDate(Math.min(day, last));
    return out;
  }
  // "Ideal start date?" as a list of months (Lever, 22 Dec): the month of your
  // own start date, else the one a month from today.
  function startMonth(opts, now) {
    const own = STD.start && !isNaN(new Date(STD.start)) && new Date(STD.start) > new Date() ? new Date(STD.start) : null;
    const wait = !own && STD.start ? daysOf(STD.start) : null;
    const when = own || (wait != null ? new Date(Date.now() + wait * 864e5) : startDate(now));
    for (const loc of ["en", "fr", "de", "es", "it", "nl", "pt"]) {
      const names = Array.from({ length: 12 }, (_, i) => norm(new Date(2026, i, 15).toLocaleDateString(loc, { month: "long" })));
      if (names.filter((n) => opts.some((o) => norm(o) === n)).length < 8) continue;
      return opts.find((o) => norm(o) === names[when.getMonth()]) || null;
    }
    return null;
  }
  const isStartQuestion = (q) => availQ(norm(q));
  function dateFor(q, text) {
    const el = (q && q.element) || {}, ph = String(el.placeholder || (q && q.placeholder) || "").toLowerCase().replace(/\s+/g, "").replace(/t/g, "d").replace(/[ja]/g, "y");
    const shape = el.type === "date" ? "yyyy-mm-dd" : /^(mm|dd|yyyy)([\/.-](mm|dd|yyyy)){1,2}$/.test(ph) ? ph : q && q.type === "date" ? "mm/dd/yyyy" : "";
    const d = shape && new Date(/^\d{4}-\d\d-\d\d$/.test(text) ? text + "T12:00:00" : text);
    if (!shape || isNaN(d)) return text;
    const p = (n) => String(n).padStart(2, "0");
    return shape.replace("yyyy", d.getFullYear()).replace("mm", p(d.getMonth() + 1)).replace("dd", p(d.getDate()));
  }
  // Date of birth: only from the user's own Standard answers ("stdDob",
  // kept in this browser), written day first (31/01/1990) or as 1990-01-31.
  // Never guessed: with nothing saved the question is left for the user.
  const isDobQuestion = (q) => { const t = norm(q); return DOB_Q.test(t) && !BIRTH_COUNTRY_Q.test(t); };
  function dobDate(v) {
    const s = String(v == null ? STD.dob : v).trim();
    let m = /^(\d{1,2})[\/.\- ](\d{1,2})[\/.\- ](\d{4})$/.exec(s), d = null;
    if (m) d = new Date(+m[3], +m[2] - 1, +m[1]);
    else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (!d || isNaN(d)) return null;
    const ok = m && d.getDate() === +(m[3].length === 4 ? m[1] : m[3]) && d.getFullYear() > 1900 && d < new Date();
    return ok ? d : null;
  }
  // When the Standard answers (Credentials page) are empty, the profile's own
  // figures are used: expected salary + currency, notice period, citizenship.
  // Without them Workday's required "notice period" / "salary expectation" /
  // "nationality" boxes stayed empty and the job ran into its 6-minute timeout.
  const PROFILE_STD = { salary: "" };
  function ownSalary(profile) {
    const m = misc(profile);
    const amt = String(m.expectedSalaryAmount || m.expectedSalary || "").trim();
    return amt ? (amt + " " + String(m.expectedSalaryCurrency || "").trim()).trim() : "";
  }
  function ownNotice(profile) { return String(misc(profile).noticePeriod || "").trim(); }
  const NATIONALITY_Q = /^(please )?(state |enter |indicate )?(your )?(primary |current )?(nationality|citizenship|country of citizenship)( please)?$|^(what is|please state) your (primary )?(nationality|citizenship)$/;
  // "How many years of (relevant / total) experience do you have?" with no
  // skill or tool named.
  const TOTAL_YEARS_Q = /^(how many )?(total )?years( of)? ((total|overall|professional|relevant|work|working|industry|full time|post (college|university|graduate|graduation|degree)) ){0,3}experience( (do|have) you (have|got))?( in total| overall)?$/;
  const TOTAL_YEARS_Q2 = /^(total|overall) (years of )?(work |professional )?experience( in years)?$/;
  // The range option holding a number of years ("7-10 years", "10+ years",
  // "More than 10", "Less than 1 year"), else null.
  function yearsOption(y, real) {
    for (const o of real) {
      const t = String(o).toLowerCase().replace(/\s+/g, " ").trim();
      let m;
      if ((m = /^(\d+)( years?)?$/.exec(t)) && y === +m[1]) return o;
      if ((m = /^(\d+)\s*(?:-|to)\s*(\d+)\b/.exec(t)) && y >= +m[1] && y < +m[2]) return o;
      if ((m = /^(\d+)\s*\+|^(?:more than|over|above|at least)\s*(\d+)/.exec(t)) && y >= +(m[1] || m[2]) + (m[2] && !/at least/.test(t) ? 1 : 0)) return o;
      if ((m = /^(?:less than|under|below|fewer than)\s*(\d+)/.exec(t)) && y < +m[1]) return o;
    }
    // "7-10" holding 10 exactly, when no "10+" is offered.
    for (const o of real) { const m = /^(\d+)\s*(?:-|to)\s*(\d+)\b/.exec(String(o).toLowerCase().trim()); if (m && y === +m[2]) return o; }
    return null;
  }
  // Whole years since the first job in the profile (internships included).
  function careerYears(profile, now) {
    const list = ((profile && profile.resume_data && profile.resume_data.workExperience) || []).filter(Boolean);
    let first = null;
    for (const w of list) { const m = /^(\d{4})(?:-(\d{1,2}))?/.exec(String(w.startDate || "")); if (m) { const d = new Date(+m[1], (m[2] ? +m[2] : 1) - 1, 1); if (!first || d < first) first = d; } }
    if (!first) return 0;
    const n = now ? new Date(now) : new Date();
    return Math.max(0, Math.floor((n - first) / (365.25 * 864e5)));
  }
  /** A free-text answer the user set themselves (or the profile's current employer), else "". */
  // A box asking for the user's own email address ("What was your work email?").
  const EMAIL_BOX_Q = /^(?:(?:what (?:is|was) |please (?:enter|provide|confirm|give) |enter |confirm |provide )?your )?(?:(?:personal|work|current|previous|former|preferred|contact|primary|business|professional|company|citi|old) )?e ?mail(?: address| id)?$/;
  // "What was your work email?" is about a past job there: never your own
  // address (Citi's form got the Gmail one, 25 Dec 2026). The same for a staff number.
  const OLD_WORK_Q = /^what was your (previous |former |old )?(work|company|citi|corporate|employee|staff|personnel)( issued)? (e ?mail( address)?|id|number|identification( number)?|soeid|location)$/;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
  // The questions every form asks, in the languages European forms use, as their English
  // ones (Traffit's Polish notice period and pay were left empty, 29 Dec 2026). Read after
  // norm(): no accents, and the Polish l with a stroke is a space. Short questions only.
  const ABROAD = [
    ["notice period", /\b(kundigungsfrist|preavis|preaviso|preavviso|aviso previo|opzegtermijn|uppsagningstid|oppsigelsest?id|opsigelsesvarsel|irtisanomisaika|okres\w* wypowiedzenia)\b/],
    ["expected salary", /\b(gehalts(vorstellung|wunsch|erwartung)\w*|wunschgehalt|gehaltsangabe|pretentions? salariales?|(salaire|remuneration) (souhaitee?|attendue?|desiree?)|(expectativas?|pretensiones|aspiraci?on(es)?) salarial(es)?|pretensao salarial|ral (desiderata|richiesta)|(retribuzione|stipendio) (desiderat\w|richiest\w|attes\w)|(oczekiwania|wymagania) (finansowe|p acowe|dotyczace wynagrodzenia)|oczekiwane wynagrodzenie|salaris(indicatie|wens|verwachting)|gewenst salaris|loneansprak|lonekrav|lonnskrav|lonforvantning\w*|lonforventning\w*|palkkatoive)\b/],
    ["earliest start date", /\b((fruhest\w*|moglich\w*|gewunscht\w*) (eintritt\w*|start\w*|beginn)|eintritts(termin|datum)|verfugbar(keit)? ab|date de (debut|disponibilite)|date d (entree|embauche)( souhaitee)?|(fecha|data) d[ei]( )?(inicio|inizio|incorporacion|disponibilidad|disponibilita)|disponible a partir|data rozpoczecia( pracy)?|(najwczesniejsz\w* )?(mozliwa |mozliwy )?data (rozpoczecia|startu)|gewenste startdatum|beschikbaar vanaf|tidigaste startdatum)\b/],
    ["city", /^(wohnort|stadt|ville( de residence)?|ciudad( de residencia)?|citta( di residenza)?|miasto( zamieszkania)?|miejscowosc|woonplaats|plaats|stad|cidade|kaupunki|ort)$/],
    ["country", /^(land|wohnsitzland|pays( de residence)?|pais( de residencia)?|paese( di residenza)?|kraj( zamieszkania)?|maa)$/],
  ];
  function plainQ(t) {
    if (t.split(" ").length <= 14) for (const [en, re] of ABROAD) if (re.test(t) && !/\b(aktuell\w*|derzeitig\w* gehalt|actuel\w*|actual|attuale|obecn\w*|huidig\w*)\b.{0,20}\b(gehalt\w*|salair\w*|remuneration|salari\w*|wynagrodzeni\w*|salaris)\b/.test(t)) return en;
    { const w = /^(?:in )?(?:what|which) (city|town|country) (?:do you|are you) (?:currently |presently )?(?:live|living|reside|residing|based|located)(?: in)?$/.exec(t); if (w) return w[1]; }
    // "What is your city of residence?", "Please enter your country": the box itself.
    return t.replace(/^(?:(?:please )?(?:enter|provide|state|share|specify|indicate|confirm|give|list|tell us)|what is|what s|which is) (?:your |the )?(?=(?:current )?(?:city|town|country|location)(?: of residence| you (?:live|reside) in)?$)/, "").replace(/^((?:current )?(?:city|town|country|location)) (?:of residence|you (?:live|reside) in)$/, "$1");
  }
  // Your own answer, 29 Dec 2026: you are not bound by any confidentiality, patent, non-compete or
  // similar agreement. 'held' = the question asks whether you are bound by one, 'free' = whether you
  // are free of them, '' = anything else (being asked to SIGN one is another question).
  function agreementAsks(question) {
    const q = String(question || '').toLowerCase().replace(/[\u2019']/g, '').replace(/[^a-z0-9?]+/g, ' ').trim();
    if (!q || /^if\b/.test(q)) return '';
    const strong = /\bnon ?(compet\w*|solicit\w*)\b|\brestrictive covenants?\b|\bgarden leave\b|\bpost ?employment (restriction|obligation|covenant)s?\b/.test(q);
    const paper = /\b(agreements?|clauses?|covenants?|undertakings?|obligations?|contracts?|restrictions?|ndas?)\b/.test(q);
    const topic = /\b(ndas?|non ?disclosure|confidentiality|secrecy|trade secrets?|patents?|inventions?|intellectual property)\b/.test(q);
    const limits = paper && /\b((current|former|previous|past|prior|another|other|any|third) (or (current|former|previous|past|prior) )?(employers?|compan(y|ies)|organi[sz]ations?|part(y|ies)))\b/.test(q) &&
      /\b(restrict|prevent|limit|prohibit|impair|interfere|affect|conflict)(s|ed|ing)?\b/.test(q);
    if (!strong && !(topic && paper) && !limits) return '';
    if (/\b(sponsor\w*|visas?|work permit|right to work|authori[sz]\w*|experience|experienced|familiar\w*|knowledge|relatives?|holidays?|vacations?|exclude|prior inventions?)\b/.test(q)) return '';
    if (/\b(free (from|of)|not (currently |presently )?(bound|subject|(a )?party|restricted|under)|do not have any)\b/.test(q)) return /\bor (are |am )?not\b/.test(q) ? '' : 'free';
    if (/\b(willing|willingness|prepared|happy|comfortable|agree|consent|acknowledge|understand|have (you )?read|accept|able to sign|required to sign|sign (a|an|our|the|this))\b|^(would|will|can|could) you\b/.test(q)) return '';
    return /\b(bound|subject to|part(y|ies) to|signed|agreed to|entered into|under|restricted|restrict you|have|hold|covered by|obligated|obliged)\b/.test(q) ? 'held' : '';
  }
  // The Credentials page wins when you set it there.
  function agreementAnswer(question) {
    const k = agreementAsks(question), own = norm(STD.nonCompete) || "no";
    if (!k || !/^(yes|no)$/.test(own)) return "";
    return (k === "held") === (own === "yes") ? "yes" : "no";
  }
  function textAnswer(question, profile, ctx) {
    { const a = agreementAnswer(question); if (a) return a === "yes" ? "Yes" : "No"; }
    // "Current/Most Recent Job Title" is the current one.
    const t = plainQ(norm(question).replace(/\s*\*$/, "")).replace(/\b(current|present) (or )?(most recent|latest|last)\b/, "current");
    if (!t) return "";
    ctx = ctx || {};
    { const a = textFacts(t, profile); if (a) return a; }
    // "Are you based in Munich / Berlin, or would you be open to relocating
    // there?" in a text box (Celonis, 28 Dec 2026: left empty, job lost).
    if (RELOCATE.test(t) && /\b(open|willing|able|prepared|happy|consider\w*|would you|are you)\b/.test(t) && !/\b(assist\w*|support|package|costs?|expenses?|when|why|describe|explain)\b/.test(t)) {
      const will = norm(STD.relocate) || norm(misc(profile).willingToRelocation);
      const me = ((profile && profile.resume_data) || {}).personalInformation || {};
      const home = [homeCity(me), me.country].filter(Boolean).join(", ");
      if (home && /^yes\b/.test(will)) return (/\b(based|located|live|living|reside)\b/.test(t) ? "I am based in " + home + ", and I am" : "Yes, I am") + " open to relocating.";
      if (home && /^no\b/.test(will)) return "I am based in " + home + ", and I am not looking to relocate.";
    }
    // The unit of the salary ("hourly or monthly?"): the one the form's amounts use.
    // "What is your base salary expectation (annual or monthly)?" asks for the
    // amount: "Annual" was typed there (22 Dec 2026, 8 Johnson & Johnson jobs).
    if (UNIT_Q.test(t) && SALARY_Q.test(t) && (/^(what|how much|please (enter|state|give|share|provide|indicate) your)\b/.test(t) || /^(salary|compensation|pay)( expectations?| requirements?)? .*\b(what|how much) (is|are|would|do)\b/.test(t)) && !/\b(unit|basis|frequency|specify (if|whether)|(is|are) (this|it|the (amount|figure|salary|expectation))|(given|provided|stated|expressed) (as|in|per|hourly|monthly|annual\w*))\b/.test(t)) {
      const u = unitsOffered(t);
      const me = ownMoney(profile);
      const unit = me && u[me.unit] ? me.unit : u.year ? "year" : u.month ? "month" : u.day ? "day" : "hour";
      const a = moneyAnswer(t, question, profile, Object.assign({}, ctx, { unit }));
      return a && /\d/.test(a) && !/\b(per|a) (year|month|day|hour)\b|annual|monthly/i.test(a) ? a + " per " + unit : a;
    }
    if (UNIT_Q.test(t) && /\b(salary|expect\w*|rate|pay|paid|compensation|remuneration|amount|figure|given|provided)\b/.test(t)) {
      const u = unitsOffered(t);
      const want = ctx.unit && u[ctx.unit] ? ctx.unit : u.year ? "year" : u.month ? "month" : u.day ? "day" : "hour";
      return UNIT_WORD[want];
    }
    // The currency of the salary: the one the form's amounts are given in.
    if (CURRENCY_Q.test(t) && !/\d/.test(t)) { const me = ownMoney(profile); return ctx.currency || ctx.local || (me && me.code) || ""; }
    // A range in two boxes: the minimum is the user's figure, the maximum 10% above it.
    // "Please explain / tell us about your salary expectations": one plain sentence.
    if (SALARY_Q.test(t) && !/\b(current|present|last|previous)\b.{0,15}\b(salary|compensation|pay|package)\b/.test(t)) {
      const isMax = /\b(max|maximum|upper|highest|to)\b\)?$|\b(maximum|max|upper (end|limit|bound))\b/.test(t) && !/\b(min|minimum|lower|lowest)\b/.test(t);
      const isMin = /\b(min|minimum|lower (end|limit|bound)|lowest|from)\b/.test(t) && !isMax;
      const explain = /^(please )?(explain|describe|tell us (about|more about)|elaborate on|share (more )?(about|details on))\b|\b(explain|elaborate|reasoning|justify)\b/.test(t);
      if (isMax || explain) {
        const base = moneyAnswer(t, question, profile, ctx);
        const m = /^([\d.,]+)\s*([A-Z]{3})?$/.exec(String(base || "").trim());
        if (m) {
          const n = Number(m[1].replace(/,/g, ""));
          if (isMax && n) return String(m[1]) + (m[2] ? " " + m[2] : ""); // both range boxes get the same figure (Max, 8 Dec)
          if (explain && n) { const per = /\b(month|monthly)\b/.test(t) ? "per month" : /\b(hour|hourly)\b/.test(t) ? "per hour" : /\b(day|daily)\b/.test(t) ? "per day" : "per year"; return "My expectation is " + n.toLocaleString("en-GB") + (m[2] ? " " + m[2] : "") + " gross " + per + ", depending on the full package. I am happy to discuss it."; }
        }
        return base;
      }
      if (isMin) return moneyAnswer(t, question, profile, ctx);
    }
    if (SALARY_Q.test(t) && (!/\b(current|present|last|previous)\b.{0,15}\b(salary|compensation|pay|package)\b/.test(t) || /\b(expect\w*|desired|target|next role|looking for)\b.{0,60}\b(salary|compensation|pay|package|base)\b/.test(t.split(/\b(do not|don t|dont|please don)\b/)[0]))) return moneyAnswer(t, question, profile, ctx);
    // "If you are a current employee, state which company / subsidiary": only
    // for someone who works at the hiring company, which the user does not.
    if (COND_EMP_Q.test(t)) {
      const cur = workHistory(profile).find((w) => w.current);
      let page = "";
      try { page = norm(location.href + " " + document.title); } catch (e) {}
      return cur && cur.name && (" " + page + " ").includes(" " + cur.name + " ") ? "" : "N/A";
    }
    if (HEARD_Q.test(t) && t.split(" ").length <= 30 && !/^(please )?(describe|give|share|tell us about (a|an|your))\b/.test(t)) return STD.heardAbout || "Job board";
    // "What permit / visa do you currently hold?": none is needed where the
    // profile says the user may work; nothing when the profile does not say.
    if (PERMIT_HELD_Q.test(t)) {
      const r = rights(profile);
      if (!r.known) return "";
      const title = (c) => (c === "united kingdom" || c === "united states" ? "the " : "") + c.replace(/\b\w/g, (x) => x.toUpperCase());
      const list = [...r.countries].filter((c) => c && !EU_WORDS.test(c)).map(title);
      if (r.euWide) list.push("the EU/EEA");
      return list.length ? "None needed: I have the right to work in " + (list.length > 1 ? list.slice(0, -1).join(", ") + " and " + list[list.length - 1] : list[0]) + " without a visa or permit." : "";
    }
    // "Where in the UK are you based?": the user's own city and country.
    if (/\bwhere\b.{0,40}\b(are you|do you)\b.{0,12}\b(based|located|live|living|reside|residing)\b/.test(t)) {
      const me = personal(profile);
      return [homeCity(me), me.country].map((x) => norm(x)).filter(Boolean).map((x) => x.replace(/\b\w/g, (c) => c.toUpperCase())).join(", ");
    }
    // "What city and country do you currently reside in?" (Ashby, 29 Dec 2026):
    // the AI wrote a name and an e-mail address there.
    if (/^(what|which|in (what|which)) (city|town|location)( (and|or) (country|state|region|county))?( (and|or) (country|state|region))? (do|are) you (currently |presently |now )?(live|living|reside|residing|based|located)( in| at)?$|^(what is |please (state|enter|provide) )?(your )?(current |present )?(city|town) and country( of residence)?$/.test(t)) {
      const me = personal(profile);
      if (me.city && me.country) return [homeCity(me), me.country].map((x) => norm(x).replace(/\b\w/g, (c) => c.toUpperCase())).join(", ");
    }
    // "Where are you previously employed? (Company Name)": the last job that has ended.
    if (/^(where (are|were|have) you (been )?previously (employed|worked|work)|(what is |please state )?(the )?(name of )?(your )?(previous|former|prior) (employer|company|workplace))( s)?( name)?( company name| name of company| company)?$/.test(t)) {
      const past = ((profile && profile.resume_data && profile.resume_data.workExperience) || []).filter((w) => w && w.company && w.endDate && w.currentlyWorkHere !== true && !/^(present|current|now)$/i.test(String(w.endDate).trim()))
        .sort((a, b) => String(b.endDate).localeCompare(String(a.endDate)))[0];
      const c = past && past.company;
      if (c) return String(typeof c === "object" ? c.name || c.title || "" : c).trim();
    }
    // "If your answer is no, please specify your availability" (Ayvens): the AI's own date was five months out.
    if (/^(if (your answer is )?(no|not)( above)? )?(please )?(specify|state|indicate|give|tell us) (your )?(availability|available date|start availability)( (in the (field|box) )?below| to start)?$/.test(t)) {
      const d = startDate().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
      return "I can start from " + d + (STD.notice || ownNotice(profile) ? " (" + String(STD.notice || ownNotice(profile)).trim() + " notice)." : ".");
    }
    // Plain city / country / location boxes: the profile's own.
    { const me = personal(profile); const cap = (x) => norm(x).replace(/\b\w/g, (c) => c.toUpperCase());
      if (/^(current |your )?(city|town|city of residence|town city|city town)$/.test(t) && me.city) return cap(addressForm() ? me.city : homeCity(me));
      if (/^(current |your )?country( of residence)?$|^(which )?country (do you|are you) (live|living|based) in$/.test(t) && me.country) return cap(me.country);
      if (/^(your |current )?(location|current location|where are you located|city and country|city country|location city country)$/.test(t) && (me.city || me.country)) return [homeCity(me), me.country].filter(Boolean).map(cap).join(", "); }
    // Total years of experience, only when no skill or tool is named.
    if (TOTAL_YEARS_Q.test(t) || TOTAL_YEARS_Q2.test(t)) {
      const y = careerYears(profile);
      if (y) return String(y);
    }
    // "What is your visa / work authorisation status?" as free text: from the citizenship.
    if (/^(what is |please state |please describe )?(your )?(current )?(visa|immigration|work authori[sz]ation|right to work|work permit|residency) status$/.test(t)) {
      const c = citizenships(profile);
      if (c.length) {
        const nat = c[0].replace(/\b\w/g, (x) => x.toUpperCase());
        const eu = EU.concat(EEA_EXTRA).includes(c[0]);
        return "Citizen of " + nat + (eu ? ": free to work in the EU" + (c.includes("ireland") ? " and the UK" : "") : "") + ". No visa sponsorship needed" + (eu ? " there." : ".");
      }
    }
    // "Êtes-vous déjà autorisé(e) à travailler en France, ou aurez-vous besoin d'une
    // autorisation ?": the AI wrote "Autorisation de travail à obtenir" for an EU
    // citizen (Zeiss, 30 Dec 2026).
    { const fr = /\bautorisee?s?( e)? a (travailler|exercer)\b|\b(autorisation|permis) de travail\b/.test(t), de = /\b(arbeitserlaubnis|arbeitsberechtigung|arbeitsgenehmigung)\b/.test(t);
      if ((fr || de) && !/\b(numero|nummer|copie|kopie|expir\w*|ablauf\w*|gultig bis|date)\b/.test(t)) {
        const L = { allemagne: "germany", belgique: "belgium", suisse: "switzerland", irlande: "ireland", espagne: "spain", italie: "italy", "pays bas": "netherlands", autriche: "austria", "royaume uni": "united kingdom", "etats unis": "united states", deutschland: "germany", osterreich: "austria", schweiz: "switzerland", frankreich: "france", irland: "ireland", "union europeenne": "ireland", eu: "ireland", europaischen: "ireland" };
        const k = Object.keys(L).find((x) => (" " + t + " ").includes(" " + x + " "));
        const where = k ? L[k] : placeAsked(t, "").country;
        if (where && freeToWork(profile, where)) return fr ? "Oui, je suis déjà autorisé à y travailler, sans autorisation de travail ni parrainage." : "Ja, ich darf dort ohne Arbeitserlaubnis und ohne Sponsoring arbeiten.";
      } }
    if (BIRTH_COUNTRY_Q.test(t) && STD.birthCountry) return STD.birthCountry;
    if (DOB_Q.test(t) && STD.dob) return STD.dob;
    if (NOTICE_PERIOD_Q.test(t)) {
      const mine = STD.notice || ownNotice(profile);
      // "What is your notice period in weeks?": a month is 4, not "1" (Teamtailor, 29 Dec).
      const unit = /\bin (days|weeks|months)\b|\bnumber of (days|weeks|months)\b|\bhow many (days|weeks|months)\b|\bnotice period (days|weeks|months)$/.exec(t), days = mine && unit ? daysOf(mine) : null;
      if (days != null) return String(Math.round(days / { days: 1, weeks: 7, months: 30 }[unit[1] || unit[2] || unit[3] || unit[4]]));
      return mine;
    }
    if (NATIONALITY_Q.test(t) && !ADDL_CIT.test(t) && !/\b(second|other|additional|dual)\b/.test(t)) { const c = citizenships(profile); return c.length ? c[0].replace(/\b\w/g, (x) => x.toUpperCase()) : ""; }
    if (availQ(t)) return STD.start || startDate().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }); // one month from the day of applying, never the fixed profile date
    if (CUR_TITLE_Q.test(t)) {
      const list = (profile && profile.resume_data && profile.resume_data.workExperience) || [];
      const cur = list.find((w) => w && w.jobTitle && (w.currentlyWorkHere === true || /^(present|current|now)$/i.test(String(w.endDate || "").trim()))) || list.find((w) => w && w.jobTitle);
      return cur ? String(cur.jobTitle).trim() : "";
    }
    if (CUR_EMPLOYER_Q.test(t)) {
      const cur = workHistory(profile).find((w) => w.current);
      if (!cur) return "";
      const list = (profile && profile.resume_data && profile.resume_data.workExperience) || [];
      const raw = list.find((w) => w && (w.currentlyWorkHere === true || /^(present|current|now)$/i.test(String(w.endDate || "").trim())));
      const c = raw && raw.company;
      return String((c && typeof c === "object" ? c.name || c.title : c) || "").trim();
    }
    return "";
  }

  // Address boxes of an application form (Workday "My Information": Address
  // Line 1 / 2, City, Postal Code, Phone Extension). The AI put the whole
  // address in Line 2 ("Swords, Dublin, K67 X000, Ireland") and the phone
  // number in Phone Extension (NT, 9 Dec). Each box gets its own part of the
  // profile's address; Line 2 and the extension stay empty when the profile
  // has nothing for them. Returns null for any other question.
  const ADDR1_Q = /^(street )?address( line)? ?1$|^street address( line 1)?$|^street( and (house )?number)?$/;
  const ADDR_FULL_Q = /^(what is |whats |what s |please (state|enter|provide|give) )?(your |current |full |home |postal |residential |mailing |permanent )*address$|^(your |current )?(full |home )?address including (postcode|post code|zip|postal code|eircode)$/;
  const ADDR2_Q = /^(street )?address( line)? ?2$|^address 2$|^(apartment|apt|suite|unit|flat)\b.{0,30}$|^address (line )?(two|continued)$/;
  const ADDR3_Q = /^(street )?address( line)? ?3$/;
  const POSTAL_Q = /^(postal|post|zip|postal zip|zip postal) ?code$|^postcode$|^zip$|^eircode$|^zip code postal code$|^postal code zip code$|^post code eircode$/;
  const EXT_Q = /^(phone |telephone )?extension$|^(phone|telephone) ext$|^ext$/;
  const ADDR_IDS = [[/addressline2|address-?line-?2|address2/i, "line2"], [/addressline3|address3/i, "line3"], [/addressline1|address-?line-?1|address1/i, "line1"], [/postalcode|postcode|zipcode/i, "postal"], [/phone.{0,20}extension|extension/i, "ext"]];
  function addressKind(question, el) {
    const id = String((el && (el.id || el.name || (el.getAttribute && el.getAttribute("data-automation-id")))) || "");
    if (!/e-?mail|web|url|ip-?address/i.test(id)) for (const [re, k] of ADDR_IDS) if (re.test(id)) return k;
    const t = norm(question).replace(/\s*\*$/, "");
    if (ADDR2_Q.test(t)) return "line2";
    if (ADDR3_Q.test(t)) return "line3";
    if (ADDR1_Q.test(t)) return "line1";
    if (ADDR_FULL_Q.test(t)) return "full";
    if (POSTAL_Q.test(t)) return "postal";
    if (EXT_Q.test(t)) return "ext";
    return "";
  }
  function addressAnswer(question, profile, el) {
    const k = addressKind(question, el);
    if (!k) return null;
    const p = personal(profile);
    const s = (v) => String(v == null ? "" : v).trim();
    if (k === "line1") return s(p.address) || null;
    if (k === "full") { const parts = [p.address, p.city, p.state && !/^(co|county)\b/i.test(s(p.state)) && s(p.country).toLowerCase() === "ireland" ? "Co. " + s(p.state) : p.state, p.zipCode, p.country].map(s).filter(Boolean); return parts.length >= 2 ? Array.from(new Set(parts)).join(", ") : null; }
    if (k === "line2") { const isReq = (el) => { try { if (!el) return false; if (el.required || (el.getAttribute && el.getAttribute("aria-required") === "true")) return true; const id = el.id; const lab = id && document.querySelector("label[for=\"" + id + "\"]"); return !!(lab && /\*\s*$/.test(lab.textContent || "")); } catch (e) { return false; } }; const own = s(p.address2 || p.addressLine2); if (own || !isReq(el)) return own; return s(p.city) || own; }
    if (k === "line3") { const isReq = (el) => { try { if (!el) return false; if (el.required || (el.getAttribute && el.getAttribute("aria-required") === "true")) return true; const id = el.id; const lab = id && document.querySelector("label[for=\"" + id + "\"]"); return !!(lab && /\*\s*$/.test(lab.textContent || "")); } catch (e) { return false; } }; const own = s(p.address3 || p.addressLine3); if (own || !isReq(el)) return own; const st = s(p.state); return (st ? (!/^(co|county)\b/i.test(st) && s(p.country).toLowerCase() === "ireland" ? "Co. " + st : st) : s(p.country)) || own; }
    if (k === "postal") return s(p.zipCode || p.zip || p.postalCode || p.postcode) || null;
    if (k === "ext") return s(p.phoneExtension);
    return null;
  }
  // "Country" of the address (Workday's "Country" list) and the phone's
  // country code: the profile's country. The AI chose France for Max.
  const HOME_COUNTRY_Q = /^(country|country region|country territory|country of residence|residence country|country region of residence|home country)$/;
  const PHONE_CODE_Q = /^(country )?(phone|telephone) (country )?code$|^country code$|^(phone|telephone) country$/;
  function homeCountryAnswer(t, profile, opts) {
    const p = personal(profile);
    const home = canon(p.country || "");
    if (!home) return null;
    // Greenhouse's phone country list is labelled "Country" and reads "Ireland +353" (29 Dec 2026).
    const CODE = /\s*\(?\+ ?[\d -]+\)?$/;
    if (opts.length > 5 && opts.filter((o) => CODE.test(String(o).trim())).length > opts.length * 0.9 && (HOME_COUNTRY_Q.test(t) || PHONE_CODE_Q.test(t)))
      return opts.find((o) => canon(String(o).trim().replace(CODE, "")) === home) || null;
    if (HOME_COUNTRY_Q.test(t)) return opts.find((o) => canon(o) === home) || opts.find((o) => canon(String(o).replace(/\(.*?\)/g, "")) === home) || null;
    if (PHONE_CODE_Q.test(t)) {
      const dial = (/_(\d+)$/.exec(String(p.countryCode || "")) || [])[1];
      return opts.find((o) => canon(String(o).replace(/\(.*?\)/g, "")) === home && (!dial || new RegExp("\\+ ?" + dial + "\\b").test(String(o)))) || opts.find((o) => canon(String(o).replace(/\(.*?\)/g, "")) === home) || null;
    }
    return null;
  }

  /** Answer for one question, or null to leave it as it is. */
  const freeToWork = (profile, where) => {
    const mine = citizenships(profile), eu = EU.concat(EEA_EXTRA);
    return !!where && (mine.includes(where) || (eu.includes(where) && mine.some((c) => eu.includes(c))) || (where === "united kingdom" && mine.includes("ireland")) || (where === "ireland" && mine.includes("united kingdom")));
  };
  // "Are you a US citizen, permanent resident, on OPT, or do you require
  // sponsorship?" was answered "Require Sponsorship" for a US citizen (Egen, 30 Dec 2026).
  const STATUS_LIST = (t, real) => (/\b(status|basis|eligib\w*|right to work|authori[sz]\w*)\b/.test(t) || /\bcitizens?\b/.test(t) && /\b(resident|opt|visa|sponsor\w*)\b/.test(t)) && real.some((o) => /\bcitizen\b/.test(norm(o))) && real.some((o) => /\b(visa|permit|sponsor\w*)\b/.test(norm(o)));
  // "...authorised to work in the country you currently reside in?": that
  // country is the one in the profile, so the question is read with its name.
  const HOME_Q = /\b(the )?country (that |where |in which )?you (currently )?(reside|live|are (currently )?(based|located|living|residing|resident))( in)?\b|\byour (current )?country of residence\b|\bthe country of your (current )?residence\b|\byour (current )?(home )?country\b/;
  function withHome(question, profile) {
    const home = String(personal(profile).country || "").trim();
    const n = norm(question);
    return home && HOME_Q.test(n) ? n.replace(HOME_Q, " " + norm(home) + " ") : question;
  }
  // ------------------------------------------------- facts of the profile --
  // Wordings of the 21 Dec 2026 run that were left empty although the profile
  // settles them. Declarations (convictions, relatives, non-compete, government
  // ties ...) are never answered here: only your own Standard answers do that.
  const HAS_JOB_Q = /\b(have you|did you|do you|are you|were you)\b.{0,60}\b(worked|work|been employed|employed|an? [a-z0-9 ]{0,30}employee|regular employee|contingent worker|current or former employee)\b/;
  // "Have you worked with Azure DevOps?" asks about a tool, "managed benefits
  // for a company with 600 people" about experience: neither is about having
  // been employed by the company, and both were answered "No".
  const TOOL_Q = /\b(work|worked|working) with (?!(us|our|this company|the company)\b)(?!.*\b(as an? (employee|contractor)|employed)\b)|\b(for|at|by|with) an? (company|organi[sz]ation|business|startup|start up|firm|team|environment)\b/;
  const toolAsked = (t) => /\bwilling to travel\b/.test(t) || (TOOL_Q.test(t) && !/\b(employed|worked|work|working) (for|by|at) (?!an? )/.test(t));
  const NOT_HISTORY = /\b(clients?|customers?|vendors?|partners?|agency|agencies|auditors?|government|public|state owned|relatives?|family|referred|redundant|dismissed|contracting|remote\w*|office|shifts?|overtime|hours|visa|permit|authori\w*|eligible|legally|able to|willing|years?|experience)\b/;
  const countryNamed = (s) => {
    const x = " " + s + " ";
    if (/ (u s|us|usa|u s a|american|united states) /.test(x)) return "united states";
    if (/ (u k|uk|british|united kingdom) /.test(x)) return "united kingdom";
    for (const d of Object.keys(DEMONYM)) if (x.includes(" " + d + " ")) return DEMONYM[d];
    for (const c of EU.concat(EEA_EXTRA, OTHER)) if (x.includes(" " + c + " ")) return canon(c);
    return / australian /.test(x) ? "australia" : / canadian /.test(x) ? "canada" : / swiss /.test(x) ? "switzerland" : "";
  };
  function schoolRank(profile) {
    const ed = ((profile && profile.resume_data && profile.resume_data.education) || []).filter(Boolean);
    let top = 0;
    for (const e of ed) {
      const d = norm(e.degree && typeof e.degree === "object" ? e.degree.degreeName || e.degree.degreeType : e.degree);
      top = Math.max(top, /\b(phd|ph d|doctor\w*)\b/.test(d) ? 4 : /\b(masters?|msc|mba|meng|ma|ms)\b/.test(d) ? 3 : /\b(bachelors?|bsc|ba|bs|beng)\b/.test(d) ? 2 : 0);
    }
    return top;
  }
  const CITIZEN_LIST_Q = /^(please )?(select |state |list |choose |indicate |enter )?(all )?(of )?(your )?(current )?(citizenship|nationalit)(?!.*\b(birth|born|primary|main|first|second|secondary|additional|dual|other)\b)/;
  // Every option that is one of your citizenships, in the order you hold them.
  function citizenOptions(options, profile) {
    return citizenships(profile).map((c) => options.find((o) => norm(o).length < 40 && !/\b(virgin|minor outlying)\b/.test(norm(o)) && (canon(norm(o)) === c || countryNamed(norm(o)) === c))).filter(Boolean);
  }
  const everyCitizenship = (question, options, profile) => (CITIZEN_LIST_Q.test(norm(question)) ? citizenOptions(options, profile) : []);
  function profileFacts(question, t, profile, jobPlace, real) {
    // Relationships, conflicts, contracts, courts, agreements to be bound: never here.
    if (/\b(relationships?|relatives?|related to|conflicts?|arbitration|bankrupt\w*|convict\w*|criminal|debarred|dismissed|discharged|non ?compet\w*|covenant)\b/.test(t)) return null;
    const list = yesNoList(real), rd = (profile && profile.resume_data) || {}, mine = citizenships(profile), hist = workHistory(profile);
    const only = (re, not) => { const h = real.filter((o) => re.test(norm(o)) && !(not && not.test(norm(o)))); return h.length === 1 ? h[0] : null; };
    // Military questions that offer "prefer not to answer".
    if (/\b(military|armed forces|active guard|reservist)\b/.test(t)) { const d = declineOf(real); if (d) return d; }
    // How to be reached: by e-mail, when the list offers it.
    if (/^(what is )?(your |the )?(preferred|best) (contact method|method of contact|way to (contact|reach) you|method of communication|contact preference)|^how (would|do) you prefer to be contacted/.test(t)) { const mail = real.filter((o) => /^e ?mail\b/.test(norm(o))); if (mail.length === 1) return mail[0]; }
    // The currency of the salary, from a list of codes.
    if (/\bcurrency\b/.test(t)) {
      const codes = real.filter((o) => /^[a-z]{3}$/i.test(String(o).trim())), me = ownMoney(profile);
      // Names, not codes ("British Pound Sterling (£)"): the currency the amount beside it is given in.
      if (codes.length < 2 && /^(salary )?currency$/.test(t)) {
        const want = localCurrency(jobPlace) || (me && me.code) || "";
        const named = want ? real.filter((o) => currencyIn(o) === want) : [];
        const own = { GBP: /british|sterling|gbp/i, USD: /^(us|usd|united states|american)\b/i, EUR: /^euro?\b/i }[want];
        const hit = own ? real.find((o) => own.test(String(o).trim())) : named[0];
        if (hit) return hit;
      }
      if (codes.length >= 2 && codes.length >= real.length * 0.7) return (me && codes.find((o) => String(o).trim().toUpperCase() === me.code)) || null;
    }
    if (list && /^do you (currently )?have an? (active |current )?linked ?in (profile|account|page)$/.test(t)) return Object.values(rd.miscellaneous || {}).concat(Object.values(rd.personalInformation || {})).some((v) => /linkedin\.com\/in\//i.test(String(v))) ? YES2(real) || null : null;
    // A degree held, by level only (never "a degree in accounting").
    if (list && /\b(do you (have|hold|possess)|have you (completed|obtained|earned|received))\b/.test(t) && /\b(degree|diploma|ged|bachelor\w*|master\w*|phd|doctorate)\b/.test(t) && !/\b(degree|diploma|bachelors?( s)?|masters?( s)?|phd) (in|from|of)\b|\b(experience|years?|field|discipline|related|relevant)\b/.test(t)) {
      const have = schoolRank(profile);
      const need = /\b(high school|ged|secondary)\b/.test(t) ? 1 : /\b(bachelor\w*|university|undergraduate|college)\b/.test(t) ? 2 : /\bmaster\w*\b/.test(t) ? 3 : /\b(phd|doctorate)\b/.test(t) ? 4 : 0;
      if (have && need) return have >= need ? YES2(real) || null : NO2(real) || null;
    }
    // Highest level of education, asked as a sentence.
    if (!list && /^(what is |please (select|state|indicate) )?(your )?highest (level of education|education( level)?|degree|qualification)\b.{0,40}$/.test(t)) { const a = degreeAnswer({}, profile, real); if (a) return a; }
    // Citizen of one named country; "United States worker" (citizen, resident, refugee).
    const cz = list && !SPONSOR.test(t) && /^are you (?:currently )?(?:an? )?(.{1,40}?) (citizen|national|worker)\b/.exec(t);
    if (cz && mine.length) {
      const c = countryNamed(cz[1]);
      if (c && (cz[2] !== "worker" || c === "united states")) return mine.includes(c) ? YES2(real) || null : rights(profile).countries.has(c) && /\b(resident|worker|authori\w*)\b/.test(t) ? null : NO2(real) || null;
    }
    if (list && mine.length && /\b(citizenships?|nationalit\w+|citizen|national)\b.{0,30}\bmore than one\b|\bmore than one\b.{0,30}\b(citizenships?|nationalit\w+)\b/.test(t)) return mine.length > 1 ? YES2(real) || null : (STD.otherCitizenship || CONFIRMED.additionalCitizenship) === "no" ? NO2(real) || null : null;
    if (!list && mine.length && /^(what is |please (select|state|enter) )?(your )?(primary |current )?(nationality|citizenship)$/.test(t)) return real.find((o) => canon(norm(o)) === mine[0]) || null;
    // Right-to-work lists.
    const where = placeAsked(question, jobPlace).country, free = !!(where && freeToWork(profile, where));
    if (!list && /\b(right to work|work (eligibility|authori[sz]ation|permit)|eligib\w+ (to work|for))\b/.test(t)) {
      const own = real.filter((o) => /\b(passport|citizen|national)\b/.test(norm(o)) && !/\b(not|non|other)\b/.test(norm(o)) && norm(o).split(/\bor\b/).some((x) => mine.includes(countryNamed(x))));
      if (own.length === 1) return own[0];
      if (own.length > 1) { const a = citizenshipFor(own, mine, where || placeAsked("", jobPlace).country); if (a) return a; }
      if (free) { const a = only(/^citizen(ship)?$/) || only(/\bunrestricted\b|\b(do|does|will) not (currently |now )?(require|need)\b/, /\bnot (have|hold|yet|eligible|authori\w*)\b/); if (a) return a; }
    }
    // Sponsorship in other words ("Employer Sponsored Visa", "immigration-related
    // support or sponsorship"): your confirmed answer.
    if (list && /^(do|will|would) you\b.{0,60}\b(require|need)\b.{0,60}\bsponsor(ed|ship)?\b/.test(t) && !/\bwithout\b|\b(and|if so)\b.{0,20}\b(are|do) you\b/.test(t)) {
      const reg = regionAsked(question, jobPlace), v = norm((reg && STD["sponsor" + reg]) || STD.sponsorAny || CONFIRMED.sponsorship);
      if (v === "no") return NO2(real) || null;
      if (v === "yes") return YES2(real) || null;
    }
    if (/\bswiss\b.{0,20}\b(permit|citizen)/.test(t) && rights(profile).known && !rights(profile).countries.has("switzerland")) return NO2(real) || null;
    if (list && free && /\b(require|need)\b.{0,20}\b(post study|student|graduate)\b.{0,12}\bvisa\b/.test(t)) return NO2(real) || null;
    // Export control: a list of embargoed countries with "Not applicable".
    if (!list && mine.length && real.filter((o) => EMBARGOED.some((c) => norm(o).includes(c))).length >= 3 && /\b(export|citizen\w*|national\w*)\b/.test(t) && !mine.some((c) => EMBARGOED.includes(c))) return only(/^(not applicable|n a|none\b)/);
    if (!list && /\b(privacy|personal data|data protection|gdpr)\b/.test(t) && real.length <= 3) { const a = only(/^(i )?acknowledged?\b/, /\bnot\b/); if (a) return a; }
    if (!list && RELOCATE.test(t) && (norm(STD.relocate) || norm(misc(profile).willingToRelocation)) === "yes") { const a = only(/^(open|willing|happy|yes)\b.{0,20}\brelocat/); if (a) return a; }
    if (list && /\b18 or (older|over|above)\b/.test(t) && (hist.length || schoolRank(profile))) return YES2(real) || null;
    // 23 Dec replay of the logged forms: questions the profile settles, or
    // with one safe answer, that were still left.
    if (list && /\b16 ?\+|\b16 (years? )?(of age )?(or|and) (older|over|above)\b/.test(t) && (hist.length || schoolRank(profile))) return YES2(real) || null;
    if (!list && /^phone (device )?type$/.test(t)) return only(/^(mobile|cell(ular)?|mobile phone|cell phone)$/) || only(/\b(mobile|cell(ular)?|handy)\b/, /\b(non|not|office|work|business|company)\b/) || only(/^(private|personal) phone$/);
    // Text messages: agreed to by nobody but you.
    if (real.length === 2 && real.every((o) => /\b(text messages?|sms)\b/.test(norm(o)))) return only(/^no\b|\bdo not\b/);
    if (/^(applicant |candidate |recruitment )?(data|privacy|gdpr)( protection| processing)? (consent|agreement)$/.test(t) && real.length === 2) return only(/^(yes )?i (agree|consent|accept)\b/, /\bnot\b/);
    if (!list && /\blanguage\b.{0,30}\b(correspondence|communication|documentation)\b/.test(t) && profileLangs(profile).some((l) => l.name === "english")) { const a = only(/^english\b/); if (a) return a; }
    // "Do you currently work for LTS?": a named company that is not in your history.
    { const now = list && hist.length && /^(?:are you (?:currently|presently) (?:working|contracting|employed)|do you (?:currently|presently) work|have you ever been an? (?:contingent|contract|temporary|agency) worker) (?:for|at|with|by) ([A-Z0-9][\w&.'’-]*)/i.exec(String(question).trim());
      if (now && /^[A-Z0-9]/.test(now[1]) && !hist.some((w) => (" " + t + " ").includes(" " + w.name + " ") || (" " + t + " ").includes(" " + w.name.split(" ")[0] + " "))) return NO2(real) || null; }
    if (list && free && /\bprovide (proof|evidence|documentation|documents)\b.{0,30}\b(eligibility|right to work|work authori[sz]ation)\b/.test(t)) return YES2(real) || null;
    // German forms.
    if (real.some((o) => /^nein\b/.test(norm(o)))) {
      if (/\b18 jahre\b/.test(t) && hist.length) return YES2(real) || null;
      if (/\bberechtigt\b.*\barbeiten\b/.test(t) && free) return YES2(real) || null;
      if (/\b(jemals|bereits|zuvor|schon)\b.*\b(gearbeitet|beschaftigt|angestellt)\b/.test(t) && hist.length) return hist.some((w) => (" " + t + " ").includes(" " + w.name + " ")) ? YES2(real) || null : NO2(real) || null;
    }
    // Worked there before: the profile's own list of employers says so.
    if (hist.length) {
      // Asked in many words ("a regular employee or contingent worker for IQVIA
      // ... or any company in the Quintiles family", "employed by or contracted
      // through an agency for ... Marsh, Mercer"): a named company that is not
      // one of your employers is a No, whatever the AI said.
      const raw = String(question).replace(/\s+/g, " ").trim();
      if (list && THERE_Q.test(t) && !THERE_NOT.test(t) && THERE_NAME.test(raw)) return hist.some((w) => w.name.length > 1 && ((" " + t + " ").includes(" " + w.name + " ") || (w.name.split(" ")[0].length > 3 && (" " + t + " ").includes(" " + w.name.split(" ")[0] + " ")))) ? YES2(real) || null : NO2(real) || null;
      const wh = /\bwhile (working|employed) (?:at|for|by) (.{2,40})$/.exec(t);
      if (list && wh && !hist.some((w) => (" " + wh[2] + " ").includes(" " + w.name + " "))) return NO2(real) || null;
      if (HAS_JOB_Q.test(t) && !NOT_HISTORY.test(t) && !toolAsked(t) && /\b(have you|did you|were you|former)\b/.test(t) && /\b(for|at|by|with|employee|worker)\b/.test(t)) {
        if (hist.some((w) => w.name.length > 1 && (" " + t + " ").includes(" " + w.name + " "))) return list ? YES2(real) || null : null;
        return list ? NO2(real) || null : only(/^(n a|not applicable|none|never|no)\b|\bnever (worked|been employed)\b/);
      }
    }
    return null;
  }
  // Questions of the Workday applications tried on 25 Dec 2026 (Fidelity,
  // Analog Devices, Citi) and others the profile settles. undefined = not one of them.
  const AGE_RANGE_Q = /^(what is your |what s your |which is your |please (?:select|indicate|state) your |your )?(current )?age( range| group| bracket| category| band)?$|^how old are you$|^(which|what) age (range|group|bracket|category|band)\b.{0,30}$/;
  const AGE65_Q = /\b(less than|under|below|younger than) (65|sixty five)\b|\b(65|sixty five) (years? )?(of age |old )?(or|and) (younger|under|below)\b/;
  const IMMIGRATION_Q = /\bimmigration (permission|stamp|category|status)\b|\b(existing|current) (permission|permit) to\b/;
  const OFFICE_Q = /\b(which|select|choose|what|indicate)\b.{0,60}\b(offices?|office location|work(ing)? location|site)\b/;
  const REFERRED_Q = /^(were|have|are) you (being |been )?referred\b/;
  const PRONOUN_Q = /\bpronouns?\b/;
  const LIVES_YN = /\b(do|are) you (currently |permanently |presently )?(live|living|reside|residing|resident|based|located|a resident)\b.{0,8}\b(in|of)\b|\bconfirm (that )?you (are|re) (currently )?(based|located|living|resident) in\b/;
  function genieRules(question, t, profile, jobPlace, opts, real) {
    // "Are you 18 or older? (Proof of citizenship will be required...)": the note is not the question.
    if (/^are you (at least |over |currently )?(the age of )?(18|eighteen)( years?)?( of age| old)?( or (older|over|above))?( |$)/.test(t)) {
      const rd = (profile && profile.resume_data) || {}, yes = ((rd.workExperience || []).length || (rd.education || []).length) && YES(opts);
      if (yes) return yes;
    }
    const list = yesNoList(real), mine = citizenships(profile), hist = workHistory(profile), home = canon(personal(profile).country || "");
    if (/^connected persons?\b/.test(t)) return yn(STD.relatives, opts) || null;
    // "What is your age range?": from your date of birth when it is saved, else declined. The AI
    // guessed "30-39" (n8n, 29 Dec 2026).
    if (!list && AGE_RANGE_Q.test(t)) {
      const b = dobDate(), n = new Date();
      if (b) {
        const age = n.getFullYear() - b.getFullYear() - (n < new Date(n.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0);
        const hit = real.find((o) => { const x = norm(o), r = /\b(\d{2}) (?:to )?(\d{2})\b/.exec(x); if (r) return age >= +r[1] && age <= +r[2]; const u = /\b(under|below|less than|younger than) (\d{2})\b/.exec(x), v = /\b(over|above|older than) (\d{2})\b|\b(\d{2}) ?(\+|and (?:over|older|above)|or (?:over|older|above))/.exec(String(o).toLowerCase()); return u ? age < +u[2] : v ? age >= +(v[2] || v[3]) : false; });
        if (hit) return hit;
      }
      return declineOf(real);
    }
    // Willing to work in the job's own time zone, or with its time-tracking tool.
    if (list && /^(are|would|will) you (be )?(amenable|comfortable|ok|okay|willing|happy|ready|open|able and willing)\b/.test(t) && t.split(" ").length <= 24 && /\b(time ?zones?|(us|est|pst|cst|cet|gmt|eastern|pacific) (working |business )?hours|time tracking|time tracker)\b/.test(t) && !/\b(relocat\w*|commut\w*|salary|unpaid|night)\b/.test(t)) return YES2(real) || null;
    if (AGE65_Q.test(t) && list) {
      const b = dobDate(), y = careerYears(profile);
      if (b) { const n = new Date(); const age = n.getFullYear() - b.getFullYear() - (n < new Date(n.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0); return (age < 65 ? YES2(real) : NO2(real)) || null; }
      return hist.length && y < 40 ? YES2(real) || null : null;
    }
    // "Irish / EEA / EU / UK Passport Holder" among stamps and permits; "due to my nationality".
    if (!list && mine.length && (IMMIGRATION_Q.test(t) || WORK_RIGHT.test(t) || /\bauthori[sz]ation\b/.test(t))) {
      const where = placeAsked(question, jobPlace).country || home;
      if (where && freeToWork(profile, where)) {
        const holds = (o) => { const n = " " + norm(o) + " "; return /\b(passport|citizen|national)\b/.test(n) && !/\b(not|non|other|family|fam|spouse)\b/.test(n) && (mine.some((c) => n.includes(" " + c + " ") || Object.keys(DEMONYM).some((d) => DEMONYM[d] === c && n.includes(" " + d + " "))) || (rights(profile).citizenEU && IMMIGRATION_Q.test(t) && /\b(eu|eea|european)\b/.test(n))); };
        const own = real.filter(holds);
        if (own.length === 1) return own[0];
        const byNat = real.filter((o) => /\b(due to|by|based on|because of) (my )?(nationality|citizenship)\b/.test(norm(o)) && !/\bnot\b/.test(norm(o)));
        if (byNat.length === 1) return byNat[0];
      }
    }
    // "Previously signed an employment offer with ...?": only someone who worked there.
    if (list && hist.length && /\b(accepted|signed|taken) an? (job |employment |work )?offer\b.{0,40}\b(at|for|with|from|by|join)\b/.test(t)) return hist.some((w) => (" " + t + " ").includes(" " + w.name + " ")) ? YES2(real) || null : NO2(real) || null;
    // "Please check one of the boxes below": the disability form, told by its choices.
    if (/^please (check|select|tick) one of the (boxes|options)\b/.test(t) && real.some((o) => /\bdisabilit/.test(norm(o)))) return declineOf(real);
    // The office of the job itself, never another one the company has.
    if (OFFICE_Q.test(t) && !list || (OFFICE_Q.test(t) && real.filter((o) => /^yes\b/.test(norm(o))).length >= 2)) {
      const skip = /^(yes|no|not|the|this|office|location|hybrid|remote|onsite|requirement|select|none|other|please|prefer|can|meet)$/i;
      const words = (o) => (String(o).match(/[A-Z][\wÀ-ſ'-]{2,}/g) || []).filter((w) => !skip.test(w));
      const at = (txt) => { const p = " " + norm(txt) + " "; if (!p.trim()) return ""; const h = real.filter((o) => words(o).some((w) => p.includes(" " + norm(w) + " ") && !countryNamed(norm(w)))); return h.length === 1 ? h[0] : ""; };
      const a = (/\bremote\b/i.test(String(jobPlace || "")) ? "" : at(jobPlace)) || at(personal(profile).city) || at(homeCity(personal(profile)));
      if (a && (STD.onsite === "yes" || !/^yes\b/.test(norm(a)))) return a;
    }
    // Nobody referred you unless your Standard answer says so.
    if (REFERRED_Q.test(t) && list && !GOV_SELF_Q.test(t)) return /\breferr/.test(norm(STD.heardAbout)) ? null : NO2(real) || null;
    if (PRONOUN_Q.test(t)) return declineOf(real);
    if (list && /^are you (currently |presently )?employed$/.test(t) && hist.length) return (hist.some((w) => w.current) ? YES2(real) : NO2(real)) || null;
    if (list && home && LIVES_YN.test(t) && !/\b(relocat\w*|willing|or able)\b/.test(t)) {
      const inEU = EU.includes(home) || EEA_EXTRA.includes(home), n = (" " + t + " ").replace(/ northern ireland /g, " ");
      const names = EU.concat(EEA_EXTRA, OTHER, Object.keys(ALIAS)).filter((c) => n.includes(" " + c + " ")).map(canon);
      const plain = (w) => { const l = real.filter((o) => new RegExp("^" + w + "\\b").test(norm(o))); return l.length === 1 && !/\b(but|relocat\w*|plan\w*|will|would)\b/.test(norm(l[0])) ? l[0] : null; };
      if (names.includes(home) || (inEU && /\b(eu|eea|european union|europe|emea)\b/.test(n))) return plain("yes");
      if (names.length || (home !== "united states" && home !== "canada" && (STATES.some((s) => s !== "georgia" && n.includes(" " + s + " ")) || /\b(states?|provinces?)\b/.test(n))) || (!inEU && /\b(eu|eea|european union)\b/.test(n))) return plain("no");
    }
    // "Select your citizenship(s) (both present and past)" over a list of countries
    // (Isar Aerospace, 29 Dec 2026): yours; ghFix.js adds the others.
    if (!list && real.length > 3 && CITIZEN_LIST_Q.test(t) && mine.length) { const a = citizenOptions(real, profile)[0]; if (a) return a; }
    // "Are you severely disabled?" with only "Disabled" and "No selection": nothing is claimed.
    if (/\bdisabled\b|\bdisabilit/.test(t) && real.length === 2 && real.some((o) => /^(severely )?disabled$/.test(norm(o)))) { const a = real.find((o) => /^(no selection|not specified|none|not disabled)$/.test(norm(o))); if (a) return a; }
    // The truth of the application itself.
    if (list && /^(please confirm|by (selecting|checking|clicking) yes,? ?(i|you)?|i (hereby |solemnly )?(certify|confirm|declare))\b.{0,140}\b(information|answers|details)\b.{0,100}\b(true|accurate|correct|complete)\b/.test(t) && !/\b(not|false)\b.{0,20}\b(true|accurate)\b/.test(t)) return YES2(real) || null;
    return undefined;
  }
  function textFacts(t, profile) {
    const rd = (profile && profile.resume_data) || {}, m = rd.miscellaneous || {}, p = rd.personalInformation || {};
    if (t.length < 140 && /\blinked ?in\b/.test(t) && /\b(link|url|profile|page)\b/.test(t) && !/\b(why|how|describe|headline)\b/.test(t)) return [m.linkedinUrl, m.linkedInUrl, p.linkedinUrl, p.linkedIn, p.linkedin].map((x) => String(x || "").trim()).find((x) => /linkedin\.com/i.test(x)) || "";
    // "Current or Most Recent University": the latest school of the profile (Personio, 29 Dec 2026).
    if (/^(your )?(current |current or (most )?recent |most recent |last |latest )?(university|college|higher education institution|(name of (your |the )?)(university|college|school))( name| attended)?$/.test(t)) {
      const list = (rd.education || []).filter((e) => e && e.institution), end = (e) => (/\b(19|20)\d{2}\b/.exec(String(e.endDate || "")) || ["0"])[0];
      const e = list.slice().sort((x, y) => end(y) - end(x))[0];
      return e ? String(typeof e.institution === "object" ? e.institution.name || "" : e.institution).trim() : "";
    }
    if (/\b(list|state|name|enter)\b.{0,20}\b(each|all|every|any)\b.{0,12}\bcountr(y|ies)\b.{0,30}\b(hold|have)\b.{0,12}\bcitizenship\b/.test(t)) return citizenships(profile).map((c) => c.replace(/\b\w/g, (x) => x.toUpperCase())).join(", ");
    if (t.length < 100 && /\b(home|mailing|permanent|residential|residence)\b.{0,40}\baddress\b/.test(t) && !/\be ?mail\b|\bdifferent\b|\bsame\b/.test(t)) return addressAnswer("Home address", profile, null) || "";
    return "";
  }
  // "Do you require a work permit ...?" / "Will you need sponsorship ... or can
  // you work without it?": the need comes first, so Yes means it is needed.
  function asksNeed(t) {
    if (!/^(do|will|would) (you|your)\b/.test(t) || /\b(not|never) (need|require)\b/.test(t)) return false;
    const need = t.search(/\b(need|require)\b/), wo = t.search(/\bwithout\b/);
    return need >= 0 && (wo < 0 || need < wo);
  }
  const needsPermit = (t) => /\b(do|will|would) you\b.{0,50}\b(need|require)\b.{0,60}\b(work permit|visa|permission to work|work authori[sz]ation|right to work)\b/.test(t) && !/\b(have|hold)\b/.test(t) && !/\bwithout\b.{0,20}\b(need|requir)/.test(t);
  // ---------------------------------------------------- where the user lives --
  // 22 Dec 2026 run: for someone living in Ireland the AI picked "Alabama",
  // "California", "AZ - Arizona" and "Ontario" as the state, "United Kingdom"
  // as the current location and "1 - 2 years" lived in the United States.
  // A list of states or countries gets the user's own, or its "Outside the
  // US" / "Other" / "N/A" choice, or is left for the user. Never another place.
  const STATES = ("alabama alaska arizona arkansas california colorado connecticut delaware florida georgia hawaii idaho illinois indiana iowa kansas kentucky louisiana maine maryland massachusetts michigan minnesota mississippi missouri montana nebraska nevada new_hampshire new_jersey new_mexico new_york north_carolina north_dakota ohio oklahoma oregon pennsylvania rhode_island south_carolina south_dakota tennessee texas utah vermont virginia washington west_virginia wisconsin wyoming "
    + "alberta british_columbia manitoba new_brunswick newfoundland nova_scotia ontario prince_edward_island quebec saskatchewan").split(" ").map((x) => x.replace(/_/g, " "));
  const CA_FROM = STATES.indexOf("alberta");
  const ABBR = new Set("al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy".split(" "));
  const stateOf = (o) => { const n = norm(o); return STATES.find((s) => n === s || n.startsWith(s + " ") || n.endsWith(" " + s)) || (ABBR.has(n) ? n : ""); };
  const NOT_HOME_Q = /\b(prefer\w*|willing\w*|open to|relocat\w*|interested|offices?|licen[sc]ed?|admitted|school|college|university|born|birth|travel|experience|clients?|customers?|territor\w*)\b/;
  const LIVING_Q = /\b(states?|provinces?|resid\w*|live|living|located|based)\b/;
  const LIVES_Q = /\b(where|which|what|in which)\b.{0,60}\b(based|located|live|living|reside|residing|residence|current location)\b|\b(are|do) you\b.{0,30}\b(based|located|living|live|residing|reside) in\b|^(your )?current (location|country)\b/;
  const LIVED_Q = /\b(how (many|long)|years)\b.{0,80}\b(lived|resided|been living)\b/;
  const OUTSIDE = [/^(my |the )?(country|state|location|place|city|region)( of residence)? (is )?(not|isn t) (listed|here|shown|on (the|this) list|in (the|this) list)\b|^not (listed|on (the|this) list|in (the|this) list)\b/, /\boutside\b|\b(not|non) (in |a |based in |located in |living in |residing in )?(the )?(us|u s|usa|united states)\b/, /^(not applicable|n a|na|does not apply|none)\b/, /^(other|international)\b/, /^i (do not|don t|am not)\b.{0,20}\b(live|reside|based|located|in)\b/];
  function outsideOption(real) { for (const re of OUTSIDE) { const h = real.find((o) => re.test(norm(o)) && !stateOf(o)); if (h) return h; } return null; }
  /** {hit} when the question is about where the user lives (hit null = left for the user), else null. */
  function residence(t, profile, real) {
    const home = canon(personal(profile).country || "");
    if (!home || yesNoList(real) || !real.length) return null;
    const states = real.filter(stateOf);
    if (states.length >= 5 && LIVING_Q.test(t) && !NOT_HOME_Q.test(t)) {
      const ca = states.filter((o) => STATES.indexOf(stateOf(o)) >= CA_FROM).length;
      if (home === "united states" || (home === "canada" && ca)) return null;
      return { hit: (REGION.test(t) && regionAnswer(profile, real)) || outsideOption(real) };
    }
    if (LIVED_Q.test(t)) { const c = countryNamed(t); return c && c !== home ? { hit: null } : null; }
    if (LIVES_Q.test(t) && !NOT_HOME_Q.test(t)) {
      const places = real.filter((o) => countryNamed(norm(o)));
      if (places.length < 2) return null;
      const own = real.find((o) => canon(o) === home) || real.find((o) => (" " + norm(o) + " ").replace(/ northern ireland /g, " ").includes(" " + home + " "));
      const eu = EU.concat(EEA_EXTRA).includes(home);
      return { hit: own || (eu && real.find((o) => /^(emea|europe)\b/.test(norm(o)))) || outsideOption(real) };
    }
    return null;
  }
  // Start / end month and year of the school entries on a Greenhouse form
  // (start-year--0 ...): from the same school in the profile. They used to get
  // the day you can start work ("22 January 2027", refused as a year).
  const SCHOOL_DATE = /^(start|end)-(month|year)--(\d+)$/;
  const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function schoolDate(id, profile) {
    const m = SCHOOL_DATE.exec(String(id || ""));
    if (!m) return null;
    const ed = ((profile && profile.resume_data && profile.resume_data.education) || []).filter(Boolean)[+m[3]];
    const v = String((ed && (m[1] === "start" ? ed.startDate : ed.endDate)) || "").trim();
    const y = (/\b(19|20)\d{2}\b/.exec(v) || [])[0] || "";
    if (m[2] === "year") return y;
    const iso = /^\d{4}-(\d{1,2})\b/.exec(v) || /^(\d{1,2})[\/-]\d{4}$/.exec(v);
    if (iso) return MONTH_NAMES[+iso[1] - 1] || "";
    return MONTH_NAMES.find((x) => new RegExp("\\b" + x.slice(0, 3), "i").test(v)) || "";
  }
  // "Do you currently hold a Visa or Work Permit for the country ...?" with "No, I
  // do not need one, I am a citizen" among the choices: that one, never "Yes", which
  // asked for the day a visa you do not have runs out (Stryker, 30 Dec 2026).
  const HOLD_PERMIT = /\b(hold|have|possess)\b.{0,40}\b(visa|work permit|residence permit)\b/;
  const CITIZEN_NO_NEED = /\b(do not|don t|not|no) (need|require|applicable)\b.{0,80}\b(citizen|citizenship|national|nationality)\b|\b(citizen|national)\b.{0,60}\b(do not|don t|not) (need|require)/;
  function answerFor(q, profile, jobPlace) {
    const a = answerFor0(q, profile, jobPlace);
    const q0 = q;
    if (a && /^yes\b/i.test(String(a)) && HOLD_PERMIT.test(norm(q0 && q0.question))) {
      const c = (q0.options || []).map((o) => String(typeof o === "object" && o ? o.label || o.text || o.value : o)).find((o) => CITIZEN_NO_NEED.test(norm(o)));
      if (c) return c;
    }
    return a;
  }
  function answerFor0(q, profile, jobPlace) {
    const question = withHome(String((q && (q.question || q.label)) || ""), profile);
    const opts = Array.isArray(q && q.options) ? q.options.map((o) => (typeof o === "object" && o ? o.label || o.text || o.value : o)).filter((o) => o != null && String(o).trim()) : [];
    const t = norm(question);
    if (!t || !opts.length) return null;
    const real = opts.filter((o) => !/^(select|select one|select an option|choose|please select|\-+)$|^click here\b|^(select|choose)\.{2,}$/i.test(String(o).trim()));
    { const r = residence(t, profile, real); if (r) return r.hit; }
    { const g = agreementAnswer(question), a = g && yn(g, opts); if (a) return a; }
    // 0. Voluntary diversity questions.
    if (EEO.test(t)) { const e = eeoAnswer(t, profile, real); if (e) return e; }
    // 0. Total years of experience as ranges (Medtronic 9 Dec "0-1 / 1-4 /
    // 4-7 / 7-10 / 10+ years"): from the profile's first job, as typed boxes are.
    if (TOTAL_YEARS_Q.test(t.replace(/\s*\?$/, "")) || TOTAL_YEARS_Q2.test(t)) { const y = careerYears(profile); const a = y ? yearsOption(y, real) : null; if (a) return a; }
    { const a = genieRules(question, t, profile, jobPlace, opts, real); if (a !== undefined) return a; }
    // Only you know whether your employer is a client or partner of theirs.
    if (/\b(working|work|employed) (for|at|by) (a|an|any) (current )?(client|customer|vendor|partner|supplier)\b/.test(t)) return null;
    { const a = profileFacts(question, t, profile, jobPlace, real); if (a) return a; }
    // 0. Name prefix, from the profile's gender.
    if (PREFIX.test(t)) return prefixAnswer(profile, real) || null;
    // 0. County / state of the user's address.
    if (REGION.test(t)) return regionAnswer(profile, real) || null;
    // 0. Country of the address / phone country code.
    if (HOME_COUNTRY_Q.test(t) || PHONE_CODE_Q.test(t)) return homeCountryAnswer(t, profile, real);
    // 0. Citizenship of an embargoed country: from the profile's citizenship.
    { const e = embargoAnswer(t, profile, real); if (e) return e; }
    // 0. Your own Standard answers: non-compete, government ties, driving licence.
    if (GOV_FAMILY_Q.test(t)) { const a = yn(STD.governmentFamily, opts); if (a) return a; }
    else if (GOV_SELF_Q.test(t) && /\b(you|your|yourself)\b/.test(t) && !/\b(contracts?|clients?|customers?|sector|experience|working with|work with|projects?)\b/.test(t)) { const a = yn(STD.government, opts); if (a) return a; }
    if (NONCOMPETE_Q.test(t) && !WORK_RIGHT.test(t)) { const a = yn(STD.nonCompete, opts); if (a) return a; }
    if (DRIVING_Q.test(t)) { const a = yn(STD.driving, opts); if (a) return a; }
    // Relatives at the company; convictions, bankruptcy, dismissals: yours only.
    if (!GOV_FAMILY_Q.test(t) && !GOV_SELF_Q.test(t) && RELATIVES_Q.test(t)) return yn(STD.relatives, opts) || null;
    if (RECORD_Q.test(t) && !/\b(never|no|not)\b.{0,40}\b(convict|bankrupt|dismiss|debar|discharg)|\b(check|checks|screening|agree|consent|policy)\b/.test(t)) { const a = yn(STD.record, opts); if (a) return a; }
    // 0. Extra standard answers (only the ones the user set).
    if (HEARD_Q.test(t) && STD.heardAbout) { const a = closest(real, STD.heardAbout); if (a) return a; }
    // No standard answer set: the job was found on a job board, which is true
    // of every job a search run opens.
    if (HEARD_Q.test(t) && !STD.heardAbout) {
      const ok = (o) => !HEARD_NOT.test(norm(o)) && !elsewhere(o);
      const jb = (o) => /\bjob ?(boards?|sites?|portals?|search( engines?)?|platforms?|posting sites?)\b|\bworkable\b/.test(norm(o)) && ok(o);
      const a = real.find((o) => jb(o) && JOB_BOARD_ANY.test(norm(o))) || real.find((o) => jb(o) && !NAMED_BOARD.test(norm(o)))
        || real.find((o) => /\b(online|internet|web ?site)\b/.test(norm(o)) && !/\b(career|company)\b/.test(norm(o)) && ok(o))
        || real.find((o) => /^other\b/.test(norm(o)) && ok(o))
        // The run opens the company's own careers page. Never "Referral": nobody referred you.
        || real.find((o) => /\b(careers?|company|corporate) ?(web ?)?(site|page|website)\b/.test(norm(o)));
      if (a) return a;
    }
    if (BIRTH_COUNTRY_Q.test(t) && STD.birthCountry) { const a = closest(real, STD.birthCountry); if (a) return a; }
    // Jobvite asks where you live as a list of areas: "US", "European Economic Area", "Other Areas".
    if (/^(your )?(location|country|region|place|area) of residence\b/.test(t) && real.some((o) => /\beuropean economic area\b|\beea\b/.test(norm(o)))) {
      const home = canon(personal(profile).country || ""), eea = EU.includes(home) || EEA_EXTRA.includes(home);
      const a = real.find((o) => canon(norm(o)) === home) || real.find((o) => { const n = norm(o); return eea ? /\beuropean economic area\b|\beea\b/.test(n) : home && home !== "united states" && home !== "canada" && /^other\b/.test(n); });
      if (a) return a;
    }
    if (DRUG_Q.test(t)) { const a = yn(STD.drugTest, opts); if (a) return a; }
    else if (BACKGROUND_Q.test(t) && /\b(willing|consent|agree|able|happy|undergo|submit|pass|comfortable)\b/.test(t)) { const a = yn(STD.background, opts); if (a) return a; }
    if (ASSESS_Q.test(t) && WILLING.test(t)) { const a = yn(STD.assessments, opts); if (a) return a; }
    if (REMOTE_Q.test(t) && WILLING.test(t) && !ONSITE_Q.test(t)) { const a = yn(STD.remote, opts); if (a) return a; }
    if ((ONSITE_Q.test(t) || ARRANGEMENT.test(t)) && WILLING.test(t)) { const a = yn(STD.onsite, opts); if (a) return a; }
    // 0. Notice period / availability / salary given as a list.
    { const nt = STD.notice || ownNotice(profile); if (NOTICE_PERIOD_Q.test(t) && nt && daysOf(nt) != null) { const a = durationOption(daysOf(nt), real); if (a) return a; } }
    if (availQ(t)) { const a = startMonth(real); if (a) return a; }
    if (availQ(t) && !real.some((o) => /^(yes|no)\b/i.test(String(o).trim()))) { const d = STD.start && daysOf(STD.start) != null ? daysOf(STD.start) : 30; const a = durationOption(d, real); if (a) return a; }
    { const a = rangeOkAnswer(question, real, jobPlace); if (a) return a; }
    if (SALARY_Q.test(t) && (STD.salary || ownSalary(profile))) {
      PROFILE_STD.salary = ownSalary(profile);
      const usd = localCurrency(jobPlace) === "USD" || payRanges(question).length || real.some((o) => /\$|\busd\b/i.test(String(o)));
      const u = usd ? usPay(question, { local: localCurrency(jobPlace) || (real.some((o) => /\$|\busd\b/i.test(String(o))) ? "USD" : ""), range: jobPayOnPage() }) : null;
      const a = salaryOption(real, u ? u.year : 0); if (a) return a;
    }
    // 0. How to contact you: email.
    if (/\b(communication|contact) (method|preference|channel)|\bhow (would|should|do) (you like|we) (us to )?(contact|communicate|reach)/.test(t)) { const a = real.find((o) => /^e ?mail\b/i.test(String(o).trim())); if (a) return a; }
    // 0. A statement to agree to ("I agree that I will not disclose...", "I certify that...").
    if (/^(i )?(agree|acknowledge|confirm|certify|understand|accept|consent|declare)\b/.test(t) && !SENSITIVE.test(t) && AGREE_TO.test(t) && !CLAIM.test(t)) {
      const strong = real.find((o) => ACK_STRONG.test(norm(o)) && !NOT_ACK.test(norm(o)));
      if (strong) return strong;
      const y = YES(real); if (y) return y;
    }
    // 1. A notice whose only real option is "Acknowledge/Confirm".
    if (real.length === 1 && NOTICE.test(t) && ACK_OPT.test(norm(real[0]))) return real[0];
    // 2a. Additional citizenship / nationality / permanent residency: Yes only
    //     when the profile lists more than one citizenship; otherwise the
    //     user's confirmed answer (No).
    //     The export-control follow-up ("... that is NOT Iran, Cuba ...") says
    //     "If you answered No to above question(s), choose N/A here".
    if (ADDL_CIT.test(t) && !SPONSOR.test(t)) {
      const na = /\bnot (iran|cuba|syria|north korea)\b/.test(t) && real.find((o) => /^(n a|not applicable)\b/.test(norm(o)));
      if (na) return na;
      if (citizenships(profile).length >= 2) return YES(opts) || null;
      const own = STD.otherCitizenship || CONFIRMED.additionalCitizenship;
      return own === "no" ? NO(opts) || null : own === "yes" ? YES(opts) || null : null;
    }
    // 1b. "Citizenship Status" (Citizen / Permanent Resident / Work Visa ...):
    // "Citizen" when the job's country (or the EU, for an EU citizen in an EU
    // country) is one of the profile's citizenships; anything else is left.
    if (/\b(citizenship|citizen|residency|immigration) status\b/.test(t) && !ADDL_CIT.test(t)) {
      const mine = citizenships(profile);
      const where = placeAsked(question, jobPlace).country || placeAsked("", jobPlace).country;
      if (mine.length && where) {
        const own = mine.includes(where);
        const euBoth = !own && EU.concat(EEA_EXTRA).includes(where) && mine.some((c) => EU.concat(EEA_EXTRA).includes(c));
        const nonCit = /\b(non|not)\b/;
        // "Citizen (Austria)", "Citizen (Ireland)", ...: the one naming your own country.
        const named = real.filter((o) => countryNamed(norm(o)));
        if (named.length) {
          const me = named.filter((o) => mine.includes(countryNamed(norm(o))) && /\b(citizen|national)\b/.test(norm(o)) && !nonCit.test(norm(o)));
          const hit = me.find((o) => !/\b(eu|european|dual)\b/.test(norm(o))) || me[0];
          if (hit) return hit;
          if (named.length >= 2) return null;
        }
        if (own) { const hit = real.find((o) => /\b(citizen|national)\b/.test(norm(o)) && !nonCit.test(norm(o)) && !/\b(eu|european|other|foreign|dual)\b/.test(norm(o))) || real.find((o) => /\b(citizen|national)\b/.test(norm(o)) && !nonCit.test(norm(o))); if (hit) return hit; }
        if (euBoth) { const hit = real.find((o) => /\b(eu|eea|european)\b/.test(norm(o)) && /\b(citizen|national)\b/.test(norm(o)) && !nonCit.test(norm(o))); if (hit) return hit; }
      }
      return null;
    }
    // 1c. "Status that allows you to work in that country": a list offering
    // "citizen / permanent resident", "visa" or "sponsorship". Citizen only
    // where the profile's citizenship gives that right.
    // "Choose the option that best describes your right to work": "Passport holder with
    // right to work in country or region / Valid work permit / Permanent resident" (ABB),
    // "I am authorized to work permanently in the country / I have an active temporary
    // work permit" (Ankura). 28 Dec 2026: ten times left empty.
    if (real.length >= 2 && real.some((o) => /\b(permit|visa)\b/.test(norm(o)))) {
      const own = real.filter((o) => /^passport holder\b.{0,40}\bright to work\b|^(i am |i m )?(authori[sz]ed|entitled|eligible|permitted) to work permanently\b|^(i have (an? )?|an? )?(permanent|indefinite|unrestricted|unlimited) (right|authori[sz]ation|permission) to work\b/.test(norm(o)) && !/\b(not|no|without)\b/.test(norm(o)));
      if (own.length === 1 && freeToWork(profile, placeAsked(question, jobPlace).country || placeAsked("", placeWithCountry(jobPlace)).country)) return own[0];
    }
    if (STATUS_LIST(t, real)) {
      const where = placeAsked(question, jobPlace).country || placeAsked("", jobPlace).country;
      const mine = citizenships(profile), eu = EU.concat(EEA_EXTRA);
      const ok = where && (mine.includes(where) || (eu.includes(where) && mine.some((c) => eu.includes(c))) || (where === "united kingdom" && mine.includes("ireland")) || (where === "ireland" && mine.includes("united kingdom")));
      // "I am a citizen ... and do not require a work permit" (PriceLabs,
      // Workable, 14 Dec run) is the citizen option: its "not" is about the permit.
      const cit = real.filter((o) => { const n = norm(o).replace(/\b(and |so )?(i )?(do|does|will) not (require|need)\b.*$/, ""); return /\bcitizen\b/.test(n) && !/\b(not|non|neither)\b/.test(n); });
      // "Citizen or Resident of Country" is that country's own, not the EU's.
      const mineCit = cit.filter((o) => countryNamed(norm(o)) && mine.includes(countryNamed(norm(o))));
      if (ok && mineCit.length === 1) return mineCit[0];
      if (ok && mineCit.length > 1) { const a = citizenshipFor(mineCit, mine, where); if (a) return a; }
      const euCit = cit.filter((o) => /\b(eu|eea|european)\b/.test(norm(o)));
      if (ok && !mine.includes(where)) { if (euCit.length === 1 && eu.includes(where)) return euCit[0]; return cit.length === 1 && !/\b(of|in) (the |this |that )?country\b/.test(norm(cit[0])) ? cit[0] : null; }
      return ok && cit.length === 1 ? cit[0] : null;
    }
    // 1d. A right to work with an end date: never, for a citizen of a country
    // whose passport gives it. Anyone else answers it themselves.
    if (/\b(time limited|limited (in time|period|duration)|expir\w*|end date|temporary)\b/.test(t) && /\b(right to work|work permit|visa|permission|authori[sz]\w*|leave to remain)\b/.test(t) && yesNoList(real)) {
      // "Do you have the permanent / unrestricted right to work ...? You must
      // answer No if you are on a visa that expires": asked the other way round.
      if (/\b(permanent|indefinite|unrestricted|unlimited)\b.{0,40}\b(right|permission|authori[sz]\w*)\b/.test(t)) return freeToWork(profile, placeAsked(question, jobPlace).country) ? YES(opts) || null : null;
      return freeToWork(profile, placeAsked(question, jobPlace).country) ? NO(opts) || null : null;
    }
    // 1e. "Are you legally eligible to work here and, if so, do you require
    // sponsorship?": answers written out in full. Only the one that says both.
    if (SPONSOR.test(t) && (WORK_RIGHT.test(t) || /\b(eligible|authori[sz]ed|entitled)\b.{0,40}\bwork\b/.test(t)) && !/\bwithout\b.{0,60}\bsponsor/.test(t)) {
      if (real.some((o) => norm(o).split(" ").length > 4)) {
        const where = placeAsked(question, jobPlace).country, rr = rights(profile);
        const may = freeToWork(profile, where) || (where && (rr.countries.has(where) || (rr.euWide && EU.concat(EEA_EXTRA).includes(where))));
        const v = norm(STD["sponsor" + (regionAsked(question, jobPlace) || "")] || STD.sponsorAny || CONFIRMED.sponsorship);
        if (!may || v !== "no") return null;
        const good = real.filter((o) => { const x = norm(o); return /\b(do not|don t|will not|won t|without|not) (now or in the future )?(currently )?(need|require|requiring|needing|any|visa|sponsor\w*)/.test(x) && !/\bnot (currently |yet )?(legally )?(eligible|authori[sz]ed|entitled|able)\b|^no\b.*\bnot\b.*\b(right|eligible|authori[sz]ed)\b|\b(but|however)\b.{0,40}\b(will|may|do) (need|require)\b/.test(x); });
        return good.length === 1 ? good[0] : null;
      }
      if (/\b(and|if so)\b/.test(t) && /\b(require|need)\b/.test(t) && /^(are|do) you\b.{0,120}\b(and|if so)\b/.test(t)) return null; // two questions, one Yes / No
    }
    // 2. Work permit / passport / authorised to work: only from the profile.
    if (WORK_RIGHT.test(t) && !SPONSOR.test(t)) {
      {
        const reg = regionAsked(question, jobPlace);
        const own = reg ? norm(STD["auth" + reg]) : "";
        if (own === "yes" || own === "no") {
          // "Do you NEED a work permit / visa to work in ...?" asks it the other way round.
          const inverted = needsPermit(t);
          const ok = own === "yes" ? !inverted : inverted;
          const a = ok ? YES(opts) : NO(opts);
          if (a) return a;
        }
      }
      const r = rights(profile);
      const where = placeAsked(question, jobPlace);
      let yes = null;
      if (where.eu) {
        // "EU passport or a valid work permit for the hiring location"
        const jobCountry = placeAsked("", jobPlace).country;
        if (r.euWide) yes = true;
        else if (/\bor\b/.test(t) && jobCountry && r.countries.has(jobCountry)) yes = true;
        else if (r.known && (!/\bor\b/.test(t) || jobCountry)) yes = false;
      } else if (where.country) {
        if (r.countries.has(where.country) || (r.euWide && (EU.includes(where.country) || EEA_EXTRA.includes(where.country)))) yes = true;
        else if (r.known && !where.fromJob) yes = false;
      }
      if (yes === null && r.visa === "need sponsorship" && !r.known) yes = false;
      if (yes === null) return commonAnswer(q, question, t, profile, jobPlace, opts, real);
      // "Do you require a work permit or visa?": someone free to work there does not.
      return (needsPermit(t) ? !yes : yes) ? YES(opts) || null : NO(opts) || null;
    }
    // 3. Visa sponsorship needed: from the profile's visa requirement.
    if (SPONSOR.test(t)) {
      const v = rights(profile).visa;
      const reg = regionAsked(question, jobPlace);
      const own = reg ? norm(STD["sponsor" + reg]) : "";
      const needs =
        own === "yes" ? true
        : own === "no" ? false
        : STD.sponsorAny === "no" ? false
        : STD.sponsorAny === "yes" ? true
        : CONFIRMED.sponsorship === "no" ? false
        : CONFIRMED.sponsorship === "yes" ? true
        : v === "need sponsorship" ? true
        : v === "have work permit" || v === "not required" ? false
        : null;
      if (needs === null) return null;
      // "Can you work here WITHOUT sponsorship?" asks the opposite way round:
      // not needing sponsorship is a Yes there.
      const inverted = (/\bwithout\b.{0,60}\bsponsor/.test(t) && !asksNeed(t)) || /\b(do not|don t|will not|won t|never) (need|require)\b.{0,40}\bsponsor/.test(t);
      return (inverted ? !needs : needs) ? YES(opts) || null : NO(opts) || null;
    }
    // Of working age: anyone with a job history or a degree in the profile is.
    if (/\b(at least|over|above|older than) (the age of )?(18|eighteen|21)\b|\b(18|eighteen) (years?|yrs)( of age| old)? or (older|over|above)\b|\blegal (working )?age\b/.test(t)) {
      const rd = (profile && profile.resume_data) || {};
      if ((rd.workExperience || []).length || (rd.education || []).length) return YES(opts) || null;
    }
    // An active security clearance held now: only from the profile's own answer.
    if (/\bclearance\b/.test(t) && /\b(hold|have|possess|active|current)\b/.test(t) && !/\b(willing|able to obtain|eligible|obtain|apply for)\b/.test(t)) {
      const m = misc(profile), v = norm(m.securityClearanceActive || m.securityClearance);
      if (v === "yes" || v === "true") return YES(opts) || null;
      if (v === "no" || v === "false") return NO(opts) || null;
    }
    // 4. Willing to relocate: from the profile.
    if (RELOCATE.test(t)) {
      { const a = yn(STD.relocate, opts); if (a) return a; }
      const v = norm(misc(profile).willingToRelocation);
      if (v === "yes") return YES(opts) || null;
      if (v === "no") return NO(opts) || null;
      return null;
    }
    // 5. Available for the job's hybrid / office arrangement.
    if (ARRANGEMENT.test(t) && WILLING.test(t)) return null; // only your Standard answer (above)
    // 6. Worked at / employee of the hiring company: from the work history.
    const emp = employerAnswer(question, profile, opts);
    if (emp) return emp;
    // 7. National / citizen of the job's country.
    if (NATIONAL.test(t)) return nationalAnswer(question, profile, jobPlace, opts) || commonAnswer(q, question, t, profile, jobPlace, opts, real);
    // 8. English level.
    if (ENGLISH.test(t)) return englishAnswer(profile, real) || commonAnswer(q, question, t, profile, jobPlace, opts, real);
    // 9. A notice to acknowledge, with several options.
    return noticeAnswer(t, real) || commonAnswer(q, question, t, profile, jobPlace, opts, real);
  }


  // ------------------------------------------------- common questions --
  // Questions the 26 / 27 Nov runs left for the user although the profile,
  // or the answer nearly every applicant gives, settles them. Anything the
  // profile cannot tell (country of birth, taxes paid abroad...) stays left.
  const YES2 = (opts) => YES(opts) || (opts || []).find((o) => /^(oui|si|ja|sim|yes)\b/.test(norm(o))) || "";
  const NO2 = (opts) => NO(opts) || (opts || []).find((o) => /^(non|nein|nao|no)\b/.test(norm(o))) || "";
  const yesNoList = (opts) => (opts || []).some((o) => /^(yes|no|oui|non|ja|nein|si|true|false)\b/.test(norm(o)));
  // The text of the question's own section (which school / language entry).
  function sectionText(q) {
    try {
      let n = q && q.element, best = "";
      for (let i = 0; n && i < 7; i++, n = n.parentElement) {
        const t = n.textContent || "";
        if (t.length > 3000) break;
        best = t;
      }
      return norm(best);
    } catch (e) {
      return "";
    }
  }
  const LANG_WORDS = {
    english: /\b(english|anglais|anglaise|ingles|englisch|inglese|engels)\b/, spanish: /\b(spanish|espagnol|espanol|spanisch|spagnolo|castellano)\b/,
    french: /\b(french|francais|franzosisch|frances|francese|frans)\b/, german: /\b(german|allemand|deutsch|aleman|tedesco|duits)\b/,
    italian: /\b(italian|italien|italiano|italienisch)\b/, portuguese: /\b(portuguese|portugais|portugues|portugiesisch)\b/,
    dutch: /\b(dutch|neerlandais|niederlandisch|nederlands)\b/, polish: /\b(polish|polonais|polnisch|polski)\b/,
  };
  function profileLangs(profile) {
    const list = (profile && profile.resume_data && profile.resume_data.languages) || [];
    return (Array.isArray(list) ? list : []).map((x) => ({
      name: norm(typeof x === "object" && x ? x.language || x.name : x),
      level: levelOf(typeof x === "object" && x ? x.level || x.proficiency || x.fluency || "" : "") || "",
    })).filter((x) => x.name);
  }
  // Yes / No from the user's own Standard answers; not set = left.
  const own2 = (k, real) => (STD[k] === "yes" ? YES2(real) || null : STD[k] === "no" ? NO2(real) || null : null);
  const langIn = (text, name) => (LANG_WORDS[name] || new RegExp("\\b" + name + "\\b")).test(text);
  // Level words in French / German / Spanish lists ("Courant", "Langue maternelle").
  const LEVELS_INTL = [
    ["native", /\b(maternelle|muttersprache|nativo|nativa|lengua materna|bilingue|zweisprachig)\b/],
    ["fluent", /\b(courant|fluide|fliessend|verhandlungssicher|fluido|avance|avancee|avanzado|sehr gut)\b/],
    ["professional", /\b(professionnel|bon niveau|gut|bueno|alto)\b/],
    ["intermediate", /\b(intermediaire|intermedio|mittel|mittelstufe)\b/],
    ["basic", /\b(debutant|notions|grundkenntnisse|basico|elemental|scolaire)\b/],
  ];
  const levelOf2 = (x) => levelOf(x) || ((l) => (l ? l[0] : ""))(LEVELS_INTL.find(([, re]) => re.test(norm(x))));
  function levelPick(want, opts) {
    if (!want) return null;
    const order = LEVELS.map(([k]) => k);
    for (let i = Math.max(0, order.indexOf(want)); i < order.length; i++) {
      const hit = opts.find((o) => levelOf2(o) === order[i]);
      if (hit) return hit;
    }
    // A 1-5 (or 1-10) scale.
    const nums = opts.filter((o) => /^\s*\d+\b/.test(String(o)));
    if (nums.length >= 3) {
      const top = Math.max(...nums.map((o) => parseInt(o, 10)));
      const score = { native: 5, fluent: 4.5, professional: 3.5, intermediate: 2.5, basic: 1 }[want] || 4;
      const tgt = Math.round((score / 5) * top);
      return nums.find((o) => parseInt(o, 10) === tgt) || null;
    }
    return null;
  }
  const DEGREE_Q = /^(degree|degree type|type of degree|degree level|level of (education|degree)|education level|educational level|(please select |what is |select )?(your |the )?(current )?highest (completed )?(level of )?(completed )?(education(al)?|degree|qualification)( level| qualification)?( of education)?( you have| that you have)?( (completed|achieved|obtained|attained))?|qualification|academic degree)$/;
  // The school entry a question sits in: the nearest part of the page that
  // names exactly one school of the profile, typed values included (Workday
  // keeps the school name in a text box, not in the page text).
  const eduIds = (root) => new Set(Array.from((root && root.querySelectorAll && root.querySelectorAll('[id^="education-"][id*="--"]')) || []).map((x) => (/^education-(\d+)--/.exec(x.id) || [])[1]).filter(Boolean));
  // Workday's entries are added in the order of the profile's schools.
  function entryByPlace(q, ed) {
    try {
      const el = q && q.element;
      if (!el) return null;
      const own = /^education-(\d+)--/.exec(el.id || "");
      const id = own ? own[1] : [...eduIds(el)][0] || (/^education-(\d+)--/.exec((el.closest && (el.closest('[id^="education-"]') || {}).id) || "") || [])[1];
      if (!id) return null;
      const all = [...eduIds(el.ownerDocument || document)];
      const i = all.indexOf(id);
      return i >= 0 && all.length <= ed.length ? ed[i] : null;
    } catch (e) { return null; }
  }
  function schoolEntry(q, ed) {
    const name = (e) => norm(e.institution && typeof e.institution === "object" ? e.institution.name : e.institution);
    try {
      let n = q && q.element;
      for (let i = 0; n && i < 9; i++, n = n.parentElement) {
        const vals = n.querySelectorAll ? Array.from(n.querySelectorAll("input, textarea")).map((x) => x.value || "").join(" ") : "";
        const t = (n.textContent || "") + " " + vals;
        if (t.length > 6000) break;
        // Past this entry: the only school named there can be the other
        // entry's (Citi, 28 Dec 2026: the BSc was set to "M.S.").
        if (eduIds(n).size > 1) break;
        const all = " " + norm(t) + " ";
        const hits = ed.filter((e) => name(e) && all.includes(" " + name(e) + " "));
        if (hits.length === 1) return hits[0];
        if (hits.length > 1) return null;
      }
    } catch (e) {}
    return null;
  }
  function degreeAnswer(q, profile, opts) {
    const ed = ((profile && profile.resume_data && profile.resume_data.education) || []).filter(Boolean);
    const dn = (e) => norm(e.degree && typeof e.degree === "object" ? e.degree.degreeName || e.degree.degreeType : e.degree);
    let entry = schoolEntry(q, ed) || entryByPlace(q, ed);
    const lvl = (s) => { const m = /\bbac ?\+ ?(\d)\b/.exec(s) || /\b(?:niveau|level|isced|eqf|nfq|rqf)( level)? ?(\d)\b/.exec(s); if (!m) return 0; const n = Number(m[m.length - 1]); return /bac/.test(m[0]) ? (n >= 8 ? 3 : n >= 5 ? 2 : n >= 3 ? 1 : 0) : (n >= 8 ? 3 : n === 7 || (n === 9 && /nfq/.test(m[0])) ? 2 : n === 6 || (n === 8 && /nfq/.test(m[0])) ? 1 : 0); };
    const rank = (s) => (/\b(doctors?|phd|ph d|doctorate|doctoral|doctorat)\b/.test(s) ? 3 : /\b(masters?|msc|m sc|mba|ma|ms|m s|m a|meng|m eng|postgraduate|post graduate|master 2|m2)\b/.test(s) ? 2 : /\b(bachelors?|bsc|b sc|ba|bs|b s|b a|beng|b eng|undergraduate|licence)\b/.test(s) ? 1 : 0) || lvl(s);
    if (!entry) entry = ed.slice().sort((a, b) => rank(dn(b)) - rank(dn(a)))[0];
    const want = entry ? dn(entry) : norm(misc(profile).highestEducationLevel);
    return degreePick(want, opts, norm(misc(profile).highestEducationLevel));
  }
  // The option of a degree list that is the degree named ("Bachelor of Science
  // in Computer Science" -> "Bachelor's (B.A., B.S., B.B.A.)"), or null.
  function degreePick(want0, opts, level) {
    // "Advanced University or College Diploma; Graduate or Master's Degree"
    // (Stryker): the part that names the level is what is read.
    if ((opts || []).some((o) => /;/.test(String(o)))) {
      const LV = /\b(doctor\w*|ph\.? ?d|master\w*|bachelor\w*)\b/i;
      const part = (o) => { const p = String(o).split(";").map((x) => x.trim()).filter((x) => LV.test(x)); return p.length === 1 ? p[0] : String(o); };
      const parts = opts.map(part);
      if (parts.some((x, i) => x !== String(opts[i]))) { const hit = degreePick(want0, parts, level); const i = hit == null ? -1 : parts.indexOf(hit); return i < 0 ? null : opts[i]; }
    }
    const want = norm(want0);
    opts = (opts || []).filter((o) => o != null && String(o).trim() && !/^(select|select one|select an option|choose|please select|\-+)$/i.test(String(o).trim()));
    const lvl = (s) => { const m = /\bbac ?\+ ?(\d)\b/.exec(s) || /\b(?:niveau|level|isced|eqf|nfq|rqf)( level)? ?(\d)\b/.exec(s); if (!m) return 0; const n = Number(m[m.length - 1]); return /bac/.test(m[0]) ? (n >= 8 ? 3 : n >= 5 ? 2 : n >= 3 ? 1 : 0) : (n >= 8 ? 3 : n === 7 || (n === 9 && /nfq/.test(m[0])) ? 2 : n === 6 || (n === 8 && /nfq/.test(m[0])) ? 1 : 0); };
    const rank = (s) => (/\b(doctors?|phd|ph d|doctorate|doctoral|doctorat)\b/.test(s) ? 3 : /\b(masters?|msc|m sc|mba|ma|ms|m s|m a|meng|m eng|postgraduate|post graduate|master 2|m2)\b/.test(s) ? 2 : /\b(bachelors?|bsc|b sc|ba|bs|b s|b a|beng|b eng|undergraduate|licence)\b/.test(s) ? 1 : 0) || lvl(s);
    const r = rank(want) || rank(norm(level));
    if (!r) return null;
    const exact = opts.find((o) => norm(o) === want);
    if (exact) return exact;
    // Only a degree the profile holds: a list's "MBA", "Master of Arts" or
    // "Post Graduate Diploma" is another qualification than an MSc.
    const KINDS = [
      ["business", /\bmba\b|\bbba\b|business|administration|management|commerce|\bmcom\b|\bbcom\b/], ["law", /\bllm\b|\bllb\b|\blaws?\b|\bjuris|\bgiur\b/], ["arts", /\barts\b|^ma\b|^ba\b|\bm a\b|\bb a\b|\((ma|ba)\)/],
      ["engineering", /\bengineering\b|\bm ?eng\b|\bb ?eng\b|\bm ?tech\b|\bb ?tech\b|technology/], ["computer applications", /computer applications?|\bmca\b|\bbca\b/],
      ["craft", /\bcrafts?\b|\btrade\b|meister/], ["economics", /\becon\w*/], ["education", /\beducation\b|\bm ?ed\b|\bpgce\b/], ["fine arts", /\bfine art|\bmfa\b|\bbfa\b/], ["research", /\bm ?phil\b|\bmres\b|philosophy/],
      ["medicine", /medicine|surgery|\bmbbs\b|nursing|pharm|dental|veterin/], ["architecture", /architect/], ["social", /social work|\bmsw\b|public (health|policy)|\bmph\b|\bmpa\b|theolog|divinity|music|design/],
      ["science", /\bsciences?\b|\bm ?sc\b|\bb ?sc\b|^ms\b|^m s\b|^bs\b|^b s\b|\bms$|\bm s$|\bbs$|\bb s$/],
    ];
    const kinds0 = (x) => KINDS.filter(([, re]) => re.test(x)).map(([k]) => k);
    // "Masters (±18 years of education)": how long it takes is not its subject.
    const tidy = (o) => norm(String(o).replace(/[‘’]/g, "'").replace(/\([^()]*\b(years?|yrs|jahre|ans|años)\b[^()]*\)/gi, " "));
    // "Bachelor's (B.A., B.S., B.B.A.)": a bracketed list of examples names the
    // level, not one kind of degree; only the words outside it count.
    const EXAMPLES = /\([^()]*,[^()]*\)/g;
    const kinds = (x) => kinds0(x);
    const optKinds = (o) => { const s = String(o); return EXAMPLES.test(s) ? (EXAMPLES.lastIndex = 0, kinds0(tidy(s.replace(EXAMPLES, " ")))) : kinds0(tidy(s)); };
    // The profile's own title only ("MSc in Law and Management" is an MSc).
    const mine = kinds(want.replace(/\b(in|of) .*$/, (x) => (/^of (science|arts|engineering|laws?|business administration|philosophy|education|fine arts|research|technology|commerce)\b/.test(x) ? x.replace(/ in .*$/, "") : "")));
    const PARTIAL = /\b(student|studying|in progress|ongoing|current|currently|pursuing|incomplete|some|partial|not completed|less than|below|certificate|certification|diploma|candidate|to|post masters?|post maestr\w*|pos mestrado)\b/;
    const levels = (x) => [/\b(doctors?|phd|doctorate|doctoral)\b/, /\b(masters?|msc|post ?graduate)\b/, /\b(bachelors?|bsc|undergraduate)\b/].filter((re) => re.test(x)).length;
    // A named degree must be the user's own: "Master of Medical Science" was
    // taken for a Master of Science (22 Dec 2026, Johnson & Johnson), since
    // both end in "Science". Every word of an option is either a plain degree
    // word or a word of the user's own degree.
    const PLAIN = /^(a|an|the|of|in|and|or|s|degree|degrees|level|masters?|bachelors?|doctors?|doctorate|doctoral|postgraduate|post|graduate|undergraduate|university|equivalent|e|g|eg|taught|honou?rs?|hons|science|sciences|arts|engineering|laws?|philosophy|business|administration|msc|bsc|m|b|sc|ms|bs|ma|ba|meng|beng|eng|mba|bba|phd|ph|d|mphil|mres|isced|eqf|nfq|rqf|bac|niveau|\d+)$/;
    const ownWords = (o) => tidy(String(o).replace(/\([^()]*\)/g, " ")).split(" ").every((w) => !w || PLAIN.test(w) || (" " + want + " ").includes(" " + w + " "));
    const same = opts.filter((o) => rank(tidy(o)) === r && levels(tidy(o)) < 2 && !PARTIAL.test(tidy(o)));
    const only = same.filter((o) => { const k = optKinds(o); return k.length === 1 && mine.includes(k[0]) && ownWords(o); });
    const listed = same.filter((o) => { const k = optKinds(o); return k.length > 1 && mine.some((x) => k.includes(x)) && /\b(or|equivalent|e g|isced|level)\b|[,/]/i.test(o); });
    const general = same.filter((o) => !optKinds(o).length && (!/^(masters?|bachelors?|doctor)( s)? (of|in) /.test(tidy(o)) || ownWords(o)));
    const plain = (l) => l.find((o) => /^(master|bachelor|doctor(ate)?)s?( s)?( degree)?$/.test(tidy(o))) || l.find((o) => /\b(degree|master s|bachelor s)\b/.test(tidy(o))) || l[0];
    return only[0] || plain(general) || listed[0] || opts.find((o) => /^other( master s?)?( degree)?$/.test(tidy(o))) || null;
  }
  const ACK_Q = /\b(have you (read|reviewed|examined|understood|seen)|are you aware (that|this|we|the)|do you (understand|acknowledge|accept|agree)|background (check|screening|investigation)|reference (check|or background)|acknowledg(e|ment)|consent to|i have read)\b/;
  const OPTIN_Q = /\b(considered? (me )?for (other|any other|future|additional) (positions?|roles?|jobs?|opportunit\w*|openings?)|contact (you|me) about (other |future )?job opportunit\w*|(retain|keep|store|hold)\w* (your|my) (application|information|details|data|personal data|profile|cv|resume)\b.{0,120}\b(future|other|talent|years?|months)|future (roles|opportunit\w*|positions|vacancies|jobs)|talent (pool|community|network|database)|keep (you|your (details|profile|cv|resume|information|data)) (in mind|on file|for)|refer you to other|send (you )?(updates|messages|notifications)|via (text|sms)|by (text|sms)|text messages?|sms (updates|messages|notifications))\b/;
  const CONFLICT_Q = /\b(relatives?|family members?|close family|covered relationships?|spouse|domestic partner|household members?)\b.{0,200}\b(work|worked|working|employ\w*|audit|partner|official|government)\b|\breferred\b.{0,80}\b(government|state owned|public official|public sector)\b|\b(institutional review board|independent ethics committee|ethics committee)\b|\bconflicts? of interest\b/;
  const APPLIED_BEFORE_Q = /\b(previously|ever|before|already|in the past)\b.{0,30}\b(appl(y|ied)|interview\w*|been (in|through) (a|our|the) (recruitment|hiring|interview) process)\b|\b(recruitment|hiring|interview) process with (us|our)\b/;
  const CITY_COUNTRY = { london: "united kingdom", manchester: "united kingdom", edinburgh: "united kingdom", glasgow: "united kingdom", belfast: "united kingdom", birmingham: "united kingdom", leeds: "united kingdom", bristol: "united kingdom", cambridge: "united kingdom", oxford: "united kingdom", reading: "united kingdom", dublin: "ireland", cork: "ireland", galway: "ireland", limerick: "ireland", paris: "france", lyon: "france", toulouse: "france", neuilly: "france", berlin: "germany", munich: "germany", munchen: "germany", hamburg: "germany", frankfurt: "germany", cologne: "germany", manching: "germany", stuttgart: "germany", madrid: "spain", barcelona: "spain", amsterdam: "netherlands", rotterdam: "netherlands", eindhoven: "netherlands", brussels: "belgium", bruxelles: "belgium", tubize: "belgium", antwerp: "belgium", bucharest: "romania", warsaw: "poland", krakow: "poland", wroclaw: "poland", lisbon: "portugal", porto: "portugal", milan: "italy", rome: "italy", vienna: "austria", zurich: "switzerland", geneva: "switzerland", stockholm: "sweden", copenhagen: "denmark", oslo: "norway", helsinki: "finland", prague: "czechia", budapest: "hungary", athens: "greece", luxembourg: "luxembourg", "new york": "united states", "san francisco": "united states", seattle: "united states", austin: "united states", boston: "united states", chicago: "united states", "los angeles": "united states", toronto: "canada", vancouver: "canada", montreal: "canada" };
  // The job's country from a city name ("London - Tower Place West").
  function placeWithCountry(place) {
    const p = " " + norm(place) + " ";
    for (const [city, c] of Object.entries(CITY_COUNTRY)) if (p.includes(" " + city + " ")) return place + " " + c;
    return place;
  }
  function commonAnswer(q, question, t, profile, jobPlace, opts, real) {
    // Language level ("1 - Overall", "2a - Reading" in a Workday language
    // entry; "professionally proficient in Spanish?"; "niveau ... anglaise").
    const langs = profileLangs(profile);
    const bare = t.replace(/^\d+[a-z]? /, "");
    if (/^(overall|reading|speaking|writing|listening|comprehension|spoken|written|oral)( (level|proficiency|ability|skills?))?$/.test(bare)) {
      const sec = sectionText(q);
      const l = langs.find((x) => langIn(sec, x.name));
      return l ? levelPick(l.level, real) : null;
    }
    const askedLang = Object.keys(LANG_WORDS).find((n) => langIn(t, n));
    if (askedLang && /\b(proficien\w*|fluen\w*|speak|spoken|written|command|level|niveau|maitrise|knowledge|language skills?|business language)\b/.test(t)) {
      const l = langs.find((x) => langIn(" " + x.name + " ", askedLang) || x.name === askedLang);
      if (yesNoList(real)) {
        // A profile that lists no languages says nothing about English.
        if (!l) return askedLang === "english" || !langs.length ? null : NO2(real) || null;
        if (!l.level) return null; // the profile gives no level
        return ["native", "fluent", "professional"].includes(l.level) ? YES2(real) || null : NO2(real) || null;
      }
      return l ? levelPick(l.level, real) : null;
    }
    // "Employment history with us": lists such as "I have never worked for X".
    if (/\bemployment history\b|\b(worked|employed) (for|at|by|with)\b/.test(t) && !yesNoList(real)) {
      const never = real.filter((o) => /\b(never|not|no prior)\b.{0,30}\b(work|employ)/.test(norm(o)));
      const hist = workHistory(profile);
      if (never.length === 1 && hist.length) {
        const all = " " + t + " " + real.map(norm).join(" ") + " ";
        if (!hist.some((w) => w.name.length > 1 && (all.includes(" " + w.name + " ") || all.includes(" " + w.name.split(" ")[0] + " ")))) return never[0];
      }
      return null;
    }
    // Field of study: only a listed field the profile's own field names.
    if (/^((your |main )?(discipline|field of study|major|area of study|course of study|specialization|specialisation)|(degree|study) (programme|program|course|subject)|subject of (your )?(degree|study|studies))$/.test(t)) {
      const ed = ((profile && profile.resume_data && profile.resume_data.education) || []).filter(Boolean);
      for (const e of ed) {
        const d = e.degree && typeof e.degree === "object" ? e.degree : {};
        const inName = /\bin ([A-Za-z][\w &,'-]{3,60})$/.exec(String((typeof e.degree === "string" ? e.degree : d.degreeName) || "").trim());
        for (const f of [].concat(d.specialization || d.fieldOfStudy || e.specialization || e.fieldOfStudy || (inName ? inName[1] : []))) {
          const w = norm(typeof f === "object" && f ? f.label || f.value || f.name : f);
          const hit = w && (real.find((o) => norm(o) === w) || real.find((o) => norm(o).split(" ").length >= 2 && (" " + w + " ").includes(" " + norm(o) + " ")));
          if (hit) return hit;
        }
      }
      return real.find((o) => /^other\b/.test(norm(o))) || null;
    }
    // "Which university are you currently attending or did you last attend?" (Palantir): the latest
    // one, else the list's own "Other (School Not Listed)".
    const lastSchool = real.length > 8 && /^(which|what|please (select|choose|indicate)) .{0,40}\b(university|college|school|institution)\b.{0,60}\b(attend\w*|graduat\w*|stud(y|ied))\b/.test(t);
    if (lastSchool || /^(school|university|college|institution|school name)$/.test(t)) {
      const ed = ((profile && profile.resume_data && profile.resume_data.education) || []).filter(Boolean);
      const end = (e) => +(/\b(19|20)\d{2}\b/.exec(String(e.endDate || "")) || [0])[0];
      if (lastSchool) ed.sort((x, y) => end(y) - end(x)).splice(1);
      for (const e of ed) {
        const w = norm(e.institution && typeof e.institution === "object" ? e.institution.name : e.institution);
        const hit = w && real.find((o) => norm(o) === w);
        if (hit) return hit;
      }
      return (lastSchool && ed.length && real.find((o) => /^other\b.*\b(not listed|school|university|college)\b|\b(school|university|college|institution) (is )?not listed\b/.test(norm(o)))) || null;
    }
    // Degree of a school entry, or the highest degree.
    if (DEGREE_Q.test(t)) return degreeAnswer(q, profile, real);
    // Nationality picked from a list of countries.
    if (/^(primary |current |your )?(nationality|citizenship|country of (citizenship|nationality)|citizenship country)$/.test(t)) {
      const c = citizenships(profile)[0];
      if (!c) return null;
      return real.find((o) => canon(o) === c) || real.find((o) => norm(o).startsWith(c + " ")) || null;
    }
    // Still a student? Only when every school in the profile has ended.
    if (/\b(are you|currently)\b.{0,40}\b(enrolled|a student|full time student|studying|matriculated)\b|\bdistance (education|learning)\b|\bconvention de stage\b|\b(school|university|universite|ecole)\b.{0,60}\b(provide|fournira)\b/.test(t)) {
      const ed = ((profile && profile.resume_data && profile.resume_data.education) || []).filter(Boolean);
      const now = new Date().toISOString().slice(0, 7);
      if (ed.length && ed.every((e) => e.endDate && String(e.endDate).slice(0, 7) < now)) return NO2(real) || null;
      return null;
    }
    // EU / EEA national ("The VIE programme requires EEA nationals").
    if (/\b(national|citizen)s?\b.{0,60}\b(european economic area|eea|european union|eu)\b|\b(eea|eu|european union) (national|citizen)/.test(t)) {
      return rights(profile).citizenEU ? YES2(real) || null : NO2(real) || null;
    }
    // Where the user lives ("Are you currently based in the UK?").
    if (/\b(based|located|living|residing|resident|reside|live)\b.{0,6}\bin\b/.test(t) && /\b(are|do) you\b/.test(t)) {
      const where = placeAsked(question, "").country;
      const home = canon(personal(profile).country || "");
      if (where && home) return where === home ? YES2(real) || null : NO2(real) || null;
      const city = norm(personal(profile).city || ""), hub = norm(homeCity(personal(profile)));
      if ((city && t.includes(" " + city)) || (hub && t.includes(" " + hub))) return YES2(real) || null;
      return null;
    }
    // Applying from another country than the one the user lives in.
    if (/\b(different|another|other) country\b.{0,60}\b(current|reside|residence|live|living|based)\b/.test(t)) {
      const where = placeAsked("", placeWithCountry(jobPlace)).country;
      const home = canon(personal(profile).country || "");
      if (where && home) return where !== home ? YES2(real) || null : NO2(real) || null;
      return null;
    }
    // US identity / eligibility verification (Form I-9).
    if (/\bverification\b.{0,80}\b(identity|eligib\w*)\b/.test(t)) return rights(profile).countries.has("united states") ? YES2(real) || null : null;
    // "Legally allowed to work in the location of your choice?": the place is not known, so it is left.
    if (WORK_RIGHT.test(t) && /\b(of your choice|you (choose|chose|selected))\b/.test(t)) return null;
    // Right-to-work lists ("I am a British or Irish citizen", "Settled status").
    if (WORK_RIGHT.test(t) || /\beligib\w*\b.{0,30}\bwork\b/.test(t)) {
      if (!yesNoList(real)) {
        const mine = citizenships(profile);
        const names = (c) => [c].concat(Object.keys(DEMONYM).filter((d) => DEMONYM[d] === c));
        const hit = real.find((o) => /\b(citizen|national|passport)\b/.test(norm(o)) && !/\b(not|non|other)\b/.test(norm(o)) && mine.some((c) => names(c).some((n) => (" " + norm(o) + " ").includes(" " + n + " "))));
        if (hit) return hit;
      }
    }
    // Conflicts of interest, non-compete, government ties, ethics boards.
    // A legal declaration: only the user's own Standard answer (given above)
    // settles it. Not set = left for the user, never assumed "No".
    if (CONFLICT_Q.test(t) || NONCOMPETE_Q.test(t) || GOV_FAMILY_Q.test(t) || (GOV_SELF_Q.test(t) && /\b(you|your)\b/.test(t))) return null;
    // Worked for / employee of the hiring company, when the question's wording
    // hid the company name: Yes only if a company of the history is named.
    if (toolAsked(t)) { /* a tool or kind of work, not an employer */ }
    else if (PREV_EMP.test(t) || CUR_EMP.test(t) || /\b(employee|staff member|working student|intern)\b.{0,40}\b(of|at|in|for)\b/.test(t) || /\b(are you|currently)\b.{0,30}\b(employee|staff member)\b/.test(t)) {
      const hist = workHistory(profile);
      const vague = /\b(agency|agencies|like (ours|us)|similar)\b/.test(t);
      if (hist.length && !(vague && !hist.some((w) => w.name.length > 2 && (" " + t + " ").includes(" " + w.name + " ")))) {
        const named = hist.some((w) => w.name.length > 2 && (" " + t + " ").includes(" " + w.name + " "));
        return named ? YES2(real) || null : NO2(real) || null;
      }
    }
    // Applied to / interviewed with the company before: LazyApply has no
    // record of it, the usual answer is No.
    if (APPLIED_BEFORE_Q.test(t)) return own2("appliedBefore", real);
    // Accommodations / adjustments for the interview.
    if (/\b(accommodations?|adjustments?)\b/.test(t) && /\b(need|require|like|request|want)\b/.test(t)) return own2("accommodation", real);
    // Willing to travel; working from the company's office some days.
    if (/\b(willing(ness)? to travel|able to travel|travel to (customer|client)s?|travel (is|will be) required)\b/.test(t)) return own2("travel", real);
    if (/\b(work(ing)?|be) (in|at|from) (our|the) [a-z ]{0,30}office\b|\boffice\b.{0,40}\b(\d|one|two|three|four)\b.{0,8}\b(times?|days?)\b|\banchor days?\b|\b(100|fully) (in office|on ?site|office based)\b/.test(t)) return own2("onsite", real);
    // Opt-ins about the user's own application and future roles.
    if (OPTIN_Q.test(t)) return own2("futureRoles", real) || (STD.futureRoles === "yes" && real.length === 2 && real.find((o) => /^i (agree|consent|accept)\b/.test(norm(o)))) || null;
    // (Available on the dates the posting gives: not in the profile, left.)
    if (/\b(disponible|available)\b.{0,40}\b(date|duree|duration|period|dates)\b.{0,40}\b(annonce|posting|advert|listed|indicated|stated)\b/.test(t)) return null;
    // Read / understood / consent to checks.
    if (ACK_Q.test(t) && !SENSITIVE.test(t) && !/\b(years?|experience|degree|certifi(ed|cations?)|licen[cs]e)\b/.test(t)) {
      const strong = real.find((o) => ACK_STRONG.test(norm(o)) && !NOT_ACK.test(norm(o)));
      return strong || YES2(real) || null;
    }
    return null;
  }

  // The visible label of a form field (label[for], aria-labelledby, the label of its field box), or "".
  function labelOf(el) {
    try {
      if (!el || !el.ownerDocument) return "";
      const doc = el.ownerDocument;
      const clean = (x) => String(x || "").replace(/\s+/g, " ").replace(/\s*\*\s*$/, "").trim();
      if (el.id) { const l = doc.querySelector('label[for="' + (self.CSS && CSS.escape ? CSS.escape(el.id) : el.id) + '"]'); if (l && clean(l.textContent)) return clean(l.textContent); }
      const by = el.getAttribute && el.getAttribute("aria-labelledby");
      if (by) { const t = by.split(/\s+/).map((i) => doc.getElementById(i)).filter(Boolean).map((n) => n.textContent).join(" "); if (clean(t)) return clean(t); }
      const box = el.closest && el.closest('[class*="field-entry" i], [class*="fieldEntry" i], [class*="form-field" i], [class*="question" i], fieldset');
      const l = box && box.querySelector('label, legend, [class*="label" i]');
      return l ? clean(l.textContent) : "";
    } catch (e) { return ""; }
  }

  function jobPlaceOnPage() {
    try {
      const el = document.querySelector('[data-ui="overview-location"], [data-ui="job-location"], [data-automation-id="locations"], .job__location, .location, [class*="job-location"], [data-qa="job-location"], .posting-categories .location, [class*="_location"], .job-details-jobs-unified-top-card__primary-description-container, .job-details-jobs-unified-top-card__tertiary-description-container, .jobs-unified-top-card__bullet');
      let place = el ? el.textContent : "";
      if (!place) { const m = /\/job\/([^/]+)\//.exec(location.pathname); if (m) place = decodeURIComponent(m[1]).replace(/-+/g, " "); }
      return placeWithCountry(place.trim() || adPlace() || adPlaceKept());
    } catch (e) {
      return "";
    }
  }
  // Where the ad's own job data says the job is: JSON-LD, or the marks
  // SmartRecruiters puts in the page itself (Experian, 25 Dec 2026). One job
  // only (a results list marks up every job), in one country only.
  const landOf = (c) => {
    c = String((c && typeof c === "object" ? c.name : c) || "").trim();
    if (/^[a-z]{2}$/i.test(c)) { try { return new Intl.DisplayNames(["en"], { type: "region" }).of(c.toUpperCase()) || c; } catch (e) {} }
    return c;
  };
  function adPlace() {
    const jobs = [];
    const add = (l) => jobs.push(l.map((a) => ({ land: landOf(a.addressCountry), text: [a.addressLocality, a.addressRegion, landOf(a.addressCountry)].filter((x) => typeof x === "string" && x.trim()).join(", ") })).filter((a) => a.text));
    document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
      let d; try { d = JSON.parse(s.textContent); } catch (e) { return; }
      [].concat((d && d["@graph"]) || d).forEach((x) => {
        if (x && /JobPosting/.test([].concat(x["@type"] || "").join(" "))) add([].concat(x.jobLocation || []).map((l) => (l && l.address) || {}));
      });
    });
    if (!jobs.length) document.querySelectorAll('[itemtype*="schema.org/JobPosting" i]').forEach((j) => {
      const val = (a, p) => { const e = a.querySelector('[itemprop="' + p + '"]'); return e ? String(e.getAttribute("content") || e.textContent || "").trim() : ""; };
      add([...j.querySelectorAll('[itemprop="jobLocation"] [itemprop="address"]')].map((a) => ({ addressLocality: val(a, "addressLocality"), addressRegion: val(a, "addressRegion"), addressCountry: val(a, "addressCountry") })));
    });
    if (jobs.length !== 1 || !jobs[0].length || new Set(jobs[0].map((a) => a.land.toLowerCase())).size > 1) return "";
    return jobs[0].map((a) => a.text).join("; ");
  }
  // The form is often a page of its own that names no place: the ad's place is
  // kept for that job's form only (same tab, same posting id or address).
  const AD_KEY = "lazyAdPlace", idsIn = (s) => (String(s).match(/\/publication\/[0-9a-f-]{36}/gi) || []).map((x) => x.toLowerCase());
  function keepAdPlace() {
    try {
      const place = adPlace();
      if (!place) return;
      const ids = [...new Set([...document.querySelectorAll('a[href*="/publication/"]')].flatMap((a) => idsIn(a.getAttribute("href"))))];
      sessionStorage.setItem(AD_KEY, JSON.stringify({ place, path: location.pathname.replace(/\/+$/, ""), ids, at: Date.now() }));
    } catch (e) {}
  }
  function adPlaceKept() {
    try {
      const k = JSON.parse(sessionStorage.getItem(AD_KEY) || "null");
      if (!k || Date.now() - k.at > 2 * 3600e3) return "";
      const same = k.path.length > 1 && (location.pathname + "/").startsWith(k.path + "/");
      return same || idsIn(location.pathname).some((i) => k.ids.includes(i)) ? k.place : "";
    } catch (e) { return ""; }
  }
  if (typeof document !== "undefined") { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", keepAdPlace); else keepAdPlace(); }

  /**
   * Fix the answers of a list of questions in place ({question, options, answer}).
   * Only questions with options are touched; free-text answers stay as they are.
   */
  // Social-network boxes (Facebook, Twitter/X, Instagram, LinkedIn, GitHub):
  // only that network's own link from the profile, else left empty. A website
  // or "No" typed there fails the form ("Invalid Facebook URL").
  const SOCIAL = [["facebook", /facebook\.com|fb\.com/i], ["twitter", /twitter\.com|(^|\/\/|\.)x\.com/i], ["instagram", /instagram\.com/i], ["linkedin", /linkedin\.com/i], ["github", /github\.com/i]];
  function socialAnswer(q, profile) {
    const el = q && q.element;
    const id = el ? [el.id, el.getAttribute && el.getAttribute("name"), el.getAttribute && el.getAttribute("data-automation-id")].filter(Boolean).join(" ") : "";
    const t = (id + " " + String((q && (q.question || q.label)) || "")).toLowerCase();
    const net = SOCIAL.find(([n]) => (n === "twitter" ? /twitter|\bx (account|profile|handle)/ : new RegExp(n)).test(t));
    if (!net) return null;
    const a = String((q && q.answer) || "").trim();
    if (net[1].test(a)) return null; // already that network's link
    const rd = (profile && profile.resume_data) || {};
    const all = Object.assign({}, rd.personalInformation || {}, rd.miscellaneous || {});
    let link = "";
    for (const v of Object.values(all)) for (const u of Array.isArray(v) ? v : [v]) if (!link && typeof u === "string" && /^https?:\/\//i.test(u.trim()) && net[1].test(u)) link = u.trim();
    return link;
  }
  // The company whose form this is: Workday's address starts with it.
  function pageCompany() {
    try { const h = /^([a-z0-9-]+)\.(?:wd\d+\.)?myworkday(?:jobs|site)\.com$/i.exec(location.hostname); return h ? h[1].replace(/-/g, " ") : ""; } catch (e) { return ""; }
  }
  const CLAIM_RIGHTS = /\b(authori[sz]ed|eligible|entitled|permitted|allowed|right|permission) (to|for) (\w+ ){0,3}work\b|\b(work (permit|visa|authori[sz]ation)|visa status|permanent residen\w*|security clearance|(visa|require|requiring|need|without|no)( \w+)? sponsorship)\b|\b(irish|eu|european|british|uk|us|dual|american) (citizen|national)(ship)?\b|\bi (am|m) an? (\w+ )?citizen\b/i;
  function dropClaims(question, text) {
    const asked = norm(question);
    if (WORK_RIGHT.test(asked) || SPONSOR.test(asked) || /\b(citizen|clearance|visa|permit|authori[sz]|eligib|immigration|residen)/.test(asked)) return text;
    const parts = String(text).match(/[^.!?\n]+[.!?]*(\s+|$)|\n+/g);
    if (!parts) return text;
    const keep = parts.filter((p) => !CLAIM_RIGHTS.test(p));
    return keep.length === parts.length ? text : keep.join("").trim();
  }
  // Read a second time (after Workday refused the page), both radios of a
  // question came back named by the question itself instead of "Yes" and "No".
  // The AI repeated that text, and the first one was ticked: "Yes", a former
  // employee, on two GE Vernova applications (29 Dec 2026). The options' own
  // names are read again from the page, and that answer is dropped.
  function ownLabel(el) {
    if (!el) return "";
    const t = (x) => String((x && x.textContent) || "").replace(/\s+/g, " ").trim();
    const l = (el.id && el.ownerDocument.querySelector('label[for="' + (window.CSS && CSS.escape ? CSS.escape(el.id) : el.id) + '"]')) || el.closest("label") || (el.nextElementSibling && /^(label|span)$/i.test(el.nextElementSibling.tagName) ? el.nextElementSibling : null);
    const v = String(el.value || "");
    return t(l) || String(el.getAttribute("aria-label") || "").trim() || (/^(true|yes)$/i.test(v) ? "Yes" : /^(false|no)$/i.test(v) ? "No" : "");
  }
  function relabel(q) {
    if (!q || !Array.isArray(q.options) || q.options.length < 2) return;
    const said = q.options.map((o) => norm(o && typeof o === "object" ? o.label || o.text || o.value : o));
    if (new Set(said).size === said.length && !said.includes(norm(q.question))) return;
    const els = q.type === "radio" ? q.radioOptions : q.type === "checkbox" ? q.checkboxOptions : null;
    if (!Array.isArray(els) && !(els && els.length)) return;
    const own = Array.from(els).map(ownLabel);
    const was = q.answer;
    q.answer = null; // it named no option of its own
    if (own.length === q.options.length && own.every(Boolean) && new Set(own.map(norm)).size === own.length) {
      q.options = own;
      if (self.__lazyDbg) self.__lazyDbg.log("ai", "warn", 'Options of "' + String(q.question || "").slice(0, 120) + '" read again from the page: ' + own.join(" / ").slice(0, 200), { was: String(was || "").slice(0, 200) });
    }
  }
  // Yours to say, never said for you: race and ethnicity are declined, or left
  // empty when the form gives no such choice, and the place you were born is not
  // guessed from where you live. The AI read "Black" and "Ireland" from the
  // profile and 8 applications of 30 Dec 2026 went out with them.
  const RACE_ASK = /\b(race|races|racial|ethnic|ethnicity|ethnicities|hispanic|latin[oax]|latine)\b/;
  const BIRTH_ASK = /\b(country|place|city|town|state|region|county|province) (of|in which you were|where you were) (your )?(birth|born)\b|\bbirth ?(country|place|city|town)\b|\bwhere were you born\b/;
  function keepPrivate(questions) {
    for (const q of questions || []) {
      if (!q || q.answer == null || q.answer === "") continue;
      const t = norm(q.question);
      const opts = (Array.isArray(q.options) ? q.options : []).map((o) => String(typeof o === "object" && o ? o.label || o.text || o.value : o)).filter((o) => o.trim());
      const said = norm([].concat(q.answer).join(" "));
      if (RACE_ASK.test(t) && t.length < 400 && !/\b(other than|apart from|adjustments?|accommodations?|acknowledge|equal (opportunity )?employer.{0,200}(agree|understand|confirm))\b/.test(t) && !(DECLINE.test(said) && !CLAIMS.test(said + " "))) {
        // "Are you Hispanic or Latino?" with only Yes and No is about race too.
        const no = declineOf(opts);
        q.answer = no ? (Array.isArray(q.answer) ? [no] : no) : opts.length || /^(checkbox|radio|select|combobox|button-select|multi)/.test(String(q.type || "")) ? null : "Prefer not to say";
        try { if (self.__lazyDbg) self.__lazyDbg.log("ai", "info", 'Answer for "' + String(q.question || "").slice(0, 120) + '": ' + (q.answer ? "declined" : "left empty (no choice that declines)")); } catch (e) {}
      } else if (BIRTH_ASK.test(t) && !(STD.birthCountry && BIRTH_COUNTRY_Q.test(t))) {
        q.answer = null;
        try { if (self.__lazyDbg) self.__lazyDbg.log("ai", "info", 'Answer for "' + String(q.question || "").slice(0, 120) + '": left empty (where you were born is not in your profile)'); } catch (e) {}
      }
    }
    return questions;
  }
  function fix(questions, profile) {
    // One question that cannot be read must not leave all the others unchecked
    // (Lever, 30 Dec 2026: "Decline to self-identify" was in the list, and the
    // AI's own answer went in).
    let out;
    const tell = (e, q) => { try { if (self.__lazyDbg) self.__lazyDbg.log("ai", "error", "Checking the answers failed" + (q ? ' at "' + String(q.question || "").slice(0, 120) + '"' : "") + ": " + ((e && e.message) || e), { stack: String((e && e.stack) || "").slice(0, 1500) }); } catch (x) {} };
    try { out = fixAll(questions, profile); }
    catch (e) {
      tell(e);
      for (const q of questions || []) { try { fixAll([q], profile); } catch (x) { tell(x, q); } }
      out = questions;
    }
    try { keepPrivate(questions); } catch (e) { tell(e); }
    return out;
  }
  function fixAll(questions, profile) {
    if (!Array.isArray(questions)) return questions;
    const place = jobPlaceOnPage();
    const money = moneyContext(questions.map((q) => ({ question: (q && (q.question || q.label)) || "", label: labelOf(q && q.element) })), place);
    const dbg = (q, before, why) => {
      try {
        if (self.__lazyDbg && before !== q.answer) self.__lazyDbg.log("ai", "info", 'Answer for "' + String(q.question || "").slice(0, 120) + '": ' + JSON.stringify(before == null ? null : String(before).slice(0, 80)) + " → " + JSON.stringify(q.answer == null ? null : String(q.answer).slice(0, 80)) + " (" + why + ")", { options: (q.options || []).slice(0, 15) });
        // Ticked from the profile by wdSections.js, never a missing answer.
        else if (/^i currently work here\??\*?$/i.test(String(q.question || "").trim())) {}
        else if (self.__lazyDbg && (q.answer == null || q.answer === "")) self.__lazyDbg.log("ai", "warn", 'No answer for "' + String(q.question || "").slice(0, 120) + '" (no option matched and the profile does not settle it)', { options: (q.options || []).slice(0, 15) });
      } catch (e) {}
    };
    for (const q of questions) { try { relabel(q); } catch (e) {} }
    for (const q of questions) {
      // Another extension's panel on the page (e.g. "ATS TAILOR": "Queue (9)"
      // with one "Select all" box) is not a question of the application.
      try {
        const el = q && q.element;
        const foreign = el && el.closest && el.closest('[id^="ua-"], [class*="ats-tailor" i], [id*="ats-tailor" i]');
        const oneSelectAll = q && Array.isArray(q.options) && q.options.length === 1 && /^select all$/i.test(String(q.options[0] && (q.options[0].label || q.options[0].text || q.options[0])).trim());
        if (foreign || (oneSelectAll && /^queue \(\d+\)$/i.test(String(q.question || "").trim()))) continue;
      } catch (e) {}
      // Workday "My Experience": the boxes of each job / school entry
      // (workExperience-15--jobTitle, --companyName, --roleDescription, the
      // From / To month and year) are filled from the matching job in the
      // profile by the entry filler (wdSections.js). The AI saw them as loose
      // questions ("Job Title*") with no hint of which job, answered the
      // current job for every entry and typed it over the right values
      // (9 Dec run: Solim, Accenture and Citi became "Meta" with start
      // 01/2023, and Workday refused the page: "Must end after start date").
      // The value already in the box stays; an empty one is left to the filler.
      try {
        const el = q && q.element;
        const id = String((el && el.id) || "");
        if (/^(workExperience|education)-\d+--/i.test(id) && q.type !== "resumeFileInput") {
          const has = String((el && el.value) || "").trim();
          if (q.answer !== has && (has || q.answer)) {
            try { if (self.__lazyDbg) self.__lazyDbg.log("ai", "info", 'Answer for "' + String(q.question || "").slice(0, 80) + '" in a work / education entry: ' + (has ? "kept the value from your profile" : "left to the entry filler") + " (the AI's " + JSON.stringify(String(q.answer || "").slice(0, 40)) + " was for another entry)"); } catch (e) {}
          }
          q.answer = has || null;
          continue;
        }
        // The same for its languages and links: a later look at the page gave
        // every language "English" and every link the LinkedIn address, and
        // Workday refused the repeats (22 Dec 2026: Citi, Santander, Marsh).
        const many = /^(language|webAddress)-\d+--(language|url)$/i.exec(id);
        const S = many && self.__lazyWdSections, at = S && S.entryOf && S.entryOf(el);
        if (many && at && !q.__lazyFromProfile) {
          const list = /^lang/i.test(many[1]) ? S.languages(profile).map((x) => x.language) : S.links(profile);
          const mine = list[at.index];
          if (list.length) {
            if (mine && String(q.answer || "") !== mine) {
              try { if (self.__lazyDbg) self.__lazyDbg.log("ai", "info", "Answer for \"" + String(q.question || "").slice(0, 40) + "\" (entry " + (at.index + 1) + "): " + JSON.stringify(mine.slice(0, 60)) + " from your profile, so no two entries are the same"); } catch (e) {}
            }
            q.answer = mine || null;
            continue;
          }
        }
      } catch (e) {}
      const before = q && q.answer;
      // School dates of a Greenhouse form: the profile's, never the AI's.
      {
        const id = String((q && q.element && q.element.id) || ""), d = schoolDate(id, profile);
        if (d !== null) {
          const opts = (Array.isArray(q.options) ? q.options : []).map((o) => (typeof o === "object" && o ? o.label || o.text || o.value : o));
          q.answer = (d && (opts.find((o) => norm(o) === norm(d)) || d)) || null;
          try { if (self.__lazyDbg) self.__lazyDbg.log("ai", d ? "info" : "warn", 'Answer for "' + String(q.question || "").slice(0, 60) + '": ' + (d ? JSON.stringify(d) + " (this school in your profile)" : "left for you (your profile has no such date for this school)")); } catch (x) {}
          continue;
        }
      }
      let why = "AI answer kept";
      let tmpOpts = false;
      try {
        if (q && !Array.isArray(q.options) && Array.isArray(q.optionsText)) q.options = q.optionsText;
        // A plain drop-down menu keeps its choices in the menu itself. They never
        // got here, so the AI's pick went in as it was: "Black or African
        // American" on Lever beside "Decline to self-identify" (30 Dec 2026).
        if (q && q.type === "select" && (!Array.isArray(q.options) || !q.options.length) && Array.isArray(q.mainElement) && q.mainElement[2] && q.mainElement[2].options) {
          const l = Array.from(q.mainElement[2].options).map((o) => String(o.textContent || "").replace(/\s+/g, " ").trim()).filter(Boolean);
          if (l.length > 1) { q.options = l; tmpOpts = true; }
        }
        // Radio and checkbox groups keep their choices in mainElement[1] (the
        // list the AI is sent), not in options: read them there, so "how soon
        // can you start?" gets "Within 1 month" and not a sentence no choice matches.
        if (q && (q.type === "radio" || q.type === "checkbox") && (!Array.isArray(q.options) || !q.options.length) && Array.isArray(q.mainElement) && Array.isArray(q.mainElement[1]) && q.mainElement[1].length > 1 && q.mainElement[1].every((o) => typeof o === "string")) { q.options = q.mainElement[1].slice(); tmpOpts = true; }
        if (q && (!Array.isArray(q.options) || !q.options.length) && q.type !== "resumeFileInput") {
          const soc = socialAnswer(q, profile);
          if (soc !== null) { const was = q.answer; q.answer = soc; try { if (self.__lazyDbg) self.__lazyDbg.log("ai", "info", 'Answer for "' + String(q.question || "").slice(0, 120) + '": ' + (soc ? "your own link for that network" : "left empty (no link for that network in your profile; " + JSON.stringify(String(was || "").slice(0, 40)) + " would be refused)")); } catch (e) {} continue; }
          if (q.type === "date" && isDobQuestion(q.question || q.label)) {
            const b = dobDate();
            if (b) {
              const a = String(q.answer || "").trim(), p2 = (n) => String(n).padStart(2, "0");
              const out = /^\d{4}-/.test(a) ? b.getFullYear() + "-" + p2(b.getMonth() + 1) + "-" + p2(b.getDate()) : p2(b.getMonth() + 1) + "/" + p2(b.getDate()) + "/" + b.getFullYear();
              q.answer = out;
              try { if (self.__lazyDbg) self.__lazyDbg.log("ai", "info", 'Answer for "' + String(q.question || "").slice(0, 120) + '": your date of birth from Standard answers'); } catch (e) {}
            }
            continue;
          }
          if (q.type === "date" && isStartQuestion(q.question || q.label)) {
            const w = startDate();
            const a = String(q.answer || "").trim();
            let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(a), when = null, out = "";
            const p2 = (n) => String(n).padStart(2, "0");
            if (m) { when = new Date(+m[3], +m[1] - 1, +m[2]); out = p2(w.getMonth() + 1) + "/" + p2(w.getDate()) + "/" + w.getFullYear(); }
            else if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(a))) { when = new Date(+m[1], +m[2] - 1, +m[3]); out = w.getFullYear() + "-" + p2(w.getMonth() + 1) + "-" + p2(w.getDate()); }
            else if (!a) out = p2(w.getMonth() + 1) + "/" + p2(w.getDate()) + "/" + w.getFullYear();
            if (out && (!when || isNaN(when) || when < new Date(w.getFullYear(), w.getMonth(), w.getDate()))) {
              q.answer = out;
              try { if (self.__lazyDbg) self.__lazyDbg.log("ai", "info", 'Answer for "' + String(q.question || "").slice(0, 120) + '": ' + JSON.stringify(a) + " → " + out + " (start date one month from today)"); } catch (e) {}
            }
            continue;
          }
          // Address boxes: each its own part of the profile's address.
          {
            const addr = q.type === "resumeFileInput" ? null : addressAnswer(q.question || q.label || labelOf(q.element), profile, q.element);
            if (addr !== null) {
              if (addr !== String(q.answer == null ? "" : q.answer)) {
                const was = q.answer;
                q.answer = addr;
                try { if (self.__lazyDbg) self.__lazyDbg.log("ai", "info", 'Answer for "' + String(q.question || "").slice(0, 120) + '": ' + (addr ? JSON.stringify(addr) + " (your address in your profile)" : "left empty (your profile has nothing for it; the AI's " + JSON.stringify(String(was || "").slice(0, 40)) + " repeated another box)")); } catch (e) {}
              }
              continue;
            }
          }
          // A box that asks for an email address gets one: the profile's, when
          // what is there is not an address (9 Dec, Citi "What was your work
          // email?": the AI typed "NA" 12 times and Workday refused the format).
          {
            const qt = norm(q.question || q.label || labelOf(q.element)).replace(/\s*\*$/, "");
            const isBox = q.type !== "resumeFileInput" && (EMAIL_BOX_Q.test(qt) || (q.element && q.element.type === "email" && !/\b(referr\w*|referee|reference|manager|recruiter|friend)\b/.test(qt)));
            const mine = String(personal(profile).email || "").trim();
            if (q.type !== "resumeFileInput" && OLD_WORK_Q.test(qt)) {
              const was = String(q.answer == null ? "" : q.answer).trim(), n = " " + norm(pageCompany() + " " + qt) + " ";
              const job = /\blocation$/.test(qt) && ((profile && profile.resume_data && profile.resume_data.workExperience) || []).find((w) => { const c = norm(w && (w.company && typeof w.company === "object" ? w.company.name : w.company)); return c && n.includes(" " + c + " "); });
              const loc = job ? String((job.location && typeof job.location === "object" ? job.location.name || job.location.city : job.location) || "").trim() : "";
              q.answer = loc || (/^(n ?\/? ?a|none|not applicable)$/i.test(was) && !/\be ?mail\b/.test(qt) ? was : "");
              try { if (self.__lazyDbg) self.__lazyDbg.log("ai", "info", 'Answer for "' + String(q.question || "").slice(0, 120) + '": ' + (loc ? "that job's place in your profile" : "left empty (it asks about a past job there, and your profile does not have it)")); } catch (e) {}
              continue;
            }
            if (isBox && mine && !EMAIL_RE.test(String(q.answer == null ? "" : q.answer).trim())) {
              const was = q.answer;
              q.answer = mine;
              try { if (self.__lazyDbg) self.__lazyDbg.log("ai", "info", 'Answer for "' + String(q.question || "").slice(0, 120) + '": your email in your profile (the AI\'s ' + JSON.stringify(String(was || "").slice(0, 30)) + " is not an email address)"); } catch (e) {}
              continue;
            }
          }
          // Free text: the user's own salary / notice / start date, the current employer.
          let own = textAnswer(q.question || q.label, profile, money);
          // Ashby and others put the help text where the question goes ("This
          // additional information helps us..."): the field's own label says
          // what it asks ("Please confirm your salary expectations").
          const lab = labelOf(q.element);
          if (lab && norm(lab) !== norm(q.question || q.label)) {
            const nl = norm(lab);
            if (!own && (SALARY_Q.test(nl) || UNIT_Q.test(nl) || CURRENCY_Q.test(nl))) { own = textAnswer(lab, profile, money); if (own) q.question = lab; }
          }
          // A start date goes in the way the box takes it: "30 January 2027" was
          // refused or emptied by date boxes (Workable, Recruitee, 30 Dec 2026).
          if (own && availQ(norm(q.question || q.label))) own = dateFor(q, own);
          const isNumber = q.type === "number" || (q.element && q.element.type === "number");
          if (own && isNumber && /\d/.test(own) && SALARY_Q.test(norm(q.question || q.label))) { const d = /\d[\d,. ]*/.exec(own)[0].replace(/[, ](?=\d{3}\b)/g, "").replace(/[^\d.]/g, "").replace(/\.$/, ""); if (d !== String(q.answer || "")) { q.answer = d; try { if (self.__lazyDbg) self.__lazyDbg.log("ai", "info", "Answer for \"" + String(q.question || "").slice(0, 120) + "\": your salary, digits only (number box)"); } catch (e) {} } }
          else if (own && own !== q.answer) { q.answer = own; try { if (self.__lazyDbg) self.__lazyDbg.log("ai", "info", 'Answer for "' + String(q.question || "").slice(0, 120) + '": your standard answer' + (CUR_EMPLOYER_Q.test(norm(q.question)) || CUR_TITLE_Q.test(norm(q.question)) ? " (current job in your profile)" : COND_EMP_Q.test(norm(q.question)) ? " (you do not work at this company)" : SALARY_Q.test(norm(q.question)) && ownMoney(profile) && own !== ownMoney(profile).text ? (/ USD$/.test(own) && money.why ? " (" + money.why + ")" : " (worked out from your " + ownMoney(profile).text + ": 220 working days of 8 hours, ECB rates of 7 Dec 2026" + (money.local && !currencyIn(q.question || "") ? "; " + money.local + " because the job is there" : "") + ")") : "")); } catch (e) {} }
          else if (typeof q.answer === "string" && q.answer.length < 60 && townOnly(q.answer, personal(profile)) && !addressForm()) { const me = personal(profile); q.answer = /,/.test(q.answer) ? homeCity(me) + ", " + me.country : homeCity(me); }
          else if (typeof q.answer === "string" && q.answer.length > 40) {
            const cut = dropClaims(q.question || q.label, q.answer);
            if (cut !== q.answer) { q.answer = cut; try { if (self.__lazyDbg) self.__lazyDbg.log("ai", "info", 'Answer for "' + String(q.question || "").slice(0, 120) + '": a sentence about work authorisation was not asked for and is left out'); } catch (e) {} }
          }
          continue;
        }
        if (!q || !Array.isArray(q.options) || !q.options.length) continue;
        const ours = answerFor(q, profile, place);
        const opts = q.options.map((o) => (typeof o === "object" && o ? o.label || o.text || o.value : o));
        const nq = norm(q.question);
        // Where you live is never the AI's guess.
        {
          const r = residence(nq, profile, opts.filter(Boolean).filter((o) => !/^(select|select one|select an option|choose|please select|\-+)$/i.test(String(o).trim())));
          if (r) { q.answer = r.hit; why = r.hit ? "where you live, from your profile" : "where you live: the list does not have it, left for you"; continue; }
        }
        // Nobody referred you unless you said so.
        if (HEARD_Q.test(nq) && !STD.heardAbout && /\b(referr\w*|referral|employee|friend|recruiter|agency|conference|career fair|university)\b/.test(norm(q.answer))) { q.answer = ours || null; why = "no one referred you"; continue; }
        // A status the profile does not give is not left to the AI's guess.
        if (!ours && STATUS_LIST(nq, opts.filter(Boolean))) { q.answer = null; why = "work status: your profile does not settle it, left for you"; continue; }
        // Only you can say whether a relative works there or an agreement binds
        // you; what your Standard answers or profile do say wins over the AI.
        if (ours && (agreementAsks(q.question) || AGE_RANGE_Q.test(nq) || RELATIVES_Q.test(nq) || GOV_FAMILY_Q.test(nq) || AGE65_Q.test(nq) || IMMIGRATION_Q.test(nq) || OFFICE_Q.test(nq) || REFERRED_Q.test(nq) || PRONOUN_Q.test(nq) || LIVES_YN.test(nq) || /\b(citizenship|citizen|residency) status\b/.test(nq) || WORK_RIGHT.test(nq) || SPONSOR.test(nq) || ADDL_CIT.test(nq) || REGION.test(nq) || HOME_COUNTRY_Q.test(nq) || PHONE_CODE_Q.test(nq) || PREFIX.test(nq) || PREV_EMP.test(nq) || (THERE_Q.test(nq) && !THERE_NOT.test(nq)) || CUR_EMP.test(nq) || NATIONAL.test(nq) || ENGLISH.test(nq) || EEO.test(nq) || (NONCOMPETE_Q.test(nq) && !WORK_RIGHT.test(nq)) || GOV_SELF_Q.test(nq) || DRIVING_Q.test(nq) || NOTICE_PERIOD_Q.test(nq) || availQ(nq) || SALARY_Q.test(nq) || rangeOkAnswer(q.question || "", opts, place) || embargoAnswer(nq, profile, opts))) {
          q.answer = ours; // the profile decides these, not the AI
          why = "from your profile";
          continue;
        }
        if (matches(opts, q.answer)) {
          q.answer = opts.find((o) => norm(o) === norm(q.answer)) || q.answer;
          why = "matched to the option's wording";
          continue;
        }
        if (ours) {
          q.answer = ours;
          why = "AI answer matched no option; rule from profile / job";
          continue;
        }
        // The AI's "Yes" / "No" / text, put into the option's exact wording.
        const a = String(q.answer == null ? "" : q.answer);
        const exact = a ? pick(opts, /^(yes|no)\b/i.test(a.trim()) ? a.trim().split(/\W/)[0] : a) : "";
        if (exact) { q.answer = exact; why = "matched to the option's wording"; }
      } catch (e) {
      } finally {
        if (q && Array.isArray(q.options) && q.options.length) dbg(q, before, why);
        if (tmpOpts) try { delete q.options; } catch (e) {}
      }
    }
    return questions;
  }

  /** One question asked on its own: returns the answer to use. */
  function fixOne(q, answer, profile) {
    const one = { question: q && q.question, options: q && q.options, answer };
    fix([one], profile);
    return one.answer;
  }

  // Questions where picking the first option when nothing matches could claim
  // something untrue (work rights, sponsorship, clearance, veteran, disability...).
  SENSITIVE = /\b(passport|work permit|right to work|authori[sz]|eligible to work|legally|visa|sponsor|citizen|clearance|veteran|disab|criminal|convict|felony|security vetting)/;
  const sensitive = (q) => SENSITIVE.test(norm(q && typeof q === "object" ? q.question : q));

  /** The open list that belongs to this box, by the page's own link between the two. */
  function ownList(el) {
    try {
      const id = el && el.getAttribute && (el.getAttribute("aria-controls") || el.getAttribute("aria-owns") || (el.id && document.getElementById("react-select-" + el.id + "-listbox") ? "react-select-" + el.id + "-listbox" : ""));
      const l = id && document.getElementById(id);
      return l && l.getClientRects().length ? l : null;
    } catch (e) { return null; }
  }
  /** Does this question ask for a place? A list that opened late was searched for the city, whatever
      it asked: "Dublin, Ireland" was typed in "Degree" (Real Chemistry, 29 Dec 2026). */
  const placeQ = (q) => { const t = norm(q); return !t || /\b(location|city|cities|town|where|based|address|resid\w*|liv(e|ing)|country|region|state|county|province|post ?(al )?code|zip|area|place|office|standort|ort|wohnort|ville|ciudad|miasto)\b/.test(t); };
  /** A list on screen that belongs to another box: the one before, not yet gone, or the phone's flags. */
  function otherList(node, el) {
    try {
      const l = node.id && /listbox/.test(node.id) ? node : node.querySelector && node.querySelector('[role="listbox"][id]');
      const id = (l && l.id) || "";
      if (/^iti-/.test(id)) return !/^iti-/.test((el && el.id) || "");
      const m = /^react-select-(.+)-listbox$/.exec(id);
      return !!(m && el && el.id && m[1] !== el.id.replace(/^react-select-(.+)-input$/, "$1"));
    } catch (e) { return false; }
  }
  /** Shuts the lists other questions left open: a list with no answer stayed open, and every question
      after it was read with that list's choices (Real Chemistry, 29 Dec 2026). */
  // Greenhouse's lists do not close on Escape, only when the box is left.
  function shutList(x) {
    try {
      x.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true }));
      if (x.getAttribute("aria-expanded") === "true") x.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    } catch (e) {}
  }
  function shutOthers(el) {
    let n = 0;
    try {
      for (const x of document.querySelectorAll('input[role="combobox"][aria-expanded="true"]')) {
        if (x === el || !x.closest('[class*="select__control"], [class*="select-shell"]')) continue;
        shutList(x);
        n++;
      }
    } catch (e) {}
    return n;
  }

  g.__lazyAnswers = { placeQ, ownList, otherList, shutOthers, shutList, plainQ, everyCitizenship, homeCity, addressForm, cityBox, residence, schoolDate, addressAnswer, addressKind, homeCountryAnswer, degreePick, localCurrency, moneyAnswer, payRanges, postedRange, jobPayOnPage, jobPlaceOnPage, usPay, rangeOkAnswer, US_SALARY, moneyContext, currencyIn, labelOf, dropClaims, fix, fixOne, answerFor, rights, pick, sensitive, textAnswer, STD, startDate, isStartQuestion, isDobQuestion, dobDate, socialAnswer, closest, regionOf, careerYears, yearsOption };
  if (typeof module !== "undefined" && module.exports) module.exports = g.__lazyAnswers;
})(typeof self !== "undefined" ? self : globalThis);
