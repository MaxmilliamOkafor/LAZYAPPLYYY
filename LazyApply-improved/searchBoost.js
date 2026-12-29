/*
 * Search Boost — extra job source for the LazyApply dashboard search.
 *
 * LazyApply's own "All Platforms" search runs a few pages of a web search
 * and usually returns only a handful of jobs. This module pulls live jobs
 * straight from the public job-board APIs of Greenhouse, Lever and Ashby
 * (the same sites LazyApply auto-applies on), filters them by the search's
 * title, skills, location, date and excluded companies, and hands them back
 * in the shape the dashboard already understands.
 *
 * Loaded into the background service worker with importScripts(), after
 * searchBoostBoards.js. Also runs under Node for testing.
 */
(function (root) {
  "use strict";

  const BASE_BOARDS =
    root.LAZYAPPLY_BOOST_BOARDS ||
    (typeof require === "function" ? require("./searchBoostBoards.js") : {});

  const CACHE_TTL_MS = 30 * 60 * 1000;
  const FETCH_TIMEOUT_MS = 12000;
  const TOTAL_BUDGET_MS = 34000;
  const CONCURRENCY = 40;
  // Sites with heavy board lists, loaded in their own small pool (see loadAll).
  const SLOW_KINDS = new Set(["lever"]);
  // 28 Dec 2026: 1,750 companies in 45 s at 40, none refused; at 12 Lever came in last, minutes after the rest.
  const SLOW_CONCURRENCY = 40;
  const DETAIL_LIMIT = 4000; // Greenhouse job pages fetched for skill matching
  const KW_TTL_MS = 7 * 24 * 3600 * 1000; // a job's description keywords do not change
  const MAX_RESULTS = 20000;
  const WORKDAY_PAGE = 20; // the most Workday returns per request
  const WORKDAY_PAGES = 25; // pages per company and keyword
  const WORKDAY_WAVE = 4; // pages fetched at once after the first
  const WORKDAY_CONCURRENCY = 48; // Workday companies searched at once (each has its own limits)
  const LEARNED_KEY = "searchBoostLearnedBoards";
  const LEARNED_MAX = 20000; // companies remembered per job site

  // ---------------------------------------------------------------- text --
  // A company as the skip list compares it: "MongoDB, Inc." = "mongodb" = "Mongo DB".
  const companyWords = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(inc|incorporated|ltd|limited|llc|llp|plc|gmbh|ag|sa|sas|srl|bv|nv|corp|corporation|co|company|holdings?|group|careers|jobs|hq|the)\b/g, " ")
    .replace(/\s+/g, " ").trim();
  const companyKey = (s) => companyWords(s).replace(/ /g, "");
  /** Is this job at a company on the skip list? Its name (whole words), or the board name in its link. */
  function excludedCompany(j, exclude) {
    const w = companyWords(j.company), k = w.replace(/ /g, "");
    if (k && exclude.has(k)) return true;
    const boards = [];
    try {
      const u = new URL(j.url);
      const host = u.hostname.replace(/^(www|jobs|careers|boards|job-boards|apply)\./, "");
      boards.push(companyKey(host.split(".")[0]));
      const first = u.pathname.split("/").filter(Boolean)[0] || "";
      if (/(greenhouse|lever|ashbyhq|workable|smartrecruiters|recruitee|teamtailor|bamboohr|myworkdayjobs|comeet|rippling)\./.test(u.hostname)) boards.push(companyKey(first));
    } catch (e) {}
    for (const b of boards) if (b && exclude.has(b)) return true;
    // "MongoDB Ireland" starts with the skipped "MongoDB" as whole words.
    for (const x of exclude) {
      if (x.length < 3) continue;
      const parts = w.split(" ");
      let acc = "";
      for (const p of parts) { acc += p; if (acc === x) return true; if (acc.length >= x.length) break; }
    }
    return false;
  }
  const norm = (s) =>
    String(s || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/ø/g, "o").replace(/ł/g, "l").replace(/æ/g, "ae").replace(/ß/g, "ss").replace(/œ/g, "oe").replace(/đ/g, "d")
      .replace(/c\+\+/g, " cplusplus ")
      .replace(/c#/g, " csharp ")
      .replace(/\.net\b/g, " dotnet ")
      .replace(/node\.js|nodejs/g, " node ")
      .replace(/react\.js|reactjs/g, " react ")
      .replace(/vue\.js|vuejs/g, " vue ")
      .replace(/next\.js|nextjs/g, " nextjs ")
      .replace(/front[\s-]?end/g, "frontend")
      .replace(/back[\s-]?end/g, "backend")
      .replace(/full[\s-]?stack/g, "fullstack")
      // One spelling for the same thing: "Pre-Sales" = "Presales", "Cyber
      // Security" = "Cybersecurity", "Co-ordinator" = "Coordinator"; and
      // standards kept whole, so "SOC 2" is not an "SoC" chip job and the
      // "2" is not read as a level.
      .replace(/\bpre[\s-]?sales\b/g, "presales")
      .replace(/\bcyber[\s-]?security\b/g, "cybersecurity")
      .replace(/\bco[\s-]ordinat/g, "coordinat")
      .replace(/\bsoc[\s-]?(?:2|ii)\b/g, " soc2 ")
      .replace(/\biso[\s/-]?(?:iec[\s-]?)?(\d{4,5})\b/g, " iso$1 ")
      .replace(/\bnis[\s-]?2\b/g, " nis2 ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&[a-z#0-9]+;/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();

  const words = (s) => norm(s).split(" ").filter(Boolean);
  // "Machine Learning Engineer" and "ML Engineer" are the same job: titles
  // (searched and found) read "machine learning" as "ML".
  // German job words: "Projektleiter:in", "Projektmanager/in", "Projektleiterin"
  // = "Projektleiter"; compounds are split after a known first part, so
  // "Datenschutz" also finds "Datenschutzbeauftragter" and
  // "Informationssicherheit" finds "Informationssicherheitsbeauftragte(r)".
  const DE_FIRST = "datenschutz|informationssicherheit|it-sicherheit|cybersicherheit|sicherheit|risiko|compliance|projekt|prozess|anforderungs|kunden|revisions|governance|management";
  const DE_LAST = /([a-zäöü]{4,}?)(regulatorik|revision|sicherheit|compliance)\b/gi;
  const DE_SPLIT = new RegExp("\\b(" + DE_FIRST + ")s?(?=[a-zäöü]{4,})", "gi");
  const titleText = (t) =>
    String(t || "")
      .replace(/\bmachine[\s-]+learning\b/gi, "ML")
      .replace(/([a-zäöüß]{3})(?:[:*_/]|\(|\s?\/\s?)in(?:nen)?\)?(?=[\s,;)(-]|$)/gi, "$1")
      .replace(/\b([a-zäöüß]{4,}(?:er|or|ent|ant))in(?:nen)?\b/gi, "$1")
      .replace(DE_SPLIT, "$1 ").replace(DE_SPLIT, "$1 ").replace(DE_SPLIT, "$1 ")
      .replace(DE_LAST, (m, a, b) => (/s$/i.test(a) && a.length > 5 ? a.slice(0, -1) : a) + " " + b);
  // Acronyms and their long forms are the same job: a job title gets the
  // other form added, so "GRC" finds "Governance, Risk & Compliance Analyst"
  // and "Third Party Risk" finds "TPRM Analyst". Job titles only.
  const ACRONYMS = [
    ["GRC", /\bgovernance,?\s*risk,?\s*(?:and|&|\+)?\s*compliance\b/i],
    ["TPRM", /\bthird[\s-]party\s+risk(?:\s+management)?\b/i],
    ["DPO", /\bdata\s+protection\s+officer\b/i],
    ["AML", /\banti[\s-]?money[\s-]?laundering\b/i],
    ["KYC", /\bknow\s+your\s+(?:customer|client)\b/i],
    ["SOX", /\bsarbanes[\s-]?oxley\b/i],
    ["PMO", /\bproject\s+management\s+office\b/i],
    ["ISMS", /\binformation\s+security\s+management\s+system/i],
    ["MLOps", /\bmachine\s+learning\s+operations\b/i],
    ["BCM", /\bbusiness\s+continuity\s+management\b/i],
  ];
  const LONG_FORM = { GRC: "Governance Risk Compliance", TPRM: "Third Party Risk Management", DPO: "Data Protection Officer", AML: "Anti Money Laundering", KYC: "Know Your Customer", SOX: "Sarbanes Oxley", PMO: "Project Management Office", ISMS: "Information Security Management System", MLOps: "MLOps", BCM: "Business Continuity Management" };
  function jobTitleText(t) {
    let x = titleText(t);
    const add = [];
    for (const [a, re] of ACRONYMS) {
      const hasShort = new RegExp("\\b" + a + "\\b", "i").test(x);
      if (re.test(x) && !hasShort) add.push(a);
      else if (hasShort && !re.test(x) && a !== "MLOps") add.push(LONG_FORM[a]);
    }
    return add.length ? x + add.map((a) => " (" + a + ")").join("") : x;
  }

  const SENIORITY = new Set(["senior","sr","junior","jr","lead","staff","principal","mid","level","entry","graduate","grad","intern","internship","associate","head","i","ii","iii","iv","1","2","3"]);
  const FILLER = new Set(["a","an","the","of","and","or","for","in","at","to","with","remote","hybrid","onsite","job","jobs","role"]);
  // Words naming the kind of role rather than the specialty; interchangeable,
  // so "Python Developer" also finds "Python Engineer".
  const ROLE = new Set(["developer","engineer","engineering","programmer","dev","swe","sde","coder"]);
  const TECHNICAL_TITLE = new Set(["developer","engineer","engineering","programmer","swe","sde","architect","scientist","software","backend","frontend","fullstack","platform","infrastructure","sre","devops","data","ml","ai","security","mobile","ios","android","sdet","qa","firmware","embedded","cloud"]);
  const SYNONYMS = {
    software: ["software","swe","sde","backend","frontend","fullstack"],
    ml: ["ml","ai"],
    ai: ["ai","ml","llm","genai"],
    devops: ["devops","devsecops","sre","reliability"],
    sre: ["sre","reliability","devops"],
    js: ["javascript","js","typescript","node","react"],
    javascript: ["javascript","js","typescript","node"],
    golang: ["go","golang"],
    go: ["go","golang"],
    k8s: ["kubernetes","k8s"],
    kubernetes: ["kubernetes","k8s"],
    qa: ["qa","test","testing","quality","sdet"],
    postgres: ["postgres","postgresql"],
    postgresql: ["postgres","postgresql"],
    // Business titles: the same job under another name. "Compliance Analyst"
    // also finds "Compliance Specialist", "Risk Manager" also "Risk Lead",
    // "IT Audit" also "IT Auditor".
    analyst: ["analyst","specialist","associate"],
    specialist: ["specialist","analyst"],
    officer: ["officer","analyst","specialist"],
    consultant: ["consultant","consultante","advisor","adviser","specialist"],
    manager: ["manager","lead","leader"],
    audit: ["audit","auditor","auditing","audits"],
    auditor: ["auditor","auditing"],
    program: ["program","programme"],
    solutions: ["solutions","solution"],
    solution: ["solution","solutions"],
    project: ["project","projects"],
    fonctionnel: ["fonctionnel","fonctionnelle"],
    sales: ["sales","presales"],
    programme: ["programme","program"],
    cyber: ["cyber","cybersecurity"],
    cybersecurity: ["cybersecurity","cyber"],
    risk: ["risk","risks"],
    // French and German plurals / spellings.
    projet: ["projet","projets"],
    risques: ["risques","risque"],
    risque: ["risque","risques"],
    analyste: ["analyste","analyst"],
    beauftragter: ["beauftragter","beauftragte"],
  };
  // Skills worth spotting inside job descriptions. A searched skill from this
  // list may match the description when the job title is technical.
  const SKILLS = new Set(("python java javascript typescript go golang rust ruby rails php scala kotlin swift objective cplusplus csharp dotnet elixir erlang haskell clojure perl lua dart r matlab julia " +
    "react angular vue svelte nextjs node django flask fastapi spring springboot laravel express nestjs graphql grpc rest " +
    "kubernetes k8s docker terraform ansible helm aws gcp azure lambda serverless linux unix bash " +
    "sql postgres postgresql mysql mongodb redis kafka rabbitmq elasticsearch cassandra dynamodb snowflake bigquery redshift spark hadoop airflow dbt databricks flink " +
    "pytorch tensorflow keras jax llm llms nlp cv rag langchain huggingface pandas numpy scikit " +
    "ios android flutter reactnative xamarin unity unreal " +
    "salesforce sap servicenow workday hubspot shopify wordpress figma").split(" "));

  function skillSet(text) {
    // Read straight off the text: norm()'s thirty rewrites on every description
    // of every posting took half of a whole search's time (28 Dec 2026).
    let t = String(text || "").toLowerCase();
    if (t.includes("+")) t = t.replace(/c\+\+/g, " cplusplus ");
    if (t.includes("#")) t = t.replace(/c#/g, " csharp ");
    if (t.includes(".net")) t = t.replace(/\.net\b/g, " dotnet ");
    if (t.includes("js")) t = t.replace(/node\.js|nodejs/g, " node ").replace(/react\.js|reactjs/g, " react ").replace(/vue\.js|vuejs/g, " vue ").replace(/next\.js|nextjs/g, " nextjs ");
    if (t.includes("<")) t = t.replace(/<[^>]+>/g, " ");
    if (t.includes("&")) t = t.replace(/&[a-z#0-9]+;/g, " ");
    const out = new Set();
    for (const w of t.split(/[^a-z0-9\u00c0-\u024f\u0300-\u036f]+/)) if (SKILLS.has(w)) out.add(w);
    return [...out];
  }
  // A skill in the text only ever counts for a technical title.
  const technicalText = (title, text) => ([...titleWords({ title })].some((w) => TECHNICAL_TITLE.has(w)) ? skillSet(text()) : []);

  // A level typed into the search ("Senior Data Analyst") must be in the
  // job title too; these are the spellings that count as the same level.
  const LEVELS = {
    senior: ["senior", "sr"], sr: ["senior", "sr"], junior: ["junior", "jr", "entry"], jr: ["junior", "jr", "entry"],
    lead: ["lead"], staff: ["staff"], principal: ["principal"], head: ["head"],
    intern: ["intern", "internship", "interns"], internship: ["intern", "internship", "interns"],
  };
  const PEOPLE_MANAGER = ["manager","managers","director","head","vp","president","chief"];
  function compileTitle(title) {
    const ws = words(titleText(title)).filter((w) => !FILLER.has(w));
    const core = ws.filter((w) => !SENIORITY.has(w) && !ROLE.has(w));
    const wantsRole = ws.some((w) => ROLE.has(w));
    const levels = [...new Set(ws.filter((w) => LEVELS[w]))].map((w) => LEVELS[w]);
    const managerial = ws.some((w) => PEOPLE_MANAGER.includes(w));
    return { raw: title, nraw: norm(titleText(title)), core, wantsRole, levels, managerial };
  }

  const hasAny = (set, list) => list.some((a) => set.has(a));
  // Selling jobs: left out unless their words were searched or the title
  // holds the searched phrase exactly ("SDR Enablement Manager").
  const SELLING_RE = /\b(account executive|sales (?:representative|rep|executive|development|associate|consultant|advisor)|business development (?:representative|executive))\b/;
  const SELLING_TEAM_RE = /\b(inside sales|sdr|bdr)\b/;
  // Driving, care and shop-floor jobs: always left out unless searched.
  const NOT_OFFICE_RE = /\b(cdl|(?:truck|delivery|van|bus|route|courier|class a|forklift) drivers?|forklift|warehouse associate|cashier|caregiver|nurse|rn|lpn|cna)\b/;

  // Extra points for jobs most likely to turn into a finished application
  // and a reply: forms that need no account, and recent postings.
  // Every supported job site counts the same: no site is ranked above another.
  const EASE = {};
  const MAX_PER_COMPANY = 4;
  function applyBonus(job, now) {
    let b = EASE[job.platform] || 0;
    if (job.posted) {
      const days = (now - job.posted) / 86400000;
      b += days <= 3 ? 4 : days <= 7 ? 3 : days <= 14 ? 2 : days <= 30 ? 1 : 0;
    }
    return b;
  }

  // 0 = no match. Title matches score higher than description matches.
  // A job's title words, worked out once (jobs are cached between searches).
  const titleWords = (job) =>
    job._tw && job._twFor === job.title ? job._tw : ((job._twFor = job.title), (job._nt = norm(jobTitleText(job.title))), (job._tw = new Set(job._nt.split(" ").filter(Boolean))));

  // Searched titles grouped by a word the job title must contain, so each job
  // is only checked against the few titles it could match (156 titles x 50,000
  // jobs one by one took minutes).
  function buildTitleIndex(titles) {
    const idx = new Map();
    const always = [];
    for (const m of titles) {
      const key = m.core.find((c) => !SKILLS.has(c));
      if (!key) {
        always.push(m);
        continue;
      }
      for (const a of SYNONYMS[key] || [key]) {
        if (!idx.has(a)) idx.set(a, []);
        idx.get(a).push(m);
      }
    }
    return { idx, always };
  }
  function candidateTitles(ix, job) {
    const out = new Set(ix.always);
    for (const w of titleWords(job)) {
      const l = ix.idx.get(w);
      if (l) for (const m of l) out.add(m);
    }
    return out;
  }

  function matchScore(job, m) {
    const tw = titleWords(job);
    if (!tw.size) return 0;
    const technical = [...tw].some((w) => TECHNICAL_TITLE.has(w));
    if (m.wantsRole && ![...tw].some((w) => ROLE.has(w) || w === "architect" || w === "scientist")) return 0;
    if (m.levels && m.levels.some((alts) => !hasAny(tw, alts))) return 0;
    // The searched words, side by side, exactly: "Sales & Solutions Engineer",
    // "VP, Data Engineer" (a bank's title for an engineer), "Machine Learning
    // Operations (MLOps) Engineer" are what was searched.
    const exact = !!(m.nraw && (" " + job._nt + " ").includes(" " + m.nraw + " "));
    // A sales, driving or shop-floor job is not an analyst / engineer job of
    // the searched field ("Account Executive – Compliance Specialist", "CDL
    // driver (Operations Specialist)"), unless those words were searched.
    const searchedAny = (x) => x && x[0].split(" ").some((w) => m.core.includes(w));
    const nm = NOT_OFFICE_RE.exec(job._nt);
    if (nm && !searchedAny(nm)) return 0;
    const sm = SELLING_RE.exec(job._nt) || (!exact && SELLING_TEAM_RE.exec(job._nt));
    if (sm && !searchedAny(sm)) return 0;
    // "Software Engineer" / "Python Developer" searched: people-manager roles
    // ("Senior Manager, Software Engineering") only when a manager was searched.
    if (m.wantsRole && !m.managerial && hasAny(tw, exact ? PEOPLE_MANAGER.filter((w) => w !== "vp" && w !== "president") : PEOPLE_MANAGER)) return 0;
    // "Data Engineer" searched: not "Data Center Engineer, Sales" (unless sales was searched).
    if (m.wantsRole && !exact && ["sales","account","marketing","recruiter"].some((w) => tw.has(w) && !m.core.includes(w))) return 0;
    const kw = new Set(job.kw || []);
    const skillOnly = (!m.wantsRole && m.core.length === 1) || (m.wantsRole && softwareTitle(tw));
    let score = 20;
    for (const c of m.core) {
      const alts = SYNONYMS[c] || [c];
      if (hasAny(tw, alts)) score += 6;
      else if (skillOnly && technical && SKILLS.has(c) && hasAny(kw, alts)) score += 1;
      else return 0;
    }
    if (!m.core.length && !m.wantsRole) return 0;
    // Several words searched ("Product Manager", "Data Analyst"): they must
    // read as that phrase, not be scattered ("Product Marketing Manager",
    // "Legal Engineering Manager, Product Specialist"). "Analyst, Data" and
    // "Manager of Product" also count.
    if (m.core.length >= 2 && !phraseIn(job.title, m.core)) return 0;
    // "Data Engineer" searched: "Lead Sales Engineer - Data Center" and
    // "Software Engineering Leader - Data Ingestion" are not Data Engineers.
    // The last searched word must be followed by a role word in the same part
    // of the title, at most two words later ("Data Platform Engineer"), or the
    // title reads "Engineer, Data".
    if (!exact && m.wantsRole && m.core.length && m.core.every((c) => hasAny(tw, SYNONYMS[c] || [c])) && !roleNear(job.title, m.core)) return 0;
    titleWords(job);
    if (job._nt.includes(m.nraw != null ? m.nraw : norm(titleText(m.raw)))) score += 10;
    score -= Math.min(5, Math.max(0, tw.size - 5));
    return score;
  }

  // A hands-on software role (not a manager), where a searched skill may be
  // named only in the description: "Backend Engineer" asking for Python.
  const SOFTWARE_WORDS = ["software","backend","frontend","fullstack","developer","programmer","swe","sde","web","mobile","ios","android"];
  const MANAGER_WORDS = ["manager","director","head","vp","president","chief","recruiter","sales","account","marketing"];
  // A job found only by its text must still be the kind of job searched: for
  // "Data Engineer", an engineer/developer title, never a sales, account,
  // marketing or manager role ("Lead Sales Engineer", "Data Scientist").
  // Its other title words must be generic ("Senior Software Engineer") or
  // the searched field: "Staff Salesforce Engineer" or "Data Privacy Security
  // Engineer" whose text names data engineering are not Data Engineers.
  const GENERIC_TITLE = new Set(["software","swe","sde","backend","back","end","platform","infrastructure","cloud","fullstack","full","stack","technical","technology","member","team","product","application","applications","systems","system","solutions","services","general","development","it","core","founding","founder","new","x","m","f","d","w","mwd","mfd","fmd","wmd","h","all","genders","hybrid","contract","permanent","fte","emea","europe","eu","global","international","based","office","onsite","site","on","time","full-time","years","year","experience"]);
  const FIELD_NEAR = {
    data: ["analytics","analytic","pipeline","pipelines","etl","elt","warehouse","warehousing","ingestion","streaming","big","bi","lake","lakehouse","integration","integrations","dataops","database","databases","modeling","modelling","quality","governance"],
    ml: ["ai","mlops","llm","llms","genai","applied","research","deep","models","model","nlp","vision","inference","training","generative"],
    devops: ["sre","reliability","site","build","release","automation","ci","cd","operations","ops"],
    sre: ["devops","reliability","site","operations","ops","production"],
  };
  FIELD_NEAR.ai = FIELD_NEAR.ml;
  FIELD_NEAR.analytics = FIELD_NEAR.data;
  // Skills that name a different field, not a language or tool of this one.
  const APP_SKILLS = new Set(["salesforce","sap","servicenow","workday","hubspot","shopify","wordpress","figma","ios","android","flutter","reactnative","xamarin","unity","unreal","react","angular","vue","svelte","nextjs","swift","objective"]);
  const BETWEEN_OK = new Set(["web","native","js","api","apis","ui","tools","tooling","engineering","frontend","front","mobile"]);
  let placeWordSet = null;
  const placeWord = (w) => {
    if (!placeWordSet) {
      placeWordSet = new Set();
      for (const k of Object.keys(COUNTRY_ALIASES)) for (const a of [k].concat(COUNTRY_ALIASES[k])) for (const x of a.split(" ")) if (x.length > 1) placeWordSet.add(x);
      for (const x of US_STATE_NAMES.concat(US_CITIES)) for (const y of x.split(" ")) placeWordSet.add(y);
    }
    return placeWordSet.has(w);
  };
  function fieldFits(tw, m) {
    const ok = new Set();
    for (const c of m.core) {
      for (const a of SYNONYMS[c] || [c]) ok.add(a);
      for (const a of FIELD_NEAR[c] || []) ok.add(a);
    }
    for (const w of tw) {
      if (ROLE.has(w) || SENIORITY.has(w) || FILLER.has(w) || GENERIC_TITLE.has(w) || /^\d+$/.test(w) || ok.has(w)) continue;
      if (SKILLS.has(w) && !APP_SKILLS.has(w) && !m.core.some((c) => APP_SKILLS.has(c))) continue;
      if (w === "architect" || w === "scientist") return false;
      if (placeWord(w)) continue;
      return false;
    }
    return true;
  }
  // Which searched keywords may be found in a job's text rather than its
  // title: a skill ("Python"), a role with its field ("Data Engineer"), or a
  // standard / regulation ("ISO 27001", "SOC 2", "DORA", "AML", "EU AI Act").
  // Ordinary words and job names ("Technology", "Onboarding", "Compliance
  // Analyst") are in almost every job's text, so only the title counts.
  const TEXT_TERM_NOT = new Set(["pmo", "dpo"]);
  function textWorthy(m) {
    const raw = String(m.raw || "").trim();
    if (m.core.length === 1 && SKILLS.has(m.core[0])) return true;
    if (m.wantsRole && m.core.length) return true;
    if (TEXT_TERM_NOT.has(norm(raw))) return false;
    return /\d/.test(raw) || /^[A-Z][A-Z&/-]{1,5}$/.test(raw) || /^eu ai act$|^regtech$/i.test(raw);
  }
  function textFits(job, titles) {
    const tw = titleWords(job);
    // A sales, driving or care job is not found by its text.
    if (NOT_OFFICE_RE.test(job._nt) || SELLING_RE.test(job._nt)) return false;
    return titles.some((m) =>
      m.wantsRole
        ? [...tw].some((w) => ROLE.has(w)) && !hasAny(tw, MANAGER_WORDS) && (m.managerial || !hasAny(tw, PEOPLE_MANAGER)) && fieldFits(tw, m)
        : m.core.length === 1 && SKILLS.has(m.core[0])
          ? true
          // A standard / regulation in the text: only for a job in a related field.
          : [...tw].some((w) => TECHNICAL_TITLE.has(w) || TERM_FIELD.has(w)));
  }
  const TERM_FIELD = new Set(["compliance","risk","risks","audit","auditor","governance","grc","privacy","legal","counsel","regulatory","regulation","assurance","controls","control","cybersecurity","cyber","it","technology","information","isms","quality","consultant","consulting","analyst","officer","program","programme","project","sustainability","esg","reporting","fraud","aml","kyc","financial","crime","sanctions","trust","safety","resilience","continuity","vendor","supplier","tprm","solutions","presales","implementation"]);
  function softwareTitle(tw) {
    return hasAny(tw, SOFTWARE_WORDS) && !hasAny(tw, MANAGER_WORDS);
  }

  function roleNear(title, core) {
    const last = SYNONYMS[core[core.length - 1]] || [core[core.length - 1]];
    const first = SYNONYMS[core[0]] || [core[0]];
    const parts = jobTitleText(title).split(/,|\s[-–|/]\s|\(|\)|\bfor\b|\bof\b|:/i).map((x) => words(x).filter((w) => !FILLER.has(w)));
    for (let a = 0; a < parts.length; a++) {
      const ws = parts[a];
      for (let i = 0; i < ws.length; i++) {
        if (!last.includes(ws[i])) continue;
        // Words in between belong to the same field ("Data Platform Engineer"),
        // not another one ("Data Privacy Security Engineer").
        const c = core[core.length - 1];
        const between = (w) => BETWEEN_OK.has(w) || SENIORITY.has(w) || GENERIC_TITLE.has(w) || last.includes(w) || (FIELD_NEAR[c] || []).includes(w) || (SKILLS.has(w) && !APP_SKILLS.has(w));
        for (let k = i + 1; k <= Math.min(ws.length - 1, i + 3); k++) {
          if (ROLE.has(ws[k])) return true;
          if (!between(ws[k])) break;
        }
      }
      // "Engineer, Data" / "Engineer - Data Platform": a part of role words, then the searched words.
      if (ws.length && ws.every((w) => ROLE.has(w) || SENIORITY.has(w)) && ws.some((w) => ROLE.has(w)) && parts[a + 1] && first.includes(parts[a + 1][0])) return true;
    }
    return false;
  }

  // Is the phrase (words in order, side by side) in the title? Synonyms count
  // for each word; the phrase may also be split around a comma / "of" / "-"
  // with its last part first ("Analyst, Data", "Manager of Product").
  function phraseIn(title, core) {
    const alts = core.map((c) => SYNONYMS[c] || [c]);
    const seq = (ws, from, k0, k1) => {
      for (let k = k0; k < k1; k++) if (!alts[k].includes(ws[from + k - k0])) return false;
      return true;
    };
    const has = (ws, k0, k1) => {
      for (let i = 0; i + (k1 - k0) <= ws.length; i++) if (seq(ws, i, k0, k1)) return true;
      return false;
    };
    // "Entry" is a level only in "Entry Level"; "Data Entry Analyst" is not a Data Analyst.
    // "Lead" / "Associate" at the end name the job ("Risk Lead"), not a level.
    const keep = (w, i, ws) =>
      !FILLER.has(w) && !(SENIORITY.has(w) && (w !== "entry" || ws[i + 1] === "level") && !((w === "lead" || w === "associate") && i === ws.length - 1 && i > 0));
    const kept = (x) => {
      const ws = words(x).filter((w) => !FILLER.has(w));
      return ws.filter((w, i) => keep(w, i, ws));
    };
    // French gender forms: "Consultant(e) Fonctionnel(le)", "Chargé·e".
    const clean = jobTitleText(title).replace(/\((?:e|le|ne|se|re|ère|euse|rice|trice|in|nnes?)\)|[·.](?:e|le|ne)\b/gi, "");
    const parts = clean.split(/,|\s[-–|/]\s|\(|\)|\bof\b|\bfor\b|:/i);
    const raw = parts
      .map((x) => ({ ws: kept(x), head: kept(x.split(/\s(?:&|and)\s/i)[0]) }))
      .filter((x) => x.ws.length);
    const segs = raw.map((x) => x.ws);
    const n = core.length;
    if (segs.some((ws) => has(ws, 0, n))) return true;
    // "Change & Release Manager" is a Change Manager; "Risk and Controls
    // Analyst" a Risk Analyst: each side of the "&" with the shared ending.
    for (const x of parts) {
      const sides = x.split(/\s(?:&|and|\+)\s/i);
      if (sides.length < 2) continue;
      const last = kept(sides[sides.length - 1]);
      if (last.length < 2) continue;
      for (const side of sides.slice(0, -1)) {
        const v = kept(side).concat(last.slice(1));
        if (has(v, 0, n)) return true;
      }
    }
    for (let k = 1; k < n; k++) {
      // "Manager, Product" / "Analyst - Data & AI": one part is exactly
      // words[k..n), and a later part is words[0..k) (alone, or joined by
      // "and"/"&" to another area). "Analyst - Data Management" is not a Data Analyst.
      for (let a = 0; a < segs.length; a++) {
        if (segs[a].length !== n - k || !seq(segs[a], 0, k, n)) continue;
        // Only the very next part: "Manager, Technical Recruiting (Product & Design)" is not a Product Manager.
        for (let b = a + 1; b < Math.min(a + 2, segs.length); b++) {
          if (segs[b].length < k || !seq(segs[b], 0, 0, k)) continue;
          if (segs[b].length === k || raw[b].head.length === k) return true;
        }
      }
    }
    return false;
  }

  // Could this job still match once its description is known?
  function couldMatchWithDetails(job, m) {
    if (m.core.length !== 1 || !SKILLS.has(m.core[0])) return false;
    if (m.wantsRole && !softwareTitle(titleWords(job))) return false;
    const tw = titleWords(job);
    if (![...tw].some((w) => TECHNICAL_TITLE.has(w))) return false;
    if (m.wantsRole && ![...tw].some((w) => ROLE.has(w) || w === "architect" || w === "scientist")) return false;
    return m.core.every((c) => hasAny(tw, SYNONYMS[c] || [c]) || SKILLS.has(c));
  }

  // ------------------------------------------------------------ location --
  const COUNTRY_ALIASES = {
    ireland: ["ireland","dublin","cork","galway","limerick","waterford","ie","irl","emea","europe","eu"],
    "republic of ireland": ["ireland","dublin","cork","galway","limerick","ie","emea","europe"],
    "united kingdom": ["united kingdom","uk","england","scotland","wales","northern ireland","great britain","britain","gb","london","manchester","edinburgh","glasgow","bristol","cambridge","oxford","belfast","birmingham","leeds","reading","cardiff","liverpool","newcastle","nottingham","sheffield","milton keynes","brighton","southampton","aberdeen","leicester","coventry","bath","guildford","slough","swindon","emea","europe"],
    uk: ["united kingdom","uk","england","scotland","wales","northern ireland","great britain","britain","gb","london","manchester","edinburgh","glasgow","bristol","cambridge","oxford","belfast","birmingham","leeds","reading","cardiff","liverpool","newcastle","nottingham","sheffield","milton keynes","brighton","southampton","aberdeen","leicester","coventry","bath","guildford","slough","swindon","emea","europe"],
    england: ["united kingdom","uk","england","scotland","wales","northern ireland","great britain","britain","gb","london","manchester","edinburgh","glasgow","bristol","cambridge","oxford","belfast","birmingham","leeds","reading","cardiff","liverpool","newcastle","nottingham","sheffield","milton keynes","brighton","southampton","aberdeen","leicester","coventry","bath","guildford","slough","swindon","emea","europe"],
    "great britain": ["united kingdom","uk","england","scotland","wales","northern ireland","great britain","britain","gb","london","manchester","edinburgh","glasgow","bristol","cambridge","oxford","belfast","birmingham","leeds","reading","cardiff","liverpool","newcastle","nottingham","sheffield","milton keynes","brighton","southampton","aberdeen","leicester","coventry","bath","guildford","slough","swindon","emea","europe"],
    "united states": ["united states","usa","us","america","united states of america","new york","san francisco","seattle","austin","boston","chicago","los angeles","denver","atlanta","washington","nyc","sf","bay area","north america","americas"],
    usa: ["united states","usa","us","new york","san francisco","seattle","austin","boston","chicago","los angeles","denver","nyc","sf","north america","americas"],
    us: ["united states","usa","us","new york","san francisco","seattle","austin","boston","chicago","los angeles","denver","nyc","sf","north america","americas"],
    canada: ["canada","toronto","vancouver","montreal","ottawa","calgary","edmonton","waterloo","kitchener","mississauga","winnipeg","halifax","quebec","ontario","british columbia","alberta","nova scotia","manitoba","saskatchewan","new brunswick","victoria bc","markham","burnaby","north america","americas"],
    germany: ["germany","deutschland","berlin","munich","munchen","hamburg","frankfurt","cologne","koln","stuttgart","dusseldorf","leipzig","nuremberg","nurnberg","dresden","hannover","bonn","karlsruhe","emea","europe","dach"],
    france: ["france","paris","lyon","emea","europe"],
    netherlands: ["netherlands","amsterdam","rotterdam","utrecht","emea","europe"],
    spain: ["spain","madrid","barcelona","emea","europe"],
    portugal: ["portugal","lisbon","porto","emea","europe"],
    poland: ["poland","warsaw","krakow","emea","europe"],
    sweden: ["sweden","stockholm","emea","europe","nordics"],
    india: ["india","bangalore","bengaluru","hyderabad","pune","mumbai","delhi","new delhi","gurgaon","gurugram","noida","chennai","kolkata","ahmedabad","kochi","jaipur","apac","asia"],
    australia: ["australia","sydney","melbourne","brisbane","perth","adelaide","canberra","new south wales","victoria australia","queensland","apac"],
    singapore: ["singapore","apac","asia"],
    ie: ["ireland","dublin","cork","galway","limerick","waterford","ie","irl","emea","europe","eu"],
    italy: ["italy","italia","rome","milan","milano","turin","emea","europe"],
    belgium: ["belgium","brussels","antwerp","ghent","emea","europe","benelux"],
    luxembourg: ["luxembourg","emea","europe","benelux"],
    austria: ["austria","vienna","wien","emea","europe","dach"],
    switzerland: ["switzerland","zurich","geneva","basel","lausanne","emea","europe","dach"],
    denmark: ["denmark","copenhagen","emea","europe","nordics"],
    norway: ["norway","oslo","emea","europe","nordics"],
    finland: ["finland","helsinki","emea","europe","nordics"],
    iceland: ["iceland","reykjavik","emea","europe","nordics"],
    "czech republic": ["czech republic","czechia","prague","brno","emea","europe"],
    czechia: ["czech republic","czechia","prague","brno","emea","europe"],
    slovakia: ["slovakia","bratislava","emea","europe"],
    hungary: ["hungary","budapest","emea","europe"],
    romania: ["romania","bucharest","cluj","emea","europe"],
    bulgaria: ["bulgaria","sofia","emea","europe"],
    croatia: ["croatia","zagreb","emea","europe"],
    slovenia: ["slovenia","ljubljana","emea","europe"],
    greece: ["greece","athens","emea","europe"],
    cyprus: ["cyprus","limassol","nicosia","emea","europe"],
    malta: ["malta","emea","europe"],
    estonia: ["estonia","tallinn","emea","europe","baltics"],
    latvia: ["latvia","riga","emea","europe","baltics"],
    lithuania: ["lithuania","vilnius","emea","europe","baltics"],
  };
  // More cities, and the local names job ads use ("Lisboa", "Wien", "Praha",
  // "Bruxelles"), so a country or "Europe" finds them too.
  const MORE_CITIES = {
    ireland: ["drogheda","dundalk","kilkenny","athlone","sligo","shannon","swords","dun laoghaire","sandyford","leopardstown","maynooth","naas","wexford","tralee","letterkenny"],
    "united kingdom": ["york","exeter","norwich","plymouth","derby","stoke","wolverhampton","sunderland","hull","dundee","inverness","stirling","warrington","chester","harrogate","basingstoke","bracknell","maidenhead","watford","st albans","stevenage","luton","peterborough","ipswich","chelmsford","canary wharf","city of london"],
    germany: ["essen","dortmund","duisburg","bochum","wuppertal","bielefeld","mannheim","heidelberg","darmstadt","wiesbaden","mainz","bremen","munster","freiburg","augsburg","regensburg","ingolstadt","walldorf","potsdam","kiel","lubeck","rostock","erlangen","wolfsburg","braunschweig","gottingen","aachen","ulm","jena","chemnitz","magdeburg","saarbrucken","osnabruck","paderborn","eschborn","unterschleissheim","garching"],
    france: ["toulouse","lille","nantes","bordeaux","marseille","nice","sophia antipolis","grenoble","rennes","strasbourg","montpellier","la defense","boulogne billancourt","issy les moulineaux","neuilly sur seine","levallois perret","courbevoie","puteaux","saint denis","massy","sophia","aix en provence","clermont ferrand","dijon","tours","angers","rouen","metz","nancy","caen","brest","le mans","reims","annecy"],
    netherlands: ["eindhoven","the hague","den haag","delft","groningen","leiden","haarlem","arnhem","nijmegen","tilburg","breda","maastricht","amstelveen","hoofddorp","schiphol","almere","zwolle","enschede","s hertogenbosch","den bosch","hilversum","amersfoort"],
    spain: ["valencia","sevilla","seville","bilbao","malaga","zaragoza","alicante","palma","las palmas","murcia","granada","san sebastian","donostia","vigo","a coruna","valladolid","pamplona","santander","gijon","oviedo","tarragona","girona","sant cugat"],
    portugal: ["lisboa","braga","coimbra","aveiro","faro","funchal","setubal","guimaraes","leiria","oeiras","matosinhos","sintra","cascais","vila nova de gaia","evora"],
    poland: ["warszawa","krakow","cracow","wroclaw","gdansk","gdynia","poznan","lodz","katowice","lublin","szczecin","bydgoszcz","bialystok","rzeszow","gliwice","torun","olsztyn","opole","kielce"],
    sweden: ["gothenburg","goteborg","malmo","uppsala","linkoping","lund","vasteras","orebro","helsingborg","norrkoping","jonkoping","umea","sundsvall","solna","kista"],
    italy: ["roma","torino","napoli","naples","firenze","florence","bologna","genova","genoa","venezia","venice","verona","padova","padua","trieste","bari","palermo","catania","bergamo","brescia","modena","parma","pisa","trento","bolzano","cagliari"],
    belgium: ["bruxelles","brussel","antwerpen","gent","leuven","liege","luik","mechelen","charleroi","namur","bruges","brugge","hasselt","kortrijk","louvain la neuve","zaventem","diegem","wavre","mons"],
    luxembourg: ["luxembourg city","esch sur alzette","kirchberg","strassen","bertrange"],
    austria: ["graz","linz","salzburg","innsbruck","klagenfurt","villach","wels","st polten","dornbirn","leoben"],
    switzerland: ["zug","bern","berne","lugano","lucerne","luzern","winterthur","st gallen","geneve","genf","schaffhausen","baar","neuchatel","fribourg","aarau","rotkreuz"],
    denmark: ["kobenhavn","aarhus","odense","aalborg","esbjerg","lyngby","kongens lyngby","ballerup","horsens","vejle","kolding","billund"],
    norway: ["norway","oslo","bergen","trondheim","stavanger","kristiansand","tromso","drammen","fornebu","lysaker","sandvika","emea","europe","nordics"],
    finland: ["finland","helsinki","espoo","tampere","vantaa","oulu","turku","jyvaskyla","lahti","kuopio","emea","europe","nordics"],
    iceland: ["iceland","reykjavik","emea","europe","nordics"],
    "czech republic": ["czech republic","czechia","prague","praha","brno","ostrava","plzen","olomouc","liberec","emea","europe"],
    slovakia: ["slovakia","bratislava","kosice","zilina","emea","europe"],
    hungary: ["hungary","budapest","debrecen","szeged","miskolc","pecs","gyor","emea","europe"],
    romania: ["romania","bucharest","bucuresti","cluj","cluj napoca","iasi","timisoara","brasov","constanta","sibiu","oradea","craiova","emea","europe"],
    bulgaria: ["bulgaria","sofia","plovdiv","varna","burgas","ruse","emea","europe"],
    croatia: ["croatia","zagreb","split","rijeka","osijek","zadar","emea","europe"],
    slovenia: ["slovenia","ljubljana","maribor","kranj","emea","europe"],
    greece: ["greece","athens","athina","thessaloniki","patras","heraklion","emea","europe"],
    cyprus: ["cyprus","nicosia","limassol","larnaca","paphos","emea","europe"],
    malta: ["malta","valletta","sliema","st julians","birkirkara","gzira","msida","emea","europe"],
    estonia: ["tartu","narva","parnu"],
    latvia: ["daugavpils","jelgava","liepaja"],
    lithuania: ["kaunas","klaipeda","siauliai","panevezys"],
  };
  for (const c of Object.keys(MORE_CITIES)) {
    const base = COUNTRY_ALIASES[c] || [];
    COUNTRY_ALIASES[c] = [...new Set(base.concat(MORE_CITIES[c]))];
  }
  for (const [alias, c] of [["czechia", "czech republic"], ["deutschland", "germany"], ["espana", "spain"], ["italia", "italy"], ["osterreich", "austria"], ["schweiz", "switzerland"], ["suisse", "switzerland"], ["nederland", "netherlands"], ["holland", "netherlands"], ["polska", "poland"], ["sverige", "sweden"], ["danmark", "denmark"], ["norge", "norway"], ["suomi", "finland"], ["belgique", "belgium"], ["belgie", "belgium"], ["eire", "ireland"]]) {
    if (!COUNTRY_ALIASES[alias] && COUNTRY_ALIASES[c]) COUNTRY_ALIASES[alias] = COUNTRY_ALIASES[c];
  }
  // Remote jobs that only name a European time zone ("Remote, CET +/- 2h").
  // Tested on the raw lower-case text (norm() drops the "+").
  const EURO_TZ_RE = /\b(cet|cest|eet|eest|bst)\b|\b(utc|gmt) ?(\+ ?[0-3]\b|\+0?[0-3]:00|$|[^-\d+])|european time ?zones?|europe(an)? hours|central europe(an)? time|eastern europe(an)? time|western europe(an)? time/;
  // Whole regions: every country in them, so "Europe" finds jobs in Dublin,
  // Berlin or Lisbon, not only jobs whose location literally says "Europe".
  const REGIONS = {
    europe: ["ireland","united kingdom","germany","france","netherlands","spain","portugal","poland","sweden","italy",
      "belgium","luxembourg","austria","switzerland","denmark","norway","finland","iceland","czech republic","slovakia",
      "hungary","romania","bulgaria","croatia","slovenia","greece","cyprus","malta","estonia","latvia","lithuania"],
  };
  REGIONS.eu = REGIONS.europe;
  REGIONS.emea = REGIONS.europe;
  REGIONS["european union"] = REGIONS.europe;
  REGIONS["north america"] = ["united states","canada"];
  // No location filter at all.
  const ANYWHERE = new Set(["worldwide","worlddwide","world wide","anywhere","global","globally","international","all","any","everywhere","remote worldwide","worldwide remote"]);
  const OPEN_REMOTE = ["anywhere","worldwide","global","international"];

  // Words naming a whole region rather than a place. A job whose location is
  // only a region ("EMEA", "Remote - Europe") counts for a country in it only
  // when the job is remote; an office somewhere in "EMEA" could be anywhere.
  const REGION_WORDS = new Set(["emea","europe","eu","european union","dach","nordics","baltics","benelux","apac","asia","americas","north america","latam"]);
  // Other names a searched city goes by in job listings.
  const NYC = ["new york","nyc","new york city","manhattan","brooklyn"];
  const CITY_ALIASES = {
    "new york": NYC, "new york city": NYC, nyc: NYC,
    "san francisco": ["san francisco","sf","san francisco bay area"], sf: ["san francisco","sf","san francisco bay area"],
    "washington dc": ["washington dc","washington d c","district of columbia"], dc: ["washington dc","washington d c","district of columbia"],
    bangalore: ["bangalore","bengaluru"], bengaluru: ["bangalore","bengaluru"],
    gurgaon: ["gurgaon","gurugram"], gurugram: ["gurgaon","gurugram"],
    munich: ["munich","munchen"], munchen: ["munich","munchen"],
    cologne: ["cologne","koln"], koln: ["cologne","koln"],
  };
  const US_STATE_NAMES = ["alabama","alaska","arizona","arkansas","california","colorado","connecticut","delaware","florida","hawaii","idaho","illinois","indiana","iowa","kansas","kentucky","louisiana","maine","maryland","massachusetts","michigan","minnesota","mississippi","missouri","montana","nebraska","nevada","new hampshire","new jersey","new mexico","new york","north carolina","north dakota","ohio","oklahoma","oregon","pennsylvania","rhode island","south carolina","south dakota","tennessee","texas","utah","vermont","virginia","washington","west virginia","wisconsin","wyoming","district of columbia"];
  const US_CITIES = ["nyc","san francisco","seattle","austin","boston","chicago","los angeles","denver","atlanta","miami","dallas","houston","phoenix","san diego","san jose","philadelphia","minneapolis","detroit","nashville","raleigh","salt lake city","pittsburgh","charlotte","palo alto","mountain view","menlo park","sunnyvale","cupertino","redwood city","santa clara","san mateo","oakland","brooklyn","bay area","silicon valley","st louis","kansas city","indianapolis","baltimore","tampa","orlando","sacramento","las vegas","cincinnati","cleveland","milwaukee","boulder","irvine","santa monica","jersey city","hoboken","mclean","reston","herndon","plano","scottsdale","tempe","ann arbor","omaha","new orleans","somerville","waltham","stamford","washington dc"];
  const US_CODES = "AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC";
  // "Austin, TX", "McLean VA", "US-OH-Columbus", "WA - Seattle", "New York, NY 10001"
  const US_CODE_RE = new RegExp(
    "(?:^|,\\s*|\\bUSA?[-\\s,]+|[a-z]\\s)(?:" + US_CODES + ")(?=\\s*(?:$|[,;|/)]|\\d{5}|-\\s|\\s-|\\s+(?:USA?|United States)\\b))|^(?:" + US_CODES + ")\\s+-\\s"
  );
  const US_CODE_ONLY_RE = new RegExp("^(?:" + US_CODES + ")$", "i");
  // US state name -> postal code, so "Texas" also finds "Dallas, TX" / "TX - Houston" / "US-TX-Austin".
  const STATE_CODE = {
    alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT", delaware: "DE",
    florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY",
    louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS", missouri: "MO",
    montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY",
    "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA", "rhode island": "RI",
    "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT", virginia: "VA",
    washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY", "district of columbia": "DC",
  };
  const stateRe = (code) =>
    new RegExp(
      "(?:^|,\\s*|\\bUSA?[-\\s,]+|[a-z]\\s)" + code + "(?=\\s*(?:$|[,;|/)]|\\d{5}|-|\\s-|\\s+(?:USA?|United States)\\b))|^" + code + "\\s+-\\s|^" + code + "\\s+[A-Z][a-z]"
    );
  const CANADA_RE = /\bcanada\b|,\s*(?:ON|BC|AB|QC|NS|MB|SK|NB|NL|PE)\b/i;
  const US_TERMS = new Set(["us", "usa", "united states", "united states of america", "america", "u s"]);
  // Is this job location in the United States?
  function inUSA(raw) {
    const r = String(raw || "");
    if (CANADA_RE.test(r) && !/\b(usa|united states)\b/i.test(r)) return false;
    if (US_CODE_RE.test(r)) return true;
    const t = " " + norm(r) + " ";
    if (/ (us|usa|united states|united states of america|u s a|u s) /.test(t)) return true;
    return (
      US_STATE_NAMES.some((n) => n !== "washington" && n !== "new york" && n !== "georgia" && t.includes(" " + n + " ")) ||
      US_CITIES.some((c) => t.includes(" " + c + " ")) ||
      / new york (new york|ny|usa?|united states)\b/.test(t) || /^ new york $/.test(t)
    );
  }

  const REMOTE_WORD_RE = /\b(remote|wfh|work from home|home ?office|teletravail|télétravail|remoto|fernarbeit)\b/i;
  const EURO_SET = new Set(REGIONS.europe.concat(["europe", "eu", "emea", "european union"]));
  function compileLocation(locations) {
    const list = (locations || []).map((l) => String(l || "").trim()).filter(Boolean);
    if (!list.length || list.some((l) => ANYWHERE.has(norm(l)))) return null;
    const terms = new Set();
    const regions = new Set();
    const states = new Set();
    // Countries a searched city stands for: a job placed only as "Ireland" counts for "Dublin".
    const countries = new Set();
    let wantsUS = false;
    const addPlace = (p) => {
      if (!p || p === "remote") return;
      if (US_TERMS.has(p) || inUSA(p)) wantsUS = true; // also a US city ("New York", "Austin")
      // A US state ("Texas", or "TX" with the US named): its code counts too.
      const code = STATE_CODE[p] || (US_CODE_ONLY_RE.test(p) ? p.toUpperCase() : "");
      if (code && p !== "new york") {
        states.add(code);
        wantsUS = true;
      }
      terms.add(p);
      (CITY_ALIASES[p] || []).forEach((a) => terms.add(a));
      for (const a of COUNTRY_ALIASES[p] || []) (REGION_WORDS.has(a) ? regions : terms).add(a);
      if (REGIONS[p]) {
        // A whole region searched ("Europe"): every country in it.
        for (const c of REGIONS[p]) {
          terms.add(c);
          for (const a of COUNTRY_ALIASES[c] || []) terms.add(a);
        }
      }
    };
    for (const l of list) {
      const parts = String(l)
        .split(/[,/|]| - /)
        .map((x) => norm(x).replace(/\b(remote|hybrid|on ?site|only)\b/g, " ").replace(/\s+/g, " ").trim())
        .filter(Boolean);
      if (!parts.length) continue;
      // "Toronto, Canada" / "Austin, TX, USA": the place is the first part; the
      // rest only says which country it is in (so "Dublin, Ireland" is not
      // Dublin, Ohio). A single part ("Canada", "Germany") is the place itself.
      const i = 0;
      addPlace(parts[i]);
      // "Dublin" alone: the city of one country (Ireland), so "Remote, Europe" counts as for "Dublin, Ireland".
      if (parts.length === 1 && !COUNTRY_ALIASES[parts[0]] && !REGIONS[parts[0]]) {
        const homes = Object.keys(COUNTRY_ALIASES).filter((c) => !US_TERMS.has(c) && c !== "united states" && COUNTRY_ALIASES[c].includes(parts[0]));
        const regs = new Set(homes.flatMap((c) => COUNTRY_ALIASES[c].filter((a) => REGION_WORDS.has(a))));
        const names = new Set(homes.map((c) => COUNTRY_ALIASES[c][0]));
        if (names.size === 1) {
          regs.forEach((r) => regions.add(r));
          names.forEach((n) => countries.add(n));
        }
      }
      for (const ctx of parts.slice(i + 1)) {
        if (US_TERMS.has(ctx) || US_CODE_ONLY_RE.test(ctx) || US_STATE_NAMES.includes(ctx)) wantsUS = true;
        // "Dublin, Ireland": remote jobs open to Ireland's region ("Remote, Europe") count too.
        for (const a of COUNTRY_ALIASES[ctx] || []) if (REGION_WORDS.has(a)) regions.add(a);
        if (COUNTRY_ALIASES[ctx] && !US_TERMS.has(ctx)) countries.add(COUNTRY_ALIASES[ctx][0]);
      }
      if (i > 0 && parts.slice(0, i).some((x) => US_CODE_ONLY_RE.test(x))) wantsUS = true;
    }
    const pureRemote = (l) => /^\s*(fully\s+|100%?\s+)?remote(\s+only)?\s*$/i.test(l);
    // "Remote" on its own: any remote job. "Remote, Europe" / "Ireland (Remote)":
    // remote jobs there (or open to anyone), not every remote job in the world.
    const remote = list.some(pureRemote);
    const remoteOnly = list.every(pureRemote);
    const placed = list.filter((l) => !pureRemote(l));
    const needRemote = !remote && placed.length > 0 && placed.every((l) => REMOTE_WORD_RE.test(l));
    const euro = [...terms].some((t) => EURO_SET.has(t));
    const stateList = [...states];
    return {
      terms: [...terms].filter((t) => t.length >= 2 && !(states.size && US_CODE_ONLY_RE.test(t))),
      regions: [...regions],
      remote,
      remoteOnly,
      needRemote,
      euro,
      wantsUS,
      states: stateList,
      stateRes: stateList.map(stateRe),
      countries: [...countries],
    };
  }

  const SHARED_CITY_NAMES = new Set([
    "dublin", "cork", "galway", "limerick", "waterford", "london", "paris", "berlin", "birmingham",
    "cambridge", "manchester", "richmond", "athens", "rome", "milan", "dover", "belfast", "edinburgh",
    "toronto", "waterloo", "hamilton", "victoria", "perth", "melbourne", "sydney", "kingston", "vancouver",
    "reading", "bath", "oxford", "newcastle", "aberdeen", "brighton", "leicester", "coventry", "bristol", "cardiff",
    "york", "derby", "chester", "hull", "plymouth", "exeter", "norwich", "warrington", "peterborough", "stoke", "valencia", "bergen", "florence", "naples", "venice", "nice", "verona", "modena", "palermo", "leiden", "delft", "utrecht", "hamburg", "frankfurt", "potsdam", "lucerne", "geneva", "zurich", "stockholm", "oslo", "bremen", "munster", "aachen", "windsor", "kingston", "durham", "lancaster", "salem", "sterling",
  ]);

  const REMOTE_RE = /\b(remote|remotely|anywhere|worldwide|work from home|work from anywhere|wfh|distributed|home based|homebased|telecommute|telework|teleworker|remoteteleworker|virtual|home office|homeoffice|mobile office|mobiles arbeiten|fernarbeit|telearbeit|teletravail|teletrabajo|remoto|da remoto|smart working|thuiswerk|thuiswerken|zdalna|zdalnie)\b/;

  const OTHER_PLACES = ["northern ireland", "new york", "new south wales", "new england", "new london", "new britain", "new mexico", "new brunswick", "new hampshire", "new jersey", "east london"];
  const FOREIGN = [["canada", CANADA_RE], ["canada", /\b(ontario|quebec|british columbia|alberta|nova scotia|manitoba|saskatchewan)\b/i], ["australia", /\b(australia|new south wales|nsw|queensland|tasmania)\b/i], ["new zealand", /\bnew zealand\b/i], ["south africa", /\bsouth africa\b/i], ["india", /\bindia\b/i], ["jamaica", /\bjamaica\b/i]];
  // Is this one place clearly in a country that was not searched?
  const elsewhere = (raw, loc) => (!loc.wantsUS && inUSA(raw)) || FOREIGN.some(([c, re]) => !loc.terms.includes(c) && re.test(raw));
  function locationMatches(jobLocations, isRemote, loc) {
    if (!loc) return true;
    const raws = jobLocations.map((x) => String(x || "")).filter((x) => x.trim());
    const asked = (p) => loc.terms.some((t) => (" " + t + " ").includes(" " + p + " "));
    // Every time it appears: "New York, New York" must not leave a "York".
    const mask = (t) => OTHER_PLACES.reduce((s, p) => (s.includes(" " + p + " ") && !asked(p) ? s.replace(new RegExp("(^| )" + p + "(?= |$)", "g"), "$1" + p.replace(/ /g, "")) : s), " " + t + " ").trim();
    const texts = raws.map(norm).filter(Boolean).map(mask);
    const remoteish = !!isRemote || texts.some((t) => REMOTE_RE.test(t));
    // "Remote" chosen as the location: any job the board marks as remote or
    // whose location says so, wherever its company is based.
    if (loc.remote && remoteish) return true;
    if (loc.remoteOnly) return false;
    if (loc.needRemote && !remoteish) return false;
    const jobInUS = raws.some(inUSA);
    // The United States searched: any US place counts ("Raleigh, NC", "Remote - US").
    if (loc.wantsUS && jobInUS && loc.terms.some((t) => US_TERMS.has(t))) return true;
    // A US state searched: its postal code in the job's place ("Dallas, TX").
    if (loc.stateRes && loc.stateRes.length && raws.some((r) => !CANADA_RE.test(r) && loc.stateRes.some((re) => re.test(r)))) return true;
    const padded = texts.map((t) => " " + t + " ");
    const hit = (term) => padded.some((t) => t.includes(" " + term + " "));
    // A job placed only by its country ("Ireland", "Ireland (Hybrid)") when a city of it was searched.
    if (loc.countries && loc.countries.length) {
      for (const part of raws.flatMap((r) => r.split(/[;|]|\s\/\s/))) {
        const t = norm(part).replace(/\b(remote|hybrid|on ?site|onsite|office|based|fully|only|republic of)\b/g, " ").replace(/\s+/g, " ").trim();
        const c = t && (COUNTRY_ALIASES[t] || [])[0];
        if (c && loc.countries.includes(c)) return true;
      }
    }
    // "Dublin, CA" / "US-OH-Dublin" is not Dublin, Ireland: when the job is
    // in the US and the US was not searched, a shared city name is not enough.
    // The same for Canada, Australia and others ("London, Ontario"). One text can
    // name several places ("London; Sydney, Australia"): each on its own.
    const narrow = loc.terms.filter((t) => !SHARED_CITY_NAMES.has(t));
    {
      // Each place on its own ("London; Austin, TX"): a US place ("Chelmsford
      // MA", "Dublin, CA") never counts for a European search.
      const parts = raws.flatMap((r) => r.split(/[;|]|\s\/\s/));
      const usParts = loc.wantsUS ? [] : parts.filter(inUSA).map((x) => " " + norm(x) + " ");
      for (const part of parts) {
        if (!loc.wantsUS && inUSA(part)) continue;
        const t = " " + mask(norm(part)) + " ";
        // "Dublin" beside "Dublin, CA": the same American city, written twice.
        if (SHARED_CITY_NAMES.has(t.trim()) && usParts.some((u) => u.includes(t))) continue;
        if ((elsewhere(part, loc) ? narrow : loc.terms).some((x) => t.includes(" " + x + " "))) return true;
      }
    }
    // Remote jobs open to the searched country's region, or to everyone
    // ("Anywhere in the U.S." / "Anywhere in Belgium" is not everyone).
    if (remoteish) {
      // "Bentonville Global Tech Home Office" is an office's name (Walmart), not "remote, global".
      const open = padded.map((t) => t.replace(/ (anywhere|remote) (in|within|across) (the )?[a-z ]+/g, " ")
        // "Ukraine Anywhere" / "Canada Anywhere": anywhere in that country only.
        .replace(/ ([a-z]{3,}) anywhere\b/g, (m, w) => (/^(remote|from|work|working|located|based|hire|hiring|live|living|fully|or|and|apply)$/.test(w) ? m : " " + w + " "))
        .replace(/ (global|international) (tech|technology|technologies|services|operations|headquarters|hq|campus|office|center|centre|park|business|solutions|shared|hub|delivery|capability)\b/g, " "));
      // "Remote / Anywhere, USA": anywhere in the US only, unless it says worldwide.
      const openWords = jobInUS && !loc.wantsUS ? OPEN_REMOTE.filter((o) => o !== "anywhere") : OPEN_REMOTE;
      if (loc.regions.some(hit) || openWords.some((o) => open.some((t) => t.includes(" " + o + " ")))) return true;
      // "Remote, CET +/- 2 hours" when a European place was searched.
      if (loc.euro && raws.some((r) => EURO_TZ_RE.test(r.toLowerCase()))) return true;
      // Remote + a place asked for: a job that says only "Remote" may be open there.
      if (loc.needRemote && texts.every((t) => !t.replace(new RegExp(REMOTE_RE.source, "g"), " ").replace(/\b(fully|only|first|friendly|position|role|job|based|100)\b/g, " ").trim())) return true;
    }
    return false;
  }

  // ------------------------------------------------- Additional Filters --
  // The dashboard's "Additional Filters" (Job Type, Work Type, Experience
  // Level), applied to every job the same way, whichever site it came from.
  // A job is dropped only when what it says clearly conflicts with the choice.
  const INTERN_RE = /\b(intern|interns|internship|internships|placement|co-?op|co op|apprentice|apprenticeship|working student|werkstudent|stagiaire|stage|praktikum|summer analyst)\b/;
  const CONTRACT_RE = /\b(contract|contractor|contracting|freelance|freelancer|temporary|temp|fixed[- ]term|ftc|interim|consultant \(contract\)|c2c|1099|maternity cover|locum)\b/;
  const PART_RE = /\b(part[- ]?time|parttime|half[- ]time)\b/;
  const FULL_RE = /\b(full[- ]?time|fulltime|permanent|regular)\b/;
  const HYBRID_RE = /\bhybrid\b/;
  const ONSITE_RE = /\b(on[- ]?site|onsite|in[- ]office|office based)\b/;
  const SENIOR_RE = /\b(senior|sr|lead|principal|staff|manager|mgr|director|head|vp|vice president|chief|architect|expert|distinguished|fellow|partner|avp|svp|evp|executive|president|cto|cfo|ceo|coo|cio|ciso|iii|iv|v|3|4|5)\b/;
  const NOT_ASSOCIATE_RE = /\b(principal|director|head|vp|vice president|chief|distinguished|fellow|partner|svp|evp|executive director|president|cto|cfo|ceo|coo|cio|ciso)\b/;
  const EXEC_RE = /\b(director|head|vp|vice president|chief|executive|president|partner|managing director|md|svp|evp|avp|cto|cfo|ceo|coo|cio|ciso|cxo|general manager)\b/;

  function compileFilters(f) {
    if (!f || typeof f !== "object") return null;
    const pick = (v) => String((v && typeof v === "object" ? v.selected || v.value : v) || "").toLowerCase().replace(/[^a-z]/g, "");
    const out = { jobType: pick(f.jobType), workType: pick(f.workType), experience: pick(f.experienceLevel) };
    if (!["fulltime", "parttime", "contract", "internship"].includes(out.jobType)) out.jobType = "";
    if (!["remote", "hybrid", "onsite"].includes(out.workType)) out.workType = "";
    if (!["entrylevel", "associate", "executive"].includes(out.experience)) out.experience = "";
    return out.jobType || out.workType || out.experience ? out : null;
  }

  // One job: { title, locations[], remote, type } -> keep?
  function filtersAllow(job, f) {
    if (!f) return true;
    const title = " " + norm(job.title) + " ";
    const type = norm(job.type);
    const place = norm((job.locations || []).join(" ") + " " + (job.pathPlace || ""));
    const all = title + " " + type + " " + place;
    if (f.jobType) {
      const intern = INTERN_RE.test(title) || /\bintern/.test(type);
      const contract = CONTRACT_RE.test(title) || /contract|temporary|temp|freelance|fixed/.test(type);
      const part = PART_RE.test(title) || /part/.test(type);
      if (f.jobType === "internship" && !intern) return false;
      if (f.jobType === "contract" && !contract) return false;
      if (f.jobType === "parttime" && !part) return false;
      if (f.jobType === "fulltime" && (intern || contract || (part && !FULL_RE.test(type)))) return false;
    }
    if (f.workType) {
      const remote = !!job.remote || REMOTE_RE.test(place) || /\b(remote|wfh|work from home)\b/.test(title);
      const hybrid = HYBRID_RE.test(all);
      if (f.workType === "remote" && (!remote || (hybrid && !/\b(fully remote|100 remote|remote first)\b/.test(all)))) return false;
      if (f.workType === "hybrid" && remote && !hybrid) return false;
      if (f.workType === "onsite" && remote && !ONSITE_RE.test(all)) return false;
    }
    if (f.experience) {
      if (f.experience === "entrylevel" && SENIOR_RE.test(title)) return false;
      if (f.experience === "associate" && NOT_ASSOCIATE_RE.test(title)) return false;
      if (f.experience === "executive" && !EXEC_RE.test(title)) return false;
    }
    return true;
  }

  // Work Type "Remote" with a place chosen (e.g. Ireland): remote jobs there,
  // plus remote jobs open everywhere or across a wider region ("Remote",
  // "Remote - EMEA", "Europe (Remote)").
  // A region that leaves the chosen place out ("Remote - APAC", "Americas
  // Remote", "Customer Success Manager (Remote, LatAm)" for Ireland) is not open there.
  const OPEN_REGION_RE = /^(remote|fully remote|anywhere|worldwide|global|international|emea|europe|eu|european union|apac|americas|north america|latam|uk ireland|uk and ireland|uk ie|ireland uk)?$/;
  const REGION_NAMES = [
    ["europe", /\b(emea|europe|eu|european union|dach|nordics|benelux|uk ireland|uk and ireland|uk ie|ireland uk)\b/],
    ["north", /\b(americas|north america|namer|usa|united states|canada)\b/],
    ["latam", /\b(americas|latam|latin america|south america|brazil|mexico|argentina|colombia)\b/],
    ["apac", /\b(apac|asia|asia pacific|anz|australia|india|japan|singapore|philippines)\b/],
  ];
  const regionsIn = (t) => REGION_NAMES.filter(([, re]) => re.test(t)).map(([n]) => n);
  function openTo(raw, loc) {
    const t = norm(raw);
    const named = regionsIn(t);
    if (/\b(US|U\.S\.?)(?![\w.])/.test(String(raw || "")) && !named.includes("north")) named.push("north");
    if (!named.length || !loc) return true;
    const mine = new Set(regionsIn(loc.terms.concat(loc.regions).join(" , ")));
    if (loc.euro) mine.add("europe");
    if (loc.wantsUS) mine.add("north");
    return !mine.size || named.some((n) => mine.has(n));
  }
  function remoteOpenTo(job, loc) {
    const texts = (job.locations || []).concat(job.pathPlace ? [job.pathPlace] : []).filter((x) => norm(x));
    if (!openTo(job.title, loc)) return false;
    if (!texts.length) return !!job.remote;
    // "Remote | United States": remote in the United States. A bare "Remote" beside
    // a place in another country is not open here ("Remote - EMEA" beside one is).
    const abroad = loc && texts.some((x) => elsewhere(x, loc));
    const bare = (x) => !regionsIn(norm(x)).length && !/\b(anywhere|worldwide|global|international)\b/.test(norm(x));
    return texts.some((x) => openTo(x, loc) && !(abroad && bare(x)) && OPEN_REGION_RE.test(norm(x).replace(/\b(remote|fully|only|based|home|work from|wfh|first|friendly)\b/g, " ").replace(/\s+/g, " ").trim()));
  }

  // ---------------------------------------------------------------- time --
  const DAY = 86400000;
  // Hour / minute windows with fewer than MIN_IN_WINDOW jobs widen step by
  // step, up to a week (the dashboard says how far).
  const HOUR = DAY / 24;
  const WIDEN_STEPS = [5, 10, 15, 20, 30, 45, 60, 180, 360, 720, 1440, 2880, 4320, 10080].map((m) => m * 60000);
  const STRICT_WINDOWS = true; // never show jobs older than the Date Posted choice
  const MIN_IN_WINDOW = 10; // widen an hour window only when it has fewer jobs than this
  // A minute window (under an hour) is what was asked for: it widens only when
  // it holds no job at all, and then in small steps (20, 30, 45 minutes...).
  const minInWindow = (asked, limit) => (asked < HOUR ? 1 : Math.min(MIN_IN_WINDOW, limit));
  function windowMs(timeFilter) {
    const t = String(timeFilter || "").toLowerCase();
    if (!t || t === "all" || t === "any") return null;
    const m = { "qdr:h": DAY / 24, "qdr:d": DAY, "qdr:w": 7 * DAY, "qdr:m": 30 * DAY, "qdr:y": 365 * DAY }[t];
    if (m) return m;
    const r = /^r(\d+)$/.exec(t); // LinkedIn style, seconds (r86400)
    if (r) return Number(r[1]) * 1000;
    const hm = /^qdr:([hn])(\d+)$/.exec(t); // qdr:h6 = 6 hours, qdr:n30 = 30 minutes
    if (hm) return Number(hm[2]) * (hm[1] === "h" ? DAY / 24 : 60000);
    return null;
  }

  // ------------------------------------------------------------- storage --
  // Board lists add up to tens of MB for a few thousand boards, far more
  // than chrome.storage.session holds (10 MB), so they live in IndexedDB.
  // A bounded in-memory copy (least recently used out first) serves repeat
  // searches while the worker is awake.
  const MEM_MAX_ITEMS = 90000; // cached jobs kept in memory at most
  const memCache = new Map();
  let memItems = 0;
  const itemCount = (v) => (Array.isArray(v) ? v.length : 1);
  function memPut(key, entry) {
    const old = memCache.get(key);
    if (old) {
      memItems -= itemCount(old.v);
      memCache.delete(key);
    }
    memCache.set(key, entry);
    memItems += itemCount(entry.v);
    while (memItems > MEM_MAX_ITEMS && memCache.size > 1) {
      const [k, e] = memCache.entries().next().value;
      memCache.delete(k);
      memItems -= itemCount(e.v);
    }
  }
  function memGet(key) {
    const m = memCache.get(key);
    if (!m) return null;
    memCache.delete(key); // most recently used goes to the end
    memCache.set(key, m);
    return m;
  }

  const hasChrome = typeof chrome !== "undefined" && chrome.storage;
  const sessionStore = () => hasChrome && (chrome.storage.session || chrome.storage.local);
  const hasIDB = typeof indexedDB !== "undefined";
  let dbPromise = null;
  function idb() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve) => {
        try {
          const r = indexedDB.open("lazyapply-search-boost", 1);
          r.onupgradeneeded = () => r.result.createObjectStore("cache");
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => resolve(null);
          r.onblocked = () => resolve(null);
        } catch (e) {
          resolve(null);
        }
      });
    }
    return dbPromise;
  }
  async function idbGet(key) {
    const d = await idb();
    if (!d) return undefined;
    return new Promise((resolve) => {
      try {
        const q = d.transaction("cache", "readonly").objectStore("cache").get(key);
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => resolve(undefined);
      } catch (e) {
        resolve(undefined);
      }
    });
  }
  async function idbSet(key, entry) {
    const d = await idb();
    if (!d) return false;
    return new Promise((resolve) => {
      try {
        const tx = d.transaction("cache", "readwrite");
        tx.objectStore("cache").put(entry, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = tx.onabort = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  }
  // Drops entries older than a day, and the board lists earlier versions
  // left in session storage (they filled its 10 MB).
  async function pruneCache() {
    const d = await idb();
    if (d) {
      await new Promise((resolve) => {
        try {
          const tx = d.transaction("cache", "readwrite");
          const now = Date.now();
          tx.objectStore("cache").openCursor().onsuccess = (e) => {
            const c = e.target.result;
            if (!c) return;
            const k = String(c.key);
            // AIHawk database files: only the build now published is worth keeping.
            const keep = k === "boostdir" ? 400 * DAY : /^boost(kw|tx):/.test(k) ? KW_TTL_MS : k.startsWith("boostdb:") ? (dbManifest && !k.startsWith("boostdb:" + dbManifest.build + ":") ? 0 : 12 * 3600 * 1000) : STALE_MAX_MS;
            if (!c.value || !(c.value.at > now - keep)) c.delete();
            c.continue();
          };
          tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
        } catch (e) {
          resolve();
        }
      });
    }
    if (hasIDB && hasChrome && chrome.storage.session) {
      try {
        const all = await chrome.storage.session.get(null);
        const old = Object.keys(all || {}).filter((k) => /^boost(kw)?:/.test(k));
        if (old.length) await chrome.storage.session.remove(old);
      } catch (e) {}
    }
  }

  async function cacheGet(key, ttl = CACHE_TTL_MS) {
    const m = memGet(key);
    if (m && Date.now() - m.at < ttl) return m.v;
    let v;
    if (hasIDB) v = await idbGet(key);
    else {
      const s = sessionStore();
      if (!s) return null;
      try {
        v = (await s.get(key))[key];
      } catch (e) {}
    }
    if (v && Date.now() - v.at < ttl) {
      memPut(key, v);
      return v.v;
    }
    return null;
  }

  async function cacheSet(key, v) {
    const entry = { at: Date.now(), v };
    memPut(key, entry);
    if (hasIDB) {
      await idbSet(key, entry);
      return;
    }
    const s = sessionStore();
    if (s) {
      try {
        await s.set({ [key]: entry });
      } catch (e) {
        // Session storage is small; the in-memory copy still works.
      }
    }
  }

  // A job site that answers 429 (too many requests) is left alone for 10
  // minutes; searches carry on with the cache and the other sites.
  const BACKOFF_MS = 10 * 60 * 1000;
  const pausedUntil = {};
  const siteOf = (url) => {
    const m = /^https:\/\/([^/]+)/.exec(url);
    const h = m ? m[1] : "";
    // Workday: each company has its own limits, so a 429 pauses only that company.
    if (/\.myworkdayjobs\.com$/.test(h)) {
      const t = /^https:\/\/[^/]+\/wday\/cxs\/([^/]+)/.exec(url);
      return h + (t ? "/" + t[1] : "");
    }
    // Ashby's careers pages (read for the few companies that hide their list)
    // refuse much sooner than its lists do: they have their own pause, or a few
    // of them stopped every other Ashby company of the search.
    if (h === "jobs.ashbyhq.com") return h;
    return (/(greenhouse\.io|lever\.co|ashbyhq\.com|rippling\.com|smartrecruiters\.com|workable\.com|recruitee\.com|teamtailor\.com|personio\.(?:de|com)|pinpointhq\.com|breezy\.hr|bamboohr\.com|comeet\.com)$/.exec(h) || [h])[0];
  };
  const paused = (url) => (pausedUntil[siteOf(url)] || 0) > Date.now();
  // One refusal used to stop the whole site (every Greenhouse company) for 10
  // minutes, so which companies a search held depended on when it happened.
  // Now: the time the site asks for (Retry-After), else 15 s, doubled for
  // each refusal after a pause, up to 10 minutes.
  const strikes = {};
  const noteStatus = (url, status, retryAfter) => {
    const k = siteOf(url);
    const now = Date.now();
    if (status === 429) {
      if ((pausedUntil[k] || 0) > now) return; // requests already on their way when the pause began
      strikes[k] = Math.min(6, (strikes[k] || 0) + 1);
      const asked = (Number(retryAfter) || 0) * 1000;
      pausedUntil[k] = now + Math.max(asked, Math.min(BACKOFF_MS, 15000 * Math.pow(2, strikes[k] - 1)));
    } else if (status >= 200 && status < 300 && strikes[k] && now - (pausedUntil[k] || 0) > 60000) strikes[k] = 0;
  };
  // Greenhouse refuses bursts: at most this many requests a second.
  // About 1,000 a minute from one address: faster, and Greenhouse refuses
  // every request for a while, which used to leave most of its companies unread.
  const GH_RATE = 14;
  // The other sites whose limit was measured (29 Dec 2026), requests a second.
  const SITE_RATE = [[/greenhouse\.io\//, GH_RATE], [/jobs\.ashbyhq\.com\//, 4], [/\.recruitee\.com\//, 4], [/\.teamtailor\.com\//, 12], [/\.personio\.(de|com)\//, 8], [/smartrecruiters\.com\//, 15], [/\.pinpointhq\.com\//, 10], [/\.breezy\.hr\//, 10], [/\.bamboohr\.com\//, 12], [/comeet\.com\//, 6], [/apply\.workable\.com\//, 1.5]];
  const nextAt = {};
  const ghTurn = async (url) => {
    const r = SITE_RATE.find(([re]) => re.test(url));
    if (!r) return;
    const now = Date.now();
    const at = Math.max(now, nextAt[r[0]] || 0);
    nextAt[r[0]] = at + 1000 / r[1];
    if (at > now) await new Promise((r) => setTimeout(r, at - now));
  };

  // ---------------------------------------------- keyword in the job text --
  // As a web search for "Technology" does: a job also counts when the keyword
  // stands, as typed, in its description (or its company / department), even
  // if its title does not have it. Titles still come first.
  const TEXT_DAYS = 7; // only jobs posted this recently have their text read
  const TEXT_LIMIT = 6000; // job pages read per search
  const TEXT_WD_LIMIT = 1500; // of which Workday (slow, one company at a time)
  const TEXT_WD_COMPANY = 12;
  const TEXT_NEW_BOARDS = 800; // companies found in the database, read per search
  const TEXT_TTL_MS = 7 * 24 * 3600 * 1000;
  const entity = (s) => String(s || "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
  const plainText = (s) => norm(entity(entity(s)).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " "));
  // The searched keywords, by first word: a text is only checked for the few it can hold.
  function textIndex(raws) {
    const idx = new Map();
    for (const raw of raws) {
      const p = norm(raw);
      if (p.length < 2) continue;
      const w = p.split(" ")[0];
      if (!idx.has(w)) idx.set(w, []);
      idx.get(w).push([p, raw]);
    }
    return idx;
  }
  // The first keyword (as typed) the normalised text holds, else "".
  function textHit(text, idx) {
    if (!text || !idx.size) return "";
    const t = " " + text + " ";
    for (const w of new Set(text.split(" "))) for (const [p, raw] of idx.get(w) || []) if (p === w || t.includes(" " + p + " ")) return raw;
    return "";
  }
  // Lever, Ashby and Workable lists carry every job's full text (far too much
  // to keep): it is checked against the keywords in use when the list arrives,
  // and the list is read again once these change.
  let textNow = { key: "", idx: new Map() };
  function useText(raws) {
    const key = [...new Set(raws.map(norm))].sort().join("|");
    if (key !== textNow.key) textNow = { key, idx: textIndex(raws) };
    return textNow;
  }
  const textMark = (posted, parts) => {
    if (!textNow.key) return {};
    const old = !posted || Date.now() - posted > TEXT_DAYS * DAY;
    return { txv: textNow.key, tx: old ? "" : textHit(plainText(parts.join(" ")), textNow.idx) };
  };
  // One job's text from its own page (kept a week, any keyword can be looked for in it).
  async function jobText(j, deadline) {
    const key = "boosttx:" + jobKey(j.url);
    const got = hasIDB ? await idbGet(key) : memGet(key);
    if (got && Date.now() - got.at < TEXT_TTL_MS) return got.v;
    let text = null, m;
    if (j.platform === "greenhouse") {
      const id = /^\d+$/.test(j.id) ? j.id : ((m = /\/jobs\/(\d+)/.exec(j.url) || /[?&](?:token|gh_jid)=(\d+)/.exec(j.url)) || [])[1];
      const r = id && (await getJson(`https://boards-api.greenhouse.io/v1/boards/${j.board}/jobs/${id}`));
      if (r) text = plainText([r.content, (r.departments || []).map((d) => d && d.name).join(" ")].join(" "));
    } else if (j.platform === "workday") {
      m = /^https:\/\/([^/]+)\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/]+)(\/job\/[^?#]+)/.exec(j.url);
      if (!m || !(await wdSlot(deadline))) return null;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
      try {
        const r = await fetch(`https://${m[1]}/wday/cxs/${m[1].split(".")[0]}/${m[2]}${m[3]}`, { signal: ctrl.signal, headers: { Accept: "application/json" } });
        wdNote(r.status);
        const d = r.ok ? await r.json() : null;
        if (d && d.jobPostingInfo) text = plainText(d.jobPostingInfo.jobDescription);
      } catch (e) {
      } finally { clearTimeout(timer); }
    } else if (j.platform === "lever" && (m = /lever\.co\/([^/?#]+)\/([0-9a-f-]{30,})/i.exec(j.url))) {
      await leverTurn();
      try {
        const r = await getJson(`https://api.${/\.eu\./.test(j.url) ? "eu." : ""}lever.co/v0/postings/${m[1]}/${m[2]}?mode=json`);
        if (r) text = plainText(leverText(r));
      } finally { leverDone(); }
    }
    if (text == null) return null;
    text = text.slice(0, 9000);
    if (hasIDB) idbSet(key, { at: Date.now(), v: text });
    else memPut(key, { at: Date.now(), v: text });
    return text;
  }
  const leverText = (x) => [x.descriptionPlain, x.additionalPlain, (x.lists || []).map((l) => l.text + " " + l.content).join(" ")].join(" ");

  const gone = new Set(); // links that answered "no such board"
  // A page or feed as text (Teamtailor's RSS, Comeet's company page).
  async function getText(url) {
    if (paused(url)) return null;
    await ghTurn(url);
    if (paused(url)) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const r = await fetch(url, { signal: ctrl.signal, credentials: "omit" });
      noteStatus(url, r.status, r.headers && r.headers.get && r.headers.get("retry-after"));
      if (r.status === 404 || r.status === 410) gone.add(url);
      if (!r.ok) return null;
      return await r.text();
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  async function postJson(url, body) {
    if (paused(url)) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const r = await fetch(url, { method: "POST", signal: ctrl.signal, credentials: "omit", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
      noteStatus(url, r.status, r.headers && r.headers.get && r.headers.get("retry-after"));
      if (!r.ok) return null;
      return await r.json();
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  // The JSON array that follows `name =` in a page's script (balanced brackets, strings respected).
  function arrayAfter(text, name) {
    const m = new RegExp(name + "\\s*=\\s*\\[").exec(text); // the assignment, not the declaration
    if (!m) return null;
    const start = m.index + m[0].length - 1;
    if (start < 0) return null;
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (inStr) {
        if (esc) esc = false;
        else if (c === "\\") esc = true;
        else if (c === '"') inStr = false;
      } else if (c === '"') inStr = true;
      else if (c === "[" || c === "{") depth++;
      else if (c === "]" || c === "}") {
        depth--;
        if (!depth) {
          try { return JSON.parse(text.slice(start, i + 1)); } catch (e) { return null; }
        }
      }
    }
    return null;
  }
  // Dates already fetched one job at a time (BambooHR, Ashby boards without
  // their public list): kept from the board's last saved copy, so each job's
  // date is asked for once.
  async function knownDates(kind, token) {
    const old = await cacheGet(`boost:${kind}:${token}`, 45 * DAY);
    const m = new Map();
    for (const j of old || []) if (j && j.id && j.posted) m.set(j.id, j.posted);
    return m;
  }
  // "IE" -> "Ireland", so a place search matches the country's name.
  let regionNames = null;
  const regionOf = (c) => {
    const v = String(c || "").trim();
    if (!/^[A-Za-z]{2}$/.test(v)) return v;
    try {
      regionNames = regionNames || new Intl.DisplayNames(["en"], { type: "region" });
      return regionNames.of(v.toUpperCase()) || v;
    } catch (e) {
      return v;
    }
  };
  async function eachLimit(list, n, fn) {
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
      while (i < list.length) await fn(list[i++]);
    }));
  }
  const xmlTag = (s, tag) => { const m = new RegExp("<" + tag + "[^>]*>([\\s\\S]*?)</" + tag + ">").exec(s); return m ? entity(m[1].replace(/^<!\[CDATA\[|\]\]>$/g, "")).trim() : ""; };
  const xmlTags = (s, tag) => { const out = []; const re = new RegExp("<" + tag + "[^>]*>([\\s\\S]*?)</" + tag + ">", "g"); let m; while ((m = re.exec(s))) out.push(m[1]); return out; };
  async function getJson(url, ms) {
    if (paused(url)) return null;
    await ghTurn(url);
    if (paused(url)) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms || FETCH_TIMEOUT_MS);
    try {
      const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: "application/json" } });
      noteStatus(url, r.status, r.headers && r.headers.get && r.headers.get("retry-after"));
      if (r.status === 404 || r.status === 410) gone.add(url);
      if (!r.ok) return null;
      return await r.json();
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // ---------------------------------------------------- learned boards --
  // Company boards seen in LazyApply's own results are remembered, so the
  // boost covers more companies the more you search.
  const TOKEN_RE = /^[a-z0-9][a-z0-9_-]{0,60}$/;
  // Lever's addresses mind capitals ("BlackCloak" answers, "blackcloak" does
  // not), and Ashby's may hold spaces and dots ("kobalt labs", "abaka.ai").
  const LEVER_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,60}$/;
  const ASHBY_RE = /^[a-z0-9][a-z0-9 ._&'+%()-]{0,60}$/;

  // Teamtailor, Recruitee, Personio, Pinpoint, Breezy, BambooHR, Oracle, Comeet.
  function otherBoard(host, parts) {
    const h = host.toLowerCase();
    const sub = /^([a-z0-9][a-z0-9-]{0,60})\.(teamtailor\.com|recruitee\.com|pinpointhq\.com|breezy\.hr|bamboohr\.com)$/.exec(h);
    if (sub && !/^(www|app|api|career|careers|docs|help|support|assets|cdn|images|static|status)$/.test(sub[1])) return { kind: { "teamtailor.com": "teamtailor", "recruitee.com": "recruitee", "pinpointhq.com": "pinpoint", "breezy.hr": "breezy", "bamboohr.com": "bamboohr" }[sub[2]], token: sub[1] };
    const pe = /^([a-z0-9][a-z0-9-]{0,60})\.jobs\.personio\.(de|com)$/.exec(h);
    if (pe) return { kind: "personio", token: pe[1] + "." + pe[2] };
    if (/\.oraclecloud\.com$/.test(h)) {
      const i = parts.indexOf("sites");
      return i >= 0 && /^[A-Za-z0-9_-]{1,40}$/.test(parts[i + 1] || "") ? { kind: "oracle", token: h + "/" + parts[i + 1] } : null;
    }
    if (h === "www.comeet.com" && parts[0] === "jobs" && /^[\w-]{1,60}$/.test(parts[1] || "") && /^[0-9A-Za-z]{1,4}\.[0-9A-Za-z]{3}$/.test(parts[2] || "")) return { kind: "comeet", token: parts[1] + "/" + parts[2] };
    return null;
  }
  function boardFromUrl(u) {
    let url;
    try {
      url = new URL(u);
    } catch (e) {
      return null;
    }
    const parts = url.pathname.split("/").filter(Boolean);
    const host = url.hostname;
    let kind = null;
    let token = null;
    if (/(^|\.)greenhouse\.io$/.test(host)) {
      kind = "greenhouse";
      token = url.searchParams.get("for") || (parts[0] !== "embed" ? parts[0] : null);
    } else if (host === "jobs.lever.co" || host === "jobs.eu.lever.co") {
      kind = "lever";
      token = parts[0];
    } else if (host === "jobs.ashbyhq.com") {
      kind = "ashby";
      token = parts[0];
    } else if (/^[a-z0-9-]+\.icims\.com$/.test(host) && !/^(login|cdn\d*|images|www|api|static|assets)\./.test(host)) {
      kind = "icims";
      token = host.split(".")[0];
    } else if (host === "ats.rippling.com") {
      kind = "rippling";
      token = parts[0] && /^[a-z]{2}-[A-Z]{2}$/.test(parts[0]) ? parts[1] : parts[0];
    } else {
      // Workday: https://{tenant}.wd5.myworkdayjobs.com/[en-US/]{site}/job/...
      const wd = /^([a-z0-9-]+)\.(wd\d{1,3})\.myworkdayjobs\.com$/i.exec(host);
      if (wd) {
        const p = /^[a-z]{2}-[A-Z]{2}$/.test(parts[0] || "") ? parts.slice(1) : parts;
        if (p[0] && p[1] === "job" && /^[A-Za-z0-9_-]{1,80}$/.test(p[0])) {
          const wdn = wd[2].toLowerCase();
          return { kind: "workday", token: wd[1].toLowerCase() + "/" + p[0] + (wdn === "wd5" ? "" : "/" + wdn) };
        }
      }
      // SmartRecruiters: https://jobs.smartrecruiters.com/{Company}/{id}-...
      if (host === "jobs.smartrecruiters.com" && parts[0] && /^[A-Za-z0-9_-]{2,60}$/.test(parts[0]) && parts[1]) {
        return { kind: "smartrecruiters", token: parts[0] };
      }
      const other = otherBoard(host, parts);
      if (other) return other;
      return null;
    }
    try { token = token && decodeURIComponent(token); } catch (e) { return null; }
    if (token && kind !== "lever") token = token.toLowerCase();
    return kind && token && (kind === "lever" ? LEVER_RE : kind === "ashby" ? ASHBY_RE : TOKEN_RE).test(token) ? { kind, token } : null;
  }

  async function getLearned() {
    if (!hasChrome) return {};
    try {
      const v = (await chrome.storage.local.get(LEARNED_KEY))[LEARNED_KEY];
      return v && typeof v === "object" ? v : {};
    } catch (e) {
      return {};
    }
  }

  // -------------------------------------------------- company directory --
  // Max, 29 Dec 2026: "maximise its reach, not limiting itself to only certain
  // specific job company names". The companies searched are not a fixed list:
  // searchBoostDirectory.js holds every company board the public job database
  // named by 27 Dec 2026, and each file of that database read since (every
  // search, and every 20 minutes while the dashboard is open) adds the
  // companies it names, whatever their jobs, with where they hire and when
  // they last posted. Saved in this browser; a company that has not posted for
  // DIR_KEEP_DAYS is no longer asked.
  const DIR_KEY = "boostdir";
  const DIR_KEEP_DAYS = 45;
  const DIR_FRESH_DAYS = 7;
  const dir = { map: new Map(), day: 0, files: new Set(), cover: 0, added: 0, dirty: false, ready: null };
  // One company, however its link is written: capitals and the Workday server do not make another one.
  const boardId = (kind, token) => kind + ":" + (kind === "workday" ? String(token).split("/").slice(0, 2).join("/") : String(token)).toLowerCase();
  const dirNote = (kind, token, ccs, day, name) => {
    const id = boardId(kind, token);
    let e = dir.map.get(id);
    const isNew = !e;
    if (!e) dir.map.set(id, (e = { k: kind, t: token, c: "", d: 0, n: "" }));
    for (let i = 0; i + 1 < ccs.length && e.c.length < 80; i += 2) {
      const c = ccs.slice(i, i + 2);
      let has = false;
      for (let j = 0; j < e.c.length; j += 2) if (e.c.slice(j, j + 2) === c) { has = true; break; }
      if (!has) { e.c += c; e.x = 1; }
    }
    if (day > e.d) { e.d = day; e.x = 1; }
    if (name && !e.n) {
      e.n = name;
      const key = (kind === "workday" ? String(token).split("/")[0] : String(token)).toLowerCase();
      if (!COMPANY_NAMES[key]) COMPANY_NAMES[key] = name;
    }
    if (day > dir.day) dir.day = day;
    return isNew;
  };
  function loadDirectory() {
    if (!dir.ready) dir.ready = (async () => {
      const seed = root.LAZYAPPLY_DIRECTORY;
      if (seed && seed.boards) for (const k of Object.keys(seed.boards)) for (const x of String(seed.boards[k]).split("|")) {
        const [t, c, ago, n] = x.split(":");
        if (t) dirNote(k, t, c || "", seed.day - (Number(ago) || 0), n || "");
      }
      for (const e of dir.map.values()) e.x = 0;
      const v = hasIDB ? await idbGet(DIR_KEY) : null;
      if (v && Array.isArray(v.v)) {
        for (const [k, t, c, d, n] of v.v) { dirNote(k, t, c, d, n); dir.map.get(boardId(k, t)).x = 1; }
        dir.cover = v.cover || 0;
        dir.files = new Set(v.files || []);
      }
    })().catch(() => {});
    return dir.ready;
  }
  // Only what differs from the list the extension came with is saved.
  async function saveDirectory() {
    if (!dir.dirty || !hasIDB) return;
    dir.dirty = false;
    const v = [];
    for (const e of dir.map.values()) if (e.x && dir.day - e.d <= DIR_KEEP_DAYS) v.push([e.k, e.t, e.c, e.d, e.n]);
    await idbSet(DIR_KEY, { at: Date.now(), v, cover: dir.cover, files: [...dir.files].slice(-400) });
  }
  // The companies one file of the job database names.
  async function dirFromRows(key, rows) {
    await loadDirectory();
    if (dir.files.has(key)) return 0;
    dir.files.add(key);
    const today = Math.floor(Date.now() / DAY);
    let n = 0, added = 0;
    for (const [url, , company, location, country, posted] of rows) {
      if (++n % 2000 === 0) await new Promise((r) => setTimeout(r, 0));
      const s = dbSite(url);
      if (!s) continue;
      const kind = s[0] === "workable" ? "workableco" : s[0];
      if (!LOADERS[kind] && kind !== "workday" && kind !== "icims") continue;
      let cc = String(country || "").toUpperCase();
      if (!/^[A-Z]{2}$/.test(cc)) {
        const e = dir.map.get(boardId(kind, s[1]));
        cc = e && e.c ? "" : String(api.countryOf(location) || "").toUpperCase();
      }
      if (cc === "UK") cc = "GB";
      if (ANYWHERE_RE.test(location || "")) cc += "EU";
      const name = company && company.length <= 60 && !/[:|]/.test(company) && (company !== company.toLowerCase() || /\s/.test(company)) && !/\/wd\d/.test(company) ? company : "";
      if (dirNote(kind, s[1], cc, Math.min(today, Math.floor((posted || 0) / DAY)), name)) added++;
    }
    dir.added += added;
    dir.dirty = true;
    return added;
  }
  const ANYWHERE_RE = /\b(europe|emea|worldwide|anywhere)\b/i;
  // Every company of a job site: the checked list, the directory, then the
  // ones learned from links. The same company is asked once.
  function boardsOf(kind, learned) {
    const have = new Set(), out = [];
    const put = (t) => { const id = boardId(kind, t); if (!have.has(id)) { have.add(id); out.push(t); } };
    (BASE_BOARDS[kind] || []).forEach(put);
    for (const e of dir.map.values()) if (e.k === kind && dir.day - e.d <= DIR_KEEP_DAYS) put(e.t);
    ((learned && learned[kind]) || []).forEach(put);
    return out;
  }

  // Job sites the user unticked ("Job sites to search"): {workday: false, ...}.
  // A site not listed is searched, so every site is on by default.
  const ATS_KEY = "lazyAtsSites";
  async function getAtsOff() {
    // Keyword in the job text: only when ticked. It reads every Ashby and Lever
    // list again and up to 6,000 job pages, so it is not for everyday searches.
    if (!hasChrome) return new Set();
    try {
      const v = (await chrome.storage.local.get(ATS_KEY))[ATS_KEY] || {};
      const off = new Set(Object.keys(v).filter((k) => v[k] === false));
      if (v.fulltext !== true) off.add("fulltext");
      return off;
    } catch (e) {
      return new Set(["fulltext"]);
    }
  }

  async function learnFromUrls(urls) {
    if (!hasChrome || !Array.isArray(urls)) return 0;
    const learned = await getLearned();
    let added = 0;
    for (const u of urls.slice(0, 3000)) {
      const b = boardFromUrl(u);
      if (!b) continue;
      const list = (learned[b.kind] = learned[b.kind] || []);
      if (!list.includes(b.token) && !baseHas(b.kind, b.token)) {
        list.push(b.token);
        added++;
      }
    }
    if (added) {
      for (const k of Object.keys(learned)) learned[k] = learned[k].slice(-LEARNED_MAX);
      await chrome.storage.local.set({ [LEARNED_KEY]: learned });
    }
    return added;
  }

  // ------------------------------------------------------------- loaders --
  // Names of the companies in searchBoostBoards.js, then the ones set by hand.
  const COMPANY_NAMES = {
    ...(root.LAZYAPPLY_BOARD_NAMES || {}),
    "screenpointmedical": "ScreenPoint Medical",
    "evenup": "EvenUp",
    "elevenlabs": "ElevenLabs",
    "aikidosecurity": "Aikido Security",
    "appliedcomputing": "Applied Computing",
    "agile-robots": "Agile Robots",
    "flexion-robotics": "Flexion",
    "runware": "Runware",
    "emergentlabsinc": "Emergent",
    "skildai-careers": "Skild AI",
    "jasper ai": "Jasper",
    "finsterai": "Finster AI",
    "futuresecureai": "Future Secure AI",
    jll: "JLL", iqvia: "IQVIA", rsm: "RSM", bdo: "BDO", wexinc: "WEX", roberthalf: "Robert Half", trendmicro: "Trend Micro",
    cartrawler: "CarTrawler", learnupon: "LearnUpon", getyourguide: "GetYourGuide", clearbank: "ClearBank", seon: "SEON",
    jj: "Johnson & Johnson", lseg: "LSEG", dxctechnology: "DXC Technology", fmr: "Fidelity Investments",
    mmc: "Marsh McLennan", aig: "AIG", "3m": "3M", kla: "KLA", hp: "HP", hpe: "HPE", gdit: "GDIT", gsk: "GSK",
    pnc: "PNC", ebay: "eBay", citi: "Citi", pwc: "PwC", statestreet: "State Street", analogdevices: "Analog Devices",
    paypal: "PayPal", blackrock: "BlackRock", transunion: "TransUnion", troweprice: "T. Rowe Price",
    homedepot: "The Home Depot", redhat: "Red Hat", crowdstrike: "CrowdStrike", motorolasolutions: "Motorola Solutions",
    thermofisher: "Thermo Fisher", gevernova: "GE Vernova", warnerbros: "Warner Bros. Discovery", nvidia: "NVIDIA",
    rockwellautomation: "Rockwell Automation", brooksauto: "Brooks Automation", bjakcareer: "BJAK", bjak: "BJAK", gea: "GEA",
    planet: "Planet", "8thlightrebuild": "8th Light", "8thlight": "8th Light", ncratleos: "NCR Atleos", rollsroyce: "Rolls-Royce", rrpowersystems: "Rolls-Royce Power Systems", bpinternational: "bp", geniussports: "Genius Sports", tmhcc: "Tokio Marine HCC", wisdomtree: "WisdomTree", mongodb: "MongoDB", gitlab: "GitLab", github: "GitHub", hubspot: "HubSpot", doordash: "DoorDash", linkedin: "LinkedIn", openai: "OpenAI", deepmind: "DeepMind", servicenow: "ServiceNow", docusign: "DocuSign", tiktok: "TikTok", bytedance: "ByteDance", smartsheet: "Smartsheet", zoominfo: "ZoomInfo", workhuman: "Workhuman", fenergo: "Fenergo", intercom: "Intercom", toast: "Toast", capitalone: "Capital One", jpmc: "JPMorgan Chase", jpmorganchase: "JPMorgan Chase", gs: "Goldman Sachs",

    // Workday career sites
    "2020companies": "2020 Companies", "abb": "ABB", "academy": "Academy Sports + Outdoors", "advanceauto": "Advance Auto Parts", "ag": "Airbus", "airliquidehr": "Air Liquide", "albanymed": "Albany Med", "amat": "Applied Materials", "amcor": "Amcor", "aptiv": "Aptiv", "arrow": "Arrow Electronics", "asda": "Asda", "asmglobal": "ASM Global", "asml": "ASML", "aspendental": "Aspen Dental", "att": "AT&T", "autonation": "AutoNation", "avisbudget": "Avis Budget Group", "bah": "Booz Allen Hamilton", "bakerhughes": "Baker Hughes", "bannerhealth": "Banner Health", "barclays": "Barclays", "basspro": "Bass Pro Shops", "baxter": "Baxter", "bbva": "BBVA", "bdx": "BD", "bilh": "Beth Israel Lahey Health", "bjswholesaleclub": "BJ's Wholesale Club", "blueorigin": "Blue Origin", "bmc": "Boston Medical Center", "boeing": "Boeing", "boydgroup": "Boyd Group", "bristolmyerssquibb": "Bristol Myers Squibb", "brownhealth": "Brown University Health", "bupa": "Bupa", "caci": "CACI", "cadence": "Cadence", "capitalhealth": "Capital Health", "capitalone": "Capital One", "cardinalhealth": "Cardinal Health", "carmax": "CarMax", "carters": "Carter's", "cat": "Caterpillar", "cc": "Chanel", "ccf": "Cleveland Clinic", "cecentertainment": "CEC Entertainment", "chenmed": "ChenMed", "cincinnatichildrens": "Cincinnati Children's", "circlek": "Circle K", "conehealth": "Cone Health", "cox": "Cox Enterprises", "coxhealth": "CoxHealth", "cvshealth": "CVS Health", "danaher": "Danaher", "daveandbusters": "Dave & Buster's", "davita": "DaVita", "db": "Deutsche Bank", "dentsuaegis": "Dentsu", "dickssportinggoods": "Dick's Sporting Goods", "dollartree": "Dollar Tree", "drivenbrands": "Driven Brands", "dutchbros": "Dutch Bros", "ecolab": "Ecolab", "entegris": "Entegris", "erickson": "Erickson Senior Living", "erm": "ERM", "extraspace": "Extra Space Storage", "ferrovial": "Ferrovial", "fifththird": "Fifth Third Bank", "fis": "FIS", "flextronics": "Flex", "flir": "Teledyne FLIR", "fourseasons": "Four Seasons", "freight": "FedEx Freight", "freseniusmedicalcare": "Fresenius Medical Care", "freudenberg": "Freudenberg", "geaerospace": "GE Aerospace", "gehc": "GE HealthCare", "geisinger": "Geisinger", "generalmotors": "General Motors", "genpt": "Genuine Parts", "gfs": "Gordon Food Service", "global": "Global Partners", "globalfoundries": "GlobalFoundries", "globalhr": "RTX", "goodwillaz": "Goodwill of Central & Northern Arizona", "guidehouse": "Guidehouse", "heidelbergmaterials": "Heidelberg Materials", "heinz": "Kraft Heinz", "highmarkhealth": "Highmark Health", "hitachi": "Hitachi", "hntb": "HNTB", "hyvee": "Hy-Vee", "icon": "ICON plc", "ilitch": "Ilitch Companies", "imh": "Intermountain Health", "ing": "ING", "ivytech": "Ivy Tech Community College", "jabil": "Jabil", "jci": "Johnson Controls", "jcrew": "J.Crew", "jeffersonhealth": "Jefferson Health", "kansashealthsystem": "The University of Kansas Health System", "kbr": "KBR", "kencogroup": "Kenco", "keybank": "KeyBank", "kiongroup": "KION Group", "labcorp": "Labcorp", "leonardocompany": "Leonardo", "levistraussandco": "Levi Strauss & Co.", "lifetime": "Life Time", "livenation": "Live Nation", "lowes": "Lowe's", "maersk": "Maersk", "magna": "Magna", "manulife": "Manulife", "marmon": "Marmon Holdings", "mars": "Mars", "massgeneralbrigham": "Mass General Brigham", "mckesson": "McKesson", "medline": "Medline", "memorialhealthcare": "Memorial Healthcare System", "memorialhermann": "Memorial Hermann", "methodisthealth": "Methodist Le Bonheur Healthcare", "mgmresorts": "MGM Resorts", "michelinhr": "Michelin", "moffitt": "Moffitt Cancer Center", "moog": "Moog", "ms": "Morgan Stanley", "msd": "MSD", "mufgub": "MUFG", "multicare": "MultiCare", "musc": "MUSC Health", "my7elevenhr": "7-Eleven", "mydpr": "DPR Construction", "myhrabc": "Cencora", "mymvw": "Marriott Vacations Worldwide", "myview": "Paradox", "nationwidechildrens": "Nationwide Children's Hospital", "nc": "State of North Carolina", "nexstar": "Nexstar Media", "ngc": "Northrop Grumman", "nike": "Nike", "ntrs": "Northern Trust", "nvent": "nVent", "ochsner": "Ochsner Health", "ohiohealth": "OhioHealth", "okgov": "State of Oklahoma", "onehealthineers": "Siemens Healthineers", "oreillyauto": "O'Reilly Auto Parts", "oshkoshcorporation": "Oshkosh Corporation", "osu": "Ohio State University", "pae": "Amentum", "paloaltonetworks": "Palo Alto Networks", "panerabread": "Panera Bread", "papajohns": "Papa John's", "parsons": "Parsons", "pg": "Procter & Gamble", "philips": "Philips", "ppg": "PPG", "prysmiangroup": "Prysmian", "psu": "Penn State", "pvh": "PVH", "regalrexnord": "Regal Rexnord", "republic": "Republic Services", "richemont": "Richemont", "rochester": "University of Rochester", "rrhs": "Rochester Regional Health", "saintlukes": "Saint Luke's Health System", "saks": "Saks", "sanford": "Sanford Health", "sanofi": "Sanofi", "sbdinc": "Stanley Black & Decker", "sci": "Service Corporation International", "sec": "Samsung", "sedgwick": "Sedgwick", "seminolehardrock": "Seminole Hard Rock", "sentara": "Sentara Health", "shakeshack": "Shake Shack", "skechers": "Skechers", "sluhn": "St. Luke's University Health Network", "smithfieldfoods": "Smithfield Foods", "spartannash": "SpartanNash", "spectrumhealth": "Corewell Health", "syneoshealth": "Syneos Health", "synnex": "TD SYNNEX", "tamus": "Texas A&M University System", "tapestry": "Tapestry", "td": "TD Bank", "thales": "Thales", "thomsonreuters": "Thomson Reuters", "tjx": "TJX Companies", "tmobile": "T-Mobile", "topgolf": "Topgolf", "tsys": "TSYS", "tysonfoods": "Tyson Foods", "uasys": "University of Arkansas System", "uhaul": "U-Haul", "umiami": "University of Miami", "ummc": "University of Mississippi Medical Center", "uottawa": "University of Ottawa", "upenn": "University of Pennsylvania", "usbank": "U.S. Bank", "usc": "University of Southern California", "usfoods": "US Foods", "valeo": "Valeo", "verizon": "Verizon", "vfc": "VF Corporation", "vishay": "Vishay", "vumc": "Vanderbilt University Medical Center", "walmart": "Walmart", "whataburger": "Whataburger", "whitecap": "White Cap", "wustl": "Washington University in St. Louis", "yai": "YAI", "zeissgroup": "ZEISS",
  };
  // Board names like "constructor" must not read Object's own properties.
  for (const d of [COMPANY_NAMES, SYNONYMS, COUNTRY_ALIASES, CITY_ALIASES, REGIONS, STATE_CODE, LEVELS]) Object.setPrototypeOf(d, null);
  const pretty = (token) =>
    COMPANY_NAMES[String(token).toLowerCase()] ||
    token
      .replace(/(industries|inc|hq|jobs|careers|career)$/i, "")
      .replace(/(^|[-_])([a-z0-9])/g, (_, a, b) => (a ? " " : "") + b.toUpperCase());

  const time = (v) => {
    const t = typeof v === "number" ? v : Date.parse(v || "");
    return Number.isFinite(t) ? t : null;
  };

  // Lever's lists are big: only SLOW_CONCURRENCY of them load at once, whoever asks.
  let leverBusy = 0;
  const leverWait = [];
  const leverTurn = () => (leverBusy < SLOW_CONCURRENCY ? (leverBusy++, Promise.resolve()) : new Promise((r) => leverWait.push(r)));
  const leverDone = () => { const n = leverWait.shift(); if (n) n(); else leverBusy--; };
  const boardUrl = (kind, t) => ({ greenhouse: `https://boards-api.greenhouse.io/v1/boards/${t}/jobs`, lever: `https://api.eu.lever.co/v0/postings/${t}?mode=json`, ashby: `https://api.ashbyhq.com/posting-api/job-board/${t}`, rippling: `https://ats.rippling.com/api/v2/board/${t}/jobs?page=0&pageSize=100`, recruitee: `https://${t}.recruitee.com/api/offers/`, teamtailor: `https://${t}.teamtailor.com/jobs.rss`, personio: `https://${t.replace(/\.(de|com)$/, "")}.jobs.personio.${/\.com$/.test(t) ? "com" : "de"}/search.json`, pinpoint: `https://${t}.pinpointhq.com/postings.json`, breezy: `https://${t}.breezy.hr/json`, smartrecruiters: `https://api.smartrecruiters.com/v1/companies/${t}/postings?limit=100&offset=0`, comeet: `https://www.comeet.com/jobs/${t}`, bamboohr: `https://${t}.bamboohr.com/careers/list`, workableco: `https://apply.workable.com/api/v1/widget/accounts/${t}` })[kind];
  const LOADERS = {
    async greenhouse(token) {
      const j = await getJson(`https://boards-api.greenhouse.io/v1/boards/${token}/jobs`);
      if (!j || !Array.isArray(j.jobs)) return null;
      return j.jobs.map((x) => {
        const name = (x.location && x.location.name) || "";
        // Jobs whose page redirects to the company's own site are sent to
        // Greenhouse's hosted application form instead, which autofill handles.
        const hosted = /greenhouse\.io/i.test(x.absolute_url || "");
        return {
          id: String(x.id),
          title: x.title || "",
          company: x.company_name || pretty(token),
          locations: name ? [name] : [],
          remote: REMOTE_RE.test(norm(name)),
          posted: time(x.first_published) || time(x.updated_at),
          editedOnly: !time(x.first_published),
          url: hosted ? x.absolute_url : `https://job-boards.greenhouse.io/embed/job_app?for=${token}&token=${x.id}`,
          platform: "greenhouse",
          board: token,
          kw: null, // filled on demand from the job page
        };
      });
    },
    async lever(token) {
      await leverTurn();
      let j;
      try {
        const u = `https://api.lever.co/v0/postings/${token}?mode=json`;
        // A big agency's list (11 MB, hundreds of new jobs a day) takes Lever
        // 25-50 s to make: given up at 12 s, it came in last of everything.
        j = await getJson(u, isQuiet("lever", token) ? 0 : 60000);
        // European companies are on Lever's EU servers.
        if (!j && gone.has(u)) j = await getJson(u.replace("api.lever.co", "api.eu.lever.co"));
      } finally {
        leverDone();
      }
      if (!Array.isArray(j)) return null;
      return j.map((x) => {
        const c = x.categories || {};
        const locs = [...new Set([].concat(c.allLocations || [], c.location ? [c.location] : []))].filter(Boolean);
        return {
          id: String(x.id),
          title: x.text || "",
          company: pretty(token),
          locations: locs,
          remote: x.workplaceType === "remote" || REMOTE_RE.test(norm(locs.join(" "))),
          posted: time(x.createdAt),
          url: x.hostedUrl,
          platform: "lever",
          board: token,
          type: c.commitment || "",
          department: c.team || "",
          kw: technicalText(x.text || "", () => leverText(x)),
          ...textMark(time(x.createdAt), [x.text, pretty(token), c.team, c.department, leverText(x)]),
        };
      });
    },
    async ashby(token) {
      const api = `https://api.ashbyhq.com/posting-api/job-board/${token}`;
      const j = await getJson(api);
      // Some companies switch the public list off (EvenUp): their careers page's own source then.
      if (!j && gone.has(api)) {
        const hidden = await ashbyHidden(token);
        if (hidden) gone.delete(api);
        return hidden;
      }
      if (!j || !Array.isArray(j.jobs)) return null;
      return j.jobs
        .filter((x) => x.isListed !== false && x.jobUrl)
        .map((x) => {
          const pa = x.address && x.address.postalAddress;
          const locs = [...new Set(
            [x.location]
              .concat((x.secondaryLocations || []).map((s) => s.location))
              .concat(pa ? [pa.addressLocality, pa.addressCountry] : [])
              .filter(Boolean)
          )];
          return {
            id: String(x.id),
            title: x.title || "",
            company: pretty(token),
            locations: locs,
            remote: !!x.isRemote || x.workplaceType === "Remote",
            posted: time(x.publishedAt),
            url: x.jobUrl,
            platform: "ashby",
            board: token,
            type: x.employmentType || "",
            department: x.department || "",
            kw: technicalText(x.title || "", () => x.descriptionPlain || x.descriptionHtml || ""),
            ...textMark(time(x.publishedAt), [x.title, pretty(token), x.department, x.descriptionPlain || x.descriptionHtml]),
          };
        });
    },
    async rippling(token) {
      const byId = new Map();
      for (let page = 0, pages = 1; page < pages && page < 30; page++) {
        const j = await getJson(`https://ats.rippling.com/api/v2/board/${token}/jobs?page=${page}&pageSize=100`);
        if (!j || !Array.isArray(j.items)) return page ? [...byId.values()] : null;
        pages = Number(j.totalPages) || 1;
        for (const x of j.items) {
          if (!x || !x.id || !x.url) continue;
          const locs = (x.locations || []).map((l) => l && l.name).filter(Boolean);
          const remote = (x.locations || []).some((l) => l && /remote/i.test(l.workplaceType || ""));
          const prev = byId.get(x.id);
          if (prev) {
            prev.locations = [...new Set(prev.locations.concat(locs))];
            prev.remote = prev.remote || remote;
            continue;
          }
          byId.set(x.id, {
            id: String(x.id),
            title: x.name || "",
            company: pretty(token),
            locations: locs,
            remote,
            posted: null, // Rippling's board API gives no dates
            url: x.url,
            platform: "rippling",
            board: token,
            department: (x.department && x.department.name) || "",
            kw: [],
          });
        }
      }
      return [...byId.values()];
    },
    async recruitee(token) {
      const j = await getJson(`https://${token}.recruitee.com/api/offers/`);
      if (!j || !Array.isArray(j.offers)) return null;
      return j.offers.filter((x) => x && x.id && (x.careers_url || x.careers_apply_url)).map((x) => {
        const locs = [...new Set([].concat((x.locations || []).map((l) => [l.city, l.country].filter(Boolean).join(", ")), x.location && !/^remote job$/i.test(x.location) ? [x.location] : []).filter(Boolean))];
        return {
          id: String(x.id),
          title: x.title || "",
          company: x.company_name || pretty(token),
          locations: locs,
          remote: !!x.remote,
          posted: time(String(x.published_at || x.created_at || "").replace(" UTC", "Z").replace(" ", "T")),
          url: x.careers_url || x.careers_apply_url,
          platform: "recruitee",
          board: token,
          type: x.employment_type_code || "",
          department: x.department || "",
          kw: skillSet(plainText([x.description, x.requirements].join(" ")).slice(0, 20000)),
          ...textMark(time(String(x.published_at || "").replace(" UTC", "Z").replace(" ", "T")), [x.title, x.company_name, x.department, x.description, x.requirements]),
        };
      });
    },
    async teamtailor(token) {
      const t = await getText(`https://${token}.teamtailor.com/jobs.rss`);
      if (t == null || !/<rss|<channel/i.test(t)) return null;
      const company = xmlTag(t.slice(0, t.indexOf("<item>") > 0 ? t.indexOf("<item>") : 2000), "title") || pretty(token);
      return xmlTags(t, "item").map((it) => {
        const link = xmlTag(it, "link");
        const locs = xmlTags(it, "tt:location").map((l) => [xmlTag(l, "tt:city") || xmlTag(l, "tt:name"), xmlTag(l, "tt:country")].filter(Boolean).join(", ")).filter(Boolean);
        const desc = xmlTag(it, "description");
        const posted = time(xmlTag(it, "pubDate"));
        return {
          id: (/\/jobs\/(\d+)/.exec(link) || [])[1] || xmlTag(it, "guid") || link,
          title: xmlTag(it, "title"),
          company,
          locations: [...new Set(locs)],
          remote: /fully|remote/i.test(xmlTag(it, "remoteStatus")) && !/hybrid/i.test(xmlTag(it, "remoteStatus")),
          posted,
          url: link,
          platform: "teamtailor",
          board: token,
          department: xmlTag(it, "tt:department"),
          kw: skillSet(plainText(desc).slice(0, 20000)),
          ...textMark(posted, [xmlTag(it, "title"), company, desc]),
        };
      }).filter((x) => x.title && x.url);
    },
    // token: "{company page name}/{company id}", e.g. "cyera/17.008".
    async comeet(token) {
      const t = await getText(`https://www.comeet.com/jobs/${token}`);
      if (t == null) return null;
      const list = arrayAfter(t, "COMPANY_POSITIONS_DATA");
      if (list === null && !/COMPANY_POSITIONS_DATA\s*=/.test(t)) return []; // a company with no open jobs
      if (!Array.isArray(list)) return null;
      const nameM = /COMPANY_DATA\s*=\s*\{[\s\S]{0,400}?"name"\s*:\s*"([^"]+)"/.exec(t);
      const company = (nameM && nameM[1]) || pretty(token.split("/")[0].replace(/_/g, " "));
      // Its list gives only the date of the last edit. A job that was not on the
      // copy read before is new; its date is when it was first seen.
      const before = await cacheGet(`boost:comeet:${token}`, 45 * DAY);
      const known = new Map((before || []).map((j) => [j.id, j]));
      return list.filter((x) => x && x.uid && x.url_comeet_hosted_page).map((x) => {
        const l = x.location || {};
        const place = [l.city || l.name, regionOf(l.country)].filter(Boolean).join(", ");
        return {
          id: String(x.uid),
          title: x.name || "",
          company: x.company_name || company,
          locations: place ? [place] : [],
          remote: !!l.is_remote || /remote/i.test(x.workplace_type || ""),
          posted: known.has(String(x.uid)) ? (known.get(String(x.uid)).editedOnly ? time(x.time_updated) : known.get(String(x.uid)).posted) : before ? Date.now() : time(x.time_updated),
          editedOnly: known.has(String(x.uid)) ? known.get(String(x.uid)).editedOnly : !before,
          url: x.url_comeet_hosted_page,
          platform: "comeet",
          board: token,
          type: x.employment_type || "",
          department: x.department || "",
          kw: [],
        };
      });
    },
    async bamboohr(token) {
      const j = await getJson(`https://${token}.bamboohr.com/careers/list`);
      if (!j || !Array.isArray(j.result)) return null;
      const dates = await knownDates("bamboohr", token);
      const out = j.result.filter((x) => x && x.id && !/^open application/i.test(x.jobOpeningName || "")).map((x) => {
        const l = x.location || {};
        const a = x.atsLocation || {};
        const place = [l.city || a.city, l.state || a.state, a.country].filter(Boolean).join(", ");
        return {
          id: String(x.id),
          title: x.jobOpeningName || "",
          company: pretty(token),
          locations: place ? [place] : [],
          remote: !!x.isRemote || String(x.locationType) === "1",
          posted: dates.get(String(x.id)) || null,
          url: `https://${token}.bamboohr.com/careers/${x.id}`,
          platform: "bamboohr",
          board: token,
          type: x.employmentStatusLabel || "",
          department: x.departmentLabel || "",
          kw: [],
        };
      });
      // The list has no dates: each new job's page gives its date once.
      await eachLimit(out.filter((x) => !x.posted), 3, async (x) => {
        const d = await getJson(`https://${token}.bamboohr.com/careers/${x.id}/detail`);
        const o = d && d.result && d.result.jobOpening;
        if (!o) return;
        x.posted = time(o.datePosted);
        const c = o.location && o.location.addressCountry;
        if (c && !x.locations.some((p) => p.includes(c))) x.locations = x.locations.length ? [x.locations[0] + ", " + c] : [c];
      });
      return out;
    },
    // SmartRecruiters: every country in one list, newest first, so one request
    // a company reads the last days.
    async smartrecruiters(token) {
      const out = [];
      for (let page = 0; page < 5; page++) {
        const j = await getJson(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(token)}/postings?limit=100&offset=${page * 100}`);
        if (!j || !Array.isArray(j.content)) { if (page) break; return null; }
        for (const x of j.content) {
          if (!x || !x.id || !x.name) continue;
          const l = x.location || {};
          out.push({
            id: String(x.id), title: x.name, company: (x.company && x.company.name) || pretty(token),
            locations: [[l.city, l.region && l.region.length > 3 ? l.region : "", regionOf(l.country)].filter(Boolean).join(", ") || l.fullLocation || ""].filter(Boolean),
            remote: !!l.remote, posted: time(x.releasedDate), url: `https://jobs.smartrecruiters.com/${token}/${x.id}`, platform: "smartrecruiters", board: token,
            department: (x.department && x.department.label) || "", type: (x.typeOfEmployment && x.typeOfEmployment.label) || "", kw: [],
          });
        }
        const last = out.length ? out[out.length - 1].posted : 0;
        if (j.content.length < 100 || (last && Date.now() - last > 8 * DAY)) break;
      }
      return out;
    },
    // token: "{company}.de" or "{company}.com". The list has no dates: a job
    // whose title fits has its page read for the date (see needDate).
    async personio(token) {
      const m = /^(.+)\.(de|com)$/.exec(token);
      const host = m ? `${m[1]}.jobs.personio.${m[2]}` : `${token}.jobs.personio.de`;
      const j = await getJson(`https://${host}/search.json`);
      if (!Array.isArray(j)) return null;
      return j.filter((x) => x && x.id && x.name).map((x) => {
        const locs = [...new Set((Array.isArray(x.offices) && x.offices.length ? x.offices : [x.office]).map((o) => String(o || "").trim()).filter(Boolean))];
        return {
          id: String(x.id), title: String(x.name), company: x.subcompany || pretty(m ? m[1] : token), locations: locs, remote: REMOTE_RE.test(norm(locs.join(" "))),
          posted: null, needDate: true, url: `https://${host}/job/${x.id}`, platform: "personio", board: token, type: x.employment_type || "", department: x.department || "", kw: [],
        };
      });
    },
    async pinpoint(token) {
      const j = await getJson(`https://${token}.pinpointhq.com/postings.json`);
      if (!j || !Array.isArray(j.data)) return null;
      return j.data.filter((x) => x && x.id && x.url && x.title).map((x) => {
        const l = x.location || {};
        const place = [...new Set([l.city, l.province, l.name])].filter((p) => p && !/^remote$/i.test(p)).join(", ");
        return {
          id: String(x.id), title: x.title, company: pretty(token), locations: place ? [place] : [], remote: x.workplace_type === "remote" || /^remote/i.test(l.name || ""),
          posted: null, needDate: true, url: x.url, platform: "pinpoint", board: token, type: x.employment_type_text || "",
          department: (x.job && x.job.department && x.job.department.name) || "", kw: [],
        };
      });
    },
    async breezy(token) {
      const j = await getJson(`https://${token}.breezy.hr/json`);
      if (!Array.isArray(j)) return null;
      return j.filter((x) => x && x.id && x.url && x.name).map((x) => {
        const ls = Array.isArray(x.locations) && x.locations.length ? x.locations : [x.location].filter(Boolean);
        const locs = [...new Set(ls.map((l) => [l.city, l.country && l.country.id ? regionOf(l.country.id) : ""].filter(Boolean).join(", ") || l.name || "").filter(Boolean))];
        const det = ls.map((l) => (l.remote_details && l.remote_details.value) || "").join(" ");
        return {
          id: String(x.id), title: x.name, company: (x.company && x.company.name) || pretty(token), locations: locs, remote: ls.some((l) => l.is_remote) && !/hybrid/i.test(det),
          posted: time(x.published_date), url: x.url, platform: "breezy", board: token, type: (x.type && x.type.name) || "", department: x.department || "", kw: [],
        };
      });
    },
    // token: "{host}/{career site}". Newest first; the dates are days.
    async oracle(token) {
      const i = token.indexOf("/");
      const host = token.slice(0, i), site = token.slice(i + 1);
      const j = await getJson(`https://${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber=${encodeURIComponent(site)},limit=100,sortBy=POSTING_DATES_DESC`);
      const it = j && Array.isArray(j.items) ? j.items[0] : null;
      if (!it || !Array.isArray(it.requisitionList)) return null;
      return it.requisitionList.filter((x) => x && x.Id && x.Title).map((x) => {
        const locs = [...new Set([x.PrimaryLocation].concat((x.secondaryLocations || []).map((l) => l && l.Name)).filter(Boolean))];
        return {
          id: String(x.Id), title: String(x.Title).trim(), company: pretty(token), locations: locs, remote: /remote/i.test(x.WorkplaceType || ""),
          posted: time(x.PostedDate), dayPrecision: true, day: x.PostedDate || "", url: `https://${host}/hcmUI/CandidateExperience/en/sites/${site}/job/${x.Id}`, platform: "oracle", board: token,
          type: x.JobSchedule || "", department: x.JobFamily || "", kw: [],
        };
      });
    },
    // One company's Workable board (the site-wide Workable search misses companies it does not index).
    async workableco(token) {
      const j = await getJson(`https://apply.workable.com/api/v1/widget/accounts/${token}`);
      if (!j || !Array.isArray(j.jobs)) return null;
      return j.jobs.filter((x) => x && x.shortcode && x.url).map((x) => {
        const locs = [...new Set((x.locations && x.locations.length ? x.locations : [x]).map((l) => [l.city, l.region || l.state, l.country].filter(Boolean).join(", ")).filter(Boolean))];
        return {
          id: String(x.shortcode),
          title: x.title || "",
          company: j.name || pretty(token),
          locations: locs,
          remote: !!x.telecommuting,
          posted: time(x.published_on || x.created_at),
          ...(/^\d{4}-\d\d-\d\d$/.test(x.published_on || x.created_at || "") ? { dayPrecision: true, day: x.published_on || x.created_at } : {}),
          url: x.url,
          platform: "workable",
          board: token,
          type: x.employment_type || "",
          department: x.department || "",
          kw: [],
        };
      });
    },
  };
  // Workable's per-company boards follow the same on/off switch as Workable's search.
  const KIND_SITE = { workableco: "workable" };
  const kindOff = (off, kind) => off.has(kind) || (KIND_SITE[kind] && off.has(KIND_SITE[kind]));

  const ASHBY_GQL = "https://jobs.ashbyhq.com/api/non-user-graphql";
  async function ashbyHidden(token) {
    const q = "query ApiJobBoardWithTeams($organizationHostedJobsPageName: String!) { jobBoard: jobBoardWithTeams(organizationHostedJobsPageName: $organizationHostedJobsPageName) { teams { id name } jobPostings { id title teamId locationName workplaceType employmentType secondaryLocations { locationName } } } }";
    const r = await postJson(ASHBY_GQL + "?op=ApiJobBoardWithTeams", { operationName: "ApiJobBoardWithTeams", variables: { organizationHostedJobsPageName: token }, query: q });
    const b = r && r.data && r.data.jobBoard;
    if (!b || !Array.isArray(b.jobPostings)) return null;
    const teams = new Map((b.teams || []).map((t) => [t.id, t.name]));
    const dates = await knownDates("ashby", token);
    const out = b.jobPostings.filter((x) => x && x.id).map((x) => ({
      id: String(x.id),
      title: x.title || "",
      company: pretty(token),
      locations: [...new Set([x.locationName].concat((x.secondaryLocations || []).map((s) => s.locationName)).filter(Boolean))],
      remote: /remote/i.test(x.workplaceType || ""),
      posted: dates.get(String(x.id)) || null,
      url: `https://jobs.ashbyhq.com/${encodeURIComponent(token)}/${x.id}`,
      platform: "ashby",
      board: token,
      type: x.employmentType || "",
      department: teams.get(x.teamId) || "",
      kw: [],
    }));
    // The board gives no dates: each new job's page gives its date once.
    const pq = "query ApiJobPosting($organizationHostedJobsPageName: String!, $jobPostingId: String!) { jobPosting(organizationHostedJobsPageName: $organizationHostedJobsPageName, jobPostingId: $jobPostingId) { id publishedDate } }";
    await eachLimit(out.filter((x) => !x.posted), 4, async (x) => {
      const d = await postJson(ASHBY_GQL + "?op=ApiJobPosting", { operationName: "ApiJobPosting", variables: { organizationHostedJobsPageName: token, jobPostingId: x.id }, query: pq });
      const p = d && d.data && d.data.jobPosting;
      if (p) x.posted = time(p.publishedDate);
    });
    return out;
  }

  // ------------------------------------------------------------- workday --
  // Workday has no "list every job" API, but each company's career site has
  // a keyword search (the same one its own page uses), so it is asked per
  // searched keyword, filtered to the searched country when the site allows.
  // Countries each company was seen hiring in (searchBoostBoards.js: two-letter
  // codes, in the order of its board list). Used only for the reading order:
  // companies with jobs where you search first, so a slow site (Workday
  // answers about 3 requests a second) gives those before anything else.
  const EU_CC = "IE GB DE FR ES NL BE LU IT PT AT CH PL CZ SK HU RO BG GR HR SI SE DK NO FI EE LV LT CY MT IS".split(" ");
  function searchedCountries(locations) {
    const out = new Set();
    for (const l of Array.isArray(locations) ? locations : [locations]) {
      if (/\b(emea|europe|european union|eu|eea)\b/i.test(l || "")) EU_CC.forEach((c) => out.add(c));
      const c = l && api.countryOf(l);
      if (c) out.add(String(c).toUpperCase().replace("UK", "GB"));
    }
    return out;
  }
  let seenIn = null;
  function countriesOf(kind, token) {
    if (!seenIn) {
      seenIn = new Map();
      const all = root.LAZYAPPLY_BOARD_COUNTRIES || {};
      for (const k of Object.keys(all)) {
        const list = String(all[k]).split(",");
        (BASE_BOARDS[k] || []).forEach((t, i) => { if (list[i]) seenIn.set(k + ":" + t, list[i]); });
      }
    }
    const e = dir.map.get(boardId(kind, token));
    return (seenIn.get(kind + ":" + token) || "") + (e ? e.c : "");
  }
  // 0: hires there; 1: not known; 2: seen hiring only elsewhere.
  function nearRank(kind, token, ccs) {
    const s = countriesOf(kind, token);
    if (!s) return 1;
    for (let i = 0; i < s.length; i += 2) {
      const c = s.slice(i, i + 2);
      // "EU": it had a job open to all of Europe, EMEA or anywhere.
      if (ccs.has(c) || (c === "EU" && EU_CC.some((x) => ccs.has(x)))) return 0;
    }
    return 2;
  }
  // Companies that posted in the past week come first in each list
  // (searchBoostBoards.js, LAZYAPPLY_BUSY_BOARDS of them): on 28 Dec 2026 only
  // 48 of 1,743 Lever companies had posted in 24 hours, and a search read
  // hundreds of quiet ones before them. A company not in the list was learned
  // from a job just seen, so it counts as busy too.
  let quiet = null;
  function isQuiet(kind, token) {
    if (!quiet) {
      quiet = new Set();
      const busy = root.LAZYAPPLY_BUSY_BOARDS || {};
      for (const k of Object.keys(busy)) for (const t of (BASE_BOARDS[k] || []).slice(busy[k])) quiet.add(k + ":" + t);
    }
    const e = dir.map.get(boardId(kind, token));
    // For the checked list, only what was seen since counts: its own order was read from the boards themselves.
    if (e && e.d >= dir.day - DIR_FRESH_DAYS && (e.x || !baseHas(kind, token))) return false;
    if (quiet.has(kind + ":" + token)) return true;
    return !!e && !baseHas(kind, token);
  }
  let baseIds = null;
  function baseHas(kind, token) {
    if (!baseIds) { baseIds = new Set(); for (const k of Object.keys(BASE_BOARDS)) for (const t of BASE_BOARDS[k]) baseIds.add(boardId(k, t)); }
    return baseIds.has(boardId(kind, token));
  }
  // Busy ones that hire there, busy ones not known, then quiet ones that hire
  // there, busy ones elsewhere, and the other quiet ones.
  const READ_ORDER = [0, 1, 3, 2, 4, 5];
  function nearFirst(kind, tokens, ccs) {
    const near = ccs && ccs.size;
    const g = [[], [], [], [], [], []];
    for (const t of tokens) g[READ_ORDER[(isQuiet(kind, t) ? 3 : 0) + (near ? nearRank(kind, t, ccs) : 0)]].push(t);
    return [].concat(...g);
  }

  // "Remote / Pakistan" in a search of Ireland, the UK and Europe: remote, but
  // only for people there. Left out when every place it names is a country that
  // was not searched (the US and Canada stay: a plain "Remote" covers them).
  let countryNames = null;
  function namedCountry(text) {
    if (!countryNames) {
      countryNames = new Map();
      for (let i = 65; i < 91; i++) for (let k = 65; k < 91; k++) { const c = String.fromCharCode(i, k), n = countryName(c); if (n && n !== c) countryNames.set(norm(n), c); }
    }
    const parts = String(text || "").split(/[,|/]/).map(norm).filter(Boolean);
    for (const p of parts.reverse()) { if (countryNames.has(p)) return countryNames.get(p); }
    const c = api.countryOf(text);
    return c ? String(c).toUpperCase().replace("UK", "GB") : "";
  }
  function remoteElsewhere(j, ccs) {
    if (!ccs || !ccs.size || !j.locations.length) return false;
    const cs = j.locations.map(namedCountry);
    return cs.every((c) => c && c !== "US" && c !== "CA" && !ccs.has(c));
  }

  const REGION_TERMS = new Set(["emea","europe","eu","apac","asia","americas","north america","nordics","dach"]);

  function workdayAge(postedOn) {
    const t = String(postedOn || "").toLowerCase();
    if (!t) return null;
    if (/today|just posted|hour/.test(t)) return 0;
    if (/yesterday/.test(t)) return 1;
    const m = /(\d+)\+?\s*day/.exec(t);
    if (m) return /\+/.test(t) ? Math.max(35, Number(m[1]) + 5) : Number(m[1]);
    return null;
  }

  // Workday's rate limit covers all its companies together for one browser:
  // about 90 requests a second pass for a few seconds, then most are refused
  // (429). Every Workday request shares one pace instead: it starts at
  // WD_RATE a second, slows down and waits after a 429 (the request is tried
  // again, the company is not dropped), and speeds up again while answers
  // keep coming.
  const WD_RATE = 3; // Workday refuses most requests above about 3 a second from one address, across all its companies
  const WD_RATE_MIN = 1;
  const WD_RATE_MAX = 6;
  const WD_RETRIES = 3;
  const WD_LIST_MS = 120000; // a company list may keep loading this long across rounds
  const wdPace = { rate: WD_RATE, tokens: 0, last: Date.now(), until: 0, ok: 0, refused: 0 };
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  async function wdSlot(deadline) {
    for (;;) {
      const now = Date.now();
      if (deadline && now > deadline) return false;
      if (now < wdPace.until) {
        await nap(Math.min(wdPace.until - now, 400));
        continue;
      }
      wdPace.tokens = Math.min(wdPace.rate, wdPace.tokens + ((now - wdPace.last) * wdPace.rate) / 1000);
      wdPace.last = now;
      if (wdPace.tokens >= 1) {
        wdPace.tokens -= 1;
        return true;
      }
      await nap(Math.max(10, Math.ceil(((1 - wdPace.tokens) * 1000) / wdPace.rate)));
    }
  }
  const wdStats = { ok: 0 };
  function wdNote(status) {
    if (status >= 200 && status < 300) wdStats.ok++;
    if (status === 429) {
      wdPace.refused++;
      wdPace.ok = 0;
      wdPace.rate = Math.max(WD_RATE_MIN, wdPace.rate * 0.8);
      wdPace.tokens = 0;
      // Requests refused together count once; refusals in a row wait 1, 2, 4 ... 30 s.
      if (Date.now() >= wdPace.until) {
        wdPace.streak = Math.min(5, (wdPace.streak || 0) + 1);
        wdPace.until = Date.now() + Math.min(30000, 1000 * Math.pow(2, wdPace.streak - 1));
      }
    } else if (status >= 200 && status < 300 && ++wdPace.ok >= 25) {
      wdPace.ok = 0;
      wdPace.streak = 0;
      wdPace.rate = Math.min(WD_RATE_MAX, wdPace.rate + 4);
    }
  }

  async function postJson(url, body, deadline) {
    const wd = /\.myworkdayjobs\.com\//.test(url);
    if (!wd && paused(url)) return null;
    const until = deadline || Date.now() + 30000;
    for (let attempt = 0; attempt <= (wd ? WD_RETRIES : 0); attempt++) {
      if (wd && !(await wdSlot(until))) return null;
      if (!wd) await ghTurn(url);
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
      try {
        const r = await fetch(url, {
          method: "POST",
          signal: ctrl.signal,
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(body),
        });
        if (wd) {
          wdNote(r.status);
          if (r.status === 429) continue; // wait for the shared pace, then try again
        } else noteStatus(url, r.status);
        if (wd && /^(401|404|410|422)$/.test(String(r.status))) gone.add(url);
        if (!r.ok) return null;
        return await r.json();
      } catch (e) {
        return null;
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  }

  // Leaf facets of a Workday search answer (some are nested in groups).
  function workdayFacets(facets, out = []) {
    for (const f of facets || []) {
      if (!f || !Array.isArray(f.values)) continue;
      if (f.values.length && Array.isArray(f.values[0].values)) workdayFacets(f.values, out);
      else out.push(f);
    }
    return out;
  }

  // appliedFacets limiting the site to the searched location: {} when no
  // location was searched, undefined when unknown (filter by text instead),
  // or null when the site has no jobs there.
  async function workdayOrder(sites, loc) {
    const has = [], unknown = [];
    await Promise.all(sites.map(async (ts) => {
      const [tenant, site, wdn] = ts.split("/");
      const host = `${tenant}.${/^wd\d{1,3}$/.test(wdn || "") ? wdn : "wd5"}.myworkdayjobs.com`;
      const key = `boostwd:facets:${tenant}/${site}`;
      if (await cacheGet(key + ":gone", 7 * DAY)) return;
      if (!(await cacheGet(key, 7 * DAY))) return unknown.push(ts);
      const a = await workdayLocationFacets(tenant, site, loc, host); // from the saved copy
      if (a && Object.keys(a).length) has.push(ts);
      else if (a === undefined) unknown.push(ts);
    }));
    const at = new Map(sites.map((ts, i) => [ts, i])); // as they came: hiring there first
    const order = (a, b) => at.get(a) - at.get(b);
    return has.sort(order).concat(unknown.sort(order));
  }

  // Background map of every Workday company's offices, read slowly (about one
  // company a second, a pause as soon as Workday refuses) and kept 7 days, so a
  // search only asks the companies with an office where you search.
  const WD_MAP_ALARM = "lazyWorkdayOfficeMap";
  const WD_MAP_STEP = 60; // companies per run of the alarm
  const WD_MAP_GAP_MS = 1100;
  let wdMapping = null;
  // Workday counts requests per address over all its companies. On 28 Dec 2026
  // this map kept reading while jobs were being applied to: 181 of the 188
  // refused saves (403, "Something went wrong") came while it ran, and no
  // Workday application went through until it had finished.
  async function runOpen() {
    try {
      const x = await chrome.storage.local.get(["applicationState", "automationTabId", "lazyParallelRun"]);
      const st = x.applicationState, many = x.lazyParallelRun;
      const ids = many && many.active ? Object.keys(many.workers || {}).map(Number) : st && st.isAutomationActive && x.automationTabId ? [x.automationTabId] : [];
      if (many && many.active) return true;
      for (const id of ids) if (await chrome.tabs.get(id).catch(() => null)) return true;
    } catch (e) {}
    return false;
  }
  async function wdMapStep(isBusy) {
    if (wdMapping) return wdMapping;
    wdMapping = (async () => {
      const s = hasChrome && chrome.storage && chrome.storage.local;
      const pausedTill = s ? (await s.get("wdMapPausedTill")).wdMapPausedTill || 0 : 0;
      if (Date.now() < pausedTill || Date.now() < wdPace.until) return { ok: true, paused: true };
      if (await runOpen()) return { ok: true, paused: true, run: true };
      const learned = await getLearned();
      await loadDirectory();
      let all = boardsOf("workday", learned);
      // Companies hiring where you last searched are mapped first.
      try { const p = s && (await s.get("lazyLastSearchPlace")).lazyLastSearchPlace; if (p) all = nearFirst("workday", all, searchedCountries(String(p).split(" | "))); } catch (e) {}
      const todo = [];
      for (const ts of all) {
        const [tenant, site] = ts.split("/");
        const key = `boostwd:facets:${tenant}/${site}`;
        if ((await cacheGet(key + ":gone", 7 * DAY)) || (await cacheGet(key, 6 * DAY)) || (await cacheGet(key + ":wait", DAY))) continue;
        todo.push(ts);
        if (todo.length >= WD_MAP_STEP) break;
      }
      let read = 0, refused = 0, inRow = 0;
      for (const ts of todo) {
        if (isBusy && isBusy()) break; // a search is running: it has the pace to itself
        if (await runOpen()) break; // jobs are being applied to: Workday is theirs
        const [tenant, site, wdn] = ts.split("/");
        const host = `${tenant}.${/^wd\d{1,3}$/.test(wdn || "") ? wdn : "wd5"}.myworkdayjobs.com`;
        const key = `boostwd:facets:${tenant}/${site}`;
        let r = null;
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
        try {
          r = await fetch(`https://${host}/wday/cxs/${tenant}/${site}/jobs`, {
            method: "POST", signal: ctrl.signal, credentials: "omit",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ appliedFacets: {}, limit: 1, offset: 0, searchText: "" }),
          });
        } catch (e) {} finally { clearTimeout(timer); }
        if (r && r.status === 429) {
          refused++;
          if (++inRow >= 3) {
            if (s) await s.set({ wdMapPausedTill: Date.now() + 10 * 60000 });
            break;
          }
          await nap(WD_MAP_GAP_MS * 4);
          continue;
        }
        inRow = 0;
        if (r && /^(401|404|410|422)$/.test(String(r.status))) await cacheSet(key + ":gone", []);
        else if (r && r.ok) {
          try {
            const j = await r.json();
            const facets = workdayFacets(j.facets).map((f) => ({ p: f.facetParameter, d: f.descriptor || "", v: f.values.map((v) => [v.id, v.descriptor || ""]) }));
            await cacheSet(key, facets);
            read++;
          } catch (e) {}
        } else await cacheSet(key + ":wait", []); // refused or unreachable: not asked again every 2 minutes
        await nap(WD_MAP_GAP_MS);
      }
      return { ok: true, read, refused, left: Math.max(0, todo.length - read) };
    })();
    try { return await wdMapping; } finally { wdMapping = null; }
  }
  // How much of the map is done (for tests and the dashboard).
  async function wdMapProgress() {
    const learned = await getLearned();
    await loadDirectory();
    const all = boardsOf("workday", learned);
    let known = 0;
    for (const ts of all) {
      const [tenant, site] = ts.split("/");
      const key = `boostwd:facets:${tenant}/${site}`;
      if ((await cacheGet(key + ":gone", 7 * DAY)) || (await cacheGet(key, 7 * DAY))) known++;
    }
    return { known, total: all.length };
  }

  async function workdayLocationFacets(tenant, site, loc, wdHost = `${tenant}.wd5.myworkdayjobs.com`) {
    if (!loc) return {};
    if (loc.remoteOnly || !loc.terms.length) return undefined; // "Remote": filter by text instead
    const key = `boostwd:facets:${tenant}/${site}`;
    if (await cacheGet(key + ":gone", 7 * DAY)) return null;
    let facets = await cacheGet(key, 7 * DAY); // a site's office list rarely changes
    if (!facets) {
      const j = await postJson(`https://${wdHost}/wday/cxs/${tenant}/${site}/jobs`, {
        appliedFacets: {}, limit: 1, offset: 0, searchText: "",
      });
      if (!j) {
        if (!gone.has(`https://${wdHost}/wday/cxs/${tenant}/${site}/jobs`)) return undefined;
        await cacheSet(key + ":gone", []);
        return null;
      }
      facets = workdayFacets(j.facets).map((f) => ({
        p: f.facetParameter,
        d: f.descriptor || "",
        v: f.values.map((v) => [v.id, v.descriptor || ""]),
      }));
      await cacheSet(key, facets);
    }
    const exact = loc.terms.filter((t) => !REGION_TERMS.has(t) && t.length > 2);
    const usa = exact.some((t) => t === "united states" || t === "usa");
    const pick = (f, fn) => f.v.filter(([, d]) => fn(norm(d))).map(([id]) => id);
    // Country-level facets first, then the list of offices.
    const countryLike = facets.filter((f) => /countr|hierarchy1/i.test(f.p + " " + f.d));
    for (const f of countryLike) {
      const ids = pick(f, (d) => exact.includes(d) || (usa && d === "united states of america"));
      if (ids.length) return { [f.p]: ids };
    }
    const offices = facets.find((f) => f.p === "locations");
    if (offices) {
      const ids = offices.v
        .filter(([, raw]) => {
          return locationMatches([raw], false, { ...loc, terms: exact, regions: [], remote: false, needRemote: false, euro: false, stateRes: [] }) || (loc.stateRes || []).some((re) => re.test(raw));
        })
        .map(([id]) => id);
      if (ids.length) return { locations: ids.slice(0, 200) };
    }
    return countryLike.length || offices ? null : undefined;
  }

  // Newest jobs read per company when many keywords are searched at once (or
  // a short date window): up to 1000, stopping at the end of the date window.
  const WORKDAY_RECENT_PAGES = 50;

  async function searchWorkday(tenantSite, keywords, loc, deadline, win, onLate) {
    const [tenant, site, wdn] = tenantSite.split("/");
    const wdHost = `${tenant}.${/^wd\d{1,3}$/.test(wdn || "") ? wdn : "wd5"}.myworkdayjobs.com`;
    if (!tenant || !site) return [];
    const applied = await workdayLocationFacets(tenant, site, loc, wdHost);
    if (applied === null) return [];
    const filtered = !!(applied && Object.keys(applied).length);
    const out = [];
    // Many keywords or a short date window: read the company's newest jobs
    // once (Workday lists newest first when no keyword is given) and let the
    // title matching pick from them, instead of one search per keyword.
    const recent = keywords.length > 6 || (win && win <= 2 * DAY);
    if (recent) keywords = [""];
    const maxPages = recent ? WORKDAY_RECENT_PAGES : WORKDAY_PAGES;
    const wantDays = win ? Math.ceil(win / DAY) + 1 : Infinity;
    const maxAgeDays = [2, 4, 8, 32, 366].find((d) => d >= wantDays) || Infinity;
    for (const kw of keywords) {
      if (Date.now() > deadline) break;
      const key = `boostwd:${tenantSite}:${recent ? "*recent*" + maxAgeDays : norm(kw)}:${filtered ? JSON.stringify(applied) : ""}`;
      let list = await cacheGet(key);
      // Reads the company's list from Workday, until `until`; cached when complete.
      const fetchList = async (until) => {
        const list = [];
        let complete = true;
        // Page 0 first (it carries the total), then the rest in parallel
        // waves of WORKDAY_WAVE, stopping once a wave is past the date window.
        const fetchPage = (page) =>
          postJson(`https://${wdHost}/wday/cxs/${tenant}/${site}/jobs`, {
            appliedFacets: applied || {}, limit: WORKDAY_PAGE, offset: page * WORKDAY_PAGE, searchText: kw,
          }, until);
        const take = (j) => {
          let youngest = Infinity;
          for (const x of (j && j.jobPostings) || []) {
            if (!x || !x.title || !x.externalPath) continue;
            const age = workdayAge(x.postedOn);
            if (age !== null) youngest = Math.min(youngest, age);
            const place = String(x.locationsText || "");
            list.push({
              // The first bullet is the job id ("R0335153"), except on some
              // sites where it is the contract type ("Regular Employee"): then
              // the id comes from the link. Real ids stay as they were, since
              // "already applied" is checked by id.
              id: wdBulletId(x.bulletFields) || jobKey(`https://${wdHost}/en-US/${site}${x.externalPath}`),
              title: x.title,
              company: pretty(tenant),
              locations: !place.trim() || /^\d+ locations?$/i.test(place) ? [] : [place],
              pathPlace: (x.externalPath.split("/")[2] || "").replace(/-/g, " "),
              remote: REMOTE_RE.test(norm(place + " " + (x.remoteType || ""))),
              posted: age === null ? null : Date.now() - age * DAY,
              ageDays: age,
              url: `https://${wdHost}/en-US/${site}${x.externalPath}`,
              platform: "workday",
              board: tenantSite,
              type: x.timeType || "",
              kw: [],
              locFiltered: filtered,
              dayPrecision: true, // Workday only says "Posted Today / 3 Days Ago"
            });
          }
          return youngest;
        };
        const first = Date.now() > until ? null : await fetchPage(0);
        if (!first) complete = false;
        else {
          const total = first.total || 0;
          let youngest = take(first);
          const pages = Math.min(maxPages, Math.ceil(total / WORKDAY_PAGE));
          for (let start = 1; start < pages; start += WORKDAY_WAVE) {
            if (recent && youngest > maxAgeDays) break; // past the date window
            if (Date.now() > until) { complete = false; break; }
            const wave = [];
            for (let pg = start; pg < Math.min(pages, start + WORKDAY_WAVE); pg++) wave.push(fetchPage(pg));
            const res = await Promise.all(wave);
            if (res.some((r) => !r)) complete = false;
            youngest = Infinity;
            for (const r of res) if (r) youngest = Math.min(youngest, take(r));
            if (!complete) break;
          }
        }
        if (complete) await cacheSet(key, list);
        return list;
      };
      if (!list) {
        // An older saved copy answers now; a fresh one loads in the background.
        const stale = await cacheGet(key, STALE_MAX_MS);
        if (stale) {
          list = stale;
          const p = refreshLater(key, () => fetchList(Date.now() + 60000));
          if (onLate) onLate(p);
        } else {
          // One download per company list, shared by every round: a list
          // still loading when this round ends keeps loading, and the next
          // round uses it (it used to be thrown away and started again from
          // the first page each round, so big lists never finished and the
          // results came in a burst, then a trickle).
          let p = inflight.get(key);
          if (!p) {
            p = fetchList(Date.now() + WD_LIST_MS).catch(() => []);
            inflight.set(key, p);
            p.finally(() => inflight.delete(key));
          }
          const wait = deadline - Date.now();
          list = wait > 0 ? await Promise.race([p, nap(wait + 200).then(() => null)]) : null;
          if (!list) continue; // still loading: a later round picks it up
        }
      }
      out.push(...list);
    }
    return out;
  }

  // --------------------------------------------------------------- iCIMS --
  // iCIMS has no job API, but each company's career site answers a keyword
  // search with a plain page ({company}.icims.com/jobs/search?searchKeyword=).
  // Companies come from job links already seen (LazyApply's own results and
  // boolean searches read by serpHarvest.js) plus a few known ones.
  const ICIMS_SEED = ["careers-kinaxis", "careers-rws", "careers-linesight", "careers-axway", "careers-indeed", "careers-sig", "hubcareers-docusign", "globalcareers-atlassian", "emea-cookmedical", "emeacareers-trinseo", "careers-mrocorp", "careers-eimagine", "careerslit-libertymutual"];
  const ICIMS_KEYWORDS = 40; // keywords per company and search
  const ICIMS_PAGES = 5; // result pages per keyword (about 20 jobs each)
  const ICIMS_CC = { US: "United States", CA: "Canada", GB: "United Kingdom", UK: "United Kingdom", IE: "Ireland", IN: "India", DE: "Germany", FR: "France", NL: "Netherlands", ES: "Spain", PL: "Poland", PT: "Portugal", IT: "Italy", BE: "Belgium", CH: "Switzerland", AT: "Austria", SE: "Sweden", DK: "Denmark", NO: "Norway", FI: "Finland", CZ: "Czechia", RO: "Romania", HU: "Hungary", AU: "Australia", NZ: "New Zealand", SG: "Singapore", MX: "Mexico", BR: "Brazil", JP: "Japan", IL: "Israel", AE: "United Arab Emirates", PH: "Philippines", CR: "Costa Rica" };
  const unent = (s) => String(s || "").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  function icimsPlace(raw) {
    const t = unent(raw);
    const m = /^([A-Z]{2})-(.*)$/.exec(t);
    const out = [t];
    if (m && ICIMS_CC[m[1]]) out.push((m[2].replace(/^[A-Z]{2}-/, "").replace(/-/g, " ") + ", " + ICIMS_CC[m[1]]).replace(/^,\s*/, ""));
    return out;
  }
  function parseIcims(html, tenant) {
    const jobs = [];
    const re = new RegExp('href="(https://' + tenant.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '\\.icims\\.com/jobs/(\\d+)/[^"?]+/job)[^"]*"[^>]*?title="\\d+ - ([^"]*)"', "g");
    const hits = [];
    let m;
    while ((m = re.exec(html))) hits.push({ url: m[1], id: m[2], title: unent(m[3]), at: m.index, end: re.lastIndex });
    hits.forEach((h, i) => {
      const before = html.slice(i ? hits[i - 1].end : Math.max(0, h.at - 1500), h.at);
      const after = html.slice(h.end, i + 1 < hits.length ? hits[i + 1].at : h.end + 3000);
      const locRe = /field-label">\s*Location\s*<\/span>\s*<span[^>]*>([^<]+)</;
      const lm = locRe.exec(before.slice(-800)) || locRe.exec(after) || /Job Locations?[^<]*<\/[^>]+>\s*(?:<[^>]+>\s*)*([^<]{2,80})</.exec(after);
      const dm = /title="(\d{1,2}\/\d{1,2}\/\d{4}[^"]*)"/.exec(after);
      const loc = lm ? icimsPlace(lm[1]) : [];
      jobs.push({
        id: h.id,
        title: h.title,
        company: pretty(tenant.replace(/^(careers|jobs|uscareers|external|global|career)-/, "").replace(/-(careers|jobs)$/, "")),
        locations: loc,
        remote: REMOTE_RE.test(norm(loc.join(" ") + " " + (/Remote\s*<\/dt>\s*<dd[^>]*>\s*<span[^>]*>\s*Yes/i.test(after) ? "remote" : ""))),
        posted: dm ? Date.parse(dm[1]) || null : null,
        url: h.url,
        platform: "icims",
        board: tenant,
        kw: [],
      });
    });
    return jobs;
  }
  async function searchIcims(tenant, keywords, deadline, win) {
    const out = [];
    for (const kw of keywords.slice(0, ICIMS_KEYWORDS)) {
      if (Date.now() > deadline) break;
      const key = `boostic:${tenant}:${norm(kw)}`;
      let list = await cacheGet(key);
      if (!list) {
        list = [];
        let complete = true;
        for (let page = 0; page < ICIMS_PAGES; page++) {
          if (Date.now() > deadline) { complete = false; break; }
          const html = await getText(`https://${tenant}.icims.com/jobs/search?ss=1&in_iframe=1&searchKeyword=${encodeURIComponent(kw)}` + (page ? `&pr=${page}` : ""));
          if (html == null) { complete = page > 0; break; }
          const got = parseIcims(html, tenant);
          list.push(...got);
          if (got.length < 10) break;
        }
        if (complete) await cacheSet(key, list);
      }
      out.push(...list);
    }
    return win ? out.filter((x) => x.posted && Date.now() - x.posted <= win) : out;
  }

  // ------------------------------------------------------------ workable --
  // jobs.workable.com searches every company on Workable at once (the same
  // search its own site uses): one search per keyword, a few pages each,
  // newest dates kept. Applied to by workableAts.js on the job's own page.
  const WORKABLE_ENABLED = true;
  const WORKABLE_GAP_MS = 3000; // between two requests
  const WORKABLE_REST_MS = 60000; // after a refusal
  const stripHtml = (h) => String(h || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&amp;nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
  function workableJob(x) {
    if (!x || !x.id || !x.url || !x.title || (x.state && x.state !== "published")) return null;
    const c = x.company || {};
    const l = x.location || {};
    const locs = (Array.isArray(x.locations) && x.locations.length ? x.locations : [[l.city, l.subregion, l.countryName].filter(Boolean).join(", ")]).filter(Boolean);
    const slug = (/\/company\/[^/]+\/jobs-at-([a-z0-9-]+)/i.exec(c.url || "") || [])[1] || "";
    return {
      id: String(x.id),
      title: x.title,
      company: c.title || pretty(slug),
      locations: locs,
      remote: x.workplace === "remote",
      posted: time(x.created),
      url: x.url,
      platform: "workable",
      board: slug,
      type: x.employmentType || "",
      department: x.department || "",
      kw: skillSet(stripHtml([x.description, x.requirementsSection].join(" ")).slice(0, 20000)),
      ...textMark(time(x.created), [x.title, c.title, x.description, x.requirementsSection]),
    };
  }
  // What to ask Workable. It takes "every job of the last N days in this
  // place" with no keyword, 20 a page, and refuses more than about one request
  // every few seconds: 151 keywords x 4 places, six at a time, was refused
  // from the first second and brought nothing (28 Dec 2026). A search of a few
  // days reads the whole list of each place once and matches the titles here;
  // an older one asks per keyword, the first keywords first.
  function workableQueries(locations, keywords, win, remoteOnly) {
    const places = [], add = (p) => { if (!places.some((x) => norm(x) === norm(p))) places.push(p); };
    let remote = remoteOnly, anywhere = false;
    for (const l of locations || []) {
      const t = String(l || "").trim();
      if (!t) continue;
      if (ANYWHERE.has(norm(t))) { anywhere = true; continue; }
      if (/\bremote\b/i.test(t)) remote = true;
      const p = t.replace(/\b(fully|100%?|remote|hybrid|on-?site|only)\b/gi, "").replace(/^[\s,/()-]+|[\s,/()-]+$/g, "");
      if (!p) continue;
      // Workable does not know "EU" or "EMEA" and answers with the whole world.
      if (/^(eu|eea|emea|europe|european union)$/.test(norm(p))) add("Europe");
      else add(p);
    }
    const inEurope = (p) => { const c = api.countryOf(p); return !!c && EU_CC.includes(String(c).toUpperCase().replace("UK", "GB")); };
    // Named places first (short lists), then the region that holds them.
    const list = places.filter((p) => p !== "Europe").concat(places.includes("Europe") ? ["Europe"] : []);
    // "ireland" and "ie" are one request, and so are "United Kingdom" and "London".
    const whole = (p) => (/^[a-z]{2}$/i.test(p) ? p.toUpperCase().replace("UK", "GB") : AA_COUNTRY[norm(p)] || "");
    const land = (p) => whole(p) || api.countryOf(p) || "";
    const keepPlaces = list.filter((p, i) => !list.some((x, k) => k !== i && whole(x) && whole(x) === land(p) && (!whole(p) || k < i)));
    const days = win ? Math.max(1, Math.ceil(win / DAY)) : 0;
    const out = [];
    const all = (qs, pages) => out.push({ qs, pages });
    if (days && days <= 3) {
      for (const p of keepPlaces) all(`location=${encodeURIComponent(p)}&day_range=${days}${remoteOnly ? "&workplace=remote" : ""}`, p === "Europe" ? 40 : 15);
      if (remote || anywhere || !keepPlaces.length) all(`day_range=${days}${anywhere || (!remote && !keepPlaces.length) ? "" : "&workplace=remote"}`, 40);
      return out;
    }
    const wide = places.includes("Europe") ? ["Europe"].concat(keepPlaces.filter((p) => p !== "Europe" && !inEurope(p))) : keepPlaces.length ? keepPlaces : [""];
    for (const kw of keywords.slice(0, 60)) for (const p of wide.slice(0, 3)) all(`query=${encodeURIComponent(kw)}&location=${encodeURIComponent(p)}${days ? "&day_range=" + days : ""}${remoteOnly ? "&workplace=remote" : ""}`, 2);
    return out;
  }
  let wkNext = 0; // when Workable may be asked again
  let wkGap = WORKABLE_GAP_MS;
  let wkChain = Promise.resolve();
  // One Workable page, one request at a time, waiting its turn. A refusal is
  // waited out and asked again; it is never taken for "no jobs".
  function workablePage(qs, over) {
    const p = wkChain.then(async () => {
      for (let tries = 0; tries < 12 && !over(); tries++) {
        while (Date.now() < wkNext && !over()) await nap(Math.min(500, wkNext - Date.now()));
        if (over()) return null;
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
        let r = null, j = null;
        try { r = await fetch("https://jobs.workable.com/api/v1/jobs?" + qs, { signal: ctrl.signal, headers: { Accept: "application/json" } }); if (r.ok) j = await r.json(); } catch (e) {} finally { clearTimeout(timer); }
        if (j && Array.isArray(j.jobs)) { wkNext = Date.now() + wkGap; return j; }
        if (r && r.status === 429) { wkGap = Math.min(20000, Math.round(wkGap * 1.5)); wkNext = Date.now() + Math.max(WORKABLE_REST_MS, (Number(r.headers.get("retry-after")) || 0) * 1000); }
        else if (r && r.status >= 400 && r.status < 500) return null;
        else wkNext = Date.now() + 3000;
      }
      return null;
    });
    wkChain = p.catch(() => {});
    return p;
  }
  async function searchWorkable(queries, { win, over, accept, mine }) {
    // Saved pages first: they answer at once.
    const todo = [];
    for (const q of queries) {
      const got = await cacheGet(`boostwk2:${q.qs}`, 30 * 60000);
      if (got) await accept(fresh(got)); else todo.push(q);
    }
    function fresh(list) { return win ? list.filter((x) => x.posted && Date.now() - x.posted <= win) : list; }
    for (const q of todo) {
      if (over()) { mine.unread++; continue; }
      // Read part of the way last time: on from there.
      const part = await cacheGet(`boostwkp:${q.qs}`, 60 * 60000);
      const list = part ? part.list.slice() : [];
      let token = part ? part.token : "", complete = true;
      if (part) await accept(fresh(list));
      for (let page = part ? part.page : 0; page < q.pages; page++) {
        const j = await workablePage(q.qs + (token ? "&pageToken=" + encodeURIComponent(token) : ""), over);
        if (!j) { complete = false; break; }
        const got = j.jobs.map(workableJob).filter(Boolean);
        list.push(...got);
        await accept(fresh(got));
        token = j.nextPageToken || "";
        if (!token || j.jobs.length < 20) break;
        await cacheSet(`boostwkp:${q.qs}`, { list, token, page: page + 1 });
      }
      if (complete) { await cacheSet(`boostwk2:${q.qs}`, list); await cacheSet(`boostwkp:${q.qs}`, null); }
      else mine.unread++;
    }
    if (mine.unread) mine.state = "slow";
  }
  let icimsDownUntil = 0;
  async function icimsOffline(tenants) {
    if (Date.now() < icimsDownUntil) return true;
    for (const t of tenants.slice(0, 3)) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      try { await fetch(`https://${t}.icims.com/jobs/search?ss=1&in_iframe=1`, { signal: ctrl.signal, credentials: "omit" }); icimsDownUntil = 0; return false; } catch (e) {} finally { clearTimeout(timer); }
    }
    icimsDownUntil = Date.now() + 10 * 60000;
    return true;
  }

  // A board list older than CACHE_TTL_MS is still used (up to STALE_MAX_MS)
  // so the first search after a break answers at once from the saved copy,
  // while a fresh copy loads in the background for the next round. Each job
  // keeps its own posting time, so date filters stay exact.
  const STALE_MAX_MS = 48 * 3600 * 1000;
  const REFRESH_CONCURRENCY = 24;
  const refreshQueue = [];
  let refreshing = 0;
  // Resolves with what the refresh loaded (null: it failed).
  function refreshLater(key, run) {
    if (inflight.has(key)) return inflight.get(key);
    const queued = refreshQueue.find((q) => q[0] === key);
    if (queued) return queued[2];
    let done;
    const p = new Promise((r) => (done = r));
    refreshQueue.push([key, run, p, done]);
    pumpRefresh();
    return p;
  }
  function pumpRefresh() {
    while (refreshing < REFRESH_CONCURRENCY && refreshQueue.length) {
      const [key, run, , done] = refreshQueue.shift();
      if (inflight.has(key)) {
        inflight.get(key).then(done, () => done(null));
        continue;
      }
      refreshing++;
      const p = run().catch(() => null);
      inflight.set(key, p);
      p.finally(() => {
        p.then(done);
        inflight.delete(key);
        refreshing--;
        pumpRefresh();
      });
    }
  }

  const inflight = new Map();
  // freshMs: for minute / hour searches, a saved copy older than this cannot
  // hold the newest jobs, so the board is fetched again now (the old copy is
  // used only if the fetch does not answer within a few seconds).
  // Fetches a board now and saves it. null: it could not be read.
  async function fetchBoard(kind, token) {
    let jobs = await LOADERS[kind](token);
    if (!jobs && gone.has(boardUrl(kind, token))) jobs = []; // no such board: not asked again for a while
    if (jobs) await cacheSet(`boost:${kind}:${token}`, jobs);
    return jobs;
  }
  async function loadBoard(kind, token, freshMs, deadline) {
    const key = `boost:${kind}:${token}`;
    const cached = await cacheGet(key, freshMs || CACHE_TTL_MS);
    if (cached) return cached;
    const fetchFresh = async () => {
      return (await fetchBoard(kind, token)) || [];
    };
    if (freshMs) {
      const old = await cacheGet(key, STALE_MAX_MS);
      let p = inflight.get(key);
      if (!p) {
        p = fetchFresh().catch(() => null);
        inflight.set(key, p);
        p.finally(() => inflight.delete(key));
      }
      const wait = Math.max(500, Math.min(6000, (deadline || Date.now() + 6000) - Date.now() - 300));
      const got = await Promise.race([p, new Promise((res) => setTimeout(() => res(undefined), wait))]);
      return got || old || []; // no answer in time, or the fetch failed: the saved copy
    }
    if (inflight.has(key)) return inflight.get(key);
    const stale = await cacheGet(key, STALE_MAX_MS);
    if (stale) {
      refreshLater(key, fetchFresh);
      return stale;
    }
    const p = fetchFresh();
    inflight.set(key, p);
    try {
      return await p;
    } finally {
      inflight.delete(key);
    }
  }

  async function greenhouseSkills(job) {
    const key = `boostkw:gh:${job.board}:${job.id}`;
    const cached = await cacheGet(key, KW_TTL_MS);
    if (cached) return cached;
    const j = await getJson(`https://boards-api.greenhouse.io/v1/boards/${job.board}/jobs/${job.id}`);
    const kw = j && j.content ? skillSet(j.content) : [];
    if (j) await cacheSet(key, kw);
    return kw;
  }

  // Runs fn over items, `size` at a time, and returns at the deadline even if
  // some requests are still in flight: those finish in the background and
  // land in the cache, so the next search picks them up instantly.
  // Resolves true when every item was started and finished in time.
  async function runPool(items, size, deadline, fn) {
    let i = 0;
    let done = 0;
    const work = Promise.all(
      Array.from({ length: size }, async () => {
        while (i < items.length && Date.now() < deadline) {
          try {
            await fn(items[i++]);
          } catch (e) {}
          done++;
        }
      })
    );
    let timer;
    const late = new Promise((r) => (timer = setTimeout(r, Math.max(0, deadline - Date.now()) + 250)));
    await Promise.race([work, late]);
    clearTimeout(timer);
    return done >= items.length;
  }

  const SITE_AT_ONCE = { greenhouse: 40, ashby: 40, lever: SLOW_CONCURRENCY, rippling: 4, smartrecruiters: 8, teamtailor: 8, recruitee: 4, personio: 10, pinpoint: 5, breezy: 5, bamboohr: 6, oracle: 12, comeet: 3, workableco: 5 };
  // Big or slow lists of companies that post now and then: read again after three hours.
  const SLOW_NEWS = new Set(["teamtailor", "recruitee", "personio", "pinpoint", "breezy", "bamboohr", "oracle", "comeet", "smartrecruiters", "workableco"]);
  const SLOW_NEWS_MS = 3 * 3600000;
  async function loadAll(deadline, keep, freshMs, off) {
    const learned = await getLearned();
    await loadDirectory();
    off = off || (await getAtsOff());
    const out = [];
    let boards = 0;
    // Lever's lists carry every job's full text (often 1 MB or more per
    // company, ~2 s each), so in the shared queue they held up everything
    // behind them: Ashby started only after a minute or more. Lever now loads
    // in its own small pool beside the shared queue, and the quick sites
    // (Greenhouse, Ashby, Rippling) go through the shared queue first.
    // Greenhouse, with 6,000 companies at 14 a second, has its own queue too:
    // Ashby would never get its turn. Companies hiring where you last
    // searched are loaded first.
    const tasks = { fast: [], slow: [], gh: [] };
    const small = {}; // each smaller site has its own queue and pace: none holds up another
    let ccs = null;
    try { const p = hasChrome && (await chrome.storage.local.get("lazyLastSearchPlace")).lazyLastSearchPlace; if (p) ccs = searchedCountries(String(p).split(" | ")); } catch (e) {}
    for (const kind of ["greenhouse", "ashby", "rippling", ...Object.keys(LOADERS).filter((k) => !["greenhouse", "ashby", "rippling"].includes(k))]) {
      if (!LOADERS[kind] || kindOff(off, kind)) continue;
      const tokens = nearFirst(kind, boardsOf(kind, learned), ccs);
      boards += tokens.length;
      for (const t of tokens) (kind === "greenhouse" ? tasks.gh : SLOW_KINDS.has(kind) ? tasks.slow : SLOW_NEWS.has(kind) ? (small[kind] = small[kind] || []) : tasks.fast).push([kind, t]);
    }
    let unread = 0;
    const one = async ([kind, t]) => {
      if (SLOW_NEWS.has(kind)) {
        if (await cacheGet(`boost:${kind}:${t}`, isQuiet(kind, t) ? DAY : SLOW_NEWS_MS)) return;
        while (paused(boardUrl(kind, t) || "") && Date.now() < deadline) await nap(1000);
        if (Date.now() > deadline) { unread++; return; }
      }
      const list = await loadBoard(kind, t, freshMs, deadline);
      if (!list.length && paused(({ greenhouse: "https://boards-api.greenhouse.io/", lever: "https://api.lever.co/", ashby: "https://api.ashbyhq.com/", rippling: "https://api.rippling.com/" })[kind] || "")) unread++;
      for (const j of list) if (!keep || keep(j)) out.push(j);
    };
    const done = await Promise.all([runPool(tasks.fast, CONCURRENCY, deadline, one), runPool(tasks.slow, SLOW_CONCURRENCY, deadline, one), runPool(tasks.gh, 40, deadline, one), ...Object.keys(small).map((k) => runPool(small[k], SITE_AT_ONCE[k] || 4, deadline, one))]);
    return { jobs: out.slice(), boards, complete: done.every(Boolean) && !unread };
  }

  // Loads every board into the cache in the background while the dashboard
  // is open, so searches read from the cache instead of the network. At most
  // once every WARM_EVERY_MS; boards already fresh in the cache are skipped.
  const WARM_EVERY_MS = 20 * 60 * 1000;
  let warming = null;
  async function warmUp() {
    if (warming) return warming;
    warming = (async () => {
      const s = hasChrome && chrome.storage.session;
      try {
        const last = s ? (await s.get("boostWarmAt")).boostWarmAt : 0;
        if (last && Date.now() - last < WARM_EVERY_MS) return { ok: true, skipped: true };
        if (s) await s.set({ boostWarmAt: Date.now() });
      } catch (e) {}
      await pruneCache();
      const t0 = Date.now();
      const fresh = [];
      const since = Date.now() - 3 * DAY;
      const { boards, complete } = await loadAll(Date.now() + 150000, (j) => {
        if (j.platform === "greenhouse" && j.kw === null && j.posted > since && [...titleWords(j)].some((w) => TECHNICAL_TITLE.has(w))) fresh.push(j);
        return false;
      }, 2 * 3600000); // what was read in the past two hours is kept, so each round goes on where the last one stopped
      // Descriptions of new technical jobs, so skill searches ("python",
      // "sql") match from the cache. Cached for KW_TTL_MS; newest first.
      fresh.sort((a, b) => b.posted - a.posted);
      // Workable's lists for the places last searched, a page now and then: it
      // allows so few requests that a search alone could not read them in time.
      if (WORKABLE_ENABLED && !(await getAtsOff()).has("workable")) {
        try {
          const last = hasChrome ? (await chrome.storage.local.get("lazyLastSearchPlace")).lazyLastSearchPlace : "";
          if (last) searchWorkable(workableQueries(String(last).split(" | "), [], DAY, false), { win: DAY, over: () => Date.now() - t0 > 18 * 60000, accept: async () => {}, mine: { unread: 0 } }).catch(() => {});
        } catch (e) {}
      }
      const list = fresh.slice(0, 4000);
      await runPool(list, 16, Date.now() + 150000, async (j) => {
        j.kw = await greenhouseSkills(j);
      });
      // AIHawk's database: the last 3 days' files into the cache, so searches start from it.
      let dbFiles = 0;
      try {
        if (!(await getAtsOff()).has("aihawkdb")) {
          // Further back when the dashboard was not open for a while, so no
          // company named meanwhile is missed.
          await loadDirectory();
          const away = dir.cover ? Date.now() - dir.cover : 0;
          dbFiles = (await searchDb(Math.max(3 * DAY, Math.min(30 * DAY, away)), Date.now() + 120000, new Set(), () => false)).files;
        }
      } catch (e) {}
      return { ok: true, boards, complete, details: list.length, dbFiles, ms: Date.now() - t0 };
    })();
    try {
      return await warming;
    } finally {
      warming = null;
    }
  }

  // ------------------------------------------------- AIHawk job database --
  // AIHawk (github.com/feder-cr/Jobs_Applier_AI_Agent, MIT) publishes one
  // merged database of public job postings from 37 open sources, rebuilt every
  // five hours, on Hugging Face (datasets/feder-cr/jobs): about 5.7 million
  // postings of the last 30 days, in files of 50,000, newest first. Only the
  // columns needed here are read (2 MB a file instead of 25: no descriptions),
  // only the files the search's days need, and only postings on the sites
  // LazyApply applies on are kept. Each file is kept in IndexedDB for its build,
  // so the next search in the same five hours reads nothing from the network.
  // Postings belong to their employers; see the dataset's data-sources list.
  const DB_MANIFEST = "https://huggingface.co/datasets/feder-cr/jobs/resolve/main/library/manifest.json";
  const DB_MANIFEST_TTL = 30 * 60 * 1000;
  const DB_FILE_TTL = 12 * 3600 * 1000;
  const DB_DEFAULT_DAYS = 15; // AIHawk's own default; "any time" searches look this far back
  // Each file holds about 12 hours of jobs: a month needs about 60 of them.
  // Only six columns are read, and a file whose content is already saved is
  // never read again, so after the first search only the newest files load.
  const DB_MAX_FILES = 300;
  const DB_OLD_FILE_TTL = 8 * DAY; // a file of past days does not change
  const DB_AT_ONCE = 2; // each file is decoded in one go: more at once holds up the answers
  const DB_COLUMNS = ["url", "title", "company", "location", "country", "posted_at"];
  let dbManifest = null;
  let dbManifestAt = 0;
  const dbInflight = new Map();
  let regionName = null;
  try { regionName = new Intl.DisplayNames(["en"], { type: "region" }); } catch (e) {}
  const countryName = (c) => {
    const k = String(c || "").toUpperCase();
    if (!/^[A-Z]{2}$/.test(k)) return "";
    try { return (regionName && regionName.of(k)) || ""; } catch (e) { return ""; }
  };

  // Job sites atsMulti.js fills that have no list of their own to read: their
  // jobs come from the database. Sites that ask for an account, a password or
  // a code first (SuccessFactors, Taleo, BrassRing, ADP, Avature, JobScore,
  // isolved) are not here, nor is Gem (its page has no form to fill): a run
  // could only skip them.
  const MORE_SITES = [
    ["manatal", /^(www\.)?careers-page\.com$/], ["join", /^(www\.)?join\.com$/], ["softgarden", /\.softgarden\.(io|de)$/],
    ["zohorecruit", /\.zohorecruit\.(com|eu|in|ca|com\.au)$/], ["trakstar", /\.hire\.trakstar\.com$/], ["catsone", /\.catsone\.com$/],
    ["freshteam", /\.freshteam\.com$/], ["hiringthing", /\.hiringthing\.com$/], ["traffit", /\.traffit\.com$/], ["clearcompany", /\.(clearcompany|hrmdirect)\.com$/],
    ["careerplug", /\.careerplug\.com$/], ["gusto", /^jobs\.gusto\.com$/], ["hibob", /\.careers\.hibob\.com$/],
    ["jobylon", /^emp\.jobylon\.com$/], ["kula", /^careers\.kula\.ai$/], ["polymer", /^jobs\.polymer\.co$/], ["teamdash", /\.teamdash\.com$/],
    ["heyrecruit", /\.heyrecruit\.de$/], ["hrmanager", /^candidate\.hr-manager\.net$/], ["ripplehire", /\.ripplehire\.com$/],
    ["gohire", /^(jobs|app)\.gohire\.io$/], ["revolutpeople", /\.(revolutpeople|people-jobs)\.com$/],
  ];
  const OWN_TICK = new Set(["manatal", "join", "softgarden", "zohorecruit"]);
  const SMALL_SITES = new Set(MORE_SITES.map((x) => x[0]).filter((k) => !OWN_TICK.has(k)));
  // The tick box ("Job sites to search") and the count a site belongs to.
  const tickOf = (k) => KIND_SITE[k] || (SMALL_SITES.has(k) ? "moresites" : k);
  function moreSite(u) {
    const hit = MORE_SITES.find(([, re]) => re.test(u.hostname));
    if (!hit) return null;
    const p = u.pathname.split("/").filter(Boolean);
    if (!p.length) return null; // the front page, not a posting
    const first = p[0] === "companies" ? p[1] : p[0];
    return [hit[0], (/^(www|jobs|emp|careers|candidate|app)\./.test(u.hostname) || hit[0] === "manatal" || hit[0] === "join" ? first || hit[0] : u.hostname.split(".")[0]).toLowerCase()];
  }

  // The site a posting is on, when LazyApply applies on it: [kind, board] or null.
  function dbSite(url) {
    let u;
    try { u = new URL(url); } catch (e) { return null; }
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (u.hostname === "apply.workable.com") {
      const p = u.pathname.split("/").filter(Boolean);
      return p[0] && p[1] === "j" ? ["workable", p[0].toLowerCase()] : null;
    }
    const more = moreSite(u);
    if (more) return more;
    const b = boardFromUrl(url);
    if (!b) {
      // Sites whose forms atsMulti.js fills and that need no account.
      const m = /(^|\.)applytojob\.com$/.test(u.hostname) ? "jazzhr" : /(^|\.)jobvite\.com$/.test(u.hostname) ? "jobvite" : /(^|\.)paylocity\.com$/.test(u.hostname) ? "paylocity" : /^jobs\.dayforcehcm\.com$/.test(u.hostname) ? "dayforce" : "";
      return m ? [m, m === "jazzhr" ? u.hostname.split(".")[0] : (u.pathname.split("/").filter((x) => x && !/^([a-z]{2}(-[A-Z]{2})?|Recruiting|Jobs|Details)$/.test(x))[0] || m).toLowerCase()] : null;
    }
    // A Workday link must name a posting, not only the company's board.
    if (b.kind === "workday" && !/\/job\/[^/]+\/[^/]+/.test(u.pathname)) return null;
    return [b.kind, b.token];
  }

  async function dbGetManifest() {
    if (dbManifest && Date.now() - dbManifestAt < DB_MANIFEST_TTL) return dbManifest;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const r = await fetch(DB_MANIFEST, { signal: ctrl.signal, credentials: "omit" });
      if (!r.ok) return dbManifest;
      const m = await r.json();
      if (m && Array.isArray(m.chunks) && m.base_url && m.build) {
        dbManifest = m;
        dbManifestAt = Date.now();
      }
    } catch (e) {
    } finally {
      clearTimeout(timer);
    }
    return dbManifest;
  }

  // One file's postings on LazyApply's sites, as compact rows:
  // [url, title, company, location, country, postedMs]. Cached per build.
  async function dbFile(m, chunk) {
    // Saved by what the file holds (its time span and size), not by the day's
    // build: the same past file keeps its name only for a day.
    const key = `boostdb3:${chunk.oldest}|${chunk.newest}|${chunk.rows}`;
    const settled = Date.now() - (Date.parse(String(chunk.newest) + "Z") || 0) > 2 * DAY;
    const got = hasIDB ? await idbGet(key) : undefined;
    if (got && Date.now() - got.at < (settled ? DB_OLD_FILE_TTL : DB_FILE_TTL) && Array.isArray(got.v)) { await dirFromRows(key, got.v); return got.v; }
    if (dbInflight.has(key)) return dbInflight.get(key);
    const p = (async () => {
      const PQ = root.LazyParquet;
      if (!PQ) return [];
      const file = await PQ.asyncBufferFromUrl({ url: m.base_url + "/" + chunk.name, requestInit: { credentials: "omit" } });
      const rows = await PQ.parquetReadObjects({ file, columns: DB_COLUMNS, compressors: PQ.compressors });
      const out = [];
      for (const r of rows) {
        if (!r || !r.url || !r.title || !dbSite(r.url)) continue;
        const t = r.posted_at instanceof Date ? r.posted_at.getTime() : Date.parse(r.posted_at || "") || 0;
        out.push([String(r.url), String(r.title), String(r.company || ""), String(r.location || ""), String(r.country || ""), t]);
      }
      if (hasIDB) await idbSet(key, { at: Date.now(), v: out });
      await dirFromRows(key, out);
      return out;
    })().catch(() => []);
    dbInflight.set(key, p);
    try {
      return await p;
    } finally {
      dbInflight.delete(key);
    }
  }

  function dbJob(row) {
    const [url, title, company, location, country, posted] = row;
    const site = dbSite(url);
    if (!site) return null;
    const cn = countryName(country);
    const place = [location, cn && !norm(location).includes(norm(cn)) ? cn : ""].filter(Boolean).join(", ");
    return {
      id: jobKey(url),
      title,
      // Some sources give the board's own key ("aztecgroup/wd103/external", "lawhive"): its name instead.
      company: !company || /^[a-z0-9_-]+\/wd\d+\//i.test(company) || (company === company.toLowerCase() && !/\s/.test(company))
        ? pretty(site[1].split("/")[0])
        : company,
      locations: place ? [place] : [],
      remote: REMOTE_RE.test(norm(location)),
      posted: posted || 0,
      url,
      platform: site[0],
      board: site[1],
      type: "",
      department: "",
      kw: [], // no description read: matched by title, place and date only
      fromDb: true,
    };
  }

  /**
   * Postings from AIHawk's database inside the window, for which keep(job) is true.
   * Files not read by the deadline go on loading into the cache for the next search.
   */
  async function searchDb(win, deadline, off, keep, live) {
    const m = await dbGetManifest();
    if (!m || !root.LazyParquet) return { jobs: [], files: 0, complete: false };
    const builtAt = Date.parse(m.built_at) || Date.now();
    const since = builtAt - (win || DB_DEFAULT_DAYS * DAY) - DAY; // a day's margin: dates are the source's
    const files = m.chunks
      .filter((c) => c && c.name && !c.titles_only && Date.parse(String(c.newest) + "Z") >= since)
      .slice(0, DB_MAX_FILES);
    const out = [];
    if (live) { live.jobs = out; live.files = files.length; }
    const seen = new Set();
    const done = await runPool(files, DB_AT_ONCE, deadline, async (c) => {
      let n = 0;
      for (const row of await dbFile(m, c)) {
        // Let timers and answers through: matching a file used to freeze the search.
        if (++n % 2000 === 0) await new Promise((r) => setTimeout(r, 0));
        if (seen.has(row[0])) continue;
        seen.add(row[0]);
        const j = dbJob(row);
        if (j && !off.has(tickOf(j.platform)) && keep(j)) out.push(j);
      }
    });
    if (done && builtAt > dir.cover) { dir.cover = builtAt; dir.dirty = true; }
    await saveDirectory();
    return { jobs: out, files: files.length, complete: done, build: m.build };
  }

  // ------------------------------------------------------------ AI Apply --
  // AI Apply's job catalogue (fresh every day, with each job's real employer
  // link and job site), read with the user's own aiapply.co sign-in in this
  // browser. Signed out, or the site says no: nothing is added, nothing breaks.
  const AA_PAGE = 50;
  const AA_PAGES = 4; // up to 200 jobs per keyword
  const AA_KEYWORDS = 6;
  const AA_COUNTRY = {
    ireland: "IE", "united kingdom": "GB", uk: "GB", england: "GB", scotland: "GB", wales: "GB", "united states": "US", usa: "US", us: "US",
    canada: "CA", germany: "DE", france: "FR", netherlands: "NL", spain: "ES", italy: "IT", portugal: "PT", poland: "PL", sweden: "SE",
    denmark: "DK", norway: "NO", finland: "FI", belgium: "BE", austria: "AT", switzerland: "CH", luxembourg: "LU", hungary: "HU",
    "czech republic": "CZ", czechia: "CZ", romania: "RO", greece: "GR", estonia: "EE", latvia: "LV", lithuania: "LT", croatia: "HR",
    slovakia: "SK", slovenia: "SI", bulgaria: "BG", malta: "MT", cyprus: "CY", iceland: "IS", australia: "AU", india: "IN", singapore: "SG",
  };
  const AA_NAME = { IE: "Ireland", GB: "United Kingdom", US: "United States" };
  // Job sites the extension applies on, known by their links.
  const AA_SITES = [
    ["teamtailor", /(^|\.)teamtailor\.com$/], ["smartrecruiters", /(^|\.)smartrecruiters\.com$/], ["bamboohr", /(^|\.)bamboohr\.com$/],
    ["jazzhr", /(^|\.)applytojob\.com$/], ["successfactors", /(^|\.)(sapsf|successfactors)\.(com|eu)$/], ["recruitee", /(^|\.)recruitee\.com$/],
    ["oracle", /(^|\.)(oraclecloud\.(com|eu)|careers\.oracle\.com)$/], ["breezy", /(^|\.)breezy\.hr$/], ["paylocity", /(^|\.)paylocity\.com$/],
    ["dayforce", /(^|\.)dayforcehcm\.com$/], ["adp", /(^|\.)adp\.com$/], ["ukg", /(^|\.)(ultipro|ukg)\.(com|net)$/], ["careerplug", /(^|\.)careerplug\.com$/],
    ["manatal", /(^|\.)careers-page\.com$/], ["jobvite", /(^|\.)jobvite\.com$/], ["personio", /(^|\.)personio\.(de|com)$/], ["taleo", /(^|\.)taleo\.net$/],
    ["amazon", /^(www\.)?amazon\.jobs$/], ["meta", /^(www\.)?metacareers\.com$/], ["workday", /\.myworkdaysite\.com$/],
  ];
  function aaSite(url) {
    const known = dbSite(url);
    if (known) return known;
    let u;
    try { u = new URL(url); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    const hit = AA_SITES.find(([, re]) => re.test(u.hostname));
    return hit ? [hit[0], u.hostname.split(".")[0].toLowerCase()] : null;
  }
  // Every place word of a country ("dublin", "cork") gives that country.
  let aaPlaces = null;
  function aaPlace(t) {
    if (!aaPlaces) {
      aaPlaces = {};
      for (const [name, cc] of Object.entries(AA_COUNTRY)) {
        if (name.length < 4) continue;
        try { for (const w of compileLocation([name]).terms) if (w.length > 3 && !aaPlaces[w]) aaPlaces[w] = cc; } catch (e) {}
      }
    }
    return aaPlaces[t] || null;
  }
  function aaCountry(loc) {
    if (!loc || loc.remoteOnly) return null;
    for (const t of loc.terms || []) if (AA_COUNTRY[t]) return AA_COUNTRY[t];
    for (const t of loc.terms || []) { const cc = aaPlace(t); if (cc) return cc; }
    if (loc.wantsUS) return "US";
    return null;
  }
  function aaJob(h) {
    const url = String((h && (h.url || h.apply_url)) || "").trim();
    const site = url && aaSite(url);
    if (!site || !h.title) return null;
    const place = String(h.full_location || h.location || "").trim();
    const posted = time(h.posted_at) || time(h.created_at);
    return {
      id: jobKey(url), title: String(h.title), company: String(h.company_name || h.company || pretty(site[1])),
      locations: place ? [place] : [], remote: h.is_remote === true || /remote/i.test(String(h.work_arrangement || "")) || REMOTE_RE.test(norm(place)),
      posted: posted || 0, url, platform: site[0], board: site[1], type: Array.isArray(h.hours) ? h.hours.join(", ") : String(h.hours || ""),
      department: String(h.department || "").replace(/_/g, " "), kw: Array.isArray(h.skills) ? h.skills.map(norm) : [], fromAiApply: true,
    };
  }
  let aaSignedOut = 0; // when aiapply.co last said "not signed in"
  let aaWaitUntil = 0; // AI Apply's daily search allowance used up until then
  // Several places picked: one AI Apply search per country among them (at most
  // 4), so a second country is not left out. One place: as before.
  function aaCountries(locations, loc) {
    const list = (locations || []).map((l) => String(l || "").trim()).filter(Boolean);
    if (list.length < 2) return [aaCountry(loc)];
    const out = [];
    for (const l of list) {
      const one = compileLocation([l]);
      // A region ("Europe", "EMEA") is not one country: all countries.
      const cc = one && !REGIONS[norm(l)] && !/^(emea|eu|european union)$/.test(norm(l)) ? aaCountry(one) : null;
      if (!out.includes(cc)) out.push(cc);
    }
    // A place with no country of its own ("Remote", "Europe") searches all countries.
    return out.includes(null) ? [null] : out.slice(0, 4);
  }
  async function searchAiApply(keyword, loc, deadline, win, ccFor) {
    if (Date.now() - aaSignedOut < 10 * 60000 || Date.now() < aaWaitUntil) return [];
    const cc = ccFor !== undefined ? ccFor : aaCountry(loc);
    const key = `boostaa:${norm(keyword)}:${cc || "any"}:${loc && loc.remoteOnly ? 1 : 0}`;
    let hits = await cacheGet(key);
    if (!hits) {
      hits = [];
      for (let page = 0; page < AA_PAGES && Date.now() < deadline; page++) {
        const qs = new URLSearchParams({ offset: String(page * AA_PAGE), limit: String(AA_PAGE), search: keyword, sort: "desc" });
        if (cc) { qs.set("countryCode", cc); qs.set("country", AA_NAME[cc] || ""); }
        if (loc && loc.remoteOnly) qs.set("remote", "true");
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
        let d = null;
        try {
          const r = await fetch("https://aiapply.co/api/jobs?" + qs, { signal: ctrl.signal, credentials: "include", headers: { Accept: "application/json" } });
          if (r.status === 401 || r.status === 403 || r.redirected) { aaSignedOut = Date.now(); break; }
          // AI Apply's daily search allowance (750 a day per account) is used up: wait for its reset.
          if (r.status === 429) { aaWaitUntil = Date.now() + Math.min(24 * 3600, Number(r.headers.get("retry-after")) || 3600) * 1000; break; }
          d = await r.json().catch(() => null);
          // Same limit answered as a plain error: "Daily limit for job searches reached".
          if (d && d.status === "error" && /daily limit|limit .*reached|too many/i.test(String(d.message || ""))) { aaWaitUntil = Date.now() + 3600 * 1000; break; }
          if (!r.ok) d = null;
        } catch (e) {
        } finally { clearTimeout(timer); }
        const got = (d && d.data && Array.isArray(d.data.hits) && d.data.hits) || [];
        hits.push(...got.map((h) => ({ url: h.url, title: h.title, company_name: h.company_name, full_location: h.full_location, is_remote: h.is_remote,
          work_arrangement: h.work_arrangement, posted_at: h.posted_at, created_at: h.created_at, hours: h.hours, department: h.department, skills: h.skills, ats: h.ats })));
        if (got.length < AA_PAGE) break;
      }
      if (hits.length) await cacheSet(key, hits);
    }
    const out = hits.map(aaJob).filter(Boolean);
    return win ? out.filter((x) => !x.posted || Date.now() - x.posted <= win) : out;
  }

  // --------------------------------------------------------------- search --
  const BOARD_LABEL = { greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby", rippling: "Rippling", smartrecruiters: "SmartRecruiters", workday: "Workday", workable: "Workable", icims: "iCIMS", teamtailor: "Teamtailor", bamboohr: "BambooHR", comeet: "Comeet", jazzhr: "JazzHR", successfactors: "SuccessFactors", recruitee: "Recruitee", oracle: "Oracle Cloud", breezy: "Breezy", paylocity: "Paylocity", dayforce: "Dayforce", adp: "ADP", ukg: "UKG", careerplug: "CareerPlug", manatal: "Manatal", jobvite: "Jobvite", personio: "Personio", taleo: "Taleo", pinpoint: "Pinpoint", softgarden: "softgarden", join: "JOIN", zohorecruit: "Zoho Recruit", trakstar: "Trakstar", catsone: "CATS", freshteam: "Freshteam", hiringthing: "HiringThing", traffit: "Traffit", clearcompany: "ClearCompany", gem: "Gem", gusto: "Gusto", hibob: "HiBob", jobylon: "Jobylon", kula: "Kula", polymer: "Polymer", teamdash: "Teamdash", heyrecruit: "heyrecruit", hrmanager: "HR Manager", ripplehire: "RippleHire", gohire: "GoHire", revolutpeople: "Revolut People", amazon: "Amazon Jobs", meta: "Meta Careers" };

  // "Posted 42 min ago" / "Posted 5 h ago" / "Posted 3 days ago"
  function postedAgo(j) {
    if (!j.posted) return "";
    const ms = Math.max(0, Date.now() - j.posted);
    if (j.dayPrecision) {
      const d = Math.round(ms / DAY);
      return d <= 0 ? "Posted today" : d === 1 ? "Posted yesterday" : `Posted ${d} days ago`;
    }
    const min = Math.round(ms / 60000);
    if (min < 60) return `Posted ${Math.max(1, min)} min ago`;
    if (min < 48 * 60) return `Posted ${Math.floor(min / 60)} h ${min % 60} min ago`;
    return `Posted ${Math.round(ms / DAY)} days ago`;
  }

  /**
   * Which of these job titles match the searched keywords? Used to drop
   * off-topic results from LazyApply's own server search.
   * @returns {boolean[]} one flag per title
   */
  function filterTitles(keywordList, jobTitles, texts) {
    const compiled = splitKeywords(keywordList).map(compileTitle).filter((m) => m.core.length || m.wantsRole);
    if (!compiled.length) return (jobTitles || []).map(() => true);
    const textTitles = compiled.filter(textWorthy);
    const idx = Array.isArray(texts) && textTitles.length ? textIndex(textTitles.map((m) => m.raw)) : null;
    return (jobTitles || []).map((t, i) => {
      const job = { title: String(t || ""), kw: [] };
      return compiled.some((m) => matchScore(job, m) > 0) || !!(idx && textFits(job, textTitles) && textHit(plainText(t + " " + (texts[i] || "")), idx));
    });
  }

  /**
   * Location and Additional Filters for jobs from LazyApply's own server
   * (which also brings the iCIMS jobs). A job with no location field is
   * placed by its description ("Job Locations US-NE | US-Remote"); with a
   * location searched and no place found in either, it is left out.
   * @param {{title:string, location?:string, description?:string, employment_type?:string}[]} jobs
   * @returns {boolean[]} one flag per job
   */
  function filterJobs(jobs, filters, locations) {
    const f = compileFilters(filters);
    const loc = compileLocation(locations);
    const remoteWanted = !!(f && f.workType === "remote" && loc);
    return (jobs || []).map((j) => {
      if (!j) return true;
      const place = String(j.location || "").trim() || (loc ? String(j.description || "").trim() : "");
      if (loc && !place) return false;
      const job = { title: j.title || "", locations: place ? [place] : [], remote: REMOTE_RE.test(norm(place)), type: j.employment_type || "" };
      if (loc && place && !locationMatches(job.locations, job.remote, loc) && !(remoteWanted && job.remote && remoteOpenTo(job, loc))) return false;
      return filtersAllow(job, f);
    });
  }

  function wdBulletId(b) {
    const v = String((b && b[0]) || "").trim();
    return v && /\d/.test(v) && !/\s/.test(v) ? v : "";
  }

  // One key per job, whichever of its links is used.
  function jobKey(u) {
    const s = String(u || "").trim();
    let m = /greenhouse\.io\/.*?[?&]for=([^&#]+).*?[?&]token=(\d+)/i.exec(s) || /greenhouse\.io\/([^/?#]+)\/jobs\/(\d+)/i.exec(s);
    if (m) return "gh:" + m[1].toLowerCase() + ":" + m[2];
    m = /[?&]gh_jid=(\d+)/i.exec(s);
    if (m) return "gh::" + m[1];
    m = /lever\.co\/([^/?#]+)\/([0-9a-f-]{36})/i.exec(s);
    if (m) return "lever:" + m[2].toLowerCase();
    m = /ashbyhq\.com\/([^/?#]+)\/([0-9a-f-]{36})/i.exec(s);
    if (m) return "ashby:" + m[2].toLowerCase();
    m = /jobs\.workable\.com\/view\/([A-Za-z0-9]+)/.exec(s);
    if (m) return "wk:" + m[1];
    m = /\/\/([^./]+)\.wd\d+\.myworkdayjobs\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/?#]+)\/job\/.*?_([A-Za-z0-9-]+?)(?:-\d)?(?:[/?#]|$)/i.exec(s);
    if (m) return "wd:" + m[1].toLowerCase() + ":" + m[3].toLowerCase();
    return s.split("#")[0].replace(/\/(apply|application)\/?$/i, "").replace(/\/$/, "").toLowerCase();
  }

  function splitKeywords(list) {
    return [...new Set(
      (Array.isArray(list) ? list : [list])
        .flatMap((t) => String(t || "").split(/[,;|\n]+/))
        .map((t) => t.replace(/\s+/g, " ").trim())
        .filter(Boolean)
    )];
  }

  // "Asks for Python": a searched skill found in the description, not the title.
  function skillNote(j, titles) {
    const tw = titleWords(j);
    const kw = new Set(j.kw || []);
    for (const m of titles) {
      if (m.core.length !== 1 || !SKILLS.has(m.core[0])) continue;
      const alts = SYNONYMS[m.core[0]] || [m.core[0]];
      if (!hasAny(tw, alts) && hasAny(kw, alts)) {
        const w = m.raw.split(/\s+/).find((x) => alts.includes(norm(x))) || m.core[0];
        return "Asks for " + w.charAt(0).toUpperCase() + w.slice(1);
      }
    }
    return "";
  }

  // The place a job card shows: its locations, or the one in its link.
  function shownPlace(j) {
    const l = j.locations.filter((x) => String(x || "").trim());
    return l.length ? l : [(j.pathPlace || "").replace(/\s+/g, " ").trim()];
  }

  // Company names as people write them: not a page heading ("Company
  // Background Planet", "Find a job at GEA") nor the site's key ("Bjakcareer",
  // "Rockwellautomation", "Ag" for Airbus).
  const NAME_JUNK_START = /^(?:company (?:background|overview|profile|description)|about(?: us)?|find (?:a|your|the) (?:job|career|role)s? (?:at|with)|search (?:jobs|careers) (?:at|with)|careers? (?:at|with)|jobs? (?:at|with)|work(?:ing)? (?:at|with|for)|join(?: us at)?|life at|opportunities at)\s+/i;
  const NAME_JUNK_END = /\s+(?:careers?|jobs|job board|recruiting|talent acquisition|hiring)$/i;
  const GLUED_TAIL = ["automation","technologies","technology","group","health","healthcare","systems","labs","software","bank","solutions","energy","financial","digital","global","consulting","pharma","therapeutics","networks","games","studios","media","robotics","analytics","security","insurance","logistics","partners","capital","ventures","foods","motors","aerospace","semiconductor","medical","biosciences","entertainment","sports","legacy","works"];
  // Site keys that show up as a company name on their own ("Ncratleos").
  const GLUED_NAMES = new Set(["8thlightrebuild","8thlight","ncratleos","rollsroyce","rrpowersystems","bpinternational","geniussports","tmhcc","wisdomtree","rockwellautomation","brooksauto","bjakcareer","mongodb","gitlab","github","hubspot","doordash","linkedin","openai","deepmind","servicenow","docusign","tiktok","bytedance","zoominfo","workhuman","capitalone","jpmorganchase","cartrawler","learnupon","getyourguide","clearbank","paypal","blackrock","transunion","crowdstrike","nvidia","ebay","pwc","iqvia"]);
  function cleanCompany(name, url) {
    let n = String(name || "").replace(/\s+/g, " ").trim();
    for (let i = 0; i < 2; i++) n = n.replace(NAME_JUNK_START, "").replace(NAME_JUNK_END, "").trim();
    // "Rollsroyce (Rrpowersystems)": the site's key in brackets says nothing more.
    n = n.replace(/\s*\((?:[A-Za-z][a-z0-9]+)\)$/, (m) => (/[a-z]{8,}/.test(m) || /careers?site|portal|^\s*\((?:apply|external|careers?|jobs|site|internal|global|en)\)$/i.test(m) ? "" : m)).trim();
    n = n.replace(/\s+recruiting portal$/i, "").trim();
    const key = n.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (GLUED_NAMES.has(key) && !/\s/.test(n)) return COMPANY_NAMES[key];
    const b = boardFromUrl(url);
    const keys = b ? (b.kind === "workday" ? b.token.split("/").slice(0, 2) : [b.token]) : [];
    const squash = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const sq = squash(n);
    // The name is the site's key, or missing: the known name, else the key made readable.
    if (!sq || keys.some((k) => squash(k) === sq || squash(k) === sq + "career" || squash(k) === sq + "careers")) {
      const k = keys.find((x) => COMPANY_NAMES[x]) || (sq && COMPANY_NAMES[sq] ? sq : keys[0]);
      if (k && COMPANY_NAMES[k]) return COMPANY_NAMES[k];
      if (sq && COMPANY_NAMES[sq]) return COMPANY_NAMES[sq];
      n = n || (k ? pretty(k) : "");
    }
    // One glued word ("Brooksauto", "Rockwellautomation"): split a known ending.
    if (/^[A-Za-z][a-z]{6,}$/.test(n)) {
      const w = n.toLowerCase().replace(/(careers?|jobs|hq|inc)$/, "");
      const tail = GLUED_TAIL.find((t) => w.endsWith(t) && w.length - t.length >= 3);
      const cap = (x) => x[0].toUpperCase() + x.slice(1);
      n = tail ? cap(w.slice(0, -tail.length)) + " " + cap(tail) : cap(w);
    }
    return n || String(name || "");
  }

  function toDashboardJob(j, rank, alsoIn, note, where) {
    let places = shownPlace(j);
    // Many offices ("Flemish Region, Belgium | … | Milton Keynes, England"):
    // the searched ones first, and the list kept short.
    const many = places.length === 1 && /\s\|\s|;\s/.test(places[0]) ? places[0].split(/\s\|\s|;\s/) : places;
    if (many.length > 1) {
      const fit = where ? many.filter((x) => locationMatches([x], j.remote, where)) : [];
      const rest = many.filter((x) => !fit.includes(x));
      const order = fit.concat(rest);
      places = order.length > 3 ? [order.slice(0, 3).join(" | ") + ` (+${order.length - 3} more)`] : [order.join(" | ")];
    }
    let loc = places.join(" / ");
    // Workday lists only a job's first office ("McLean VA") even when it is
    // also open in the searched place; say so instead of looking wrong.
    if (alsoIn) loc = loc ? `${alsoIn} (also ${loc})` : alsoIn;
    // The site marks the job remote but its place text does not say so.
    if (j.remote && !/remote/i.test(loc)) loc = loc ? "Remote / " + loc : "Remote";
    let host = "";
    try {
      host = new URL(j.url).host;
    } catch (e) {}
    return {
      title: j.title,
      company: cleanCompany(j.company, j.url),
      location: loc,
      description: [postedAgo(j), note, j.title, cleanCompany(j.company, j.url), loc, j.department].filter(Boolean).join(" · "),
      date_posted: j.posted ? new Date(j.posted).toISOString().slice(0, 10) : "NA",
      posted_ms: j.posted && !j.dayPrecision ? j.posted : null,
      apply_url: j.url,
      ats_platform: j.platform,
      jobId: j.id,
      jobBoard: BOARD_LABEL[j.platform] || j.platform,
      employment_type: j.type || "",
      department: j.department || "",
      displayed_link: host ? `https://${host} › ${j.board}` : "",
      favicon: host ? `https://www.google.com/s2/favicons?domain=${host}` : "",
      rank,
      page_rank: rank,
      missing: [],
      extended_sitelinks: [],
      source: "lazyapply-search-boost",
    };
  }

  // Round robin across job sites, keeping each site's own order.
  function fairByPlatform(list, siteOf) {
    const groups = new Map();
    for (const x of list) {
      const k = siteOf(x) || "other";
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(x);
    }
    if (groups.size < 2) return list;
    // Greenhouse comes first (your first choice of job site), then the
    // other sites share the rest. Workable's site-wide search is looser than
    // the company boards: it gets one place every third round, after the others.
    const out = groups.get("greenhouse") ? groups.get("greenhouse").slice() : [];
    groups.delete("greenhouse");
    const qs = [...groups.entries()].sort((a, b) => (a[0] === "workable") - (b[0] === "workable"));
    const used = qs.map(() => 0);
    for (let round = 0; out.length < list.length; round++) {
      let took = false;
      qs.forEach(([k, g], gi) => {
        if (k === "workable" && round % 3 !== 2 && qs.some(([k2, g2], j) => k2 !== "workable" && used[j] < g2.length)) return;
        if (used[gi] < g.length) { out.push(g[used[gi]++]); took = true; }
      });
      if (!took) break;
    }
    return out;
  }

  /**
   * @param {object} q
   * @param {string[]} q.titles
   * @param {string[]} [q.locations]
   * @param {string}   [q.timeFilter]   qdr:d | qdr:w | qdr:m | qdr:y | all | r86400 ...
   * @param {string[]} [q.companiesToExclude]
   * @param {string[]} [q.excludeUrls]  links the dashboard already has
   * @param {number}   [q.limit]
   */
  // One running search. Every job site is read once, side by side; each job
  // that fits is ready to hand over the moment its site has answered:
  //  1. saved copies of the job boards (no network), all of them first;
  //  2. boards with no copy, and newer copies of the saved ones, per site, so
  //     a slow site never holds up another;
  //  3. Workday, iCIMS, Workable and the job database, at the same time.
  // searchJobs() with q.stream takes what is new since the last call.
  const SEARCH_MS = 480000; // a search reads the sites for at most this long
  // Nobody asked for its jobs: it stops. A page drawing thousands of job cards,
  // or a computer short of memory, can be silent for well over 30 seconds.
  const ABANDON_MS = 120000;
  function openSearch(q) {
    const started = Date.now();
    const deadline = started + (Number(q.maxMs) || SEARCH_MS);
    // Every comma / semicolon / "|" / new-line separated keyword is its own
    // search term, with no limit on how many: "Python, SQL, Data".
    const titles = splitKeywords(q.titles || []).map((t) => compileTitle(t)).filter((m) => m.core.length || m.wantsRole);
    const loc = compileLocation(q.locations);
    const flt = compileFilters(q.filters);
    const remoteWanted = !!(flt && flt.workType === "remote" && loc);
    // Minute / hour windows read further back, to widen only if nothing is found.
    const asked = windowMs(q.timeFilter);
    const subDay = !!(asked && asked < DAY);
    const win = subDay && !STRICT_WINDOWS ? WIDEN_STEPS[WIDEN_STEPS.length - 1] : asked;
    // A week or month search does not need a copy from the last half hour:
    // re-reading every board each time used Greenhouse's whole allowance.
    const maxAge = subDay ? (asked <= HOUR ? Math.max(2 * 60000, Math.round(asked / 3)) : 10 * 60000)
      : asked && asked <= DAY ? CACHE_TTL_MS : asked && asked <= 7 * DAY ? 2 * 3600000 : 4 * 3600000;
    const exList = Array.isArray(q.companiesToExclude) ? q.companiesToExclude : String(q.companiesToExclude || "").split(/[,;\n]+/);
    const exclude = new Set(exList.map(companyKey).filter(Boolean));
    const known = new Set((q.excludeUrls || []).map(jobKey));
    const limit = Math.max(1, Math.min(MAX_RESULTS, Number(q.limit) || 100));
    const tix = buildTitleIndex(titles);
    const ccs0 = searchedCountries(q.locations);
    const st = { id: Math.random().toString(36).slice(2), out: [], read: 0, unread: 0, boards: 0, done: !titles.length, stopped: false, touched: started, firstAt: 0, timing: {}, sites: {} };
    const site = (k) => (st.sites[k] = st.sites[k] || { read: 0, found: 0, boards: 0, unread: 0, state: "" });
    const ready = []; // found, not handed over
    const seen = new Set();
    const perCompany = new Map();
    let total = 0; // found in the date window searched
    let handed = 0;
    let used = asked;
    const waiters = new Set();
    const wake = () => { for (const w of [...waiters]) w(); };
    const over = () => st.stopped || Date.now() > deadline || (Date.now() - st.touched > ABANDON_MS && (st.stopped = st.abandoned = true));

    // Jobs already applied to, and companies whose application limit is
    // reached (appliedMemory.js), unless the user unticked it.
    let memory = q.appliedMemory || null;
    const M = root.LazyApplied;
    const leftOut = { applied: new Set(), limit: new Set() };
    const mine = (j, count) => {
      const why = memory && M ? M.leftOut(memory, j.url, j.company) : "";
      if (why && count) leftOut[why].add(jobKey(j.url));
      return !!why;
    };
    const noteMine = (j) => { if (memory && cheap0(j)) mine(j, true); };
    const cheap = (j) =>
      cheap0(j) && !mine(j);
    const cheap0 = (j) =>
      j.url &&
      !(win && win <= DAY && j.editedOnly) && // the date is of the last edit, not of the posting
      !(j.remote && SLOW_NEWS.has(j.platform) && remoteElsewhere(j, ccs0)) &&
      j.title &&
      !known.has(jobKey(j.url)) &&
      !(exclude.size && excludedCompany(j, exclude)) &&
      // Day-only dates (Workday): judged by the day count, so a saved copy gives the same answer.
      !(win && (j.dayPrecision && j.ageDays != null ? j.ageDays * DAY > win : !j.posted || Date.now() - j.posted > win)) &&
      filtersAllow(j, flt) &&
      ((j.locFiltered && !(loc && j.locations.length === 1 && elsewhere(j.locations[0], loc))) ||
        locationMatches(j.pathPlace ? j.locations.concat(j.pathPlace) : j.locations, j.remote, loc) ||
        (remoteWanted && j.remote && remoteOpenTo(j, loc)));
    const scoreOf = (j) => {
      let best = 0;
      for (const m of candidateTitles(tix, j)) best = Math.max(best, matchScore(j, m));
      return best;
    };
    const keep = (j, best, text) => {
      const key = norm(j.company) + "|" + norm(j.title) + "|" + norm(j.locations[0] || j.pathPlace || "");
      const id = jobKey(j.url);
      if (seen.has(id) || seen.has(key)) return;
      seen.add(id);
      seen.add(key);
      total++;
      site(tickOf(j.platform)).found++;
      ready.push({ j, best: best + applyBonus(j, Date.now()), text: text || "" });
      if (!st.firstAt) st.firstAt = Date.now() - started;
      wake();
    };
    // Greenhouse lists carry no description: a technical job that could match
    // a searched skill has its page read, a few at a time.
    const details = [];
    const detailSeen = new Set();
    let detailBusy = 0;
    const open = new Set(); // work still running
    const track = (p) => {
      const q2 = Promise.resolve(p).catch(() => {});
      open.add(q2);
      q2.finally(() => open.delete(q2));
      return q2;
    };
    const pumpDetails = () => {
      while (detailBusy < 16 && details.length && !over()) {
        const j = details.shift();
        detailBusy++;
        track(greenhouseSkills(j).then((kw) => {
          j.kw = kw;
          const b = scoreOf(j);
          if (b) keep(j, b);
        })).finally(() => { detailBusy--; pumpDetails(); });
      }
    };
    // Personio and Pinpoint lists carry no dates: a job that fits has its own
    // page read for the date, once (the date is then kept).
    const undated = [], dateSeen = new Set();
    let dateBusy = 0;
    const pumpDates = () => {
      while (dateBusy < 8 && undated.length && !over()) {
        const [j, best] = undated.shift();
        dateBusy++;
        track((async () => {
          const key = `boostdt:${j.url}`;
          let at = await cacheGet(key, 45 * DAY);
          if (!at) {
            const t = await getText(j.url);
            const m = t && (/published_at\\?"\s*:\s*\\?"([^"\\]+)/.exec(t) || /"datePosted"\s*:\s*"([^"]+)"/.exec(t));
            at = m ? time(m[1]) : null;
            if (at) await cacheSet(key, at);
          }
          if (!at) return;
          const k = { ...j, posted: at, needDate: false };
          if (cheap(k)) keep(k, best);
        })()).finally(() => { dateBusy--; pumpDates(); });
      }
    };
    const skillTitles = titles.filter((m) => m.core.length === 1 && SKILLS.has(m.core[0]));
    const textTitles = titles.filter(textWorthy);
    // ---- keyword in the text
    let textOn = false, tnow = textNow;
    const textWait = []; // jobs whose page is to be read, newest first
    const textSeen = new Set();
    const textHeld = []; // found by their text: handed over after the titles
    const wdPer = new Map();
    const newBoards = new Map();
    let textGo = false, textBusy = 0, textRead = 0, textWd = 0, textSorted = 0, boardBusy = 0;
    const enough = () => total + textHeld.length >= limit;
    const recent = (j) => !!(j.posted && Date.now() - j.posted <= Math.min(asked || TEXT_DAYS * DAY, TEXT_DAYS * DAY) + (j.dayPrecision ? DAY : 0));
    const keepText = (j, hit) => {
      if (textGo) keep(j, 1, hit);
      else textHeld.push([j, hit]);
    };
    // Not matched by its title: by its text, if that is known or can be read.
    const byText = (j) => {
      if (!textOn || !recent(j) || !textFits(j, textTitles)) return;
      const hit = j.tx && j.txv === tnow.key ? j.tx : textHit(norm([j.title, j.company, j.department].join(" ")), tnow.idx);
      if (hit) return cheap(j) ? keepText(j, hit) : undefined;
      if (j.txv != null || !/^(greenhouse|workday|lever)$/.test(j.platform) || textSeen.size >= TEXT_LIMIT * 2) return;
      const id = jobKey(j.url);
      if (textSeen.has(id) || !cheap(j)) return;
      if (j.platform === "workday") {
        const c = wdPer.get(j.board) || 0;
        if (c >= TEXT_WD_COMPANY || textWd >= TEXT_WD_LIMIT) return;
        wdPer.set(j.board, c + 1);
        textWd++;
      }
      textSeen.add(id);
      textWait.push(j);
    };
    // A company the database names that is not searched yet: its board is
    // read too, so its newer jobs are found as well.
    const newBoard = (j) => {
      if (newBoards.size >= TEXT_NEW_BOARDS || !LOADERS[j.platform]) return;
      const id = j.platform + ":" + j.board;
      if (!newBoards.has(id) && !knownBoards.has(boardId(j.platform, j.board))) newBoards.set(id, [j.platform, j.board]);
    };
    const knownBoards = new Set();
    const boardsDone = new Set();
    const pumpBoards = () => {
      if (!textGo && textOn) return;
      for (const [id, [kind, t]] of newBoards) {
        if (boardBusy >= 12 || over() || enough()) break;
        if (boardsDone.has(id)) continue;
        boardsDone.add(id);
        boardBusy++;
        track((async () => {
          const key = `boost:${kind}:${t}`;
          const had = await cacheGet(key, maxAge);
          return accept(had && !staleText(kind, had) ? had : (await fetchBoard(kind, t)) || had || []);
        })()).finally(() => { boardBusy--; pumpBoards(); });
      }
    };
    const staleText = (kind, list) => textOn && (kind === "lever" || kind === "ashby") && list.length > 0 && list[0].txv !== tnow.key;
    const pumpText = () => {
      if (!textGo) return;
      if (textWait.length !== textSorted) textWait.sort((a, b) => a.posted - b.posted);
      while (textBusy < 24 && textWait.length && textRead < TEXT_LIMIT && !over() && !enough()) {
        const j = textWait.pop();
        textBusy++;
        textRead++;
        track(jobText(j, deadline).then((text) => {
          const hit = textHit(text, tnow.idx);
          if (hit) keep(j, 1, hit);
        })).finally(() => { textBusy--; pumpText(); });
      }
      textSorted = textWait.length;
    };
    const startText = () => {
      if (textGo || !textOn) return;
      textGo = true;
      for (const [j, hit] of textHeld.splice(0)) keep(j, 1, hit);
      pumpBoards();
      pumpText();
    };
    const accept = async (list) => {
      let n = 0;
      for (const j of list || []) {
        st.read++;
        site(tickOf(j.platform)).read++;
        if (++n % 3000 === 0) await nap(0); // let answers through
        // Title first: the quickest test, and it drops the most.
        const best = scoreOf(j);
        if (j.day) j.ageDays = Math.max(0, Math.floor((Date.now() - Date.parse(j.day)) / DAY));
        if (j.needDate && !j.posted) {
          if (!best) continue;
          if (!win) { if (cheap(j)) keep(j, best); continue; }
          if (cheap({ ...j, posted: Date.now() }) && !dateSeen.has(j.url)) { dateSeen.add(j.url); undated.push([j, best]); }
          continue;
        }
        if (!best && !(skillTitles.length && j.kw === null && [...titleWords(j)].some((w) => TECHNICAL_TITLE.has(w)) && skillTitles.some((m) => couldMatchWithDetails(j, m)))) { byText(j); continue; }
        if (!cheap(j)) { if (best) noteMine(j); continue; }
        if (best) keep(j, best);
        else {
          const id = jobKey(j.url);
          if (detailSeen.has(id) || detailSeen.size >= DETAIL_LIMIT) continue;
          detailSeen.add(id);
          details.push(j);
        }
      }
      pumpDetails();
      pumpDates();
      pumpText();
    };
    const each = async (items, size, fn) => {
      let i = 0;
      await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
        while (i < items.length && !over()) {
          const x = items[i++];
          try { await fn(x); } catch (e) {}
        }
      }));
      return Math.max(0, items.length - i);
    };
    // A newer copy of something already answered from a saved copy.
    const later = (p) => track(Promise.resolve(p).then((list) => (Array.isArray(list) ? accept(list) : null)));

    const work = async () => {
      const learned = await getLearned();
      await loadDirectory();
      const off = q.atsOff ? new Set(q.atsOff) : await getAtsOff();
      if (!memory && M && hasChrome && !off.has("skipapplied")) { try { memory = await M.read(); } catch (e) {} }
      const raw = textTitles.map((m) => m.raw);
      textOn = !off.has("fulltext") && raw.length > 0;
      tnow = useText(textOn ? raw : []);
      const boardWork = [];
      const mark = (name) => { st.timing[name] = Date.now() - started; };

      // Company boards (Greenhouse, Ashby, Lever, Rippling).
      const ccs = searchedCountries(q.locations);
      const tokensOf = (k) => nearFirst(k, boardsOf(k, learned), ccs);
      for (const kind of Object.keys(LOADERS)) {
        if (kindOff(off, kind)) continue;
        // An excluded company's list is not read at all (Jobgether's is 29 MB
        // and takes Lever 35-50 s to send).
        const tokens = tokensOf(kind).filter((t) => !(exclude.size && (exclude.has(companyKey(t)) || exclude.has(companyKey(pretty(t))))));
        st.boards += tokens.length;
        const mine = site(KIND_SITE[kind] || kind);
        mine.boards += tokens.length;
        mine.running = (mine.running || 0) + 1;
        const kindAge = SLOW_NEWS.has(kind) ? Math.max(maxAge, SLOW_NEWS_MS) : maxAge;
        for (const t of tokens) knownBoards.add(boardId(kind, t));
        boardWork.push(track((async () => {
          const fetchNow = [];
          const refreshAfter = []; // already answered from an older copy: read again last
          await each(tokens, 60, async (t) => {
            const key = `boost:${kind}:${t}`;
            const fresh = await cacheGet(key, SLOW_NEWS.has(kind) && isQuiet(kind, t) ? Math.max(kindAge, DAY) : kindAge);
            if (fresh && !staleText(kind, fresh)) return accept(fresh);
            const old = fresh || (await cacheGet(key, STALE_MAX_MS));
            if (old) await accept(old);
            // Quiet companies of the smaller sites are read in the background, a
            // few at a time (loadAll), not while you wait for a search of the last days.
            // So are the directory's ones seen hiring only in countries you did not search.
            if (!old && SLOW_NEWS.has(kind) && win && win <= 7 * DAY && ((kind !== "oracle" && kind !== "comeet" && isQuiet(kind, t)) || (ccs.size && !baseHas(kind, t) && nearRank(kind, t, ccs) === 2))) { mine.quiet = (mine.quiet || 0) + 1; return; }
            if (old) refreshAfter.push([t, old.reduce((m, j) => Math.max(m, j.posted || 0), 0)]);
            else fetchNow.push(t);
          });
          // The company that posted last is the likeliest to have posted since.
          fetchNow.push(...refreshAfter.sort((a, b) => b[1] - a[1]).map((x) => x[0]));
          mark(kind + "Saved");
          const again = [];
          const one = (retry) => async (t) => {
            const key = `boost:${kind}:${t}`;
            // A smaller site that asked for a pause gets it: its companies wait
            // instead of being passed over one after the other.
            if (SLOW_NEWS.has(kind)) while (paused(boardUrl(kind, t) || "") && !over()) await nap(Math.min(1000, Math.max(50, (pausedUntil[siteOf(boardUrl(kind, t))] || 0) - Date.now())));
            if (over()) { again.push(t); return; }
            let p = inflight.get(key);
            if (!p) {
              p = fetchBoard(kind, t).catch(() => null);
              inflight.set(key, p);
              p.finally(() => inflight.delete(key));
            }
            const list = await p;
            // Another search's shared read gives [] when it failed: the saved copy tells.
            if (list && (list.length || (await cacheGet(key, kindAge)))) return accept(list);
            if (retry) again.push(t);
            else { st.unread++; mine.unread++; }
          };
          st.unread += await each(fetchNow, SITE_AT_ONCE[kind] || 8, one(true));
          // Refused or failed: once more, after the pause the site asked for.
          if (again.length && !over()) {
            const until = pausedUntil[siteOf(boardUrl(kind, again[0]))] || 0;
            const pause = until - Date.now();
            if (pause > 0) await nap(Math.min(pause + 250, Math.max(0, deadline - Date.now()), 60000));
            st.unread += await each(again, Math.min(12, SITE_AT_ONCE[kind] || 8), one(false));
          }
          mark(kind);
        })().finally(() => { mine.running--; })));
      }

      if (!off.has("workday")) {
        // Workday refuses most requests past a few a second from one
        // address, across all its companies: companies known to have an
        // office in the place searched go first, companies known to have
        // none are skipped, and the rest come after.
        const sites = loc ? await workdayOrder(tokensOf("workday"), loc) : tokensOf("workday");
        st.boards += sites.length;
        st.wdLeft = sites.length;
        site("workday").boards = sites.length;
        track(each(sites, WORKDAY_CONCURRENCY, async (ts) => { accept(await searchWorkday(ts, raw, loc, deadline, win, later)); st.wdLeft--; })
          .then(() => { st.unread += Math.max(0, st.wdLeft); mark("workday"); }));
      }
      if (!off.has("icims")) {
        const tenants = [...new Set([...ICIMS_SEED, ...boardsOf("icims", learned)])];
        st.boards += tenants.length;
        const mine = site("icims");
        mine.boards = tenants.length;
        mine.running = 1;
        track((async () => {
          // iCIMS took all its career sites offline on 17 Dec 2026: two
          // companies are tried first, and with no answer from either the rest
          // are left for the next search instead of failing one by one.
          if (await icimsOffline(tenants)) { mine.state = "offline"; mine.unread = tenants.length; return; }
          await each(tenants, 6, async (t) => accept(await searchIcims(t, raw, deadline, win)));
        })().finally(() => { mine.running = 0; mark("icims"); }));
      }
      if (WORKABLE_ENABLED && !off.has("workable")) {
        const mine = site("workable");
        mine.running = (mine.running || 0) + 1;
        track(searchWorkable(workableQueries(q.locations, raw, win, !!(loc && loc.remoteOnly)), { win, over, accept, mine }).finally(() => { mine.running--; mark("workable"); }));
      }
      // AI Apply's daily job catalogue (the user's own sign-in), its own switch "aiapply".
      if (!off.has("aiapply")) {
        const aaCcs = aaCountries(q.locations, loc);
        track(each(raw.slice(0, AA_KEYWORDS), 3, async (kw) => { for (const cc of aaCcs) accept(await searchAiApply(kw, loc, deadline, win, cc)); }).then(() => mark("aiapply")));
      }
      // The job database: big files, read after the first answers are out.
      if (!off.has("aihawkdb") && root.LazyParquet) {
        track((async () => {
          await nap(1500);
          if (over()) return;
          await searchDb(win, deadline, off, (j) => {
            if (over()) return false;
            st.read++;
            const b = scoreOf(j);
            if (b) { if (cheap(j)) { keep(j, b); newBoard(j); } else noteMine(j); }
            else if (textOn && recent(j)) {
              // A new company of the searched place: its whole board is read.
              if (LOADERS[j.platform] && !knownBoards.has(boardId(j.platform, j.board)) && cheap(j)) newBoard(j);
              if (textSeen.size < TEXT_LIMIT * 2) byText(j);
            }
            if ((textGo || !textOn) && !(st.read % 500)) { pumpBoards(); pumpText(); }
            return false;
          });
          pumpBoards();
          pumpText();
          mark("database");
        })());
      }
      // Job texts once the company boards are in (or after a minute): the
      // boards, and so the title matches, go first.
      if (textOn) {
        let t;
        track(Promise.race([Promise.all(boardWork), new Promise((r) => (t = setTimeout(r, 60000)))]).then(() => { clearTimeout(t); startText(); }));
      }
      // Until nothing is running (late work can start more).
      while (open.size && !over()) await Promise.race([Promise.all([...open]), nap(500)]);
      while ((details.length || undated.length) && !over()) await nap(100);
      startText();
      while (open.size && !over()) await Promise.race([Promise.all([...open]), nap(500)]);
      if (Date.now() > deadline) st.unread += open.size;
      // Workday companies not reached count one each, not as one open task.
      if (st.wdLeft > 0 && st.timing.workday == null) st.unread += st.wdLeft - 1;
    };
    if (!st.done) work().catch(() => {}).then(() => { st.done = true; st.ms = Date.now() - started; wake(); });

    const inside = (p, w) => !p.j.dayPrecision && p.j.posted && Date.now() - p.j.posted <= w && !(w < HOUR && p.j.editedOnly);
    // A day-only date ("Posted Today") cannot be placed inside a window of
    // minutes or hours: such jobs count only once the window is a whole day.
    const dayInside = (p, w) => w >= DAY && p.j.dayPrecision && (p.j.ageDays || 0) <= Math.max(0, Math.floor(w / DAY) - 1);
    /** Jobs found since the last call; waits up to waitMs for some. */
    st.take = async (waitMs, got) => {
      st.touched = Date.now();
      // An answer that came too late never reached the page: those jobs again.
      if (got && got.id === st.id && got.n < st.out.length) return report(st.out.slice(got.n));
      const until = Date.now() + (Number(waitMs) || 0);
      const some = () => (subDay && !st.done ? ready.some((p) => !p.held && inside(p, asked)) : st.done ? ready.length > 0 : ready.some((p) => !p.held));
      while (!st.done && !some() && Date.now() < until) {
        await new Promise((r) => {
          const w = () => { clearTimeout(t); waiters.delete(w); r(); };
          const t = setTimeout(w, Math.max(5, until - Date.now()));
          waiters.add(w);
        });
      }
      // The sites answer together: a moment more brings a fuller, fairer first list.
      if (!st.done && some()) await nap(Math.min(250, Math.max(0, until - Date.now())));
      st.touched = Date.now();
      let batch = ready;
      if (subDay) {
        // Only the window chosen, until every site has been read: then, if it
        // holds too few jobs, one step wider at a time (the page says so).
        if (st.done && st.taken == null) {
          const have = (w) => handed + ready.filter((p) => inside(p, w)).length;
          // Max, 12 Dec 2026: the window chosen is the window shown. A quiet
          // hour gives few (or no) jobs, never older ones.
          used = STRICT_WINDOWS ? asked : [asked, ...WIDEN_STEPS.filter((w) => w > asked)].find((w) => have(w) >= minInWindow(asked, limit)) || WIDEN_STEPS[WIDEN_STEPS.length - 1];
          st.taken = used;
        }
        batch = ready.filter((p) => inside(p, used) || (st.done && dayInside(p, used)));
      }
      const picked = new Set(batch);
      const rest = ready.filter((p) => !picked.has(p));
      ready.length = 0;
      ready.push(...rest);
      if (asked && asked <= DAY) batch = [...picked].sort((a, b) => (a.text ? 1 : 0) - (b.text ? 1 : 0) || (a.j.dayPrecision ? 1 : 0) - (b.j.dayPrecision ? 1 : 0) || (b.j.posted || 0) - (a.j.posted || 0) || b.best - a.best);
      else batch = [...picked].sort((a, b) => b.best - a.best || (b.j.posted || 0) - (a.j.posted || 0));
      // A few roles per company first, the rest after.
      // While the search is still running, a company's extra roles wait for
      // the next list (other companies may still come in); once it is done,
      // or when nothing else is left to show, they are handed over too.
      const first = [];
      const more = [];
      const seenNow = new Map();
      for (const p of batch) {
        const c = norm(p.j.company);
        const n = (perCompany.get(c) || 0) + (seenNow.get(c) || 0) + 1;
        seenNow.set(c, (seenNow.get(c) || 0) + 1);
        (n <= MAX_PER_COMPANY ? first : more).push(p);
      }
      const holdBack = !st.done && first.length > 0;
      if (holdBack) for (const p of more) { p.held = true; ready.push(p); }
      // Every job site gets its share of the list.
      const list = fairByPlatform(holdBack ? first : first.concat(more), (p) => p.j.platform).slice(0, Math.max(0, limit - handed));
      const shown = new Set(list);
      for (const p of holdBack ? first : first.concat(more)) if (!shown.has(p)) ready.push(p);
      for (const p of list) { const c = norm(p.j.company); perCompany.set(c, (perCompany.get(c) || 0) + 1); }
      const placeLabel = loc ? (q.locations || []).map((l) => String(l || "").trim()).filter(Boolean).join(" / ") : "";
      const jobs = list.map((p, i) =>
        toDashboardJob(p.j, handed + i + 1, loc && p.j.locFiltered && !locationMatches(shownPlace(p.j), p.j.remote, loc) ? placeLabel : "", p.text ? `Mentions "${p.text}"` : skillNote(p.j, titles), loc)
      );
      handed += jobs.length;
      for (const j of jobs) st.out.push(j);
      return report(jobs);
    };
    const report = (jobs) => ({
        search: { id: st.id, n: st.out.length },
        jobs,
        matched: total,
        leftOut: { applied: leftOut.applied.size, limit: leftOut.limit.size },
        scanned: st.read,
        read: st.read,
        unread: st.done ? st.unread : 0,
        sites: JSON.parse(JSON.stringify(st.sites)),
        // Sites other than Workday still being read: the search is not over yet.
        pending: Object.keys(st.sites).filter((k) => k !== "workday" && st.sites[k].running > 0),
        boards: st.boards,
        ms: Date.now() - started,
        partial: !st.done && handed < limit,
        companies: dir.map.size, companiesAdded: dir.added,
        timing: { ...st.timing, first: st.firstAt, texts: textRead, newBoards: boardsDone.size, wdLeft: st.wdLeft, wdRate: Math.round(wdPace.rate * 10) / 10, wdOk: wdStats.ok, wdRefused: wdPace.refused },
        window: subDay ? { askedMs: asked, usedMs: used, widened: used > asked } : null,
    });
    st.stop = () => { st.stopped = true; };
    st.end = () => { st.stopped = true; st.done = true; st.ended = true; wake(); };
    return st;
  }

  const streams = new Map(); // search id -> running search
  async function searchJobs(q) {
    // Remembered for "Send to AI Apply": the country of the last search.
    try { if (q && Array.isArray(q.locations) && q.locations.length && typeof chrome !== "undefined" && chrome.storage) chrome.storage.local.set({ lazyLastSearchPlace: q.locations.join(" | ").slice(0, 300) }); } catch (e) {}
    if (q.stream) {
      let st = streams.get(q.stream);
      // Stopped because the page went quiet, and now it asks again: it goes on
      // (it used to be reported as finished, far short of the target).
      if (!st || (st.stopped && !st.ended && (!st.done || st.abandoned))) {
        if (st) streams.delete(q.stream);
        // A new search replaces the ones nobody is reading any more.
        for (const [k, x] of streams) if (x.done || Date.now() - x.touched > ABANDON_MS) { x.stop(); streams.delete(k); }
        st = openSearch(q);
        streams.set(q.stream, st);
        if (streams.size > 5) { const k = streams.keys().next().value; streams.get(k).stop(); streams.delete(k); }
      }
      return st.take(Math.max(0, Math.min(20000, Number(q.waitMs) || 0)), q.got);
    }
    // Everything at once (tests): waits for the sites, or the time given.
    const budget = Math.max(1000, Number(q.budgetMs) || TOTAL_BUDGET_MS);
    const st = openSearch({ ...q, maxMs: budget });
    const until = Date.now() + budget + 500;
    while (!st.done && Date.now() < until) { st.touched = Date.now(); await nap(50); }
    const r = await st.take(0);
    st.stop();
    return r;
  }

  const api = {
    _aaJob: (h) => aaJob(h), _aaCountry: (l) => aaCountry(l), _searchAiApply: (k, l, d, w) => searchAiApply(k, l, d, w), _compileLocation: (x) => compileLocation(x),
    searchJobs,
    windowMs,
    // Country code of a job's place text ("Galway, Ireland", "IRL - Galway", "Limerick"), or null.
    countryOf: (text) => {
      const t = " " + norm(text).replace(/\birl\b/g, "ireland").replace(/\bgbr\b/g, "uk") + " ";
      let best = null, at = Infinity;
      for (const [name, cc] of Object.entries(AA_COUNTRY)) {
        const i = t.indexOf(" " + name + " ");
        if (i >= 0 && i < at) { at = i; best = cc; }
      }
      if (best) return best;
      for (const w of t.trim().split(" ")) { const cc = w.length > 3 && aaPlace(w); if (cc) return cc; }
      return null;
    },
    endAll: () => { for (const st of streams.values()) st.end(); refreshQueue.splice(0).forEach((x) => x[3](null)); },
    openSearch,
    filterTitles,
    filterJobs,
    learnFromUrls,
    boardFromUrl,
    warmUp,
    jobKey,
    _internal: { remoteOpenTo, excludedCompany, companyKey, LOADERS, kindOff, wdMapStep, wdMapProgress, workdayOrder, wdPace, BASE_BOARDS, searchWorkday, workdayLocationFacets, cleanCompany, toDashboardJob, textIndex, textHit, plainText, jobText, useText, searchDb, dir, boardsOf, loadDirectory, saveDirectory, dirFromRows, nearRank, tickOf, MORE_SITES, dbSite, dbJob, getAtsOff, workableJob, workableQueries, aaCountries, fairByPlatform, siteOf, paused, inUSA, compileTitle, matchScore, buildTitleIndex, candidateTitles, compileLocation, locationMatches, windowMs, skillSet, compileFilters, filtersAllow, remoteOpenTo, remoteElsewhere, namedCountry, searchedCountries, nearFirst, isQuiet },
  };

  // Background wiring: requests forwarded from the dashboard page.
  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    // Loaded from a folder (no store update_url): when the files in that
    // folder are a newer version than the one running, reload so the new
    // version takes over without a trip to chrome://extensions.
    let lastUpdateCheck = 0;
    let searching = 0;
    let lastSearch = 0;
    const checkForUpdate = () => {
      try {
        const running = chrome.runtime.getManifest();
        if (searching || Date.now() - lastSearch < 120000) return;
        if (running.update_url || Date.now() - lastUpdateCheck < 5000) return;
        lastUpdateCheck = Date.now();
        fetch(chrome.runtime.getURL("manifest.json") + "?t=" + Date.now(), { cache: "no-store" })
          .then((r) => r.json())
          .then((m) => {
            if (!m || !m.version || m.version === running.version || searching) return;
            // Never in the middle of a run: a reload cuts the job tabs off.
            chrome.storage.local.get(["applicationState", "automationTabId", "lazyParallelRun"]).then(async (x) => {
              const st = x.applicationState, many = x.lazyParallelRun;
              const ids = many && many.active ? Object.keys(many.workers || {}).map(Number) : st && st.isAutomationActive && x.automationTabId ? [x.automationTabId] : [];
              for (const id of ids) if (await chrome.tabs.get(id).catch(() => null)) return; // its tab is open
              chrome.runtime.reload();
            });
          })
          .catch(() => {});
      } catch (e) {}
    };
    // Job links read from boolean searches on Google / Bing / DuckDuckGo ...
    // (serpHarvest.js): each company's board is remembered and searched from
    // then on. Only this extension's own content script is listened to.
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (!request || request.type !== "SEARCH_BOOST_SERP_LEARN") return;
      if (!sender || sender.id !== chrome.runtime.id || !sender.tab) return;
      learnFromUrls(request.urls)
        .then((added) => {
          if (added && globalThis.__lazyDbg && globalThis.__lazyDbg.log) {
            try { globalThis.__lazyDbg.log("search", "info", "Search Boost learned " + added + " new company job board(s) from a web search page"); } catch (e) {}
          }
          sendResponse({ ok: true, added });
        })
        .catch(() => sendResponse({ ok: false }));
      return true;
    });
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (!request || !["SEARCH_BOOST", "SEARCH_BOOST_LEARN", "SEARCH_BOOST_FILTER", "SEARCH_BOOST_WARM", "OPEN_ATS_CREDENTIALS"].includes(request.type)) return;
      const origin = (sender && (sender.origin || sender.url)) || "";
      if (!/^https:\/\/(app|beta)\.lazyapply\.com(\/|$)/.test(origin)) return;
      if (request.type === "SEARCH_BOOST") {
        searching++;
        lastSearch = Date.now();
      } else checkForUpdate();
      if (request.type === "OPEN_ATS_CREDENTIALS") {
        try {
          chrome.runtime.openOptionsPage();
        } catch (e) {}
        sendResponse({ ok: true });
        return;
      }
      if (request.type === "SEARCH_BOOST_FILTER") {
        try {
          if (Array.isArray(request.jobs)) sendResponse({ ok: true, keep: filterJobs(request.jobs, request.filters, request.locations) });
          else {
            getAtsOff().then(async (off) => {
              const keep = filterTitles(request.titles, request.jobTitles, off.has("fulltext") ? null : request.texts);
              const M = root.LazyApplied;
              if (M && Array.isArray(request.links) && request.links.length === keep.length && !off.has("skipapplied")) {
                const mem = await M.read();
                request.links.forEach((l, i) => { if (keep[i] && l && M.leftOut(mem, l[0], l[1])) keep[i] = false; });
              }
              sendResponse({ ok: true, keep });
            }).catch(() => sendResponse({ ok: false }));
            return true;
          }
        } catch (e) {
          sendResponse({ ok: false });
        }
        return;
      }
      if (request.type === "SEARCH_BOOST_WDMAP") {
        wdMapProgress().then((r) => sendResponse({ ok: true, ...r })).catch(() => sendResponse({ ok: false }));
        return true;
      }
      if (request.type === "SEARCH_BOOST_WARM") {
        // The reply is held until the warm-up ends, which keeps the worker awake.
        warmUp()
          .then((r) => sendResponse(r))
          .catch(() => sendResponse({ ok: false }));
        return true;
      }
      if (request.type === "SEARCH_BOOST_LEARN") {
        learnFromUrls(request.urls)
          .then((added) => sendResponse({ ok: true, added }))
          .catch(() => sendResponse({ ok: false }));
        return true;
      }
      searchJobs(request.query || {})
        .then((res) => sendResponse({ ok: true, version: chrome.runtime.getManifest().version, ...res }))
        .catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e), jobs: [] }))
        .finally(() => { searching--; lastSearch = Date.now(); });
      return true;
    });
  }

  // The office map fills in the background, every 2 minutes, never during a search.
  if (typeof chrome !== "undefined" && chrome.alarms && chrome.alarms.onAlarm) {
    try {
      chrome.alarms.get(WD_MAP_ALARM, (a) => { if (!a) chrome.alarms.create(WD_MAP_ALARM, { delayInMinutes: 1, periodInMinutes: 2 }); });
      chrome.alarms.onAlarm.addListener((a) => {
        if (a && a.name === WD_MAP_ALARM) wdMapStep(() => streams.size > 0 && [...streams.values()].some((x) => !x.done)).catch(() => {});
      });
    } catch (e) {}
  }

  root.LazyApplySearchBoost = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : globalThis);
