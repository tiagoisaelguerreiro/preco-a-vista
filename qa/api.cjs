'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {join}=require('node:path');
const f=require('./fixture.cjs');
const {id,dayStamp,now,isoAgo,createFixture,launch,get,src}=f;
const byEan=(catalog,n)=>catalog.products.find(x=>x.ean===id(n));
const byStore=(p,store)=>p.offers.find(o=>o.store===store);
const approx=(a,b)=>{assert.ok(Number.isFinite(a)&&Math.abs(a-b)<.005,String(a)+' ≠ '+b);};
const sameSet=(items,expected)=>assert.deepEqual(items.map(i=>i.ean).sort(),expected.map(id).sort());
const date=days=>dayStamp(new Date(isoAgo(days)));
async function rehearsal(log){
 const {runRefresh,shouldRefresh,readRefreshStatus}=await src('scripts/refresh.mjs');
 const {readCatalog}=await src('lib/catalog.mjs');
 for(const [stamp,expected] of [
  ['2026-03-28T06:59:59Z',false],['2026-03-28T07:00:00Z',true],
  ['2026-03-29T05:59:59Z',false],['2026-03-29T06:00:00Z',true],
  ['2026-07-28T05:59:59Z',false],['2026-07-28T06:00:00Z',true],
  ['2026-10-25T06:59:59Z',false],['2026-10-25T07:00:00Z',true],
  ['2026-12-28T06:59:59Z',false],['2026-12-28T07:00:00Z',true]
 ]) assert.equal(shouldRefresh(null,new Date(stamp)),expected,'Lisbon schedule '+stamp);
 const dir=fs.mkdtempSync(join(f.output,'isolated-refresh-')),file=join(dir,'catalog.json');
 const morning=new Date(now);if(morning.getUTCHours()<8) morning.setUTCHours(8,0,0,0);
 const config={dataDir:dir,now:()=>morning,timeoutMs:1000};
 let calls=0;
 const collect=async()=>{calls++;return f.current(true);};
 const a=await runRefresh({...config,collect,ifDue:true});
 assert.equal(a.status,'ok',JSON.stringify(a));assert.equal(calls,1);
 const first=await readCatalog({file,now});
 assert.ok(first.products.length>=38,'Real catalog module did not save isolated observations');
 const b=await runRefresh({...config,collect,ifDue:true});
 assert.equal(b.status,'skipped');assert.equal(calls,1,'Duplicate same morning fetch');
 const bytes=fs.readFileSync(file);
 for(const collect of [async()=>({offers:[],stores:[]}),async()=>{throw Error('offline');},async({signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('test-aborted'))))]){
   const fail=await runRefresh({...config,collect,timeoutMs:24});
   assert.equal(fail.status,'error');assert.equal(fail.lastSuccessAt,a.lastSuccessAt);
   assert.ok(fs.readFileSync(file).equals(bytes),'An outage mutated catalog');
 }
 const status=await readRefreshStatus(dir);assert.equal(status.status,'error');
 const snapshot=await launch({dir,file});
 try{const health=await get(snapshot.origin,'/api/health');
   assert.equal(health.refresh?.status,'error');
   assert.ok((await get(snapshot.origin,'/api/catalog')).products.length>0);
 }finally{await snapshot.stop();}
 const next=new Date(morning.getTime()+86400000);
 const partial=f.current(true);partial.stores[2].status='error';partial.stores[2].count=0;
 partial.offers=partial.offers.filter(o=>o.store!=='lidl');
 const p=await runRefresh({...config,now:()=>next,collect:async()=>partial,ifDue:true});
 assert.equal(p.status,'partial');assert.equal(p.stores.find(s=>s.store==='lidl').status,'error');
 assert.ok(!shouldRefresh(p,new Date(next.getTime()+18*60000)));
 assert.ok(shouldRefresh(p,new Date(next.getTime()+21*60000)));
 // A separate morning: only the missing chain should be contacted again.
 const isolated=fs.mkdtempSync(join(f.output,'isolated-retry-')), retryFile=join(isolated,'catalog.json');
 const morningAt=minutes=>new Date(Date.parse('2026-07-12T06:00:00Z')+minutes*60_000);
 const retry=(minutes,fn)=>runRefresh({dataDir:isolated,now:()=>morningAt(minutes),collect:fn,ifDue:true,timeoutMs:1000});
 const firstTry=await retry(0,async({storeIds})=>{
  assert.equal(storeIds,undefined);
  return f.batch([f.makeRow(1,0,3.2,morningAt(0).toISOString()),f.makeRow(1,1,3.11,morningAt(0).toISOString())],['ok','ok','error']);
 });
 assert.equal(firstTry.status,'partial');assert.equal(firstTry.offers,2);
 const preserved=fs.readFileSync(retryFile),requests=[];
 const emptyTry=await retry(21,async({storeIds})=>{
  requests.push(storeIds);
  return {offers:[],stores:[{store:'lidl',count:0,status:'error'}]};
 });
 assert.equal(emptyTry.status,'partial');assert.equal(emptyTry.attemptOffers,0);assert.equal(emptyTry.offers,2);
 assert.ok(fs.readFileSync(retryFile).equals(preserved));
 const complete=await retry(44,async({storeIds})=>{
  requests.push(storeIds);const capturedAt=morningAt(44).toISOString();
  return {capturedAt,stores:[{store:'lidl',count:1,status:'ok'}],offers:[f.makeRow(1,2,3.1,capturedAt)]};
 });
 assert.deepEqual(requests,[['lidl'],['lidl']]);assert.equal(complete.status,'ok');
 assert.equal(complete.offers,3);assert.equal(complete.attemptOffers,1);
 const merged=await readCatalog({file:retryFile,now:morningAt(45)});
 assert.equal(merged.products.length,1);assert.equal(merged.products[0].offers.filter(o=>!o.stale).length,3);
 assert.deepEqual(merged.products[0].offers.map(o=>o.price).sort(),[3.1,3.11,3.2]);
 assert.equal(shouldRefresh(complete,morningAt(68)),false);
 assert.equal(shouldRefresh(complete,morningAt(1440)),true);
 log.sameDaySelectiveRetries=requests;
 let release;let entered;const lock=new Promise(res=>{entered=res;});
 const running=runRefresh({...config,collect:async()=>{entered();return await new Promise(res=>{release=res;});}});
 await lock;
 const busy=await runRefresh({...config,collect});release(f.current(true));await running;
 assert.equal(busy.reason,'busy');assert.equal(calls,1,'Concurrent refresh issued duplicate source calls');
 Object.assign(log,{dstBoundaries:10,deduplicated:true,partialRetry:true,outages:'empty,offline,timeout all preserve bytes',concurrency:busy.reason,restart:true});
}
async function semantics(log,fixture){
 const {catalog,file}=fixture;
 assert.ok(catalog.products.length>=40,'Expected 41 seeded items incl stale (observed '+catalog.products.length+')');
 const coffee=byEan(catalog,1),p=byStore(coffee,'continente'),pd=byStore(coffee,'pingo-doce'),l=byStore(coffee,'lidl');
 assert.equal(coffee.ean,id(1));assert.equal(coffee.offers.length,3);
 assert.equal(p.stale,false);assert.equal(l.stale,true);approx(l.price,1.75);
 approx(p.price,3.25);approx(p.previousPrice,3.91);approx(p.unitPrice,13);
 approx(coffee.minPrice,3.25);approx(coffee.maxPrice,3.49);approx(pd.price,3.49);
 assert.deepEqual(p.history.map(x=>[x.date,x.price]).sort(),[[date(7),3.8],[date(1),3.91],[date(0),3.25]]);
 assert.equal(byEan(catalog,6).minPrice,null);
 approx(byStore(byEan(catalog,2),'continente').unitPrice,10.90);
 approx(byStore(byEan(catalog,3),'continente').unitPrice,.99);
 approx(byStore(byEan(catalog,4),'continente').unitPrice,.99);
 approx(byStore(byEan(catalog,5),'pingo-doce').unitPrice,.50);
 const {readCatalog}=await src('lib/catalog.mjs');
 const again=await readCatalog({file,now});
 assert.deepEqual(again.products, catalog.products,'Persisted catalog differs on reopen');
 Object.assign(log,{products:again.products.length,staleExcluded:true,coffeePoints:p.history.length,kg:p.unitPrice});
}
async function exact(log,fixture) {
 const service=await launch(fixture);
 // The expected matches are fixture identities, not strings from the search engine itself.
 const queries=[
   ['leite 1l',[3]],['leite 1000 ml',[3]],['leite 6x1l',[4]],['leite 6 × 100 cl',[4]],
   ['sumo 6x33cl',[11]],['sumo 6x0,33l',[11]],['sumo 1980ml',[]],
   ['manteiga sem sal',[13]],['manteiga com sal',[14]],['manteiga s/sal',[13]],
   ['agua s/gas',[5]],['ÁGUAS com gás',[17]],['chá',[15]],['cafe',[1,2]],
   ['ovos 12',[18]],['1 dúzia de ovos',[18]],['azeite pingo doce',[20]],['letie 1L',[3]]
 ];
 try{
   log.queries={};const failures=[];
   for(const [q,expected] of queries){
     const result=await get(service.origin,'/api/search?q='+encodeURIComponent(q));
     log.queries[q]={matches:result.items.map(x=>x.ean),correction:result.correction||null};
     const observed=result.items.map(x=>x.ean).sort();
     if(JSON.stringify(observed)!==JSON.stringify(expected.map(id).sort()))failures.push([q,expected.map(id),observed]);
   }
   assert.deepEqual(failures,[],'Search mismatches (query, expected, actual): '+JSON.stringify(failures));
 }finally{await service.stop();}
}
async function endpoints(log,fixture) {
 const service=await launch(fixture);
 const search=(q='',params={})=>get(service.origin,'/api/search?'+new URLSearchParams({q,...params}));
 try{
  const catalog=await get(service.origin,'/api/catalog');
  assert.equal(catalog.products.length,fixture.catalog.products.length);
  const health=await get(service.origin,'/api/health');
  const now=new Date(), next=new Date(health.nextUpdate);
  assert.ok(next>now,'Future update time');assert.equal(health.timezone,'Europe/Lisbon');
  assert.equal(new Intl.DateTimeFormat('pt-PT',{timeZone:'Europe/Lisbon',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(next),'07:00');
  for(const s of health.stores)if(!s.stale&&s.count>0)assert.notEqual(s.status,'unavailable','Incorrect availability for '+s.id);
  const coffee=byEan(catalog,1), detail=await get(service.origin,'/api/product?id='+encodeURIComponent(coffee.id));
  assert.equal(detail.ean,id(1));assert.equal(detail.offers.length,3);
  assert.equal((await get(service.origin,'/api/product?id=qa-inexistente',404)).error.length>0,true);
  const accent=await search('CAFE MOIDO'),origin=await search('Café Moído');sameSet(accent.items,[1,2]);sameSet(origin.items,[1,2]);
  sameSet((await search(id(3))).items,[3]);
  sameSet((await search('fabrica')).items,[1,2]);
  sameSet((await search('maca')).items,[8,9]);
  sameSet((await search('cafe 250 g')).items,[1]);
  sameSet((await search('cafe 500g')).items,[2]);
  const unit=(await search('cafe',{sort:'unit'}));assert.equal(unit.items[0].ean,id(2));
  const price=(await search('cafe',{sort:'price'}));assert.equal(price.items[0].ean,id(1));
  const comp=await search('cafe',{comparable:'1'});sameSet(comp.items,[1]);approx(comp.items[0].minPrice,3.25);approx(comp.items[0].savings,.24);
  assert.equal((await search('cafe',{stores:'continente',comparable:'1'})).total,0);
  const pd=(await search('cafe',{stores:'pingo-doce'}));sameSet(pd.items,[1]);approx(pd.items[0].minPrice,3.49);
  const promo=await search('cafe',{promo:'1'});sameSet(promo.items,[1]);
  assert.equal((await search('sem-marca-qazplmj-xxyy')).total,0);
  const first=(await search('',{page:'1',limit:'8'})),second=(await search('',{page:'2',limit:'8'}));
  assert.equal(first.items.length,8);assert.ok(first.total>16);assert.equal(first.page,1);
  assert.equal(second.page,2);assert.equal(second.items.length,8);
  assert.equal(new Set(first.items.concat(second.items).map(p=>p.id)).size,16);
  const {recordObservations}=await src('lib/catalog.mjs');
  const change=f.current(true);change.offers.find(o=>o.store==='continente'&&o.ean===id(1)).price=3.24;
  await recordObservations(change,{file:fixture.file,now:f.now});
  const fresh=await get(service.origin,'/api/product?id='+encodeURIComponent(coffee.id));
  const newStore=byStore(fresh,'continente');
  assert.equal(newStore.history.length,3,'Same-day duplicate');
  approx(newStore.price,3.24);
  Object.assign(log,{checks:['accent','brand','ean','pack','savings','store','unit','promo','pagination','cache invalidation'],coffee:coffee.name,updated:health.updatedAt});
 }finally{await service.stop();}
}
// Check the public index against the stored observations, not against a presumed
// number of products available at a shop. Never trigger a price refresh here.
async function coverage(log,origin){
 const catalog=await get(origin,'/api/catalog');
 const active=p=>p.offers.filter(o=>!o.stale);
 const items=catalog.products.filter(p=>active(p).length);
 assert.ok(items.length>0,'Expected products with current prices');
 const expected=new Map(items.map(p=>[p.id,p]));
 assert.equal(expected.size,items.length,'Repeated live product IDs in catalog');
 const seen=new Set(),pages=Math.ceil(items.length/100);
 let totalOffers=0,comparable=0,byWeight=0,withImages=0,eans=0;
 for(let page=1;page<=pages;page++){
   const found=await get(origin,'/api/search?fresh=1&limit=100&page='+page);
   assert.equal(found.total,expected.size,'Catalog changed or a product was excluded');
   assert.equal(found.currentTotal,expected.size,'Reported available count must cover all pages');
   assert.equal(found.page,page);assert.equal(found.pages,pages);
   for(const hit of found.items){
     assert.ok(!seen.has(hit.id),'Repeated product on page '+page+': '+hit.name);
     seen.add(hit.id);
     const original=expected.get(hit.id);
     assert.ok(original,'Unknown or stale item in fresh catalog: '+hit.name);
     const offers=active(original);
     assert.equal(hit.storeCount,offers.length);
     assert.equal(hit.minPrice,Math.min(...offers.map(o=>o.price)));
     assert.equal(hit.maxPrice,Math.max(...offers.map(o=>o.price)));
     assert.deepEqual(active(hit).map(o=>o.store).sort(),offers.map(o=>o.store).sort());
     if(hit.ean)eans++;
     if(hit.image)withImages++;
     if(offers.length>1)comparable++;
     if(/·\s*ao peso$/i.test(hit.name))byWeight++;
     totalOffers+=offers.length;
   }
 }
 assert.equal(seen.size,expected.size,'Some current products never appeared in paginated search');
 const comp=await get(origin,'/api/search?comparable=1&limit=1');
 assert.equal(comp.total,comparable,'Wrong comparable count');
 log.stores={};
 for(const shop of catalog.stores){
   const filtered=await get(origin,'/api/search?fresh=1&limit=1&stores='+encodeURIComponent(shop.id));
   const count=items.filter(p=>active(p).some(o=>o.store===shop.id)).length;
   assert.equal(filtered.total,count,shop.name+' missing products by retailer');
   assert.equal(shop.count,count,shop.name+' status differs from product list');
   log.stores[shop.name]=count;
 }
 Object.assign(log,{distinct:seen.size,totalOffers,comparable,pages,byWeight,withImages,eans,updatedAt:catalog.updatedAt});
 console.log('coverage',JSON.stringify({products:seen.size,totalOffers,comparable,pages,byWeight,stores:log.stores}));
}
module.exports={semantics,endpoints,rehearsal,exact,coverage};
