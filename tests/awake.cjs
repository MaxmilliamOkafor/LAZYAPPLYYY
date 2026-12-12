const fs=require('fs'),vm=require('vm'),path=require('path');const dir=process.argv[2];let fails=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++;};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 let vis='hidden';const vl=[];let ports=[];let connects=0;
 function mkPort(){const p={msgs:[],l:[],d:[],onMessage:{addListener:f=>p.l.push(f)},onDisconnect:{addListener:f=>p.d.push(f)},postMessage(m){p.msgs.push(m);setTimeout(()=>p.l.forEach(f=>f({id:m.id})),m.ms);}};ports.push(p);return p;}
 const win={setTimeout,clearTimeout,setInterval,clearInterval,document:{get visibilityState(){return vis},addEventListener:(n,f)=>vl.push(f)}};
 win.window=win;win.chrome={runtime:{id:'x',lastError:null,connect:()=>{connects++;return mkPort();}}};
 vm.createContext(win);vm.runInContext(fs.readFileSync(path.join(dir,'awakeTimers.js'),'utf8'),win);
 let n=0;win.setTimeout(()=>n++,30);await sleep(80);ok(n===1&&ports[0].msgs.length===1,'hidden: wait timed by the background and run');
 let c=0;const id=win.setTimeout(()=>c++,40);win.clearTimeout(id);await sleep(80);ok(c===0,'cleared wait never runs');
 let k=0;const iv=win.setInterval(()=>k++,20);await sleep(115);win.clearInterval(iv);const k1=k;await sleep(60);ok(k1>=3&&k===k1,'repeating wait runs and stops when cleared ('+k1+')');
 let a=0;win.setTimeout((x,y)=>{a=x+y},10,2,3);await sleep(40);ok(a===5,'extra arguments passed');
 // background restart: port drops with a wait pending -> asked again
 let r=0;const p0=ports.length;win.setTimeout(()=>r++,60);const port=ports[ports.length-1];port.l.length=0;port.d.forEach(f=>f());await sleep(120);ok(r===1&&connects>=2,'wait survives a background restart');
 vis='visible';const before=ports.reduce((s,p)=>s+p.msgs.length,0);let v=0;win.setTimeout(()=>v++,10);await sleep(40);ok(v===1&&ports.reduce((s,p)=>s+p.msgs.length,0)===before,'in view: browser timer used, nothing sent');
 // 9 Dec: the background never answers -> the browser's timer runs the wait (late, never lost)
 vis='hidden';const mute=ports.length;const mk=win.chrome.runtime.connect;win.chrome.runtime.connect=()=>{connects++;const p=mkPort();p.postMessage=function(m){p.msgs.push(m);};return p;};ports[ports.length-1].d.forEach(f=>f());
 let lost=0;win.setTimeout(()=>lost++,50);await sleep(300);ok(lost===0,'no answer yet: not run early');await sleep(2000);ok(lost===1,'no answer from the background: backup timer ran the wait');
 let dbl=0;const iv2=win.setInterval(()=>dbl++,40);await sleep(2300);win.clearInterval(iv2);const d1=dbl;await sleep(2200);ok(d1>=1&&dbl===d1,'repeating wait on backup only, stops when cleared ('+d1+')');
 win.chrome.runtime.connect=mk;
 // no runtime (page world): file does nothing
 const w2={setTimeout,document:{visibilityState:'hidden',addEventListener(){}}};w2.window=w2;vm.createContext(w2);vm.runInContext(fs.readFileSync(path.join(dir,'awakeTimers.js'),'utf8'),w2);ok(w2.setTimeout===setTimeout,'page world untouched');
 console.log(fails?fails+' FAILED':'all passed');process.exit(fails?1:0);
})();
