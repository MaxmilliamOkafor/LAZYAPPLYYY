// How long the spinner turns. Same model of the site as searchpipe.cjs:
// the dashboard's search as the site runs it since late December 2026: it asks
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
async function run({titles,places,rounds,server,sites,via='xhr',abortAt,pages,target=10000,tf='qdr:d',filters={},engine,srvMs=20}){
  const dom=new JSDOM('<!doctype html><body></body>',{url:'https://app.lazyapply.com/dashboard',runScripts:'outside-only'});
  const w=dom.window;const sent=[];let round=0,searches=[];
  if(places)w.localStorage.setItem('lazyApplyLocations',JSON.stringify(places));
  const reply=(url,body)=>{const b=JSON.parse(body);sent.push({url,b});
    if(/pipe/.test(url))return{status:200,d:{success:true,jobs:[],pagination:{has_more_pages:false}}};
    const r=server?server(b,sent.length):{jobs:[],pagination:{has_more_pages:false}};return r.status?{status:r.status,d:{}}:{status:200,d:r};};
  class X{constructor(){this._s=0;this._st=0;this._t='';this.onloadend=null;this.onerror=null;this.ontimeout=null;}
    get readyState(){return this._s}get status(){return this._st}get responseText(){return this._t}get response(){return this._t}get statusText(){return''}
    open(m,u){this._u=u;this._s=1}setRequestHeader(){}abort(){this._ab=true}
    send(b){setTimeout(()=>{if(this._ab)return;const r=reply(this._u,b);this._s=4;this._st=r.status;this._t=JSON.stringify(r.d);this.onloadend&&this.onloadend({});},srvMs);}}
  w.XMLHttpRequest=X;w.Response=Response;
  w.fetch=async(u,i)=>{await wait(srvMs);const r=reply(String(u),i.body);return new Response(JSON.stringify(r.d),{status:r.status});};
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
const slow=(ms,jobs)=>()=>({jobs:jobs||[],ms,partial:true});
(async()=>{
  // 1. The extension is done, LazyApply's server has 342 slow, empty requests left.
  let r=await run({titles:T,places:P,srvMs:3000,engine:(p,n)=>({jobs:n<3?[job(n+1,'Risk Analyst '+n)]:[],partial:n<4,ms:200})});
  ok(r.got.length===3&&r.ms<15000,'slow empty server not waited for: '+r.got.length+' jobs in '+r.ms+' ms');
  // 2. A slow site keeps the extension busy without one new job.
  r=await run({titles:T,places:P,srvMs:3000,engine:(p,n)=>({jobs:n<3?[job(n+1,'Risk Analyst '+n)]:[],partial:true,ms:n<3?200:6000})});
  ok(r.got.length===3&&r.ms>20000&&r.ms<45000,'ends about 25 s after the last new job: '+r.got.length+' jobs in '+r.ms+' ms');
  ok(/almost stopped coming in/.test(r.notice)&&/Load more/.test(r.notice),'and says why: '+r.notice.slice(0,120));
  // 3. A pause shorter than that does not end it.
  r=await run({titles:T.slice(0,3),engine:(p,n)=>({jobs:n===0||n===4?[job(n+1,'Risk Analyst '+n)]:[],partial:n<4,ms:n?5000:50})});
  ok(r.got.length===2,'a 20 s pause is waited out: '+r.got.length+' jobs in '+r.ms+' ms');
  // 4. The server still brings jobs after the extension is done: those are taken.
  r=await run({titles:T,places:P,srvMs:1500,server:(b,n)=>({jobs:n<=60?[job(1000+n,b.titles[0])]:[],pagination:{has_more_pages:false}}),engine:()=>({jobs:[job(1,'Risk Analyst')],partial:false,ms:50})});
  ok(r.got.length===61,'server jobs still coming are kept: '+r.got.length+' in '+r.ms+' ms');
  console.log(pass+'/'+(pass+fail)+(fail?' FAIL':' ok'));process.exit(fail?1:0);
})().catch(e=>{console.log('CRASH',e.stack);process.exit(1);});
