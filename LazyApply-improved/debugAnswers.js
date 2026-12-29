/*
 * Debugger page: every answer of every application, what each press on Next /
 * Save / Submit did, and what looks wrong (typing mistakes, leftovers, values
 * the page threw away, two different answers to the same question).
 *
 * Reads the events debugHook.js and debugRecorder.js wrote. The spelling list
 * (spellWords.txt) is made from SCOWL, Copyright 2000-2011 by Kevin Atkinson
 * (free to use, copy, modify and distribute with this notice), plus words that
 * job ads use often. Nothing is sent anywhere: the check runs on this page.
 */
(function (g) {
  "use strict";
  const clean = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const qKey = (s) => clean(s).toLowerCase().replace(/[*✱:?.\s]+$/g, "").replace(/\(?(required|optional)\)?$/, "").replace(/\s+/g, " ").trim();

  // ---- answers of one application ------------------------------------------------
  function answersOf(events) {
    const rows = new Map(), order = [];
    let page = 0, lastPage = "";
    const put = (k, r) => {
      const old = rows.get(k);
      if (!old) { rows.set(k, r); order.push(k); return r; }
      return Object.assign(old, r);
    };
    // What was put in a field, by whom, in order.
    const fills = new Map();
    for (const e of events) {
      if (e.cat !== "field") continue;
      let d = e.data && e.data.label ? e.data : null;
      if (!d) {
        // Recordings made before 0.10.23 hold the same in words.
        const m = /^Filled "(.+?)" = (".*)$/s.exec(e.msg) || /^(Ticked) "(.+)"/.exec(e.msg);
        if (!m) continue;
        let v = "ticked", l = m[2];
        if (m[1] !== "Ticked") { l = m[1]; v = m[2].slice(1).replace(/"$/, "").replace(/\\"/g, '"').replace(/\\n/g, "\n"); }
        d = { label: l, answer: v, by: "" };
      }
      const k = qKey(d.label);
      if (!fills.has(k)) fills.set(k, []);
      fills.get(k).push({ ts: e.ts, answer: d.answer, by: d.by || "", lvl: e.lvl, msg: e.msg, wanted: d.wanted, holds: d.holds });
    }
    for (const e of events) {
      if (!(e.cat === "sheet" || e.cat === "snapshot") || !e.data || !Array.isArray(e.data.fields)) continue;
      const step = e.data.step || e.data.heading || "";
      const pk = String(e.data.url || e.url || "").replace(/[?#].*$/, "") + "|" + step;
      if (pk !== lastPage) { lastPage = pk; page++; }
      const seen = {};
      for (const f of e.data.fields) {
        if (!f || typeof f !== "object") continue;
        if (f.hidden && !f.value) continue;
        const q = qKey(f.label);
        seen[q] = (seen[q] || 0) + 1; // "Job Title" of the 2nd job is another answer
        const k = pk + "|" + q + "|" + seen[q];
        const was = rows.get(k);
        // The last sheet stands; a field seen filled and later empty is worth knowing.
        const lost = was && was.value && !f.value;
        put(k, { page, step, n: seen[q], q: clean(f.label).replace(/\s*[*✱]+\s*$/, ""), key: q, type: f.type, required: !!f.required, sheet: e.cat === "sheet", value: f.value || "", options: f.options, error: f.error || "", invalid: !!f.invalid, full: f.full, max: f.max, ts: e.ts, lost: lost ? was.value : f.value ? "" : (was && was.lost) || "" });
      }
    }
    const out = order.map((k) => rows.get(k));
    const applied = events.some((e) => e.cat === "job" && /→ completed/.test(e.msg));
    for (const r of out) {
      // Filled after the page was last read: that is the answer it left with.
      if (!r.value && r.n === 1) {
        const x = (fills.get(r.key) || []).filter((y) => y.ts > r.ts && y.answer !== undefined && clean(y.answer)).pop();
        if (x) { r.value = String(x.answer); r.ts = x.ts; r.lost = ""; }
      }
      // A page read only as it opened says nothing about how it was left.
      r.sure = r.sheet || !applied;
      const f = (fills.get(r.key) || []).filter((x) => x.ts <= r.ts + 1500);
      const own = f.filter((x) => x.answer !== undefined && clean(x.answer) && (clean(x.answer) === clean(r.value) || clean(r.value).includes(clean(x.answer))));
      const last = own[own.length - 1] || null;
      r.by = !r.value ? "" : last ? (last.by === "you" ? "You" : /another/.test(last.by) ? "Another extension or the page" : "LazyApply" + (last.by ? " (" + last.by + ")" : "")) : "Not seen being filled (saved by the site, or another extension)";
      r.fills = f.length;
      const chg = f.filter((x) => x.lvl === "warn");
      r.changed = chg.length ? chg[chg.length - 1].msg : "";
    }
    // Filled, but on no sheet (the page was left before one was taken).
    const have = new Set(out.map((r) => r.key));
    for (const [k, f] of fills) {
      if (have.has(k)) continue;
      const x = f.filter((y) => y.answer !== undefined).pop();
      if (x) out.push({ page: 0, step: "", n: 1, q: k, key: k, type: "", required: false, value: String(x.answer || ""), error: "", by: x.by === "you" ? "You" : /another/.test(x.by) ? "Another extension or the page" : "LazyApply" + (x.by ? " (" + x.by + ")" : ""), fills: f.length, changed: "", lost: "", onlyFill: true, ts: x.ts });
    }
    return out;
  }

  const pressesOf = (events) => events.filter((e) => e.cat === "press").map((e) => ({ ts: e.ts, msg: e.msg, lvl: e.lvl, d: e.data || {} }));
  const filesOf = (events) => events.filter((e) => e.cat === "field" && /^(Attached file|You attached|The page or another extension attached)/.test(e.msg) && !/: none$/.test(e.msg)).map((e) => ({ ts: e.ts, msg: e.msg, by: (e.data && e.data.by) || "" }));

  // ---- typing mistakes --------------------------------------------------------------
  let words = null, usOnly = null;
  async function loadWords(url) {
    if (words) return words;
    const t = /\n/.test(url) ? url : await (await fetch(url)).text(); // the list itself, or where it is
    words = new Set(); usOnly = new Set();
    for (const w of t.split("\n")) if (w.endsWith("*")) { words.add(w.slice(0, -1)); usOnly.add(w.slice(0, -1)); } else words.add(w);
    return words;
  }
  function nearest(w) {
    const L = "abcdefghijklmnopqrstuvwxyz";
    const out = [];
    const add = (x) => { if (x.length > 2 && words.has(x) && !out.includes(x)) out.push(x); };
    for (let i = 0; i < w.length - 1; i++) add(w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2)); // swapped
    for (let i = 0; i < w.length; i++) add(w.slice(0, i) + w.slice(i + 1)); // one too many
    for (let i = 0; i <= w.length; i++) for (const c of L) add(w.slice(0, i) + c + w.slice(i)); // one missing
    for (let i = 0; i < w.length; i++) for (const c of L) add(w.slice(0, i) + c + w.slice(i + 1)); // one wrong
    return out[0] || "";
  }
  const FOREIGN = /\b(und|der|die|das|mit|für|ich|nicht|les|des|une|avec|pour|dans|het|een|van|voor|met|para|con|los|las|della|sono)\b/gi;
  // -> [{kind, text, hint}]
  function textFaults(v, known) {
    const out = [];
    // An answer the record itself shortened: judged up to its last whole word.
    const s = String(v || "").replace(/\s*\S*… \(\d+ more chars\)$/, "");
    const cut = s !== String(v || "");
    const add = (kind, text, hint) => { if (!out.some((o) => o.kind === kind && o.text === text)) out.push({ kind, text, hint: hint || "" }); };
    let m;
    if ((m = /\{\{?[^{}]{1,60}\}?\}|\[(?:company|name|your|insert|role|job|position|employer|date|title)[^\]]{0,40}\]|<(?:company|name|role|insert)[^>]{0,40}>|\bXX+\b|lorem ipsum/i.exec(s))) add("Leftover placeholder", m[0]);
    if ((m = /(^|[\s:"(])(undefined|null|NaN|\[object Object\]|Not Found)(?=$|[\s.,")])/.exec(s))) add("Leftover from a program", m[2]);
    if ((m = /<\/?(?:p|br|div|span|ul|li|strong|em|b|i)\b[^>]*>|&(?:nbsp|amp|quot|#39);/i.exec(s))) add("Raw web code in the text", m[0]);
    if ((m = /â€.|Ã[\u0080-\u00bf©¨]|\ufffd/.exec(s))) add("Broken characters", m[0]);
    if (/^\S+@\S*$/.test(s.trim()) && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim()) && !/^\[/.test(s)) add("E-mail address not complete", s.trim());
    if (/^https?:/i.test(s.trim()) && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(s.trim())) add("Web address not right", s.trim());
    if (/\s/.test(s.trim()) && !/^https?:/.test(s.trim())) {
      if ((m = /\b([a-z]{2,})\s+\1\b/i.exec(s)) && !/^(had|that|very|really|bye|blah)$/i.test(m[1])) add("Word written twice", m[0]);
      if ((m = /\S {2,}\S/.exec(s.replace(/[•\n\r\t]\s*/g, "")))) add("Two spaces", m[0]);
      if ((m = /\w+ [,.;!?](?=\s|$)/.exec(s))) add("Space before punctuation", m[0]);
      if ((m = /[a-z]{2,}[,;][A-Za-z]{2,}/.exec(s))) add("No space after punctuation", m[0]);
      if ((m = /[a-z]{3,}\.[A-Z][a-z]{2,}/.exec(s)) && !/\.(js|net|io|ai|com|py)\b/i.test(m[0])) add("No space after full stop", m[0]);
      if ((m = /(^|\s)i(?=\s(am|have|was|will|would|can|do|did|had|led|built|worked|enjoy|want)\b)/.exec(s))) add("Small i", "i");
      const open = (s.match(/\(/g) || []).length, shut = (s.match(/\)/g) || []).length;
      if (!cut && open !== shut) add("Bracket not closed", open + " ( and " + shut + " )");
      if (!cut && s.length > 80 && /[a-z]{3}$/i.test(s.trim()) && /[.!?]\s/.test(s)) add("Text may be cut off", "…" + s.trim().slice(-40));
      if (words && (s.match(FOREIGN) || []).length < 3) {
        const text = s.replace(/https?:\/\/\S+|\S+@\S+|\b\S+\.(com|io|app|dev|ie|co|org|net|pdf|docx?)\b\S*/gi, " ");
        for (const tok of text.match(/[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’]*/g) || []) {
          const w = tok.replace(/[’]/g, "'").replace(/^'+|'+$/g, "").replace(/'s$/i, "");
          const lo = w.toLowerCase();
          if (lo.length < 4 || words.has(lo) || (known && known.has(lo))) continue;
          if (/[A-Z]/.test(w.slice(1)) || lo.includes("'")) continue; // names, acronyms, CamelCase
          if (/^[A-Z]/.test(w)) { const h = nearest(lo); if (!h || lo.length < 6) continue; add("Check spelling", w, h); continue; }
          add("Check spelling", w, nearest(lo));
        }
        for (const tok of text.match(/\b[a-z]{4,}\b/g) || []) if (usOnly && usOnly.has(tok)) add("US spelling", tok);
      }
    }
    return out;
  }

  // ---- everything that looks wrong in a run ---------------------------------------
  // jobs: [{idx, ats, title, url, events, d:{outcome}}]
  function review(jobs, known) {
    const out = []; // {kind, job, q, text, hint, sev}
    const all = []; // every answer, with its job
    const byQ = new Map(), textSeen = new Map();
    for (const j of jobs) {
      j.answers = j.answers || answersOf(j.events);
      j.presses = j.presses || pressesOf(j.events);
      j.files = j.files || filesOf(j.events);
      for (const r of j.answers) {
        all.push(Object.assign({ job: j }, r));
        const at = { job: j.idx, ats: j.ats, q: r.q };
        if (r.required && !r.value && !r.onlyFill && (r.sheet || (r.sure && r.key !== "input" && !/^(e-?mail|name|(first|last|full|given|family) name.*|phone.*|resume|cv|password.*|verify new password)$/.test(r.key)))) out.push(Object.assign({ kind: "Required, left empty", text: "", hint: r.error, sev: 3 }, at));
        else if (r.error) out.push(Object.assign({ kind: "The page says it is wrong", text: r.value, hint: r.error, sev: 3 }, at));
        if (r.lost) out.push(Object.assign({ kind: "Was filled, ended empty", text: r.lost, hint: "", sev: 3 }, at));
        if (r.changed) out.push(Object.assign({ kind: "The page changed the answer", text: r.value, hint: r.changed, sev: 2 }, at));
        if (r.full && r.max > 20) out.push(Object.assign({ kind: "Fills the box to its limit (may be cut)", text: "…" + String(r.value).slice(-40), hint: r.max + " characters allowed", sev: 2 }, at));
        if (r.options && r.options.length && r.type === "select" && r.value && !r.options.some((o) => clean(o) === clean(r.value)) && r.options.length < 60) out.push(Object.assign({ kind: "Answer is not one of the options", text: r.value, hint: "", sev: 3 }, at));
        if (r.value && r.value !== "[secret]" && !/^(file|password)$/.test(r.type)) {
          const tk = r.value;
          if (!textSeen.has(tk)) textSeen.set(tk, textFaults(tk, known));
          for (const f of textSeen.get(tk)) out.push(Object.assign({ kind: f.kind, text: f.text, hint: f.hint, sev: /spelling|US spelling|Two spaces|cut off/.test(f.kind) ? 1 : 2 }, at));
        }
        if (r.value && r.key.length > 3 && !/^(month|year|day|from|to|job title|company|location|role description|description|school|degree|field of study|date|language|url)$/.test(r.key)) {
          const k = r.key;
          if (!byQ.has(k)) byQ.set(k, new Map());
          const v = clean(r.value).toLowerCase();
          if (!byQ.get(k).has(v)) byQ.get(k).set(v, { v: r.value, jobs: new Set() });
          byQ.get(k).get(v).jobs.add(j.idx);
        }
      }
      for (const p of j.presses) if (p.lvl === "warn") out.push({ kind: /never reached/.test(p.msg) ? "Press stopped before the button" : /nothing happened/.test(p.msg) ? "Press did nothing" : /switched off/.test(p.msg) ? "Button was switched off" : "The page refused the press", job: j.idx, ats: j.ats, q: "", text: p.msg, hint: "", sev: 3 });
    }
    // The same short question answered in two ways.
    const twoWays = [];
    for (const [q, vs] of byQ) {
      if (vs.size < 2) continue;
      const list = [...vs.values()].sort((a, b) => b.jobs.size - a.jobs.size);
      if (list.every((x) => String(x.v).length > 120)) continue; // written for each job
      const total = list.reduce((n, x) => n + x.jobs.size, 0);
      if (total < 2) continue;
      twoWays.push({ q, answers: list.map((x) => ({ v: x.v, jobs: [...x.jobs] })), total });
    }
    twoWays.sort((a, b) => b.total - a.total);
    // Grouped: one line per fault, with all its applications.
    const groups = new Map();
    for (const f of out) {
      const k = f.kind + "|" + (/press/i.test(f.kind) ? clean(f.text).replace(/\(\d+(\.\d+)? s\)/, "") : /spelling|Word|space|Small|Leftover|Raw|Broken|Bracket/i.test(f.kind) ? f.text : qKey(f.q) + "|" + clean(f.text).slice(0, 80));
      const x = groups.get(k) || Object.assign({ n: 0, jobs: new Set(), qs: new Set() }, f);
      x.n++; x.jobs.add(f.job); if (f.q) x.qs.add(f.q);
      groups.set(k, x);
    }
    const faults = [...groups.values()].map((x) => Object.assign(x, { jobs: [...x.jobs], qs: [...x.qs] })).sort((a, b) => b.sev - a.sev || b.jobs.length - a.jobs.length || b.n - a.n);
    return { faults, twoWays, all };
  }
  // Words of your own profile (names, tools, places) are never "misspelt" by themselves,
  // but each is worth one look: the ones no list knows are given back.
  function vocabulary(texts) {
    const n = new Map();
    for (const t of texts) for (const w of String(t || "").toLowerCase().match(/[a-zà-ÿ]{3,}/g) || []) n.set(w, (n.get(w) || 0) + 1);
    return n;
  }
  function csv(all) {
    const c = (s) => '"' + String(s == null ? "" : s).replace(/"/g, '""') + '"';
    const L = [["Job", "ATS", "Title", "Link", "Outcome", "Page", "Question", "Answer", "Type", "Required", "Filled by", "Times filled", "Problem"].map(c).join(",")];
    for (const r of all) L.push([r.job.idx + 1, r.job.ats, r.job.title, r.job.url, r.job.d && r.job.d.outcome, r.step, r.q, r.value, r.type, r.required ? "yes" : "", r.by, r.fills, [r.required && !r.value ? "required, empty" : "", r.error, r.changed, r.lost ? "was: " + r.lost : ""].filter(Boolean).join("; ")].map(c).join(","));
    return "\ufeff" + L.join("\r\n");
  }

  g.LazyDbgAnswers = { answersOf, pressesOf, filesOf, textFaults, loadWords, review, vocabulary, csv, qKey, nearest };
  if (typeof module !== "undefined" && module.exports) module.exports = g.LazyDbgAnswers;
})(typeof self !== "undefined" ? self : globalThis);
