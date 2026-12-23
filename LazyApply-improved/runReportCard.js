/*
 * "What happened to each job" card under LazyApply's Application Results.
 * Reads the report background.js saved at the end of the run (lazyLastRun,
 * see runReport.js): one line per outcome with its count and reasons, and the
 * full list of jobs with what happened to each.
 */
(function () {
  "use strict";
  if (window.__lazyRunCard || window.top !== window) return;
  window.__lazyRunCard = true;

  const ORDER = ["applied", "unconfirmed", "failed", "closed", "stuck", "timeout", "redirected", "needs_you", "already", "limit", "skipped", "not_reached"];
  const COLOR = { applied: "#3ddc84", unconfirmed: "#9cc9ff", failed: "#ff6b6b", closed: "#a9a9a9", stuck: "#f5a623", timeout: "#f5a623", redirected: "#c39bff", needs_you: "#ffd166", already: "#8fd3a8", limit: "#a9a9a9", skipped: "#a9a9a9", not_reached: "#777" };
  let host = null, shown = 0;
  const DBG_URL = chrome.runtime.getURL("debugger.html");

  function el(tag, css, text) {
    const e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text != null) e.textContent = text;
    return e;
  }

  function render(rep) {
    const root = host.shadowRoot;
    root.textContent = "";
    const box = el("div", "font-family:Roboto,Segoe UI,Arial,sans-serif;background:#141414;border:1px solid #2a2a2a;border-radius:8px;padding:18px 20px;color:#e8e8e8;margin:16px 0");
    box.appendChild(el("div", "font-size:17px;font-weight:600;margin-bottom:4px", "What happened to each job"));
    const sum = ORDER.filter((k) => rep.counts[k]).map((k) => rep.counts[k]).reduce((a, b) => a + b, 0);
    box.appendChild(el("div", "font-size:12.5px;color:#a9a9a9;margin-bottom:12px", (rep.status === "interrupted" ? "Run stopped. " : "") + sum + " of " + rep.total + " jobs accounted for · " + new Date(rep.at).toLocaleString()));
    for (const k of ORDER) {
      const n = rep.counts[k];
      if (!n) continue;
      const row = el("div", "display:flex;gap:10px;align-items:baseline;padding:6px 0;border-top:1px solid #222");
      row.appendChild(el("span", "width:9px;height:9px;border-radius:50%;flex:none;background:" + COLOR[k]));
      row.appendChild(el("span", "width:34px;text-align:right;font-weight:600;font-variant-numeric:tabular-nums", String(n)));
      const txt = el("div", "flex:1;font-size:13px");
      txt.appendChild(el("div", "", (rep.labels && rep.labels[k]) || k));
      const rs = Object.entries((rep.reasons && rep.reasons[k]) || {}).sort((a, b) => b[1] - a[1]).slice(0, 4);
      for (const [r, c] of rs) txt.appendChild(el("div", "color:#a9a9a9;font-size:12px", (rs.length > 1 || c !== n ? c + " × " : "") + r));
      row.appendChild(txt);
      box.appendChild(row);
    }
    // Per ATS: how many applied out of how many, worst first.
    const by = {};
    for (const r of rep.rows) { const k = r.ats || "Other"; by[k] = by[k] || { n: 0, ok: 0 }; by[k].n++; if (r.outcome === "applied") by[k].ok++; }
    const atsRows = Object.entries(by).sort((x, y) => (y[1].n - y[1].ok) - (x[1].n - x[1].ok));
    if (atsRows.length) {
      const t = el("div", "margin-top:10px;font-size:12.5px;color:#a9a9a9");
      t.appendChild(el("div", "color:#e8e8e8;margin-bottom:4px", "By ATS (applied / jobs)"));
      for (const [k, v] of atsRows) t.appendChild(el("div", "", k + ": " + v.ok + " / " + v.n + (v.n - v.ok ? " (" + (v.n - v.ok) + " not applied)" : "")));
      box.appendChild(t);
    }
    const det = el("details", "margin-top:10px;font-size:12.5px");
    det.appendChild(el("summary", "cursor:pointer;color:#9cc9ff", "Show all " + rep.rows.length + " jobs"));
    const list = el("div", "max-height:420px;overflow:auto;margin-top:8px");
    rep.rows.forEach((r, i) => {
      const line = el("div", "padding:5px 0;border-top:1px solid #222;display:flex;gap:8px");
      line.appendChild(el("span", "color:#777;width:28px;flex:none;text-align:right", String(i + 1)));
      const mid = el("div", "flex:1;min-width:0");
      if (r.ats) mid.appendChild(el("span", "display:inline-block;font-size:11px;color:#9cc9ff;border:1px solid #2d4766;border-radius:10px;padding:0 7px;margin-right:6px", r.ats));
      const a = el("a", "color:#e8e8e8;text-decoration:none", [r.title, r.company].filter(Boolean).join(" – ") || r.url);
      if (/^https?:\/\//.test(r.url)) { a.href = r.url; a.target = "_blank"; a.rel = "noopener"; }
      mid.appendChild(a);
      mid.appendChild(el("div", "color:" + COLOR[r.outcome] + ";font-size:12px", ((rep.labels && rep.labels[r.outcome]) || r.outcome) + (r.reason ? ": " + r.reason : "")));
      line.appendChild(mid);
      list.appendChild(line);
    });
    det.appendChild(list);
    box.appendChild(det);
    const dbg = el("button", "margin-top:12px;background:#1f3a5c;color:#e8e8e8;border:1px solid #2d5582;border-radius:6px;padding:7px 12px;font-size:13px;cursor:pointer", "Open the Debugger: every step of this run, root causes, export");
    const note = el("div", "font-size:12px;color:#f5a623;margin-top:6px;display:none", "");
    // Fallback: open the page straight from here. Used when the background
    // does not answer, e.g. the extension was reloaded after this tab opened.
    const direct = () => {
      const w = window.open(DBG_URL, "_blank");
      if (!w) { note.textContent = "LazyApply was updated since this page opened. Reload this page, then press the button again."; note.style.display = "block"; }
    };
    dbg.onclick = () => {
      let done = false;
      const t = setTimeout(() => { if (!done) direct(); }, 1500);
      try {
        if (!chrome.runtime || !chrome.runtime.id) throw new Error("context gone");
        chrome.runtime.sendMessage({ type: "LAZY_OPEN_DEBUGGER", run: rep.run || undefined }, (res) => {
          done = !chrome.runtime.lastError && !!(res && res.ok);
          clearTimeout(t);
          if (!done) direct();
        });
      } catch (e) { done = true; clearTimeout(t); direct(); }
    };
    box.appendChild(dbg);
    box.appendChild(note);
    root.appendChild(box);
  }

  // The "Application Results" card of the dashboard.
  function resultsCard() {
    const hs = document.querySelectorAll("h1,h2,h3,h4,h5,h6,div,span,p");
    for (const h of hs) {
      if (h.childElementCount || h.textContent.trim() !== "Application Results") continue;
      let c = h.parentElement;
      for (let i = 0; c && i < 6; i++, c = c.parentElement) if (/Total Jobs Applied/.test(c.textContent) && /Success/.test(c.textContent)) return c;
    }
    return null;
  }

  // The dashboard's chart calls every job not applied "Failed" (8 Dec run:
  // "Failed (108)" with 3 real failures, 3 time-outs and 102 skipped).
  function relabel(card, rep) {
    const notApplied = (rep.total || 0) - ((rep.counts && rep.counts.applied) || 0);
    const failed = (rep.counts && rep.counts.failed) || 0;
    // React writes "Failed ({n})" as three text nodes ("Failed (", "1", ")"):
    // match on the element's whole text, change only the node holding the
    // word so React keeps its own nodes.
    for (const el of card.querySelectorAll("p, span, div, li, label")) {
      if (el.childElementCount) continue;
      const m = /^\s*Failed\s*\((\d+)\)\s*$/.exec(el.textContent || "");
      if (!m || Number(m[1]) !== notApplied || Number(m[1]) === failed) continue;
      const n = [...el.childNodes].find((x) => x.nodeType === 3 && /Failed/.test(x.nodeValue));
      if (n) n.nodeValue = n.nodeValue.replace(/Failed/, "Not applied");
    }
  }

  function tick() {
    const card = resultsCard();
    if (!card) {
      if (host && !host.isConnected) host = null;
      return;
    }
    chrome.storage.local.get("lazyLastRun", (r) => {
      const rep = r && r.lazyLastRun;
      if (!rep || !Array.isArray(rep.rows)) return;
      if (!host) {
        host = document.createElement("div");
        host.id = "lazy-run-report";
        host.attachShadow({ mode: "open" });
      }
      if (host.previousElementSibling !== card) card.insertAdjacentElement("afterend", host);
      if (shown !== rep.at) { shown = rep.at; render(rep); }
      relabel(card, rep);
    });
  }
  setInterval(tick, 1500);
  chrome.storage.onChanged.addListener((c) => { if (c.lazyLastRun) { shown = 0; tick(); } });
})();
