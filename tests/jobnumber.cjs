// 30 Dec: "Job 453 of 451". Every opening took a new number, so jobs tried a
// second time pushed the counter past the length of the list.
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
 I.shown=async id=>{for(const k in store)if(/^applicationState/.test(k)&&k.includes(String(id)))return store[k].displayIndex+' of '+store[k].links.length;};return I;
}
const wd=n=>Array.from({length:n},(_,i)=>'https://c'+i+'.wd1.myworkdayjobs.com/en-US/x/job/a/J_'+i);
const leave=async(I,id,reason,extra)=>{const w=I.run.workers[id],l=I.run.master.links[w.idx];await I.finishJob(id,{status:'skipped',list:'skippedLinks',entry:{url:l.url,reason},...extra});return l;};
(async()=>{
 const I=await make(wd(400)),id=+Object.keys(I.run.workers)[0];
 const seen=[],by=new Map();let kept=true,n=0;
 // Every job of this tab is lost once to a frozen page, tried again, lost for good.
 while(I.run&&I.run.workers[id]&&I.run.workers[id].idx!=null&&n++<60){
  const i=I.run.workers[id].idx,no=I.run.workers[id].seq;
  if(n===1)ok((await I.shown(id))===no+' of 400','the panel is given that number ('+(await I.shown(id))+')');
  if(by.has(i)&&by.get(i)!==no)kept=false;by.set(i,no);seen.push(no);
  await leave(I,id,'Stuck: no progress for 45 s');
 }
 ok(seen.length>by.size,'jobs were opened again ('+seen.length+' openings, '+by.size+' jobs)');
 ok(Math.max(...seen)<=400,'the number never passes the list (highest '+Math.max(...seen)+' of 400)');
 ok(kept,'a second try keeps its first number');
 ok(new Set(by.values()).size===by.size,'no two jobs share a number');
 console.log(fails?fails+' FAILED':'all passed');process.exit(fails?1:0);
})();
