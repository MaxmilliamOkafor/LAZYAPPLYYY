/*
 * Search-page harvest for Search Boost.
 *
 * Search Boost reads Greenhouse, Lever, Ashby, Rippling, Workday and
 * SmartRecruiters company boards directly, but only for the companies it
 * knows. A boolean search on Google / Bing / DuckDuckGo / Brave / Startpage
 * (e.g. site:boards.greenhouse.io "data engineer", or briansjobsearch.com,
 * which opens such searches) lists many more companies. This script reads the
 * job links on those result pages and sends them to the extension, which
 * remembers each company's board, so every later LazyApply search includes
 * that company's jobs too. Only links are read; nothing is clicked or sent
 * anywhere but the extension itself.
 */
(function () {
  "use strict";
  if (window.__lazySerpHarvest) return;
  window.__lazySerpHarvest = true;

  const ATS = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|ats\.rippling\.com|myworkdayjobs\.com|smartrecruiters\.com|icims\.com)$/i;
  const sent = new Set();

  function real(href) {
    try {
      const u = new URL(href, location.href);
      // Google / Bing / DuckDuckGo redirect links carry the target in a parameter.
      for (const k of ["q", "url", "u", "uddg"]) {
        const v = u.searchParams.get(k);
        if (v && /^https?:\/\//i.test(v)) return new URL(v);
      }
      if (/^a1aHR0c/.test(u.searchParams.get("u") || "")) {
        try { return new URL(atob(u.searchParams.get("u").slice(2).replace(/-/g, "+").replace(/_/g, "/"))); } catch (e) {}
      }
      return u;
    } catch (e) {
      return null;
    }
  }

  function harvest() {
    const urls = [];
    for (const a of document.querySelectorAll("a[href]")) {
      const u = real(a.getAttribute("href"));
      if (!u || !ATS.test(u.hostname)) continue;
      const s = u.origin + u.pathname + u.search;
      if (sent.has(s)) continue;
      sent.add(s);
      urls.push(s);
    }
    if (!urls.length) return;
    try {
      chrome.runtime.sendMessage({ type: "SEARCH_BOOST_SERP_LEARN", urls: urls.slice(0, 300) }, () => void chrome.runtime.lastError);
    } catch (e) {}
  }

  let timer = 0;
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(harvest, 800);
  };
  later();
  // Results that load as the page scrolls ("More results").
  try {
    new MutationObserver(later).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}
})();
