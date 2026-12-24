// 24 Dec: questions from the logged forms that the profile settles.
const L=require('./_lib.cjs');const Y=['Select One','Yes','No'];
const T=[['Are you 16+ years old?',Y,'Yes'],['Phone Device Type',['Select One','Fax','Landline','Mobile'],'Mobile'],
['Phone Number',['Yes - I consent to receiving text messages','No - I do not consent to receiving text messages'],'No - I do not consent to receiving text messages'],
['Data Consent',['I agree','No, I do not agree'],'I agree'],
['Please confirm the language for the Documentation / Correspondence',['Select One','English','French (Francais)','German (Deutsch)'],'English'],
['Do you currently work for LTS?',['Yes','No'],'No'],['Are you currently contracting at Omnissa?',Y,'No'],
['Have you ever been a Contingent Worker at IQVIA or one of the Quintiles family of companies?',Y,'No'],
['If hired, can you provide proof of eligibility?',Y,'Yes'],
// Never guessed:
['Are you a current Vendor Worker? Vendor Worker include contractors',Y,null],['Do you currently work for a competitor?',Y,null],['Do you currently work for the government?',Y,null],
['Have you ever been convicted of a crime?',Y,null],['Have you ever been a contingent worker for a government agency?',Y,null]];
(async()=>{let f=0;const b=await L.launch();const pr=JSON.parse(JSON.stringify(L.PROFILE));pr.resume_data.languages=[{language:'English',level:'Native'}];
const ex=(pr.resume_data.workExperience||[])[0]||{};const co=(ex.company&&ex.company.name)||ex.company||ex.companyName||ex.employer;
if(typeof co==='string')T.push(['Do you currently work for '+co+'?',Y,'!No']);
for(const file of ['answerFix.js']){const p=await L.open(b,'https://job-boards.greenhouse.io/a/jobs/1','<div>Dublin, Ireland</div>',[process.argv[2]+'/'+file],pr);
const r=await p.evaluate(l=>l.map(x=>window.__lazyAnswers.answerFor({question:x[0],options:x[1]},window.__lazyAnsProfile,'Dublin, Ireland')||null),T);
T.forEach((t,i)=>{const good=t[2]==='!No'?r[i]!=='No':r[i]===t[2];if(!good)f++;console.log(good?'PASS':'FAIL',t[0].slice(0,80),'=>',r[i]);});}
await b.close();console.log(f?f+' FAILED':'all passed');process.exit(f?1:0);})();
