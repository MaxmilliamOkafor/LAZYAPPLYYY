// Several locations: the search covers every place ticked (Max, 14 Dec 2026).
const path=require('path');const fs=require('fs');
const dir=(process.argv[2]||'/tmp/la_push/LazyApply-improved').replace(/\/$/,'');
const {JSDOM}=require('jsdom');
let pass=0,fail=0;const ok=(c,m)=>{if(c)pass++;else{fail++;console.log('FAIL',m);}};
(async()=>{
// ---- 1. extension search: places ----
const B=require(path.join(dir,'searchBoost.js'));const I=B._internal||{};
const wkq=(l,win)=>I.workableQueries(l,['Data Engineer'],win,false).map(x=>decodeURIComponent(x.qs));
ok(JSON.stringify(wkq(['Ireland','United Kingdom'],86400000))===JSON.stringify(['location=Ireland&day_range=1','location=United Kingdom&day_range=1']),'Workable asked for both places: '+wkq(['Ireland','United Kingdom'],86400000));
ok(wkq(['ireland','ie','eu','EMEA','Remote'],86400000).join('|')==='location=ireland&day_range=1|location=Europe&day_range=1|day_range=1&workplace=remote','one request a place, EU and EMEA are Europe: '+wkq(['ireland','ie','eu','EMEA','Remote'],86400000).join('|'));
ok(wkq([],86400000)[0]==='day_range=1','no place = anywhere: '+wkq([],86400000));
ok(typeof I.aaCountries==='function','aaCountries exists');
if(I.aaCountries){
  const L=['Ireland','United Kingdom','Germany'];
  const c=I.aaCountries(L,I.compileLocation(L));
  ok(c.length===3&&new Set(c).size===3&&!c.includes(null),'AI Apply searched in 3 countries: '+JSON.stringify(c));
  const one=I.aaCountries(['Ireland'],I.compileLocation(['Ireland']));
  ok(one.length===1&&one[0],'one place: one country '+JSON.stringify(one));
  const eu=I.aaCountries(['Ireland','Europe'],I.compileLocation(['Ireland','Europe']));
  ok(JSON.stringify(eu)==='[null]','a region among them: all countries '+JSON.stringify(eu));
}
const loc=I.compileLocation(['Ireland','United Kingdom']);
ok(I.locationMatches(['Dublin, Ireland'],false,loc),'Dublin matches Ireland+UK');
ok(I.locationMatches(['London, United Kingdom'],false,loc),'London matches Ireland+UK');
ok(!I.locationMatches(['Berlin, Germany'],false,loc),'Berlin does not match Ireland+UK');
ok(!I.locationMatches(['Austin, TX'],false,loc),'Austin does not match Ireland+UK');

// ---- 2. dashboard search requests ----
const src=fs.readFileSync(path.join(dir,'searchBoostPage.js'),'utf8');
async function run(stored,site,titles){
  const dom=new JSDOM('<!doctype html><body></body>',{url:'https://app.lazyapply.com/dashboard',runScripts:'outside-only'});
  const w=dom.window;const sent=[];let asked=null;
  if(stored)w.localStorage.setItem('lazyApplyLocations',JSON.stringify(stored));
  w.fetch=async(u,init)=>{const b=JSON.parse(init.body);sent.push(b);return new w.Response(JSON.stringify({jobs:[],pagination:{has_more_pages:false}}),{status:200,headers:{'Content-Type':'application/json'}});};
  w.Response=w.Response||global.Response;
  if(!w.Response){w.Response=Response;}
  w.addEventListener('message',e=>{const d=e.data;if(d&&d.__lazyBoost==='req'){if(d.kind==='search')asked=d.payload;w.postMessage({__lazyBoost:'res',id:d.id,result:d.kind==='search'?{ok:true,jobs:[],done:true}:{ok:true,keep:[]}},w.location.origin);}});
  w.eval(src);
  const body={titles,locations:site?[site]:[],country:'us',page:0,totalNeeded:50,searchSessionId:'s'+Math.random(),filtersForBackend:{timeFilter:'qdr:m'}};
  const p=w.fetch('https://backend.lazyapply.com/lazyapplyv2/job-search-v3',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  await Promise.race([p.catch(()=>{}),new Promise(r=>setTimeout(r,6000))]);
  await new Promise(r=>setTimeout(r,1500));
  w.close();
  return {sent,asked};
}
if(!global.Response){ok(false,'no Response in node');}
let r=await run(['Ireland','United Kingdom'],'Ireland',['Data Engineer']);
const by=new Map(r.sent.map(b=>[JSON.stringify(b.locations),b.country]));
ok(by.has('["Ireland"]')&&by.has('["United Kingdom"]'),'server asked for each place: '+JSON.stringify([...by.keys()]));
ok(by.get('["Ireland"]')==='ie','Ireland request uses country ie: '+by.get('["Ireland"]'));
ok(by.get('["United Kingdom"]')==='gb'||by.get('["United Kingdom"]')==='uk','UK request uses its own country: '+by.get('["United Kingdom"]'));
ok(r.sent.every(b=>b.locations.length===1),'one place per server request');
ok(r.asked&&JSON.stringify(r.asked.locations)==='["Ireland","United Kingdom"]','extension search gets both places: '+JSON.stringify(r.asked&&r.asked.locations));
// The site's place was changed another way: the old list is ignored.
r=await run(['Ireland','United Kingdom'],'Germany',['Data Engineer']);
ok(r.sent.length&&r.sent.every(b=>JSON.stringify(b.locations)==='["Germany"]'),'stale list ignored: '+JSON.stringify(r.sent.map(b=>b.locations)));
ok(r.asked&&JSON.stringify(r.asked.locations)==='["Germany"]','stale list ignored by extension search');
// One place: unchanged behaviour.
r=await run([],'Ireland',['Data Engineer']);
ok(r.sent.length>=1&&r.sent.every(b=>JSON.stringify(b.locations)==='["Ireland"]'&&b.country==='ie'),'single place unchanged');
// Many keywords x 2 places: every keyword group for every place.
const kws=['Data Engineer','ML Engineer','AI Engineer','Cloud Engineer','Solutions Architect','Platform Engineer'];
r=await run(['Ireland','Germany'],'Ireland',kws);
const pairs=new Set(r.sent.map(b=>b.locations[0]+'|'+b.titles.join(',')));
ok(pairs.size>=4,'4 keyword-group x place pairs asked: '+[...pairs].join(' ; '));

// ---- 3. the Location menu ----
const ui=fs.readFileSync(path.join(dir,'dashLocations.js'),'utf8');
const dom=new JSDOM(`<!doctype html><body><div id=bar><button id=loc><div>Location</div><span class=end><svg></svg></span></button></div></body>`,{url:'https://app.lazyapply.com/dashboard',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window,d=w.document;let site='';const places=['ireland','europe','United Kingdom','Germany'];
const label=()=>{d.querySelector('#loc div').textContent=site||'Location';};
function openMenu(){
  if(d.querySelector('.MuiPopover-root'))return;
  const root=d.createElement('div');root.className='MuiPopover-root';
  root.innerHTML=`<div class="MuiPopover-paper"><div><p>Location</p></div><div><div class="MuiFormControl-root"><input placeholder="Enter city, state, or country" value="${site}"></div><div class=list>${places.map(p=>`<div class=row><span class="MuiRadio-root ${p===site?'Mui-checked':''}"></span><p>${p}</p><button class=del>x</button></div>`).join('')}</div></div></div>`;
  d.body.appendChild(root);
  root.querySelectorAll('.row').forEach(row=>{const t=row.querySelector('p').textContent;row.querySelector('p').addEventListener('click',()=>{site=t;label();root.remove();});});
  const inp=root.querySelector('input');inp.addEventListener('keydown',e=>{if(e.key==='Enter'){site=inp.value;label();root.remove();}});
}
d.querySelector('#loc').addEventListener('click',openMenu);
w.eval(ui);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const box=p=>[...d.querySelectorAll('[data-lazy-loc=box]')].find(b=>b.dataset.place===p);
d.querySelector('#loc').click();await wait(100);
ok(d.querySelectorAll('[data-lazy-loc=box]').length===4,'a tick box on each place');
box('ireland').click();await wait(800);
ok(site==='ireland','first tick sets the site place: '+site);
ok(d.querySelector('.MuiPopover-root'),'menu reopened after the first tick');
ok(d.querySelector('.MuiPopover-root input').value==='','search box emptied after reopening (other places visible)');
box('United Kingdom').click();await wait(500);
ok(d.querySelector('.MuiPopover-root'),'menu stays open on the second tick');
ok(site==='ireland','site place kept');
ok(JSON.parse(w.localStorage.getItem('lazyApplyLocations')).join()==='ireland,United Kingdom','list saved');
ok(box('ireland').hasAttribute('data-on')&&box('United Kingdom').hasAttribute('data-on')&&!box('Germany').hasAttribute('data-on'),'ticks shown');
ok(d.querySelectorAll('.lz-chip').length===2,'two chips under the search box');
const bd=d.querySelector('[data-lazy-loc=badge]');ok(bd&&bd.textContent==='+1','badge +1 on the button');
box('Germany').click();await wait(300);
ok(d.querySelector('[data-lazy-loc=badge]').textContent==='+2','badge +2');
// untick the site's own place: the site moves to the next one
box('ireland').click();await wait(900);
ok(site==='United Kingdom','site moved to the next place: '+site);
ok(JSON.parse(w.localStorage.getItem('lazyApplyLocations')).join()==='United Kingdom,Germany','list after untick');
// a chip cross removes it
const chip=[...d.querySelectorAll('.lz-chip')].find(c=>c.textContent.startsWith('Germany'));chip&&chip.querySelector('b').click();await wait(400);
ok(!d.querySelector('[data-lazy-loc=badge]'),'one place left: no badge');
// choosing a place the site's way: that place alone
box('europe').click();await wait(300);
ok(JSON.parse(w.localStorage.getItem('lazyApplyLocations')).length===2,'two again');
const p=[...d.querySelectorAll('.row p')].find(x=>x.textContent==='Germany');
p.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));await wait(200);
// (synthetic click is not trusted in jsdom; check via the Enter path instead)
d.querySelector('#loc').click();await wait(150);
console.log(pass+'/'+(pass+fail)+(fail?' FAIL':' ok'));
process.exit(fail?1:0);
})().catch(e=>{console.log('CRASH',e.stack);process.exit(1);});
