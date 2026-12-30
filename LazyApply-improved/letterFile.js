/*
 * A form that insists on a cover letter FILE ("Would you like to upload your
 * letter of motivation?*", Ayvens, 28 Dec 2026): nothing here filled that box,
 * so the job was left with "required question left unanswered".
 *
 * Job Genie's tailored letter comes first: when Job Genie is on the page it has
 * JG_WAIT to put its own there. Otherwise the letter is written the way
 * LazyApply already answers a "cover letter" text box (its own AI, from your
 * resume), and saved as a one-page PDF. Only a REQUIRED box that is empty, only
 * in the run's own tab, twice at most per page. A letter that comes back empty,
 * too short or with a [placeholder] in it is never attached.
 */
(function () {
  "use strict";
  const g = typeof globalThis !== "undefined" ? globalThis : window;
  if (g.__lazyLetter) return;
  const LETTER = /cover(ing)?[\s_-]*letter|letter of (motivation|interest|application)|motivation(al)?[\s_-]*(letter|statement)|anschreiben|(motivations|bewerbungs)schreiben|lettre de (motivation|candidature)|carta de (presentaci[oó]n|motivaci[oó]n|apresenta[cç][aã]o|motiva[cç][aã]o)|lettera di (presentazione|motivazione)|motivatiebrief|list motywacyjny|personligt brev/i;
  const CV = /\b(resume|résumé|cv|curriculum|lebenslauf)\b/i;
  const HAS = '[data-automation-id="file-upload-successful"], [data-automation-id="file-upload-item"], [data-automation-id="file-upload-item-name"], [data-automation-id="delete-file"], [data-automation-id*="progress" i], [role="progressbar"]';
  const JG_WAIT = g.__lazyLetterWait || 25000;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = (lvl, m) => { try { if (self.__lazyDbg) self.__lazyDbg.log("field", lvl, m); } catch (e) {} };
  const get = (keys) => new Promise((res) => { try { chrome.storage.local.get(keys, (r) => { void chrome.runtime.lastError; res(r || {}); }); } catch (e) { res({}); } });

  // ------------------------------------------------------------- the PDF --
  const W = "278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584".split(" ").map(Number);
  const widthOf = (s, size) => { let n = 0; for (let i = 0; i < s.length; i++) n += W[s.charCodeAt(i) - 32] || 556; return (n * size) / 1000; };
  // Helvetica's own character set: curly quotes and dashes made plain, a letter
  // it does not have written without its accent.
  function plain(s) {
    return String(s || "").replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s*\u2014\s*/g, " - ").replace(/[\u2010-\u2013]/g, "-").replace(/\u2026/g, "...").replace(/[\u00a0\u2009\u202f]/g, " ").replace(/[•▪●]/g, "-")
      .replace(/[^\x20-\x7e\xa1-\xff\n]/g, (c) => { const d = c.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); return /^[\x20-\x7e]+$/.test(d) ? d : ""; });
  }
  function wrap(text, size, max) {
    const out = [];
    let line = "";
    for (const w of text.split(/\s+/).filter(Boolean)) {
      const next = line ? line + " " + w : w;
      if (line && widthOf(next, size) > max) { out.push(line); line = w; } else line = next;
    }
    if (line) out.push(line);
    return out;
  }
  /** head: [name, contact line]; body: paragraphs. One A4 page, or null when it does not fit. */
  function pdf(head, paras) {
    const left = 64, right = 595 - 64;
    for (const size of [11, 10.5, 10]) {
      const lead = size * 1.42, ops = [];
      let y = 770;
      const put = (t, s, font) => ops.push("BT /" + font + " " + s + " Tf 1 0 0 1 " + left + " " + y.toFixed(1) + " Tm (" + t.replace(/[\\()]/g, "\\$&") + ") Tj ET");
      if (head[0]) { put(plain(head[0]), 16, "F2"); y -= 18; }
      for (const l of wrap(plain(head[1] || ""), 9.5, right - left)) { put(l, 9.5, "F1"); y -= 13; }
      y -= 18;
      for (const p of paras) {
        for (const row of plain(p).split("\n")) for (const l of wrap(row, size, right - left)) { put(l, size, "F1"); y -= lead; }
        y -= size * 0.8;
      }
      if (y < 50) continue;
      const body = ops.join("\n");
      const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>",
        "<< /Length " + body.length + " >>\nstream\n" + body + "\nendstream",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"];
      let s = "%PDF-1.4\n";
      const at = [];
      objs.forEach((o, i) => { at.push(s.length); s += i + 1 + " 0 obj\n" + o + "\nendobj\n"; });
      const xref = s.length;
      s += "xref\n0 " + (objs.length + 1) + "\n0000000000 65535 f \n" + at.map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("") + "trailer\n<< /Size " + (objs.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF";
      return Uint8Array.from(s, (c) => c.charCodeAt(0) & 255); // one byte a character: the offsets hold
    }
    return null;
  }

  // ---------------------------------------------------------- the letter --
  // The AI's text without its own address block, greeting and sign-off.
  function bodyOf(answer) {
    let t = String(answer || "").replace(/\r/g, "").replace(/\*\*|__|^#+\s*/gm, "").trim();
    const hi = /^[ \t]*(dear|hello|hi|to whom)\b[^\n]*\n?/im.exec(t);
    let hello = "Dear Hiring Team,";
    if (hi) { t = t.slice(hi.index + hi[0].length); if (hi[0].trim().length < 70) hello = hi[0].trim(); else t = hi[0].replace(/^[^,]*,\s*/, "") + "\n" + t; }
    const bye = /\n[ \t]*(kind regards|warm regards|best regards|regards|sincerely|yours (sincerely|faithfully|truly)|best|thank you)\s*,?[ \t]*(\n|$)/i.exec(t);
    if (bye) t = t.slice(0, bye.index);
    const paras = t.split(/\n\s*\n|\n/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
    const all = paras.join(" ");
    if (all.length < 250 || all.length > 3200 || /\[[^\]]{2,40}\]|<[^>]{2,40}>|\{[^}]{2,40}\}|\b(as an ai|n\/a|lorem)\b/i.test(all)) return null;
    return { hello, paras };
  }
  async function thisJob() {
    const r = await get(["applicationState"]);
    const st = r.applicationState || {}, links = st.links || [];
    const id = (u) => { try { return new URL(u).pathname.replace(/\/(apply|application).*$/i, "").split("/").filter(Boolean).pop() || ""; } catch (e) { return ""; } };
    const me = id(location.href);
    const l = (me && links.find((x) => x && id(x.url) === me)) || links[st.currentIndex] || {};
    return { title: String(l.title || l.jobTitle || document.title || "").trim().slice(0, 120), company: String(l.companyName || l.company || "").trim().slice(0, 80) };
  }
  async function write(job) {
    const r = await get(["token", "resumeMeta", "lazyAnswerProfile", "workdayEmail"]);
    const prof = r.lazyAnswerProfile || {}, rd = prof.resume_data || {}, pi = rd.personalInformation || {};
    if (!r.token || !rd.workExperience) return null;
    const question = "Cover letter for the role of " + (job.title || "this position") + (job.company ? " at " + job.company : "") + ". Write it in full, 150 to 220 words in three short paragraphs, using only facts from my resume. Say in the first paragraph why this role and company. British spelling. No placeholders, no address block, nothing about salary, notice period, relocation or work permits.";
    const keep = ["personalInformation", "workExperience", "education", "skills", "languages", "achievements", "certifications", "miscellaneous"];
    const body = { questions: [{ id: 1, type: "textarea", question, options: [], placeholder: "" }], platformname: "ats", resumeId: (r.resumeMeta && r.resumeMeta.resumeId) || prof.resumeId || "", resumeData: Object.fromEntries(Object.entries(rd).filter(([k]) => keep.includes(k))), url: location.href };
    const ai = (g.__lazyAi = g.__lazyAi || { open: 0, since: 0, last: 0 }); // workdayStuck.js: an answer on its way is progress
    if (!ai.open++) ai.since = Date.now();
    let answer = "";
    try {
      for (const wait of [0, 2500]) {
        if (wait) await sleep(wait);
        try {
          const x = await fetch("https://backend.lazyapply.com/lazyapplyV2/saveQuestionsV2", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + r.token }, body: JSON.stringify(body), signal: AbortSignal.timeout(40000) });
          if (!x.ok) continue;
          answer = (((await x.json()) || {}).answers || []).map((a) => a && a.answer).find(Boolean) || "";
          if (answer) break;
        } catch (e) {}
      }
    } finally { ai.open = Math.max(0, ai.open - 1); ai.last = Date.now(); }
    const said = bodyOf(answer);
    if (!said) return null;
    const first = String(pi.firstName || pi.first_name || "").trim(), last = String(pi.lastName || pi.last_name || "").trim();
    const name = (first + " " + last).trim() || String(pi.name || pi.fullName || "").trim();
    if (!name) return null;
    const mail = String(r.workdayEmail || pi.email || "").trim();
    const phone = String(pi.phoneNumber || pi.phone || "").trim();
    const bytes = pdf([name, [phone, mail].filter(Boolean).join("  |  ")], [said.hello].concat(said.paras, "Kind regards,\n" + name));
    return bytes && new File([bytes], name.normalize("NFD").replace(/[^A-Za-z ]/g, "").trim().replace(/\s+/g, "_") + "_Cover_Letter.pdf", { type: "application/pdf" });
  }

  // ------------------------------------------------------------- the box --
  function boxOf(i) {
    const own = i.closest('[data-automation-id^="formField"]');
    if (own) return own;
    let n = i.parentElement, best = n;
    for (let k = 0; k < 6 && n; k++, n = n.parentElement) {
      if (n.querySelectorAll('input[type="file"]').length > 1) break;
      if (n.querySelector("input:not([type=file]):not([type=hidden]), textarea, select")) break;
      best = n;
    }
    return best;
  }
  function said(box) {
    const by = (box.closest("[aria-labelledby]") || box).getAttribute("aria-labelledby");
    const heads = by ? by.split(/\s+/).map((id) => (document.getElementById(id) || {}).textContent || "").join(" ") : "";
    return ((box.textContent || "") + " " + (box.querySelector('input[type="file"]') || { id: "" }).id + " " + heads).replace(/\s+/g, " ").slice(0, 600);
  }
  /** The required, still empty box that asks for a letter; null when there is none. */
  function wanted() {
    for (const i of document.querySelectorAll('input[type="file"]')) {
      if (i.disabled || (i.files && i.files.length) || i.closest("#lazy-panel,[id^=lazy],[id^=jg-],[id^=ua-]")) continue;
      const box = boxOf(i);
      if (!box || !box.getClientRects().length || box.querySelector(HAS)) continue;
      const t = said(box);
      if (!LETTER.test(t) || (CV.test(t) && !/^\W*(cover|letter|would you|please|motivation)/i.test(t.trim()))) continue;
      if (/[\w)-]{2}\.(pdf|docx?|rtf)\b(?!\s*,)/i.test(t.replace(/\((file types|accepted|max)[^)]*\)/gi, "")) && !/file types|accepted|allowed|formats?/i.test(t)) continue; // a file is shown
      const must = i.required || i.getAttribute("aria-required") === "true" || /\*|\brequired\b|erforderlich|obligatoire|obligatorio/i.test(t) || !!box.querySelector('[aria-required="true"], [aria-invalid="true"]');
      if (must) return { i, box };
    }
    return null;
  }
  const put = (input, file) => {
    const dt = new DataTransfer();
    dt.items.add(file);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "files").set.call(input, dt.files);
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  };
  const inRun = () => new Promise((res) => { try { chrome.runtime.sendMessage({ type: "LAZY_STUCK_RESTART" }, (r) => { void chrome.runtime.lastError; res(!!(r && r.ok)); }); } catch (e) { res(false); } });
  let busy = false, since = 0, key = "", made = null, notRun = 0;
  const tries = new Map();
  const jgHere = () => document.documentElement.getAttribute("data-jobgenie-tailor") != null;
  async function letterFor() {
    const job = await thisJob(), id = job.title + "|" + job.company;
    if (!made || made.id !== id) { const f = await write(job); made = f ? { id, f } : null; }
    if (!made) log("warn", "This form requires a cover letter file, and none could be written");
    return made;
  }
  const told = () => log("info", "This form requires a cover letter file: wrote one from your resume and attached it (" + made.f.name + ")");
  /** For atsMulti.js: its required letter box, filled before it goes on. */
  async function fill(input) {
    const full = () => !!(input.files && input.files.length) || !input.isConnected;
    for (const t0 = Date.now(); jgHere() && !full() && Date.now() - t0 < JG_WAIT; ) await sleep(400);
    if (full()) return true;
    if (!(await letterFor())) return false;
    if (!full()) { put(input, made.f); told(); }
    return true;
  }
  // Submit waits for a letter being written (at most 60 s).
  async function wait() { for (const t0 = Date.now(); busy && Date.now() - t0 < 60000; ) await sleep(300); }
  async function look() {
    if (busy || Date.now() - notRun < 6000) return;
    const w = wanted();
    if (!w) { since = 0; return; }
    const k = location.pathname + "|" + said(w.box).slice(0, 80);
    if (k !== key || !since) { key = k; since = Date.now(); return; }
    if (g.__lazyTailor && g.__lazyTailor.pending()) { since = Date.now(); return; }
    if (Date.now() - since < (jgHere() ? JG_WAIT : 1000) || (tries.get(k) || 0) >= 2) return;
    busy = true;
    try {
      if (!(await inRun())) { notRun = Date.now(); return; }
      tries.set(k, (tries.get(k) || 0) + 1);
      if (!(await letterFor())) return;
      const now = wanted(); // Workday may have drawn the box again, or Job Genie filled it meanwhile
      if (!now) return;
      put(now.i, made.f);
      told();
      await sleep(4000);
    } catch (e) { log("warn", "Cover letter file: " + e.message); } finally { busy = false; }
  }
  g.__lazyLetter = { LETTER, pdf, bodyOf, wanted, write, look, fill, wait };
  setInterval(look, 1500);
})();
