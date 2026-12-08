// Parallel tabs: a tab where nothing happens is moved on from after 5 min;
// a busy tab, a paused run and a restarted background are not.
const fs=require('fs'),vm=require('vm'),path=require('path');
const dir=process.argv[2];let fails=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++;};
async function make(opts){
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
 const links=(opts&&opts.links)||Array.from({length:200},(_,i)=>i).map(i=>({url:'https://jobs.workable.com/view/W'+i+'/x',title:'w'+i})).concat(Array.from({length:200},(_,i)=>i).map(i=>({url:'https://job-boards.greenhouse.io/c'+i+'/jobs/'+i,title:'g'+i})));
 if(opts&&opts.hold)await chrome.storage.local.set({lazyWorkableHold:{until:now+opts.hold}});
 const r=await ctx.LazyParallel.start({},links,{});
 return {P:ctx.LazyParallel,store,now:()=>now,adv:ms=>{now+=ms},set:chrome.storage.local.set,r,sent};
}

function guardCtx(dir){
 const src=fs.readFileSync(path.join(dir,'background.js'),'utf8');const i=src.indexOf('// LAZY_PAUSE_GUARD');
 if(i<0)return null;
 const store={};const L=[];const sent=[];
 const chrome={storage:{local:{get:async k=>{const o={};for(const x of [].concat(k))if(x in store)o[x]=JSON.parse(JSON.stringify(store[x]));return o;},
  set:async o=>{const ch={};for(const k in o){ch[k]={oldValue:store[k],newValue:o[k]};store[k]=JSON.parse(JSON.stringify(o[k]));}L.forEach(f=>f(ch,'local'));}},onChanged:{addListener:f=>L.push(f)}},
  tabs:{sendMessage:(id,m)=>{sent.push([id,m]);return Promise.resolve();}}};
 const ctx={chrome,self:{},setTimeout:(f,ms)=>setTimeout(f,ms/50),console,Date};ctx.self=ctx;vm.createContext(ctx);
 vm.runInContext(src.slice(i),ctx);return {ctx,store,set:chrome.storage.local.set,sent};
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const dir=process.argv[2];
 // A) one tab per site: the waiting tab says why
 const W=Array.from({length:400},(_,i)=>({url:'https://apply.workable.com/co'+i+'/j/ABC'+i+'/',title:'w'+i}));
 let t=await make({links:W});let I=t.P._internal;let ws=Object.values(I.run.workers);
 const waiting=ws.filter(w=>w.waiting);
 ok(waiting.length===1,'all-Workable list with 2 tabs: one tab works, one waits');
 const pw=waiting[0]&&I.progress?I.progress(waiting[0].slot):null;
 let msg=t.sent.filter(([,m])=>m.type==='PARALLEL_PROGRESS').map(([,m])=>m.progress.why).filter(Boolean);
 ok(msg.some(x=>/another tab is applying on Workable/.test(x)),'waiting tab is told why: '+JSON.stringify(msg[0]||''));
 // B) Workable on hold and only Workable left: says when it resumes
 t=await make({links:W,hold:20*60000});I=t.P._internal;
 msg=t.sent.filter(([,m])=>m.type==='PARALLEL_PROGRESS').map(([,m])=>m.progress.why).filter(Boolean);
 ok(msg.some(x=>/Workable asked to try again later, its jobs resume at \d/.test(x)),'held: tabs say Workable resumes at a time: '+JSON.stringify(msg[0]||''));
 ok(!msg.some(x=>/paus/i.test(x)),'no waiting message says paused');
 // C) a working tab has no waiting text
 t=await make();I=t.P._internal;const busy=Object.values(I.run.workers).filter(w=>w.idx!=null);
 ok(busy.length===2&&busy.every(w=>!w.why),'busy tabs carry no waiting text');
 // D) workerShim badge shows the reason
 const shim=fs.readFileSync(path.join(dir,'workerShim.js'),'utf8');ok(/p\.why \? " · " \+ p\.why/.test(shim),'tab badge shows the waiting reason');
 // E) pause guard
 const g=guardCtx(dir);ok(!!g,'pause guard present');
 if(g){
  await g.set({applicationState:{isAutomationActive:true,isPaused:false,currentIndex:3,links:[]},automationTabId:7});
  // stale copy (read while paused) saved after a resume
  await g.set({applicationState:{isAutomationActive:true,isPaused:true,currentIndex:3,links:[]}});
  await sleep(120);
  ok(g.store.applicationState.isPaused===false,'pause nobody clicked is undone');
  ok(g.sent.some(([id,m])=>id===7&&m.isPaused===false),'job tab told to carry on');
  // a real Pause click: save first, then the message
  await g.set({applicationState:{isAutomationActive:true,isPaused:true,currentIndex:4,links:[]}});
  g.ctx.self.__lazyPauseAsk={what:'PAUSE',at:Date.now()};
  await sleep(120);
  ok(g.store.applicationState.isPaused===true,'a real Pause click stays paused');
  // resume, then a stale copy brings pause back
  g.ctx.self.__lazyPauseAsk={what:'RESUME',at:Date.now()};
  await g.set({applicationState:{isAutomationActive:true,isPaused:false,currentIndex:4,links:[]}});
  await g.set({applicationState:{isAutomationActive:true,isPaused:true,currentIndex:4,links:[]}});
  await sleep(120);
  ok(g.store.applicationState.isPaused===false,'after Resume, an old copy cannot pause the run again');
  // stopped run: untouched
  await g.set({applicationState:{isAutomationActive:false,isPaused:false}});await g.set({applicationState:{isAutomationActive:false,isPaused:true}});await sleep(120);
  ok(g.store.applicationState.isPaused===true,'a stopped run is left alone');
 }
 console.log(fails?fails+' FAILED':'all passed');process.exit(fails?1:0);
})();
