// "Send to AI Apply" in LazyApply's "Choose Application Method" window.
// Adds one block under Direct Application / Application with Referral. It
// sends the jobs ticked on the page to the user's own AI Apply Auto Apply
// (aiapplyBridge.js does the talking). It shows how many jobs will go and the
// AI Apply credits first, and sends only when the user presses the button.
(function () {
  "use strict";
  if (window.__lazyDashAiApply) return;
  window.__lazyDashAiApply = true;

  var ACCENT = "#5b5bf0";
  var CSS =
    ".lz-aa{margin:16px 0 4px;border:1px solid rgba(45,45,45,.16);border-radius:12px;padding:16px 18px;font:400 14px/1.5 Roboto,Helvetica,Arial,sans-serif;color:inherit}" +
    ".lz-aa h4{margin:0 0 2px;font-size:16px;font-weight:600}" +
    ".lz-aa p{margin:0;opacity:.75}" +
    ".lz-aa .lz-aa-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px}" +
    ".lz-aa button{appearance:none;border:1px solid " + ACCENT + ";background:" + ACCENT + ";color:#fff;border-radius:8px;padding:8px 16px;font:500 14px Roboto,Helvetica,Arial,sans-serif;cursor:pointer}" +
    ".lz-aa button.lz-aa-ghost{background:transparent;color:" + ACCENT + "}" +
    ".lz-aa button[disabled]{opacity:.5;cursor:default}" +
    ".lz-aa .lz-aa-note{font-size:13px;opacity:.8}" +
    ".lz-aa ul{margin:10px 0 0;padding:0;list-style:none;max-height:180px;overflow:auto}" +
    ".lz-aa li{padding:6px 0;border-top:1px solid rgba(45,45,45,.08);font-size:13px}" +
    ".lz-aa li b{font-weight:600}" +
    ".lz-aa .ok{color:#1f8a4c}.lz-aa .no{color:#b4232f}";

  var send = function (msg) {
    return new Promise(function (r) {
      try { chrome.runtime.sendMessage(msg, function (res) { void chrome.runtime.lastError; r(res || { ok: false, text: "The extension did not answer. Reload the page." }); }); }
      catch (e) { r({ ok: false, text: "The extension was reloaded. Reload the page." }); }
    });
  };
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }

  // The ticked job cards: title and company are the card's first two lines.
  function pickedJobs() {
    var out = [], seen = {};
    document.querySelectorAll(".checkbox-area").forEach(function (box) {
      var cb = box.querySelector('input[type="checkbox"]');
      if (!cb || !cb.checked) return;
      var card = box.parentElement;
      for (var i = 0; i < 4 && card && card.innerText.split("\n").filter(Boolean).length < 3; i++) card = card.parentElement;
      if (!card) return;
      // The place sits in the card's lower half ("Posted 6 days ago · … · Limerick Ireland"):
      // take the whole card, never a box that holds several cards.
      var whole = card;
      for (var k = 0; k < 4 && whole.parentElement && whole.parentElement.querySelectorAll(".checkbox-area").length === 1; k++) {
        whole = whole.parentElement;
        if (/ · /.test(whole.innerText || "")) break;
      }
      var lines = card.innerText.split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
      var title = lines[0], company = lines[1];
      if (!title || !company) return;
      var a = card.querySelector("a[href^='http']");
      var key = (title + "|" + company).toLowerCase();
      if (seen[key]) return;
      seen[key] = 1;
      out.push({ title: title, company: company, url: a ? a.href : "", place: (whole.innerText || "").split("\n").slice(2).join(" · ").slice(0, 400) });
    });
    return out;
  }

  function build(dialog) {
    if (dialog.querySelector(".lz-aa")) return;
    var anchor = Array.prototype.find.call(dialog.querySelectorAll("*"), function (n) { return n.children.length === 0 && /Recommended for better visibility/.test(n.textContent); });
    var block = el("div", { class: "lz-aa" });
    block.appendChild(el("h4", {}, "Send to AI Apply"));
    block.appendChild(el("p", {}, "AI Apply applies to the selected jobs from its own servers, with its own CV and cover letter. Each job uses one AI Apply credit."));
    var info = el("div", { class: "lz-aa-row lz-aa-note" }, "Checking your AI Apply connection…");
    var row = el("div", { class: "lz-aa-row" });
    var go = el("button", { type: "button", disabled: "" }, "Send to AI Apply");
    var connect = el("button", { type: "button", class: "lz-aa-ghost", style: "display:none" }, "Connect AI Apply");
    row.appendChild(go); row.appendChild(connect);
    var list = el("ul");
    block.appendChild(info); block.appendChild(row); block.appendChild(list);
    // The whole "Application with Referral" option: climb until the parent also holds "Direct Application",
    // so the block sits below the option as its own row, not squeezed inside it.
    var host = anchor;
    while (host && host.parentElement && host.parentElement !== dialog && !/Direct Application/.test(host.parentElement.textContent || "")) host = host.parentElement;
    var parent = host && host.parentElement ? host.parentElement : (dialog.querySelector(".MuiDialogContent-root") || dialog);
    if (host && host.nextSibling) parent.insertBefore(block, host.nextSibling); else parent.appendChild(block);

    var st = null;
    function refresh() {
      var n = pickedJobs().length;
      if (!st) return;
      if (!st.connected) {
        info.textContent = st.text || "Connect your AI Apply account to send jobs to it.";
        connect.style.display = ""; go.disabled = true; go.textContent = "Send to AI Apply";
        return;
      }
      connect.style.display = "none";
      var bits = [typeof st.credits === "number" ? st.credits + " credits left" : "", st.dailyLimit ? "daily limit " + st.dailyLimit : ""].filter(Boolean);
      info.textContent = (st.active ? "Connected. Auto Apply is on" : "Connected, but Auto Apply is not active on your AI Apply plan") + (bits.length ? ", " + bits.join(", ") : "") + ".";
      go.disabled = !n || !st.active || (typeof st.credits === "number" && st.credits < 1);
      go.textContent = n ? "Send " + n + " job" + (n > 1 ? "s" : "") + " to AI Apply" : "Select jobs to send";
    }
    send({ type: "LAZY_AA_STATUS" }).then(function (r) { st = r || { connected: false }; refresh(); });
    var timer = setInterval(function () { if (!document.body.contains(block)) clearInterval(timer); else refresh(); }, 1000);

    connect.addEventListener("click", function () {
      connect.disabled = true; info.textContent = "Approve LazyApply in the AI Apply tab that opened…";
      send({ type: "LAZY_AA_CONNECT" }).then(function (r) { connect.disabled = false; st = r && r.connected ? r : { connected: false, text: (r && r.text) || "Not connected." }; refresh(); });
    });
    go.addEventListener("click", function (e) {
      e.preventDefault(); e.stopPropagation();
      var jobs = pickedJobs();
      if (!jobs.length) return;
      go.disabled = true; go.textContent = "Sending " + jobs.length + "…"; list.textContent = "";
      send({ type: "LAZY_AA_SEND", jobs: jobs }).then(function (r) {
        info.textContent = r.text || (r.ok ? "Done." : "Not sent.");
        (r.results || []).forEach(function (x) {
          var li = el("li");
          li.appendChild(el("b", {}, x.title + ", " + x.company + ": "));
          li.appendChild(el("span", { class: x.status === "sent" ? "ok" : x.status === "failed" ? "no" : "" }, x.text || x.status));
          list.appendChild(li);
        });
        send({ type: "LAZY_AA_STATUS" }).then(function (s) { st = s; refresh(); });
      });
    });
  }

  function scan() {
    document.querySelectorAll('[role="dialog"]').forEach(function (d) {
      if (/Choose Application Method/.test(d.textContent || "")) build(d);
    });
  }
  var style = el("style", {}, CSS);
  (document.head || document.documentElement).appendChild(style);
  new MutationObserver(function () { scan(); }).observe(document.documentElement, { childList: true, subtree: true });
  scan();
})();
