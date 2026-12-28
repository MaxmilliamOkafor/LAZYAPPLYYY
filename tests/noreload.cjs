// A newer version on disk must not cut off a run (28 Dec 2026).
const path = require("path"), fs = require("fs"), vm = require("vm");
const dir = process.argv[2];
let ok = 0, n = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function one(name, store, tabs, want) {
  let reloads = 0; const L = [];
  const chrome = {
    runtime: { id: "x", getManifest: () => ({ version: "1" }), getURL: (p) => "ext://" + p, reload: () => { reloads++; }, onMessage: { addListener: (f) => L.push(f) }, lastError: null },
    storage: { local: { get: async () => store, set: async () => {}, remove: async () => {} }, onChanged: { addListener() {} } },
    tabs: { get: async (id) => { if (tabs.includes(id)) return { id }; throw new Error("no tab"); }, query: async () => [] },
  };
  const c = { chrome, console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, URL, URLSearchParams, AbortController, TextDecoder, TextEncoder, fetch: async () => ({ ok: true, status: 200, json: async () => ({ version: "2" }), text: async () => "" }) };
  c.self = c; c.globalThis = c;
  vm.createContext(c);
  for (const f of ["searchBoostBoards.js", "searchBoost.js"]) vm.runInContext(fs.readFileSync(path.join(dir, f), "utf8"), c);
  for (const type of ["SEARCH_BOOST_PING", "PING", "SEARCH_BOOST_WARM", "x"]) for (const f of L) { try { f({ type }, { id: "x", tab: { id: 1 }, url: "https://app.lazyapply.com/" }, () => {}); } catch (e) {} }
  await sleep(400);
  n++; const good = !!reloads === want; if (good) ok++;
  console.log((good ? "ok   " : "FAIL ") + name + " (reloads " + reloads + ")");
}
(async () => {
  await one("no run: the new version takes over", {}, [], true);
  await one("one-tab run going: left alone", { applicationState: { isAutomationActive: true }, automationTabId: 7 }, [7], false);
  await one("several-tab run going: left alone", { lazyParallelRun: { active: true, workers: { 9: {} } } }, [9], false);
  await one("old run whose tab is gone: the new version takes over", { applicationState: { isAutomationActive: true }, automationTabId: 7 }, [], true);
  console.log(ok + "/" + n + " ok"); process.exit(ok === n ? 0 : 1);
})();
