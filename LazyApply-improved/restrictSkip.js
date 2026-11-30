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

  g.__lazyRestrict = { restriction, RULES };
  if (typeof document === "undefined" || !document.body || typeof chrome === "undefined" || !chrome.runtime) return;

  let sent = false, checks = 0;
  function check() {
    if (sent || ++checks > 8) return;
    try {
      chrome.storage.local.get(["lazySkipRestricted"], (r) => {
        if (sent || (r && r.lazySkipRestricted === false)) return;
        const why = restriction((document.body && document.body.innerText) || "");
        if (!why) return;
        sent = true;
        const reason = "Job restricted: " + why + " (the posting says so; the application would be rejected automatically)";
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
