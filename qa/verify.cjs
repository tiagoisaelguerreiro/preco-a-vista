'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const f=require('./fixture.cjs'),api=require('./api.cjs');
const requested=process.argv.slice(2);
const groups=requested.length?requested:['semantics','endpoints','exact','basket','rehearsal','desktop','mobile','cart','cartMobile','stale','empty','outage'];
const valid=new Set(['semantics','endpoints','exact','basket','rehearsal','desktop','mobile','cart','cartMobile','stale','empty','outage','live','liveMobile','coverage','audit','rocher','liveRocher']);
const channel=process.env.QA_BROWSER||'chrome';
const cases=[];const report={created:new Date().toISOString(),channel,cases};
const save=()=>fs.writeFileSync(path.join(f.output,channel+'-'+groups.join('-')+'-checks.json'),JSON.stringify(report,null,2));
async function run(){
 for(const what of groups)assert.ok(valid.has(what),'Unknown QA group '+what);
 for(const name of groups){
  const c={name,pass:false},started=Date.now();cases.push(c);
  let service;
  try{
   if(name==='rehearsal')await api.rehearsal(c);
   else if(name==='audit')await require('./provenance.cjs').audit(c,process.env.PRICE_CATALOG_FILE||path.join(f.root,'data','catalog.json'));
   else if(name==='basket')await require('./basket.cjs').basket(c,await f.createFixture());
   else if(name==='semantics'||name==='endpoints'||name==='exact')await api[name](c,await f.createFixture());
   else{
    const live=['live','liveMobile','coverage','rocher','liveRocher'].includes(name);
    if(live){
     const u=new URL(process.env.QA_ORIGIN||'http://127.0.0.1:3217');
     assert.ok(['127.0.0.1','localhost','[::1]'].includes(u.hostname)&&u.protocol==='http:','Local site only');
     service={origin:u.origin,stop:async()=>{}};
    }else{
     service=await f.launch(await f.createFixture(['empty','stale'].includes(name)?name:'full'));
    }
    if(name==='coverage')await api.coverage(c,service.origin);
    else if(name==='rocher')await require('./rocher.cjs').rocher(service.origin,c);
    else await require('./browser.cjs').runBrowser(service.origin,name,c);
   }
   c.pass=true;
  }catch(e){c.reason=String(e.stack||e).slice(0,2300);process.exitCode=1;}
  finally{
   if(service){await service.stop();c.logs=service.logs?.().slice(-340);}
   c.elapsedMs=Date.now()-started;save();
  }
  console.log(name,c.pass?'PASS':'FAIL',c.elapsedMs+'ms',c.reason||'');
  for(const [section,out] of Object.entries(c.axe||{})) console.log('axe',section,out.rulesPassed,'rules passed',JSON.stringify(out.issues));
  for(const [viewport,out] of Object.entries(c.layout||{})) if(out.clipped.length||out.unreadable.length)console.log('layout',viewport,JSON.stringify(out));
 }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
