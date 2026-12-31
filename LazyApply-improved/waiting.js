// Shown in a worker tab that has no job at the moment (parallelApply.js, park()).
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const NOTE = $("note").textContent;
  const show = (p) => {
    if (!p) return;
    // Every other job is done and the rest waits for Workable's pause: said plainly,
    // with a way to end the run (31 Dec: 16 min of this looked like a crash).
    const last = !!p.last && !p.paused;
    const n = p.left === 1 ? "1 Workable job" : p.left + " Workable jobs";
    $("head").textContent = p.paused ? "The run is paused" : last ? "Everything else is done: " + n + " left" : "Tab " + p.slot + " of " + p.slots + " is waiting for its next job";
    $("why").textContent = p.paused ? "Press Resume in another tab or on the dashboard." : String(p.why || "").replace(/^Waiting: /, "").replace(/^./, (c) => c.toUpperCase());
    $("note").textContent = last ? "Leave this open and they are applied to by themselves, or finish now and see your results." : NOTE;
    $("finish").hidden = !last;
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
        $("note").textContent = "";
        $("finish").hidden = true;
      });
    } catch (e) {}
  };
  $("finish").addEventListener("click", () => {
    $("finish").disabled = true;
    try { chrome.runtime.sendMessage({ type: "QUIT_AUTOMATION_BUTTON" }, () => void chrome.runtime.lastError); } catch (e) {}
  });
  ask();
  setInterval(ask, 3000);
})();
