// A search whose page goes quiet for a while, or misses an answer, must not
// lose jobs nor be reported as finished.
const path=require('path');const dir=(process.argv[2]||path.join(__dirname,'../LazyApply-improved')).replace(/\/$/,'');
let pass=0,fail=0;const ok=(c,m)=>{if(c)pass++;else{fail++;console.log('FAIL',m);}};
let now=Date.now(),skew=0;const realNow=Date.now;Date.now=()=>realNow()+skew;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let gate=null;
global.fetch=async(u)=>{const m=/boards-api\.greenhouse\.io\/v1\/boards\/([^/]+)\/jobs/.exec(String(u));
  if(!m)return new Response('{}',{status:404});
  if(gate)await gate;
  const id=[...m[1]].reduce((a,c)=>(a*31+c.charCodeAt(0))%1e9,7);
  return new Response(JSON.stringify({jobs:[{id,title:'Data Engineer',absolute_url:'https://job-boards.greenhouse.io/'+m[1]+'/jobs/'+id,location:{name:'Dublin, Ireland'},updated_at:new Date(Date.now()-3600e3).toISOString(),first_published:new Date(Date.now()-3600e3).toISOString(),company_name:m[1]}]}),{status:200,headers:{'Content-Type':'application/json'}});};
const B=require(path.join(dir,'searchBoost.js'));
const off=['workday','lever','ashby','icims','workable','rippling','other','aihawkdb','aiapply','fulltext','smartrecruiters','skipapplied'];
(async()=>{
  const q={titles:['Data Engineer'],locations:['Ireland'],timeFilter:'all',limit:20000,stream:'a',atsOff:off};
  const a=await B.searchJobs({...q,waitMs:3000});
  ok(a.jobs.length>0,'first answer has jobs: '+a.jobs.length);
  // The next answer is lost on the way: asked again with what was received.
  const lost=await B.searchJobs({...q,waitMs:3000,got:a.search});
  const again=await B.searchJobs({...q,waitMs:3000,got:a.search});
  const keys=new Set(again.jobs.map(j=>j.apply_url));
  ok(lost.jobs.length>0&&lost.jobs.every(j=>keys.has(j.apply_url)),'jobs of a lost answer come again: '+lost.jobs.filter(j=>keys.has(j.apply_url)).length+' of '+lost.jobs.length);
  // Quiet for three minutes in the middle of a search.
  let open;gate=new Promise(r=>open=r);
  const q2={...q,titles:['Engineer'],stream:'b',timeFilter:'qdr:h1',limit:20000};
  await B.searchJobs({...q2,waitMs:200});
  skew+=180000;open();gate=null;await sleep(1500);
  const r=await B.searchJobs({...q2,waitMs:3000});
  ok(r.partial||r.read>1000,'after three quiet minutes the search goes on: partial '+r.partial+', read '+r.read);
  console.log(pass+'/'+(pass+fail)+(fail?' FAIL':' ok'));process.exit(fail?1:0);
})().catch(e=>{console.log('CRASH',e.stack);process.exit(1);});
