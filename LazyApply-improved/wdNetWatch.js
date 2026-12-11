/*
 * Workday's own failed requests, for the debug log (page world, Workday only).
 *
 * Workday's "Something went wrong ... Error Code: VPS|..." page (9 Dec: 49 jobs,
 * mostly right after Create Account / Sign In, on My Information) gives no
 * reason, and the debug recorder only saw the extension's own requests. This
 * notes each Workday request that fails (status 400 or more, or no answer):
 * method, path (no query), status and the start of the error text, with email
 * addresses and long numbers taken out. Nothing is changed or sent anywhere:
 * the note is handed to the extension's recorder on this page (wdSource.js).
 */
(function () {
  "use strict";
  if (window.__lazyWdNet) return;
  window.__lazyWdNet = true;
  const scrub = (s) => String(s || "")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/\b\d{6,}\b/g, "[n]")
    .replace(/"(password|token|sessionSecureToken|csrf\w*)"\s*:\s*"[^"]*"/gi, '"$1":"[secret]"')
    .replace(/\s+/g, " ")
    .slice(0, 300);
  const pathOf = (u) => { try { const x = new URL(u, location.href); return x.host === location.host ? x.pathname : x.host + x.pathname; } catch (e) { return String(u).split("?")[0]; } };
  function note(method, url, status, text) {
    try { window.postMessage({ __lazyWdNet: 1, method, path: scrub(pathOf(url)).slice(0, 160), status, text: scrub(text) }, location.origin); } catch (e) {}
  }
  try {
    const of = window.fetch;
    if (typeof of === "function") {
      window.fetch = function (input, init) {
        const url = typeof input === "string" ? input : (input && input.url) || String(input);
        const method = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
        const p = of.apply(this, arguments);
        p.then((res) => {
          if (res && res.status >= 400) res.clone().text().then((t) => note(method, url, res.status, t), () => note(method, url, res.status, ""));
        }, (e) => note(method, url, 0, (e && e.message) || "network error"));
        return p;
      };
    }
  } catch (e) {}
  try {
    const X = XMLHttpRequest.prototype, oo = X.open, os = X.send;
    X.open = function (m, u) { try { this.__lazyWd = [String(m || "GET").toUpperCase(), String(u)]; } catch (e) {} return oo.apply(this, arguments); };
    X.send = function () {
      const i = this.__lazyWd;
      if (i) this.addEventListener("loadend", () => {
        if (this.status >= 400 || this.status === 0) {
          let t = "";
          try { if (this.responseType === "" || this.responseType === "text") t = this.responseText; else if (this.responseType === "json") t = JSON.stringify(this.response); } catch (e) {}
          note(i[0], i[1], this.status, t || (this.status === 0 ? "no answer" : ""));
        }
      });
      return os.apply(this, arguments);
    };
  } catch (e) {}
})();
