// Work Type "Remote" with a place chosen: only remote jobs that can be done there.
const path=require('path');const dir=process.argv[2]||path.join(__dirname,'../LazyApply-improved');
const {_internal:I}=require(path.join(dir,'searchBoost.js'));
let pass=0,fail=0;const ok=(c,m)=>{if(c)pass++;else{fail++;console.log('FAIL',m);}};
const keep=(places,title,locs)=>{const loc=I.compileLocation(places);const j={title,locations:locs,remote:true};return I.locationMatches(locs,true,loc)||I.remoteOpenTo(j,loc);};
const CSM='Customer Success Manager';
for(const [places,title,locs,want] of [
 [['ireland'],CSM,['Americas Remote'],false],[['ireland'],CSM,['Remote - APAC'],false],[['ireland'],CSM,['LATAM'],false],
 [['ireland'],CSM,['North America (Remote)'],false],[['ireland'],CSM+' (Remote, LatAm)',['Remote'],false],
 [['ireland'],'Data Engineer - US Remote',['Remote'],false],[['ireland'],CSM,['Remote / U.S. Anywhere'],false],
 [['ireland'],CSM,['Remote'],true],[['ireland'],CSM,['Remote - EMEA'],true],[['ireland'],CSM,['Europe (Remote)'],true],
 [['ireland'],CSM,['Remote / Anywhere'],true],[['ireland'],CSM,['Global - Remote Work'],true],[['ireland'],CSM,['Remote, Ireland'],true],
 [['ireland'],CSM+', EMEA',['Remote'],true],[['ireland'],CSM+', US & EMEA',['Remote'],true],[['ireland'],CSM,['Remote - UK & Ireland'],true],
 [['ireland'],CSM,[],true],[['Dublin, Ireland'],CSM,['Americas Remote'],false],[['Dublin, Ireland'],CSM,['Remote - EMEA'],true],
 [['Switzerland'],CSM,['Remote'],true],[['Switzerland'],CSM,['Americas Remote'],false],
 [['United States'],CSM,['Americas Remote'],true],[['United States'],CSM,['Remote - APAC'],false],[['Canada'],CSM,['Americas Remote'],true],
 [['India'],CSM,['Remote - APAC'],true],[['ireland','United States'],CSM,['Americas Remote'],true],
 [['ireland'],CSM,['Remote','United States'],false],[['ireland'],CSM,['Remote','San Francisco','United States'],false],[['ireland'],CSM,['Remote - EMEA','United States'],true],
 [['ireland'],CSM,['Global (Remote)','United States'],true],[['ireland'],CSM,['Remote','Dublin, Ireland','United States'],true],[['United States'],CSM,['Remote','United States'],true],[['ireland'],CSM,['Remote','Remote'],true],
 [['ireland'],CSM,['Dublin, CA','United States','Dublin'],false],[['ireland'],CSM,['US-CA-Dublin','Dublin'],false],[['ireland'],CSM,['Dublin, Ireland','Dublin, CA'],true],[['ireland'],CSM,['Dublin','San Francisco, CA'],true],
 [['Remote'],CSM,['Americas Remote'],true],[[],CSM,['Remote - APAC'],true],
]) ok(keep(places,title,locs)===want,`${places.join('+')||'no place'}: "${title}" at ${JSON.stringify(locs)} should be ${want?'kept':'left out'}`);
console.log(pass+'/'+(pass+fail)+(fail?' FAIL':' ok'));process.exit(fail?1:0);
