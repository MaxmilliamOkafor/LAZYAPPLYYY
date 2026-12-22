// Parallel tabs: a tab where nothing happens is moved on from after 5 min;
// a busy tab, a paused run and a restarted background are not.
const fs=require('fs'),vm=require('vm'),path=require('path');
const dir=process.argv[2];let fails=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++;};
async function make(){
 let now=1e12;const store={};const listeners={changed:[],alarm:[],removed:[]};let nextTab=100,nextWin=10;const sent=[];
 const chrome={storage:{local:{get:async k=>{if(k==null)return {...store};const ks=Array.isArray(k)?k:[k];const o={};for(const x of ks)if(x in store)o[x]=store[x];return o;},
   set:async o=>{const ch={};for(const k in o){ch[k]={newValue:o[k]};store[k]=o[k];}listeners.changed.forEach(f=>f(ch,'local'));},remove:async k=>{for(const x of [].concat(k))delete store[x];}},onChanged:{addListener:f=>listeners.changed.push(f)}},
  alarms:{create(){},clear(){},onAlarm:{addListener:f=>listeners.alarm.push(f)}},
  windows:{create:async()=>({id:nextWin++,tabs:[{id:nextTab++}]}),get:async()=>({width:1400,height:900}),getLastFocused:async()=>({width:1400,height:900}),remove:async()=>{}},
  tabs:{update:async()=>({}),get:async id=>({id,url:'https://x'}),sendMessage:(id,m)=>{sent.push([id,m]);return Promise.resolve();},onRemoved:{addListener:f=>listeners.removed.push(f)}}};
 const D=class extends Date{constructor(...a){a.length?super(...a):super(now)}static now(){return now}};
 const ctx={chrome,self:{},globalThis:null,Date:D,setTimeout,clearTimeout,Promise,console,Set,Map,Object,Array,Number,String,JSON,Math,URL};
 ctx.globalThis=ctx;ctx.self=ctx;ctx.closeAutomationChildTabs=async()=>{};ctx.lazyRecordApplied=()=>{};ctx.handleAutomationComplete=async()=>{};ctx.handleAutomationInterrupted=async()=>{};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(dir,'parallelApply.js'),'utf8'),ctx);
 await chrome.storage.local.set({lazyParallelTabs:2});
 const links=Array.from({length:400},(_,i)=>({url:'https://job-boards.greenhouse.io/c'+i+'/jobs/'+i,title:'t'+i}));
 const r=await ctx.LazyParallel.start({},links,{});
 // the job pages opened (v0.10.5 replaces a tab whose page never opens: deadtab.cjs)
 for(const w of Object.values(ctx.LazyParallel._internal.run.workers))w.openedAt=now;
 return {P:ctx.LazyParallel,store,adv:ms=>{now+=ms},set:chrome.storage.local.set,r,sent};
}
(async()=>{
 // 1) quiet tab skipped after 5 min, busy tab kept
 let t=await make();const I=t.P._internal;const ids=Object.keys(I.run.workers).map(Number);ok(ids.length===2,'2 tabs started');
 const [a,b]=ids;const ia=I.run.workers[a].idx;
 for(let m=0;m<6;m++){t.adv(60000);await t.set({['automationControlMessage@w'+b]:{m}});await I.watch();}
 ok(I.run.master.links[ia].status==='skipped','quiet tab job skipped after ~6 min');
 ok(I.run.master.skippedLinks.some(e=>/nothing happened/.test(e.reason)),'reason says nothing happened for 5 minutes');
 const ib=I.run.workers[b].idx;ok(ib===1&&I.run.master.links[1].status==='pending','busy tab still on its job');
 ok(I.run.workers[a].idx!=null&&I.run.workers[a].idx!==ia,'quiet tab got the next job');
 // 2) under 5 min nothing is skipped
 t=await make();const J=t.P._internal;for(let m=0;m<4;m++){t.adv(60000);await J.watch();}
 ok(J.run.master.skippedLinks.length===0,'4 quiet minutes: nothing skipped');
 // 3) restarted background (lastSeen empty) does not skip at once
 t=await make();const K=t.P._internal;t.adv(10*60000);K.lastSeen.clear();await K.watch();
 ok(K.run.master.skippedLinks.length===0,'after a background restart: not skipped at once');
 // 4) paused: never skipped; resume restarts the count
 t=await make();const L=t.P._internal;await t.P.pauseAll(true);t.adv(20*60000);await L.watch();ok(L.run.master.skippedLinks.length===0,'paused 20 min: nothing skipped');
 await t.P.pauseAll(false);t.adv(60000);await L.watch();ok(L.run.master.skippedLinks.length===0,'just resumed: nothing skipped');
 // 5) a hung step does not block the queue for ever
 t=await make();const S=t.P._internal;S.serial(()=>new Promise(()=>{}));let ran=false;const p=S.serial(async()=>{ran=true;});
 const real=setTimeout;await new Promise(r=>real(r,200));ok(!ran,'blocked while the hung step is under 90 s');
 console.log(fails?fails+' FAILED':'all passed');process.exit(fails?1:0);
})();
