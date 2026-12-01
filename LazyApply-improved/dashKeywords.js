/*
 * The dashboard's keyword box, for long lists. The keywords sat on one endless
 * line that pushed the target and "Start Agent" off the screen. Here they wrap
 * inside the box, which takes the whole width, with the target and Start Agent
 * below. Only the first few of a long list are shown, with the total; a line
 * under them can show all, copy or clear them. A pasted list
 * (commas, semicolons, bullets or one per line) becomes one keyword per entry.
 *
 * The box is found by what is in it, not by the site's code or class names,
 * and only styled: the site's own elements are never moved.
 */
(function () {
  "use strict";
  if (window.__lazyDashKeywords || window.top !== window) return;
  window.__lazyDashKeywords = true;
  const CLEAR = "⁣lazy-clear⁣"; // dashTargets.js empties the list
  const FEW = 5; // shown of a long list, until "Show all"
  const MANY = 2; // one keyword: the box stays as the site made it
  const CSS = `
  [data-lazy-kw=row]{display:flex!important;flex-wrap:wrap!important;align-items:center!important;gap:6px!important;min-width:0!important;height:auto!important;max-height:168px;overflow-x:hidden!important;overflow-y:auto!important;padding:2px 4px 2px 0}
  [data-lazy-kw=row]::-webkit-scrollbar{width:8px}
  [data-lazy-kw=row]::-webkit-scrollbar-thumb{background:#666;border-radius:4px}
  [data-lazy-kw=row] .MuiInputBase-root input{height:32px!important;padding-top:0!important;padding-bottom:0!important;box-sizing:border-box!important}
  [data-lazy-kw=row][data-lazy-open]{max-height:min(60vh,720px)}
  [data-lazy-kw=row]>span{max-width:min(340px,100%)!important;flex:0 0 auto!important}
  [data-lazy-kw=row]>.MuiInputBase-root{flex:1 1 180px!important;min-width:min(180px,100%)!important;height:32px!important}
  [data-lazy-kw=row][data-lazy-short]>span:nth-of-type(n+${FEW + 1}){display:none!important}
  [data-lazy-kw=row]>button{flex:0 0 auto!important}
  [data-lazy-kw=box]{display:flex!important;flex-wrap:wrap!important;align-items:center!important;height:auto!important;min-height:54px!important;max-width:100%!important;min-width:0!important;overflow:hidden!important;padding-top:8px!important;padding-bottom:8px!important;box-sizing:border-box!important}
  [data-lazy-kw=box][data-lazy-many]{flex:1 1 100%!important;width:100%!important}
  [data-lazy-kw=box]>[data-lazy-kw=row]{flex:1 1 0!important}
  [data-lazy-kw=bar]{flex-wrap:wrap!important;max-width:100%!important;min-width:0!important}
  [data-lazy-kw=bar][data-lazy-many]{row-gap:12px!important;justify-content:center!important}
  [data-lazy-kw=up]{min-width:0!important;max-width:100%!important}
  `;
  const set = (el, k, v) => { if (v === null ? el.hasAttribute(k) : el.getAttribute(k) !== v) v === null ? el.removeAttribute(k) : el.setAttribute(k, v); };
  const onJobs = () => /^\/dashboard\/?$/.test(location.pathname);
  let row = null, host = null, ui = null, shown = -1, open = false;

  const inputOf = (r) => r.querySelector(":scope > .MuiInputBase-root input");
  const chipsOf = (r) => [...r.children].filter((c) => c.tagName === "SPAN" && /\S/.test(c.textContent) && c.querySelector("button"));
  const isRow = (r) => !!(r && r.isConnected && inputOf(r) && (chipsOf(r).length || /job title/i.test(inputOf(r).placeholder)));
  function find() {
    if (isRow(row)) return row;
    for (const i of document.querySelectorAll(".MuiInputBase-root input")) {
      const r = i.closest(".MuiInputBase-root").parentElement;
      if (!r || !r.parentElement) continue;
      if (/enter job title/i.test(i.placeholder)) return r;
      const add = [...r.children].some((c) => c.tagName === "BUTTON" && /^\s*\+?\s*add\s*$/i.test(c.textContent));
      if (add && chipsOf(r).some((c) => c.querySelector('button[aria-label^="Remove "]'))) return r;
    }
    return null;
  }
  const textOf = (c) => c.title || (c.firstElementChild || c).textContent.trim();
  function type(v) {
    const i = row && inputOf(row);
    if (!i) return;
    i.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, v);
    i.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function build() {
    host = document.createElement("div");
    host.id = "lazy-keyword-tools";
    host.style.cssText = "all:initial;display:block;flex:1 1 100%;order:99;margin:6px 0 0";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>:host{display:block}.l{font:12px/18px Roboto,"Segoe UI",Arial,sans-serif;display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px;padding:6px 8px 0;border-top:1px solid rgba(128,128,128,.28);color:#a9a9a9}.n{flex:1 1 auto}button{all:unset;cursor:pointer;color:#6cb2ff;padding:2px 0}button:hover,button:focus-visible{text-decoration:underline}</style><div class="l"><span class="n" aria-live="polite"></span><button type="button" id="o"></button><button type="button" id="c">Copy</button><button type="button" id="x">Clear keywords</button></div>`;
    const $ = (s) => root.querySelector(s);
    ui = { n: $(".n"), o: $("#o"), c: $("#c"), x: $("#x") };
    const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
    let sure = 0, t = 0;
    const calm = () => { sure = 0; ui.x.textContent = "Clear keywords"; };
    ui.o.addEventListener("click", (e) => { stop(e); open = !open; shown = -1; apply(); });
    ui.c.addEventListener("click", async (e) => {
      stop(e);
      try { await navigator.clipboard.writeText(chipsOf(row).map(textOf).join(", ")); ui.c.textContent = "Copied"; } catch (x) { ui.c.textContent = "Could not copy"; }
      setTimeout(() => (ui.c.textContent = "Copy"), 1500);
    });
    ui.x.addEventListener("click", (e) => {
      stop(e);
      clearTimeout(t);
      if (!sure) { sure = 1; ui.x.textContent = "Clear all " + chipsOf(row).length + "?"; t = setTimeout(calm, 3000); return; }
      calm();
      open = false;
      type(CLEAR);
    });
  }

  function apply() {
    if (!onJobs()) return;
    row = find();
    if (!row) return;
    const box = row.parentElement, bar = box.parentElement;
    if (!document.getElementById("lazy-keyword-css")) {
      const st = document.createElement("style");
      st.id = "lazy-keyword-css";
      st.textContent = CSS;
      (document.head || document.documentElement).appendChild(st);
    }
    const n = chipsOf(row).length;
    const many = n >= MANY;
    set(row, "data-lazy-kw", many ? "row" : null);
    set(box, "data-lazy-kw", many ? "box" : null);
    if (bar) {
      set(bar, "data-lazy-kw", many ? "bar" : null);
      set(bar, "data-lazy-many", many ? "" : null);
      for (let e = bar.parentElement, k = 0; e && e !== document.body && k < 3; e = e.parentElement, k++) set(e, "data-lazy-kw", many ? "up" : null);
    }
    set(box, "data-lazy-many", many ? "" : null);
    const long = n > FEW + 1;
    set(row, "data-lazy-short", long && !open ? "" : null);
    set(row, "data-lazy-open", many && open ? "" : null);
    if (!many) { if (host && host.isConnected) host.remove(); shown = n; return; }
    if (!host) build();
    if (host.parentNode !== box) box.appendChild(host);
    if (n === shown) return;
    const grew = n > shown && shown >= 0;
    shown = n;
    ui.n.textContent = n + " keywords" + (long && !open ? " added, showing the first " + FEW : "");
    ui.o.textContent = open ? "Show less" : "Show all";
    ui.o.style.display = long ? "" : "none";
    if (grew && open) row.scrollTop = row.scrollHeight; // the newest, and the place to type
  }

  // A pasted list: line breaks would be lost in the one-line box, and the last
  // entry would stay behind as loose text.
  document.addEventListener("paste", (e) => {
    if (!onJobs() || !isRow(row) || e.target !== inputOf(row)) return;
    const text = (e.clipboardData && e.clipboardData.getData("text/plain")) || "";
    if (!/[,;|\n\r\t•]/.test(text.trim())) return;
    const seen = new Set(chipsOf(row).map((c) => textOf(c).toLowerCase()));
    const list = [];
    for (const raw of text.split(/[,;|\n\r\t•]+/)) {
      const v = raw.replace(/^[\s\-–*·]+/, "").replace(/\s+/g, " ").trim();
      if (!v || seen.has(v.toLowerCase())) continue;
      seen.add(v.toLowerCase());
      list.push(v);
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (list.length) type(list.join(", ") + ", ");
  }, true);

  let queued = false;
  const later = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; try { apply(); } catch (e) {} }, 30); };
  new MutationObserver(later).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("resize", () => { shown = -1; later(); });
  later();
})();
