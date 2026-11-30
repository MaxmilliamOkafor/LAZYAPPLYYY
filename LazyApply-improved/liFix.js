/*
 * LinkedIn Easy Apply: puts the AI's answers into the exact wording of the
 * question's options, using the same profile rules as the other job sites
 * (answerFix.js): sponsorship, right to work, citizenship, relocation, office
 * days, past employers, English level, notices.
 *
 * Called from linkedin.bundle.js (dropdowns and radio buttons). Before this,
 * an answer such as "No, I don't" matched no option: a dropdown stayed empty
 * and a radio question got its FIRST option, which on "Do you require
 * sponsorship?" could claim the opposite of the truth. A sensitive question
 * whose answer matches no option is now left for the user instead.
 */
(function () {
  "use strict";
  const g = typeof self !== "undefined" ? self : globalThis;
  if (g.__lazyLi) return;
  const log = (lvl, msg, data) => { try { if (g.__lazyDbg) g.__lazyDbg.log("ai", lvl, "LinkedIn: " + msg, data); } catch (e) {} };

  /** The option to choose for this question, in the option's own wording. */
  function opt(question, options, answer, state) {
    try {
      const A = g.__lazyAnswers;
      if (!A || !Array.isArray(options) || !options.length) return answer;
      const profile = state && state.resume_data ? state : { resume_data: (state && state.resume_data) || {} };
      const out = A.fixOne({ question: String(question || ""), options }, answer, profile);
      if (out !== answer) log("info", 'answer for "' + String(question).slice(0, 100) + '": ' + JSON.stringify(answer) + " → " + JSON.stringify(out));
      return out == null ? answer : out;
    } catch (e) {
      return answer;
    }
  }
  /** True for questions where a guessed option could claim something untrue. */
  function sensitive(question) {
    try {
      return !!(g.__lazyAnswers && g.__lazyAnswers.sensitive(String(question || "")));
    } catch (e) {
      return true;
    }
  }
  /** A number field's value: "3 years" → "3", "2.5+" → "2.5". */
  function number(v) {
    const m = String(v == null ? "" : v).replace(/,/g, "").match(/\d+(\.\d+)?/);
    return m ? m[0] : v;
  }

  g.__lazyLi = { opt, sensitive, number };
})();
