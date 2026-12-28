// The dashboard's search as the site runs it since late December 2026: it asks
// "job-search-pipe" first (12 titles and one place at most, ends when empty),
// and stops after two empty pages. A long list must still find its jobs.
const path=require('path'),fs=require('fs');const {JSDOM}=require('jsdom');
const dir=(process.argv[2]||path.join(__dirname,'../LazyApply-improved')).replace(/\/$/,'');
const src=fs.readFileSync(path.join(dir,'searchBoostPage.js'),'utf8');
let pass=0,fail=0;const ok=(c,m)=>{if(process.env.V)console.log(c?'ok  ':'FAIL',m);if(c)pass++;else{fail++;console.log('FAIL',m);}};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const job=(n,title,o)=>({title,company:'Co'+n,location:'Dublin, Ireland',apply_url:'https://jobs.lever.co/co'+n+'/'+uid(n),posted_ms:Date.now()-3600000,...o});
// A server and an XMLHttpRequest good enough for axios-style use.
async function run({titles,places,rounds,server,sites,via='xhr',abortAt,pages,target=10000,tf='qdr:d',filters={},engine}){
  const dom=new JSDOM('<!doctype html><body></body>',{url:'https://app.lazyapply.com/dashboard',runScripts:'outside-only'});
  const w=dom.window;const sent=[];let round=0,searches=[];
  if(places)w.localStorage.setItem('lazyApplyLocations',JSON.stringify(places));
  const reply=(url,body)=>{const b=JSON.parse(body);sent.push({url,b});
    if(/pipe/.test(url))return{status:200,d:{success:true,jobs:[],pagination:{has_more_pages:false}}};
    const r=server?server(b,sent.length):{jobs:[],pagination:{has_more_pages:false}};return r.status?{status:r.status,d:{}}:{status:200,d:r};};
  class X{constructor(){this._s=0;this._st=0;this._t='';this.onloadend=null;this.onerror=null;this.ontimeout=null;}
    get readyState(){return this._s}get status(){return this._st}get responseText(){return this._t}get response(){return this._t}get statusText(){return''}
    open(m,u){this._u=u;this._s=1}setRequestHeader(){}abort(){this._ab=true}
    send(b){setTimeout(()=>{if(this._ab)return;const r=reply(this._u,b);this._s=4;this._st=r.status;this._t=JSON.stringify(r.d);this.onloadend&&this.onloadend({});},20);}}
  w.XMLHttpRequest=X;w.Response=Response;
  w.fetch=async(u,i)=>{await wait(15);const r=reply(String(u),i.body);return new Response(JSON.stringify(r.d),{status:r.status});};
  w.addEventListener('message',e=>{const d=e.data;if(!d||d.__lazyBoost!=='req')return;const p=d.payload;
    const res=x=>setTimeout(()=>w.dispatchEvent(new w.MessageEvent('message',{data:{__lazyBoost:'res',id:d.id,result:x},source:w,origin:w.location.origin})),0);
    if(d.kind==='search'){searches.push(p);if(engine){const r=engine(p,round++);setTimeout(()=>res({ok:true,read:100,unread:0,...r}),r.ms||10);return;}const r=rounds[Math.min(round++,rounds.length-1)];setTimeout(()=>res({ok:true,jobs:r.jobs||[],read:r.read||100,unread:0,partial:!!r.partial}),r.ms||40);}
    else if(d.kind==='filter')res({ok:true,keep:(p.jobs||p.jobTitles).map(j=>!/nomatch/i.test(j.title||j))});
    else res({ok:true});});
  w.eval(src);
  // The site's own loop: two empty pages in a row end it.
  const got=[];let empty=0,page=0,log=[],aborted=false;const t0=Date.now();
  const sid='s'+Math.random();let ep='job-search-pipe';
  const post=(url,body)=>new Promise((res,rej)=>{
    if(via==='fetch'){w.fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body}).then(async r=>r.ok?res(await r.json()):rej(new Error(r.status)),rej);return;}
    const x=new w.XMLHttpRequest();x.open('POST',url,true);x.setRequestHeader('Content-Type','application/json');
    x.onloadend=()=>x.status===200?res(JSON.parse(x.responseText)):rej(new Error('status '+x.status));
    x.send(body);if(abortAt!=null)setTimeout(()=>{aborted=true;x.abort();rej(new Error('aborted'));},abortAt);});
  // The site's own page limit for each target.
  pages=pages||Math.max(Math.ceil(target/5)+10,Math.ceil(target/10)+15);
  while(page<pages){
    const body=JSON.stringify({titles,locations:[(places||['ireland'])[0]],country:'us',totalNeeded:target,results:10,filtersForBackend:{timeFilter:tf,...filters},timeFilter:tf,page,searchSessionId:sid,...(sites?{sites}:{})});
    let d;try{d=await post('https://backend.lazyapply.com/lazyapplyv2/'+ep,body);}catch(e){if(aborted)break;if(ep==='job-search-pipe'){ep='job-search-v3';continue;}break;}
    const more=!!(d.pagination&&d.pagination.has_more_pages);log.push(d.jobs.length+(more?'+':''));
    if(!d.jobs.length&&!more)break;
    if(!d.jobs.length){if(++empty>=2)break;page++;await wait(20);continue;}
    empty=0;got.push(...d.jobs);page++;if(got.length>=target){log.push('target');break;}await wait(20);
  }
  const notice=(w.document.getElementById('lazyapply-window-notice')||{}).textContent||'';
  const n0=sent.length;if(aborted)await wait(1500);
  const after=sent.length-n0,s2=searches.length;
  w.close();return{got,sent,log,searches,notice,after,ms:Date.now()-t0,s2};
}
const T=Array.from({length:151},(_,i)=>'Field'+i+' Analyst'),P=['ireland','ie','eu','Switzerland','United Kingdom','monaco','Remote','London','EMEA'];
(async()=>{
  // 1. 151 titles, 9 places; nothing at first, the server's first groups all miss.
  let r=await run({titles:T,places:P,rounds:[{partial:true},{partial:true},{partial:true,ms:400},{jobs:[job(1,'Risk Analyst'),job(2,'Data Engineer')],partial:true},{partial:true,ms:300},{jobs:[job(3,'GRC Analyst')],partial:false}],
    server:b=>({jobs:[job(1000+T.indexOf(b.titles[0])*10+P.indexOf(b.locations[0]),'nomatch '+b.titles[0])],pagination:{has_more_pages:false}})});
  ok(r.got.length===3,'the 3 jobs reach the dashboard, got '+r.got.length+' pages '+r.log);
  ok(!r.sent.some(x=>/pipe/.test(x.url)),'nothing sent to the 12-title address');
  ok(r.searches[0]&&r.searches[0].titles.length===151&&r.searches[0].locations.length===9,'the extension searches all 151 titles in all 9 places');
  const groups=new Set(r.sent.map(x=>x.b.locations+'|'+x.b.titles));
  ok(groups.size===38*9,'every keyword group in every place asked of the server: '+groups.size);
  ok(r.sent.every(x=>x.b.titles.length<=4&&x.b.locations.length===1),'4 titles and one place per request');
  ok(!/^0\+,0\+/.test(r.log.join()),'no two empty pages at the start: '+r.log);
  // 2. The same job under another link must not look like a new one for ever.
  r=await run({titles:T.slice(0,3),rounds:[{jobs:[job(1,'Risk Analyst')],partial:true},{jobs:[{...job(1,'Risk Analyst'),apply_url:'https://jobs.lever.co/co1/'+uid(77)}],partial:true,ms:200},{partial:true,ms:600},{jobs:[job(5,'KYC Analyst')],partial:false}]});
  ok(r.got.length===2,'a repeated job does not end the search early: '+r.got.length+' pages '+r.log);
  // 3. Really nothing: ends, and says so.
  r=await run({titles:T,places:P,rounds:[{partial:true},{partial:false}]});
  ok(r.got.length===0&&r.ms<20000,'an empty search ends: '+r.ms+' ms '+r.log);
  ok(/Search finished: 0 of 10000/.test(r.notice),'and says so: '+r.notice.slice(0,90));
  // 4. LazyApply's server refuses everything: the extension's own jobs still come.
  r=await run({titles:T,places:P,server:()=>({status:500}),rounds:[{partial:true,ms:300},{jobs:[job(9,'AML Analyst')],partial:false}]});
  ok(r.got.length===1,'server down: own jobs shown, got '+r.got.length+' pages '+r.log);
  // 5. One title, one place (no keyword groups).
  r=await run({titles:['Data Engineer'],rounds:[{partial:true},{jobs:[job(4,'Data Engineer')],partial:false}]});
  ok(r.got.length===1,'one title works too: '+r.log);
  ok(r.sent.length&&r.sent.every(x=>/job-search-v3$/.test(x.url)&&x.b.country==='ie'),'sent on to the full search with the country: '+JSON.stringify(r.sent.map(x=>[x.url.slice(-14),x.b.country])));
  // 6. The site's new "Job Sites" choice is kept.
  r=await run({titles:T.slice(0,3),sites:['greenhouse'],rounds:[{jobs:[job(1,'Risk Analyst'),job(2,'Tax Analyst',{apply_url:'https://job-boards.greenhouse.io/co2/jobs/123456'})],partial:false}]});
  ok(r.got.length===1&&/greenhouse/.test(r.got[0].apply_url),'only the job site chosen: '+r.got.map(j=>j.apply_url));
  ok(r.sent.every(x=>!('sites' in x.b)),'the choice is not sent to an address that does not know it');
  // 7. Through fetch as well.
  r=await run({via:'fetch',titles:T,places:P,rounds:[{partial:true},{partial:true,ms:300},{jobs:[job(1,'Risk Analyst')],partial:false}]});
  ok(r.got.length===1&&!r.sent.some(x=>/pipe/.test(x.url)),'fetch: '+r.log);
  // 8. Cancelled while waiting: no more requests soon after.
  r=await run({titles:T,places:P,abortAt:700,rounds:[{partial:true,ms:100}],server:(b,n)=>({jobs:[],pagination:{has_more_pages:true}})});
  ok(r.sent.length>5&&r.after<=10,'a cancelled search stops asking the server: '+r.after+' more requests');
  // 9. Every target, plenty of jobs: exactly the number asked for, no job twice.
  const plenty=(per,total)=>{let n=0;return p=>{const k=Math.max(0,Math.min(per,p.limit-n,total-n));const jobs=Array.from({length:k},()=>job(++n,'Data Engineer '+n));return{jobs,partial:n<p.limit&&n<total};};};
  for(const target of [50,100,250,500,700,1000,2000,5000,10000]){
    r=await run({titles:['Data Engineer'],target,engine:plenty(Math.max(7,Math.ceil(target/12)),30000)});
    ok(r.got.length===target&&new Set(r.got.map(j=>j.apply_url)).size===target,'Target '+target+': '+r.got.length+' jobs in '+r.log.length+' pages, extension asked for up to '+r.searches[0].limit);
  }
  // 10. Jobs coming one at a time: the site's page limit must not end it early.
  for(const target of [50,100]){
    r=await run({titles:['Data Engineer'],target,engine:plenty(1,5000)});
    ok(r.got.length===target,'Target '+target+', one job at a time: '+r.got.length+' in '+r.log.length+' pages');
  }
  // 11. Every date choice and filter reaches the extension's search as chosen.
  for(const tf of ['all','','qdr:n10','qdr:n30','qdr:h1','qdr:h3','qdr:h6','qdr:h12','qdr:d','qdr:w','qdr:m','qdr:y']){
    r=await run({titles:['Data Engineer'],tf,target:50,engine:p=>({jobs:[job(1,'Data Engineer',{posted_ms:Date.now()-60000})],partial:false})});
    const srv=r.sent.map(x=>x.b.timeFilter);
    ok(r.got.length===1&&r.searches[0].timeFilter===tf&&srv.every(x=>x===(/^qdr:[hn]\d/.test(tf)?'qdr:d':tf)),'date "'+tf+'": '+r.got.length+' job, extension '+r.searches[0].timeFilter+', server '+srv[0]);
  }
  for(const [k,vs] of Object.entries({jobType:['fulltime','parttime','contract','internship'],workType:['remote','hybrid','onsite'],experienceLevel:['Entry Level','Associate','Executive']}))for(const v of vs){
    r=await run({titles:['Data Engineer'],filters:{[k]:v},target:50,engine:()=>({jobs:[job(1,'Data Engineer')],partial:false})});
    ok(r.got.length===1&&r.searches[0].filters&&r.searches[0].filters[k]===v,k+' '+v+': '+JSON.stringify(r.searches[0].filters));
  }
  // 12. The server works, then stops answering: the search still ends.
  {const t0=Date.now();let c=0;r=await run({titles:T,places:P,engine:(p,n)=>({jobs:n<2?[job(n+1,'Risk Analyst '+n)]:[],partial:n<4}),server:()=>++c>5?{status:502}:{jobs:[],pagination:{has_more_pages:false}}});
  ok(r.got.length===2&&r.sent.length<60,'server goes down: '+r.got.length+' jobs, '+r.sent.length+' requests, '+(Date.now()-t0)+' ms');}
  console.log(pass+'/'+(pass+fail)+(fail?' FAIL':' ok'));process.exit(fail?1:0);
})().catch(e=>{console.log('CRASH',e.stack);process.exit(1);});
