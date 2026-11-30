/*
 * End of a run -> the dashboard, reliably.
 *
 * The dashboard switches from "Automation in Progress" to its results when
 * its page receives an AUTOMATION_RESULTS window message. That message used
 * to reach the page only through globalDash.bundle.js, which is injected into
 * whatever tab was active when the dashboard loaded; after a reload, or when
 * another tab was in front, the dashboard had no relay and waited for ever.
 *
 * This script is in every dashboard tab (manifest). background.js hands it
 * the results (LAZY_DASH_RESULTS); it posts them to the page once. Results
 * that could not be delivered (no dashboard tab open, or it was on another
 * page such as Profile) are kept in storage (lazyPendingResults) and posted
 * as soon as a dashboard Jobs page is open.
 */
(function () {
  "use strict";
  if (window.__lazyDashRelay || window.top !== window) return;
  window.__lazyDashRelay = true;
  const KEY = "lazyPendingResults";
  const onJobs = () => /^\/dashboard\/?$/.test(location.pathname) || /^\/dashboard\b/.test(location.pathname);
  const delivered = new Set();

  function post(results) {
    if (!results || !results.type) return false;
    const id = results.__id || JSON.stringify([results.data && results.data.totalLinks, results.data && results.data.status, results.at]);
    if (delivered.has(id)) return true;
    delivered.add(id);
    const msg = Object.assign({}, results);
    delete msg.__id;
    window.postMessage(msg, location.origin);
    try { if (self.__lazyDbg) self.__lazyDbg.log("run", "info", "Results handed to the dashboard page (" + ((results.data && results.data.status) || "") + ")"); } catch (e) {}
    return true;
  }

  chrome.runtime.onMessage.addListener((req, sender, sendResponse) => {
    if (!req || req.type !== "LAZY_DASH_RESULTS") return;
    if (!onJobs()) { sendResponse({ ok: false, why: "dashboard is on " + location.pathname }); return; }
    post(req.results);
    sendResponse({ ok: true });
  });

  // Undelivered results: post them once a Jobs page is open.
  function checkPending() {
    if (!onJobs()) return;
    try {
      chrome.storage.local.get(KEY, (r) => {
        const p = r && r[KEY];
        if (!p || !p.results) return;
        if (Date.now() - (p.at || 0) > 24 * 3600 * 1000) { chrome.storage.local.remove(KEY); return; }
        chrome.storage.local.get("applicationState", (s) => {
          if (s && s.applicationState && s.applicationState.isAutomationActive) return; // a new run is going
          // Give the page a moment to set up its listener.
          setTimeout(() => {
            if (post(p.results)) chrome.storage.local.remove(KEY);
          }, 1500);
        });
      });
    } catch (e) {}
  }
  let href = location.href;
  checkPending();
  setInterval(() => {
    if (location.href !== href) { href = location.href; checkPending(); }
  }, 1000);
  try { chrome.storage.onChanged.addListener((c, a) => { if (a === "local" && c[KEY] && c[KEY].newValue) checkPending(); }); } catch (e) {}
})();
