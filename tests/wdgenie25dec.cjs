// 25 Dec 2026: the Workday improvements made in Job Genie (its live tests on
// Fidelity, Analog Devices and Citi forms), brought over. Invented applicant.
const L = require('./_lib.cjs'), fs = require('fs'), path = require('path');
const ext = path.resolve(process.argv[2]);
const Y = ['Select One', 'Yes', 'No'], NO_AI = null;
const IM = ['Select One', 'Irish / EEA / EU / UK Passport Holder', 'Application submitted for Stamp 4', 'Stamp 4', 'Stamp 4 EU Fam', 'General Work Permit', 'None of the Above'];
const OF = ['Select One', 'Yes I can meet this requirement for Galway', 'Yes I can meet this requirement for Dublin', 'I can not meet this requirement'];
const CS = ['Citizen (Austria)', 'EU Citizen (Austria)', 'Citizen (Ireland)', 'EU Citizen (Ireland)', 'Non EU Citizen (Ireland)', 'EU Citizen (Lithuania)'];
const T = [
  ['Are you less than 65 years old?*', Y, 'Yes'], ['Are you above the age of 18?', Y, 'Yes'],
  ['Which of the following best describes your existing immigration permission?*', IM, IM[1]],
  ['Citizenship Status', CS, 'Citizen (Ireland)'],
  ['What is your work authorization status?', ['No answer', 'U.S. Citizen/Permanent Resident', 'I have an ongoing application for a permit', 'Irish citizen'], 'Irish citizen'],
  ['Your authorization to work in the country where you live.', ['I am authorized to work in the country due to my nationality', 'I am authorized to work in the country based on a valid work permit and do not need a company to sponsor my visa'], 'I am authorized to work in the country due to my nationality'],
  ['Do you have the permanent/indefinite unrestricted right to work in the country to which you are applying? You must answer "No" if you are on any visa that has an expiration date', Y, 'Yes'],
  ['Your scheduled week is specifically tied to the location listed for this role. Please confirm you can meet this requirement and select which office location you are applying to:*', OF, OF[2]],
  ['Which office location are you applying to?', ['London office', 'Dublin office'], 'Dublin office'],
  ['Have you previously signed an employment offer with Umbrella?', Y, 'No'], ['Have you ever accepted an offer to work at Globex in any capacity?', Y, 'Yes'],
  ['Were you referred by a current employee?', Y, 'No'],
  ['Do you currently live in the United Kingdom (England, Wales, Northern Ireland, and/or Scotland)?', Y, 'No'], ['Please confirm you are based in the UK or EU', Y, 'Yes'],
  ['Do you live in one of the following states? Alabama, Arizona, Texas', Y, 'No'],
  ['Would you like to be considered for other positions now or in the future?', Y, 'Yes'],
  ['What is your notice period?', ['Available immediately', '30 days', '2 weeks', '1 month'], '1 month'], ['When are you available to start?', ['Immediately', 'Within 2 weeks of hire', 'Within 4 weeks of hire'], 'Within 4 weeks of hire'],
  ['What is your current highest level of completed education?', ['High school', 'Bachelors degree', 'Masters degree'], 'Masters degree'],
  ['Discipline', ['Accounting', 'Physics', 'Other'], 'Physics'], ['Phone Device Type', ['Home', 'Mobile - Personal', 'Mobile - Work'], 'Mobile - Personal'],
  ['How did you hear about us?', ['104 Job Board (Taiwan)', 'Naukri Job Portal', 'University Job Board', 'Other Job Board', 'Corporate Website'], 'Other Job Board'],
  ['What are your personal pronouns?', ['He/him', 'She/her', 'They/them', 'Prefer not to say'], 'Prefer not to say'],
  ["Please confirm that the information provided is true and complete.", Y, 'Yes'],
  // Not about an employer, and not said by the profile: never a made-up "No".
  ['Have you worked with Azure DevOps?', Y, NO_AI], ['Have you worked with Large Language Models in real projects?', Y, NO_AI], ['Do you speak English?', Y, NO_AI], ['Have you managed benefits for a company with 600+ employees?', Y, NO_AI],
  // Only you can say: left without a Standard answer.
  ['Do you have any relatives (1) or persons in any other Covered Relationships (2) currently working for Umbrella (3)?', Y, NO_AI], ['Do you have any commitments to another organization that might affect your employment with Umbrella?', Y, NO_AI],
  ['Connected Persons: we may need to understand if you are related to a stakeholder. I confirm I have read this. Are you?', Y, NO_AI],
  ["Due to team needs we only consider candidates in Ontario. Please confirm you're based in Ontario.", ["Yes, I'm currently based in Ontario.", 'No, but I am planning on relocating to Ontario.'], NO_AI],
  // As before.
  ['Have you been employed by Umbrella before?', Y, 'No'], ['Have you previously worked for Globex?', Y, 'Yes'], ['Will you now or in the future require sponsorship?', Y, 'No'], ['Are you legally authorized to work in Ireland?', Y, 'Yes'],
];
const SET = [['Do you have any relatives (1) currently working for Umbrella (3)?', 'No'], ['ADI has a policy addressing the employment of relatives. Do you currently have relatives working at Umbrella?', 'No'], ['Do you have any commitments to another organization that might affect your employment with Umbrella?', 'No'], ['Do you have the permanent and unrestricted right to work in Ireland under a contract to perform this role?', 'Yes']];
const URL0 = 'https://globex.wd1.myworkdayjobs.com/en-US/x/job/Dublin-Ireland/Eng_R1/apply/applyManually';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await L.launch();
  const answers = async (file) => {
    const p = await L.open(b, URL0, '<div>Dublin, Ireland</div>', file === 'answerFix.js' ? [ext + '/' + file] : []);
    if (file !== 'answerFix.js') { // the copy inside the application script
      const s = fs.readFileSync(ext + '/' + file, 'utf8'), at = s.lastIndexOf('(function', s.indexOf('if (g.__lazyAnswers) return;'));
      const end = s.indexOf('!function(n){var r={}', at);
      await p.addScriptTag({ content: s.slice(at, end) });
    }
    const r = await p.evaluate(([l, set]) => {
      const A = window.__lazyAnswers, pr = window.__lazyAnsProfile;
      pr.resume_data.personalInformation.email = 'alex@example.com'; pr.resume_data.workExperience[0].location = 'Cork, Ireland';
      const one = l.map((x) => A.answerFor({ question: x[0], options: x[1] }, pr, 'Dublin, Ireland') || null);
      const txt = ['What was your work email?', 'What was your work location?', 'What was your employee ID?', 'Email address'].map((q) => { const o = { question: q, type: 'text', answer: 'Galway' }; A.fix([o], pr); return o.answer; });
      const ai = { question: 'Do you currently live in the United Kingdom (England, Northern Ireland)?', options: ['Yes', 'No'], answer: 'Yes' }; A.fix([ai], pr);
      Object.assign(A.STD, { relatives: 'no', nonCompete: 'no' });
      return { one, txt, ai: ai.answer, set: set.map((x) => A.answerFor({ question: x[0], options: ['Yes', 'No'] }, pr, 'Dublin, Ireland')) };
    }, [T, SET]);
    await p.close();
    T.forEach((t, i) => L.ok(r.one[i] === t[2], file + ': ' + t[0].slice(0, 80) + ' => ' + r.one[i]));
    SET.forEach((t, i) => L.ok(r.set[i] === t[1], file + ', Standard answers set: ' + t[0].slice(0, 70) + ' => ' + r.set[i]));
    L.ok(r.txt[0] === '', file + ': a past work email is never your own: ' + r.txt[0]);
    L.ok(r.txt[1] === 'Cork, Ireland', file + ': the place of your job at this company: ' + r.txt[1]);
    L.ok(r.txt[2] === '', file + ': staff number left empty: ' + r.txt[2]);
    L.ok(r.txt[3] === 'alex@example.com', file + ': your own email box as before: ' + r.txt[3]);
    L.ok(r.ai === 'No', file + ': the AI cannot move you to the UK: ' + r.ai);
  };
  const heard = async (rows, picked) => {
    const p = await L.open(b, URL0, '<div data-automation-id="errorMessage">Error: The field How Did You Hear About Us? is required and must have a value.</div><div data-automation-id="formField-source"><label>How Did You Hear About Us?*</label><div id="pills"></div><input data-automation-id="searchBox" id="s"></div><div id="list" role="listbox"></div><script>const R=' + JSON.stringify(rows) + ',pills=document.getElementById("pills"),list=document.getElementById("list");function pick(t){pills.innerHTML=\'<div data-automation-id="selectedItem" title="\'+t+\'">\'+t+\'<span data-automation-id="DELETE_charm">x</span></div>\';list.innerHTML="";pills.querySelector("span").onclick=()=>{pills.innerHTML="";show()}}function show(){list.innerHTML=R.map(t=>\'<div data-automation-id="menuItem" role="option"><div data-automation-id="promptOption" data-automation-label="\'+t+\'">\'+t+"</div></div>").join("");list.querySelectorAll("[data-automation-id=promptOption]").forEach(o=>o.addEventListener("click",()=>pick(o.textContent)))}document.getElementById("s").addEventListener("click",()=>{if(list.innerHTML)list.innerHTML="";else show()});' + (picked ? 'pick(' + JSON.stringify(picked) + ')' : '') + '</script>', [ext + '/wdSource.js']);
    await wait(15000);
    const v = await p.evaluate(() => (document.querySelector('[data-automation-id=selectedItem]') || { getAttribute: () => '' }).getAttribute('title'));
    await p.close();
    return v;
  };
  const skills = async (words) => {
    const pr = JSON.parse(JSON.stringify(L.PROFILE)); pr.resume_data.skills = ['Python', 'SQL', 'Spark', 'Kafka', 'Docker'].map((skill) => ({ skill }));
    const p = await L.open(b, URL0, '<div data-automation-id="errorMessage">Error: The field Type to Add Skills is required and must have a value.</div><div role="group"><p>' + words + '</p><div data-automation-id="formField-skills"><label for="sk">Type to Add Skills*</label><div id="pills"></div><input data-automation-id="searchBox" id="sk"></div></div><script>const box=document.getElementById("sk");let lb;box.addEventListener("keydown",e=>{if(lb){lb.remove();lb=null}if(e.key!=="Enter")return;const x=box.value;lb=document.createElement("div");lb.setAttribute("role","listbox");lb.innerHTML=\'<div role="option" data-automation-id="promptOption" data-automation-label="\'+x+\'">\'+x+"</div>";document.body.appendChild(lb);lb.firstChild.onclick=()=>{document.getElementById("pills").insertAdjacentHTML("beforeend",\'<div data-automation-id="selectedItem" title="\'+x+\'">\'+x+"</div>");lb.remove();lb=null}})</script>', [ext + '/wdSource.js'], pr);
    await wait(22000);
    const n = await p.evaluate(() => document.querySelectorAll('[data-automation-id=selectedItem]').length);
    await p.close();
    return n;
  };
  const refused = async (html) => {
    const p = await L.open(b, URL0, html, [ext + '/workdayStuck.js']);
    const r = await p.evaluate(() => { const S = window.__lazyStuck, x = S.probe(document); return { refused: x.refused, reset: S.PW_REFUSED.test(x.refused) }; });
    await p.close();
    return r;
  };
  const box = '<h2>Anmelden</h2><input type="text" data-automation-id="email"><input type="password">', err = (t) => '<div role="alert" data-automation-id="errorMessage">' + t + '</div>';
  const [, , h1, h2, h3, s1, s2, de, fr, ex, two, help] = await Promise.all([
    answers('answerFix.js'), answers('atsAutomation.bundle.js'),
    heard(['104 Job Board (Taiwan)', 'Career Site (India)', 'Umbrella Jobs Career Site', 'Employee Referral']), heard(['104 Job Board (Taiwan)', 'Other', 'Facebook'], '104 Job Board (Taiwan)'), heard(['Job Board (Ireland)', 'Employee Referral']),
    skills('Add up to 3 of your best skills.'), skills('Your skills'),
    refused(box + err('Fehler: Die E-Mail-Adresse oder das Passwort ist falsch.')), refused(box + err("L'adresse e-mail ou le mot de passe est incorrect")), refused(box + err('Your password has expired. You must reset your password.')),
    refused(box + '<input type="password">' + err('Das Passwort ist ungültig: mindestens 8 Zeichen')), refused(box + '<p>Passwort: Zeichen wie # sind ungültig</p>'),
  ]);
  L.ok(h1 === 'Umbrella Jobs Career Site', 'heard: the career site, no foreign board: ' + h1);
  L.ok(h2 === 'Other', 'heard: a foreign board already ticked is replaced: ' + h2);
  L.ok(h3 === 'Job Board (Ireland)', 'heard: your own country in the bracket is fine: ' + h3);
  L.ok(s1 === 3, 'skills: "up to 3" is kept: ' + s1); L.ok(s2 === 5, 'skills: five without a limit: ' + s2);
  L.ok(de.reset && fr.reset, 'wrong password said in German / French starts the reset: ' + JSON.stringify([de, fr]));
  L.ok(ex.reset, 'an expired password starts the reset: ' + JSON.stringify(ex));
  L.ok(!two.refused && !help.refused, 'password rules on Create Account or in help text do not: ' + JSON.stringify([two, help]));
  await b.close();
  L.done('wdgenie25dec');
})().catch((e) => { console.error(e); process.exit(1); });
