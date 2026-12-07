/*
 * Background half of awakeTimers.js: times the waits of hidden application
 * tabs (the background's timers are not slowed when a tab is out of view).
 */
(function () {
  "use strict";
  chrome.runtime.onConnect.addListener((port) => {
    if (!port || port.name !== "lazy-awake-timers") return;
    const live = new Map();
    port.onMessage.addListener((m) => {
      if (!m || typeof m.id !== "number") return;
      const ms = Math.min(Math.max(0, Number(m.ms) || 0), 30 * 60 * 1000);
      live.set(m.id, setTimeout(() => {
        live.delete(m.id);
        try { port.postMessage({ id: m.id }); } catch (e) {}
      }, ms));
    });
    port.onDisconnect.addListener(() => {
      for (const t of live.values()) clearTimeout(t);
      live.clear();
    });
  });
})();
