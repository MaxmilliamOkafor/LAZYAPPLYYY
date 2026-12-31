// Shown in a worker tab that has no job at the moment (parallelApply.js, park()).
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const show = (p) => {
    if (!p) return;
    $("head").textContent = p.paused ? "The run is paused" : "Tab " + p.slot + " of " + p.slots + " is waiting for its next job";
    $("why").textContent = p.paused ? "Press Resume in another tab or on the dashboard." : String(p.why || "").replace(/^Waiting: /, "").replace(/^./, (c) => c.toUpperCase());
    $("bar").max = p.total || 1;
    $("bar").value = p.done || 0;
    $("count").textContent = p.done + " of " + p.total + " jobs done";
  };
  const ask = () => {
    try {
      chrome.runtime.sendMessage({ type: "PARALLEL_WHOAMI" }, (r) => {
        if (chrome.runtime.lastError || !r) return;
        if (r.worker) return show(r.progress);
        $("head").textContent = "The run is over";
        $("why").textContent = "You can close this tab.";
      });
    } catch (e) {}
  };
  ask();
  setInterval(ask, 3000);
})();
