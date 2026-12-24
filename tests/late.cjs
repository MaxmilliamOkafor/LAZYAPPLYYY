// 24 Dec: a Workday job lost to a frozen page is tried once more, last, and
// never when Submit was pressed, on another site, or a third time.
const fs=require('fs'),vm=require('vm'),path=require('path');
const dir=process.argv[2];let fails=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++;};
async function make(urls){
 let now=1e12;const store={};const L={changed:[],alarm:[],removed:[]};let nt=100,nw=10;
 const chrome={storage:{local:{get:async k=>{const o={};for(const x of [].concat(k))if(x in store)o[x]=store[x];return o;},
  set:async o=>{const ch={};for(const k in o){ch[k]={newValue:o[k]};store[k]=o[k];}L.changed.forEach(f=>f(ch,'local'));},remove:async k=>{for(const x of [].concat(k))delete store[x];}},onChanged:{addListener:f=>L.changed.push(f)}},
  alarms:{create(){},clear(){},onAlarm:{addListener:f=>L.alarm.push(f)}},
  windows:{create:async()=>({id:nw++,tabs:[{id:nt++}]}),get:async()=>({width:1400,height:900}),getLastFocused:async()=>({width:1400,height:900}),remove:async()=>{}},
  tabs:{update:async()=>({}),get:async id=>({id,url:'https://x'}),sendMessage:()=>Promise.resolve(),onRemoved:{addListener:f=>L.removed.push(f)}}};
 const D=class extends Date{constructor(...a){a.length?super(...a):super(now)}static now(){return now}};
 const ctx={chrome,Date:D,setTimeout,clearTimeout,Promise,console,Set,Map,Object,Array,Number,String,JSON,Math,URL};
 ctx.globalThis=ctx;ctx.self=ctx;ctx.closeAutomationChildTabs=async()=>{};ctx.lazyRecordApplied=()=>{};ctx.handleAutomationComplete=async()=>{};ctx.handleAutomationInterrupted=async()=>{};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(dir,'parallelApply.js'),'utf8'),ctx);
 await chrome.storage.local.set({lazyParallelTabs:2});
 await ctx.LazyParallel.start({},urls.map((u,i)=>({url:u,title:'j'+i})),{});
 const I=ctx.LazyParallel._internal;I.run.master.links.slice(8).forEach(l=>{l.status='completed';});
 return I;
}
const wd=n=>Array.from({length:n},(_,i)=>'https://c'+i+'.wd1.myworkdayjobs.com/en-US/x/job/a/J_'+i);
const leave=async(I,id,reason,extra)=>{const w=I.run.workers[id],l=I.run.master.links[w.idx];await I.finishJob(id,{status:'skipped',list:'skippedLinks',entry:{url:l.url,reason},...extra});return l;};
(async()=>{
 let I=await make(wd(400)),id=+Object.keys(I.run.workers)[0];
 const l=await leave(I,id,'Stuck: no progress for 45 s');
 ok(l.status==='pending'&&!I.run.master.skippedLinks.length,'frozen Workday job goes back in the list, not counted as skipped');
 ok(I.run.master.links[I.run.workers[id].idx]!==l,'the tab takes another job first');
 let n=0,early=false;while(I.run&&I.run.workers[id]&&I.run.master.links[I.run.workers[id].idx]!==l&&n++<10){if(I.run.workers[id].idx==null)break;await leave(I,id,'Stuck: job no longer open');}
 ok(I.run&&I.run.master.links[I.run.workers[id].idx]===l&&n===6,'tried again only after every other job ('+n+' first)');
 if(I.run&&I.run.workers[id].idx!=null){await leave(I,id,'Stuck: no progress for 45 s');}
 ok(l.status==='skipped','a second loss is final');
 I=await make(wd(400));id=+Object.keys(I.run.workers)[0];I.run.workers[id].submitIdx=I.run.workers[id].idx;
 ok((await leave(I,id,'Stuck: no progress for 45 s')).status==='skipped','Submit pressed: never tried again');
 ok((await leave(I,id,'Stuck: same error for 25 s: x')).status==='skipped','an unanswered question is not a passing fault');
 ok((await leave(I,id,'Stuck: same step for 4 min',{held:true})).status==='skipped','company on hold: not tried again');
 I=await make(Array.from({length:400},(_,i)=>'https://job-boards.greenhouse.io/c'+i+'/jobs/'+i));id=+Object.keys(I.run.workers)[0];
 ok((await leave(I,id,'Stuck: nothing happened on the page for 5 minutes')).status==='skipped','other sites: not tried again');
 console.log(fails?fails+' FAILED':'all passed');process.exit(fails?1:0);
})();
