/*
 * Skips jobs whose posting limits who may apply: US citizens / US persons only,
 * a security clearance required, or living in the United States required.
 * Those applications are rejected automatically, so applying only uses up the
 * run. Runs on the job sites the automation applies on; acts only in the tab
 * of a running automation (the background checks that). On by default; the
 * switch is in the Profile panel ("Skip restricted jobs"), storage key
 * "lazySkipRestricted" (false = off).
 *
 * Only clear requirements count. Equal-opportunity text such as "without
 * regard to ... citizenship status" never matches, and neither does a mention
 * of clearance or US work as something nice to have.
 */
(function () {
  "use strict";
  const g = typeof globalThis !== "undefined" ? globalThis : window;
  if (g.__lazyRestrict) return;

  const US = "(?:u\\.?\\s?s\\.?a?\\.?|united states|american)";
  const RULES = [
    // Citizenship / US person.
    [new RegExp("\\b(?:must|need to|required to|should) (?:be|hold|have|possess) (?:an? )?(?:active )?" + US + " (?:citizen(?:ship)?|national|person)s?\\b", "i"), "US citizens only"],
    [new RegExp("\\b" + US + " citizen(?:ship)? (?:is |status is )?(?:required|mandatory|needed|a must|is a requirement)\\b", "i"), "US citizens only"],
    [new RegExp("\\b(?:requires?|requiring) (?:candidates to be |applicants to be )?(?:an? )?" + US + " (?:citizen(?:ship)?|person)s?\\b", "i"), "US citizens only"],
    [new RegExp("\\b(?:only|exclusively) (?:open to |available to |for )?" + US + " (?:citizens|persons)\\b|\\b" + US + " citizens only\\b", "i"), "US citizens only"],
    [new RegExp("\\b" + US + " persons? (?:status )?(?:as defined (?:by|in|under) [^.]{0,40})?(?:is |are )?(?:required|only)\\b", "i"), "US persons only (export control)"],
    [/\b(?:itar|ear)\b[^.]{0,120}\b(?:must|required|requires|only)\b[^.]{0,60}\bu\.?s\.? (?:citizen|person)s?/i, "US persons only (export control)"],
    // Security clearance.
    [/\b(?:active|current|existing)\s+(?:u\.?s\.?\s+)?(?:government\s+)?(?:secret|top secret|ts|ts\/sci|sc|dv|nv1|nv2|baseline|security)(?:\s*\/\s*sci)?\s+(?:level\s+)?clearance\b/i, "security clearance required"],
    [/\b(?:security clearance|clearance level|ts\/sci|top secret clearance|secret clearance|sc clearance|dv clearance|developed vetting)\b[^.]{0,40}\b(?:is |are )?(?:required|mandatory|a must|needed)\b/i, "security clearance required"],
    [/\b(?:must|required to|need to|able to)\s+(?:hold|have|possess|obtain|maintain)\s+(?:and maintain\s+)?(?:an?\s+)?(?:active\s+)?(?:u\.?s\.?\s+)?(?:government\s+)?(?:secret|top secret|ts\/sci|sc|dv|security)(?:\s*\/\s*sci)?\s+(?:level\s+)?(?:security\s+)?clearance\b/i, "security clearance required"],
    [/\b(?:eligible (?:to obtain|for)|eligibility (?:to obtain|for))\s+(?:an?\s+)?(?:u\.?s\.?\s+)?(?:government\s+)?(?:secret|top secret|ts\/sci|security)\s+clearance\b[^.]{0,40}\b(?:required|must|is a requirement)/i, "security clearance required"],
    // Living in the US.
    [new RegExp("\\bmust (?:currently )?(?:reside|live|be (?:based|located)) (?:in|within) (?:the )?(?:continental |contiguous )?" + US + "\\b", "i"), "must live in the United States"],
    [new RegExp("\\b(?:only|exclusively) (?:accepting|considering) (?:applicants|candidates) (?:who (?:reside|live|are located) )?(?:in|from) (?:the )?" + US + "\\b", "i"), "must live in the United States"],
  ];
  // Text that only looks like a requirement.
  const NOT_A_RULE = /without regard to|regardless of|irrespective of|not required|is a plus|nice to have|preferred|is an advantage|bonus/i;

  /** The restriction a posting's text states, or "". */
  function restriction(text) {
    const t = String(text || "").replace(/\s+/g, " ");
    for (const [re, why] of RULES) {
      const m = re.exec(t);
      if (!m) continue;
      // The sentence around the match.
      const from = Math.max(t.lastIndexOf(".", m.index) + 1, m.index - 200);
      let to = t.indexOf(".", m.index + m[0].length);
      if (to < 0 || to - m.index > 250) to = m.index + m[0].length + 80;
      const sentence = t.slice(from, to);
      if (NOT_A_RULE.test(sentence)) continue;
      return why;
    }
    return "";
  }

  // Companies never to apply to. Max's list, plus the dashboard's "companies to
  // exclude" saved at the last search (storage lazySkipFromSearch) and any the
  // user adds (lazySkipCompanies). The 7 Dec run applied to MongoDB 3 times
  // because the search compared names letter for letter.
  const SKIP_DEFAULT = ["MongoDB", "CarTrawler", "Twilio", "CVS Health", "McKesson", "Olo", "Alpaca", "Planet Labs", "Spotify"];
  const words = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(inc|incorporated|ltd|limited|llc|llp|plc|gmbh|ag|sa|sas|srl|bv|nv|corp|corporation|co|company|holdings?|group|careers|jobs|hq|the)\b/g, " ").replace(/\s+/g, " ").trim();
  const key = (s) => words(s).replace(/ /g, "");
  /** The skipped company this page belongs to, or "". Board name in the link, the site name, or the title's company part. */
  function skippedCompany(list, url, title, siteName) {
    const keys = new Map();
    for (const c of list || []) { const k = key(c); if (k.length >= 3) keys.set(k, String(c).trim()); }
    if (!keys.size) return "";
    const cands = [];
    try {
      const u = new URL(url);
      const host = u.hostname.replace(/^(www|jobs|careers|boards|job-boards|apply)\./, "");
      if (/(greenhouse|lever|ashbyhq|workable|smartrecruiters|recruitee|teamtailor|bamboohr|comeet|rippling|breezy|jobvite|icims)\./.test(u.hostname)) cands.push(u.pathname.split("/").filter(Boolean)[0] || "");
      if (/myworkdayjobs|workday/.test(u.hostname)) cands.push(u.hostname.split(".")[0]);
      else if (!/(greenhouse|lever|ashbyhq|workable|smartrecruiters|recruitee|teamtailor|bamboohr|comeet|rippling|breezy|jobvite|icims)\./.test(u.hostname)) cands.push(host.split(".")[0]);
    } catch (e) {}
    if (siteName) cands.push(siteName);
    const t = String(title || "");
    const at = / at ([^|\-–—]+)/i.exec(t);
    if (at) cands.push(at[1]);
    for (const part of t.split(/\s[|\-–—]\s/).slice(1)) cands.push(part);
    for (const c of cands) {
      const w = words(c);
      if (!w) continue;
      if (keys.has(w.replace(/ /g, ""))) return keys.get(w.replace(/ /g, ""));
      let acc = "";
      for (const p of w.split(" ")) { acc += p; if (keys.has(acc)) return keys.get(acc); if (acc.length > 40) break; }
    }
    return "";
  }

  g.__lazyRestrict = { restriction, RULES, skippedCompany, SKIP_DEFAULT };
  if (typeof document === "undefined" || !document.body || typeof chrome === "undefined" || !chrome.runtime) return;

  let sent = false, checks = 0;
  function check() {
    if (sent || ++checks > 8) return;
    try {
      chrome.storage.local.get(["lazySkipRestricted", "lazySkipCompanies", "lazySkipFromSearch"], (r) => {
        if (sent) return;
        r = r || {};
        let why = "";
        const list = (Array.isArray(r.lazySkipCompanies) ? r.lazySkipCompanies : SKIP_DEFAULT).concat(Array.isArray(r.lazySkipFromSearch) ? r.lazySkipFromSearch : []);
        let site = "";
        try { const m = document.querySelector('meta[property="og:site_name"]'); site = (m && m.content) || ""; } catch (e) {}
        const co = skippedCompany(list, location.href, document.title, site);
        if (co) why = "company on your skip list (" + co + ")";
        if (!why && r.lazySkipRestricted === false) return;
        if (!why) why = restriction((document.body && document.body.innerText) || "");
        if (!why) return;
        sent = true;
        const reason = co ? "Job skipped: " + why : "Job restricted: " + why + " (the posting says so; the application would be rejected automatically)";
        try { if (self.__lazyDbg) { self.__lazyDbg.log("job", "warn", reason); self.__lazyDbg.flush(); } } catch (e) {}
        try {
          chrome.runtime.sendMessage({ type: "LAZY_STUCK_SKIP", kind: "restricted", reason, site: location.hostname, url: location.href.slice(0, 300) }, (res) => {
            void chrome.runtime.lastError;
            if (!(res && res.skipped)) sent = false; // not a run's tab, or paused: look again later
          });
        } catch (e) {}
      });
    } catch (e) {}
  }
  // The posting may load after the page; look a few times.
  setTimeout(check, 1200);
  const timer = setInterval(() => { if (sent || checks > 8) clearInterval(timer); else check(); }, 2500);
})();
