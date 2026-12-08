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
 const links=Array.from({length:200},(_,i)=>i).map(i=>({url:'https://jobs.workable.com/view/W'+i+'/x',title:'w'+i})).concat(Array.from({length:200},(_,i)=>i).map(i=>({url:'https://job-boards.greenhouse.io/c'+i+'/jobs/'+i,title:'g'+i})));
 if(opts&&opts.hold)await chrome.storage.local.set({lazyWorkableHold:{until:now+opts.hold}});
 const r=await ctx.LazyParallel.start({},links,{});
 return {P:ctx.LazyParallel,store,now:()=>now,adv:ms=>{now+=ms},set:chrome.storage.local.set,r,sent};
}
(async()=>{
 const wk=(l)=>/workable/.test(l.url);
 // 1) Workable paused at the start: tabs take the other jobs, Workable jobs stay in the list
 let t=await make({hold:20*60000});let I=t.P._internal;let ids=Object.keys(I.run.workers).map(Number);
 ok(ids.every(id=>!wk(I.run.master.links[I.run.workers[id].idx])),'paused: tabs start on non-Workable jobs');
 // 2) a Workable job a tab marked held goes back to pending, not skipped
 t=await make();I=t.P._internal;ids=Object.keys(I.run.workers).map(Number);
 const a=ids[0];const ia=I.run.workers[a].idx;ok(wk(I.run.master.links[ia]),'no pause: first tab is on a Workable job');
 await t.set({lazyWorkableHold:{until:t.now()+20*60000}});
 const ws=JSON.parse(JSON.stringify(t.store['applicationState@w'+a]));ws.links[ia].status='held';await t.set({['applicationState@w'+a]:ws});
 await I.finishJob(a);
 ok(I.run.master.links[ia].status==='pending','held job is back in the list: '+I.run.master.links[ia].status);
 ok(!I.run.master.skippedLinks.length&&!I.run.master.failedLinks.length,'not counted skipped or failed');
 ok(!wk(I.run.master.links[I.run.workers[a].idx]),'that tab moves to a non-Workable job');
 // 3) only Workable left while paused: the tab waits, the run stays open; pause over: handed out
 I.run.master.links.forEach((l,i)=>{if(!wk(l)&&!Object.values(I.run.workers).some(w=>w.idx===i))l.status='completed';});
 const cur=I.run.workers[a].idx;const s2=JSON.parse(JSON.stringify(t.store['applicationState@w'+a]));s2.links[cur].status='completed';await t.set({['applicationState@w'+a]:s2});
 await I.finishJob(a);
 ok(I.run&&I.run.workers[a]&&I.run.workers[a].idx==null&&I.run.workers[a].waiting,'only Workable left: tab waits, run stays open');
 const b=ids[1];if(I.run.workers[b].idx!=null){const s3=JSON.parse(JSON.stringify(t.store['applicationState@w'+b]));s3.links[I.run.workers[b].idx].status='completed';await t.set({['applicationState@w'+b]:s3});await I.finishJob(b);}
 ok(Object.values(I.run.workers).every(w=>w.idx==null),'both tabs wait while Workable is paused');
 t.adv(21*60000);await I.watch();
 ok(Object.values(I.run.workers).some(w=>w.idx!=null&&wk(I.run.master.links[w.idx])),'pause over: Workable jobs handed out again');
 console.log(fails?fails+' FAILED':'all passed');process.exit(fails?1:0);
})();
