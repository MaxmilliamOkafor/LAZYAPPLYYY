// Deleting an email template for good (Profile > Email Settings > Templates).
// LazyApply's site only takes a deleted template off the screen: its server
// has no delete, so the template is back on the next visit and can still be
// picked for referral emails. When the user confirms "Delete Template?", this
// marks the template as deleted on the server (its name gets a marker, the
// only change the server accepts), and keeps marked templates out of every
// list on the site and out of the referral emails (see ownMail.js).
(function () {
  "use strict";
  if (window.__lazyDashTemplates) return;
  window.__lazyDashTemplates = true;
  var MARK = "[Deleted] ";
  var API = "https://backend.lazyapply.com/lazyapplyV2/";

  function auth() {
    try {
      var t = localStorage.getItem("token"), u = JSON.parse(localStorage.getItem("user") || "{}");
      return t && u && u.v2Id ? { token: t, base: API + u.v2Id + "/templates" } : null;
    } catch (e) { return null; }
  }
  async function markDeleted(name) {
    var a = auth();
    if (!a || !name) return false;
    var h = { Authorization: "Bearer " + a.token, "Content-Type": "application/json" };
    var list = await (await fetch(a.base, { headers: h })).json().catch(function () { return []; });
    var t = (Array.isArray(list) ? list : []).find(function (x) { return x && x.name === name; });
    if (t) {
      var r = await fetch(a.base + "/" + t.id, { method: "PUT", headers: h, body: JSON.stringify({ name: MARK + t.name, subject: t.subject, content: t.content, attachResume: t.attachResume !== false }) });
      return r.ok;
    }
    // A built-in template the user never edited (ids 1 and 2): saved once, marked.
    var builtin = { "General Referral Request": 1, "Professional Connection Referral": 2 }[name];
    if (builtin) {
      var r2 = await fetch(a.base, { method: "POST", headers: h, body: JSON.stringify({ id: builtin, name: MARK + name, subject: "", content: "", attachResume: false }) });
      return r2.ok;
    }
    return false;
  }

  // Confirm button of the site's "Delete Template?" box.
  document.addEventListener("click", function (e) {
    var b = e.target && e.target.closest && e.target.closest("button");
    if (!b || !/^\s*delete\s*$/i.test(b.textContent || "")) return;
    var box = b.closest('[role="dialog"]');
    if (!box || !/Delete Template\?/.test(box.textContent || "")) return;
    var m = /["“]([^"”]+)["”]/.exec(box.textContent || "");
    if (!m) return;
    markDeleted(m[1].trim()).then(function (ok) { if (!ok) console.warn("[LazyApply] The template could not be deleted on LazyApply's server:", m[1]); });
  }, true);

  // Marked templates never show: template cards, and template lists in menus.
  function hide() {
    document.querySelectorAll("h1,h2,h3,h4,h5,h6,p,span,div,li").forEach(function (n) {
      if (n.children.length || (n.textContent || "").indexOf(MARK) !== 0) return;
      var item = n.closest('li[role="option"], .MuiMenuItem-root, .MuiGrid-item');
      if (item && item.style.display !== "none") item.style.display = "none";
    });
  }
  new MutationObserver(function () { clearTimeout(hide.t); hide.t = setTimeout(hide, 120); }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  hide();
  window.__lazyTemplateMark = MARK;
})();
