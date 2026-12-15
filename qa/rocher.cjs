'use strict';
const assert=require('node:assert/strict');
const {get}=require('./fixture.cjs');
const {post,oracle,active}=require('./basket.cjs');

// Frozen references, NOT prices. Product detail GTINs must agree before these
// two shops share a basket line. Product names and weights alone do not suffice.
const cases=[
  ['200 g','2627789','75895','8000500003787','8000500003787'],
  ['300 g','2627796','75886','8000500009673','8000500045565'],
  ['375 g','2627792','75897','8000500167113','8000500032237'],
];
const euro=n=>n.toFixed(2).replace('.',',');
const all=(origin,q)=>get(origin,'/api/search?fresh=1&limit=100&q='+encodeURIComponent(q));
const findSKU=(items,shop,sku)=>items.filter(p=>p.offers.some(o=>active(o)&&o.store===shop&&new RegExp('[-/]'+sku+'\\.html$').test(o.url)));

async function rocher(origin,log) {
 const [exact,typo]=await Promise.all(['ferrero rocher','ferrero roches'].map(q=>all(origin,q)));
 assert.deepEqual(typo.items.map(p=>p.id),exact.items.map(p=>p.id),'Correction lost genuine articles');
 const pingo=[['263114','37 g'],['761500','100 g'],['41469','200 g'],['32350','300 g'],['41472','375 g']];
 for(const [sku,pack] of pingo){
   const hits=findSKU(exact.items,'pingo-doce',sku);
   assert.equal(hits.length,1,'Missing or duplicated Pingo Doce SKU '+sku);
   assert.equal(hits[0].pack,pack,'Wrong Pingo Doce pack '+sku);
 }
 for(const p of exact.items){
   const grams=Number(p.pack.match(/^(\d+) g$/)?.[1]);
   if(!grams)continue;
   for(const o of p.offers.filter(active)) {
     if(o.unit==='kg'&&o.unitBasis==='source')
       assert.ok(Math.abs(o.price*1000/grams-o.unitPrice)<=.0051,'Price and weight disagree: '+o.url);
   }
 }
 const samples=[],groups=[];
 for(const [pack,ct,ac,gtinCT,gtinAC] of cases){
   const matches=await all(origin,'ferrero rocher '+pack.replace(' ',''));
   assert.ok(matches.items.length>0,pack+' missing');
   assert.ok(matches.items.every(x=>x.pack===pack),'Unexpected format returned for '+pack);
   const pair=[];
   for(const [store,sku,ean] of [['continente',ct,gtinCT],['auchan',ac,gtinAC]]) {
     const hits=findSKU(matches.items,store,sku);
     assert.equal(hits.length,1,store+' '+sku+' missing or duplicated');
     const p=hits[0];
     assert.equal(p.ean,ean,store+' '+sku+' GTIN');
     for(const result of [exact,typo]) assert.ok(result.items.some(x=>x.id===p.id),'Missing '+sku+' in general search');
     const viaBarcode=await all(origin,ean);
     assert.deepEqual(viaBarcode.items.map(x=>x.id),[p.id],ean+' not unique');
     const detail=await get(origin,'/api/product?id='+encodeURIComponent(p.id));
     assert.equal(detail.pack,pack);
     assert.deepEqual(detail.offers,p.offers);
     pair.push(detail);
   }
   assert.equal(pair[0].id===pair[1].id,gtinCT===gtinAC,pack+' merged by weight, or exact GTIN not combined');
   const pd=findSKU(exact.items,'pingo-doce',pingo.find(x=>x[1]===pack)[0])[0];
   assert.equal(new Set([...pair,pd].map(p=>p.id)).size,pack==='200 g'?1:3,'Unexpected shop grouping for '+pack);
   samples.push(pair[0]);groups.push(pair);
 }
 assert.equal(new Set(samples.map(x=>x.id)).size,cases.length);
 const classics=new Set(groups.flat().map(p=>p.id));
 assert.ok(classics.has(typo.items[0].id),'Classic box not first for ferrero roches');
 const missing=await all(origin,'ferrero rocher 914g');
 assert.equal(missing.total,0,'A fictional package must not yield an offer');
 const selection=samples.map((p,i)=>({id:p.id,quantity:i+1}));
 const basket=await post(origin,selection);
 oracle(samples,[1,2,3],basket);
 assert.deepEqual(basket.items.map(x=>x.pack),samples.map(p=>p.pack));
 const split=groups[1],distinct=await post(origin,split.map(p=>({id:p.id,quantity:1})));
 oracle(split,[1,1],distinct);
 assert.equal(distinct.best,null,'Two different barcodes incorrectly sold as one');
 assert.equal(distinct.items.length,2);
 Object.assign(log,{exact:exact.total,typo:typo.total,first:typo.items[0].pack,
   samples:samples.map(p=>({id:p.id,pack:p.pack,ean:p.ean,offers:p.offers.filter(active).map(o=>[o.store,o.price,o.observedAt,o.url])})),
   totalCents:basket.best?.totalCents,splitCents:basket.mix?.totalCents});
 return {samples,basket,selection,typo};
}

async function browser(page,origin,log,{list,layout,axe,shot,text,search}) {
 const {samples,basket,selection}=await rocher(origin,log);
 const query='ferrero roches';
 const expected=await get(origin,'/api/search?limit=24&q='+encodeURIComponent(query));
 await page.goto(origin+'/?q='+encodeURIComponent(query),{waitUntil:'domcontentloaded'});
 const card=p=>list+'[data-id="'+p.id+'"]';
 await page.locator(card(samples[0])).waitFor();
 const ids=await page.locator(list).evaluateAll(list=>list.map(x=>x.dataset.id));
 assert.deepEqual(ids,expected.items.map(p=>p.id));
 assert.equal(await page.locator('#results .product.is-old [data-add]').count(),0);
 assert.equal(await page.locator('#search-input').inputValue(),query);
 await page.waitForFunction(()=>[...document.querySelectorAll('#results .photo-button img')]
    .filter(x=>x.getBoundingClientRect().top<innerHeight).every(x=>x.complete));
 log.photos=await page.locator('#results .photo-button img').evaluateAll(xs=>xs.filter(x=>x.naturalWidth>0).length);
 assert.ok(log.photos,'No product picture loaded');
 await layout(page,'rocher',log);await shot(page,'rocher');await axe(page,'rocher',log);
 for(let i=0;i<samples.length;i++){
   const p=samples[i], selector=card(p);
   await search(page,'ferrero rocher '+p.pack);
   await page.locator(selector).waitFor();
   assert.ok((await text(page,selector)).includes(p.pack));
   await page.locator(selector+' [data-open]').first().click();
   await page.locator('#detail[open] [data-history-min]').waitFor();
   const details=await text(page,'#detail'), min=await text(page,'#detail [data-history-min]');
   assert.ok(details.includes(p.pack));
   assert.ok(min.includes(euro(Math.min(...p.offers.flatMap(o=>o.history.map(d=>d.price))))));
   const links=await page.locator('#detail .offer-link').evaluateAll(xs=>xs.map(x=>x.href));
   for(const o of p.offers.filter(active)){
     assert.ok(links.includes(o.url),'Wrong source URL for '+p.pack);
     assert.ok(details.includes(euro(o.price)),'Wrong shelf price for '+p.pack);
     const time=new Intl.DateTimeFormat('pt-PT',{timeZone:'Europe/Lisbon',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(o.observedAt));
     assert.ok(details.includes(time),'Timestamp not visible for '+o.url);
   }
   if(i===0){await layout(page,'box',log);await shot(page,'rocher-200g');await axe(page,'box',log);}
   for(let j=0;j<i;j++)await page.locator('#detail [data-detail-step="1"]').click();
   await page.locator('#detail [data-add][data-quantity="'+(i+1)+'"]').click();
   await page.keyboard.press('Escape');
 }
 await page.locator('#cart').click();
 await page.locator('#basket[open] #basket-best').waitFor();
 assert.ok((await text(page,'#basket-best')).includes(euro(basket.best.totalCents/100)));
 for(const p of samples)assert.ok((await text(page,'#basket .basket-line[data-id="'+p.id+'"]')).includes(p.pack));
 await layout(page,'boxBasket',log);await shot(page,'rocher-cart');await axe(page,'boxBasket',log);
 await page.reload();
 await page.waitForFunction(()=>document.querySelector('#cart-count')?.innerText==='6');
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('precoavista.carrinho.v1')));
 assert.deepEqual(saved.map(({id,quantity})=>({id,quantity})),selection);
 await search(page,'ferrero rocher 914g',0);
 await page.locator('#results .empty').waitFor();
 assert.equal(await page.locator('#results [data-add]').count(),0);
 const shops=await page.locator('#results .store-search a').evaluateAll(xs=>xs.map(x=>new URL(x.href).hostname));
 const expectedHosts=['www.auchan.pt','www.continente.pt','www.lidl.pt','www.pingodoce.pt'];
 const {stores}=await get(origin,'/api/health');
 for(const s of stores){
   if(['continente','auchan','lidl','pingo-doce'].includes(s.id)||s.stale||!s.count||!s.sourceUrl)continue;
   const url=new URL(s.sourceUrl);
   assert.equal(url.protocol,'https:');
   expectedHosts.push(url.hostname);
 }
 assert.deepEqual(shops.sort(),expectedHosts.sort());
 await layout(page,'noPackage',log);await shot(page,'rocher-no-package');await axe(page,'noPackage',log);
}
module.exports={rocher,browser};
