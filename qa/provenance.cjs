'use strict';
// Read-only audit of a collected catalogue. Optional inputs are local observations
// and a previous catalogue, never parsed as instructions or imported into the site.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const f = require('./fixture.cjs');
let extras={};
const hosts = {continente:'www.continente.pt', auchan:'www.auchan.pt', 'pingo-doce':'www.pingodoce.pt', lidl:'www.lidl.pt'};
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const offers = db => Object.values(db.products).flatMap(p =>
  Object.entries(p.offers).map(([store, row]) => ({p, row, store, key:store+':'+row.sku})));
const proofKey = (store, sku, at) => store+':'+sku+'@'+at;
const money = value => Math.round(value*100);

function merchant(store,url) {
  const u = new URL(url);
  assert.equal(u.origin, 'https://'+hosts[store], 'Unexpected merchant '+url);
  assert.ok(!u.username && !u.password && !u.hash, url);
  return u;
}
function samePack(actual, expected, parsePack) {
  return actual===expected || (parsePack(actual)?.key && parsePack(actual)?.key===parsePack(expected)?.key);
}
function verify(row, pack, proof, parsePack) {
  assert.equal(row.url, proof.url, 'URL changed '+row.url);
  assert.equal(row.price, money(proof.price), 'Price differs from source '+row.url);
  assert.ok(samePack(pack,proof.quantity,parsePack), 'Wrong pack '+pack+' vs '+proof.quantity+' '+row.url);
}
function provenance(log,db,parsePack) {
  const sources = new Map(), current = new Map();
  for (const file of (process.env.QA_RECEIPTS||'').split(path.delimiter).filter(Boolean)) {
    for (const offer of read(file).offers) {
      sources.set(proofKey(offer.store, offer.sku, offer.capturedAt),offer);
    }
  }
  const now=Date.now();
  let latest=0, matched=0;
  for (const {row,p,store,key} of offers(db)) {
    assert.ok(!current.has(key), 'One store SKU maps to multiple products: '+key);
    current.set(key,{row,p});
    const url=merchant(store,row.url);
    const extra=extras[store];
    if(extra)assert.equal(extra.productPath.exec(url.pathname)?.[1],row.sku,'Unexpected store SKU '+row.url);
    else assert.match(row.sku,/^\d+$/);
    assert.ok(url.pathname.includes(row.sku) && !url.search && !/qa-nao-existe/.test(row.url),row.url);
    assert.ok(p.pack && row.name && p.name, 'Missing label '+key);
    assert.doesNotMatch([p.name,p.brand,row.name,row.brand].join(' '),/\bQA\b|produto de teste|\uFFFD/i,key);
    assert.ok(Number.isSafeInteger(row.price) && row.price>0,key);
    const when=Date.parse(row.observedAt);
    assert.ok(when<=now,'Future observation '+key);
    latest=Math.max(latest,when);
    const last=row.history.at(-1);
    assert.deepEqual(last.slice(0,3),[f.dayStamp(new Date(when)),row.price,row.observedAt],key);
    if (sources.size && !row.missingAt && now-when<=36*3600000) {
      const proof=sources.get(proofKey(store,row.sku,row.observedAt));
      assert.ok(proof, 'No receipt with this store, SKU and timestamp: '+key+' '+row.observedAt);
      merchant(store,proof.sourceUrl||proof.url);
      verify(row,p.pack,proof,parsePack);
      matched++;
    }
  }
  Object.assign(log,{stored:current.size,matched,latest:new Date(latest).toISOString()});
  if (process.env.QA_PREVIOUS) {
    const previous=read(process.env.QA_PREVIOUS);
    const before=offers(previous), changedID=[];
    for(const {row,p,key} of before) {
      const updated=current.get(key);
      assert.ok(updated, 'Lost previous SKU '+key);
      assert.ok(updated.row.observedAt>=row.observedAt, 'Reversed timestamp '+key);
      if(updated.p.id!==p.id) changedID.push({key,previous:p.id,next:updated.p.id});
      const history=new Map(updated.row.history.map(point=>[point[0],point]));
      for(const [date,price,at] of row.history) {
        const now=history.get(date);
        assert.ok(now && now[2]>=at,'Lost historical observation '+key+' on '+date);
        if(now[2]===at) assert.equal(now[1],price,'Mutated old price '+key);
      }
    }
    const droppedIDs=Object.keys(previous.products).filter(id=>!db.products[id]);
    Object.assign(log,{retained:before.length,newSKUs:current.size-before.length,changedID,droppedIDs});
    assert.equal(droppedIDs.length,0,'Previous product ID no longer available: '+droppedIDs.slice(0,5));
  }
  if(process.env.QA_SPOT) {
    const spots=read(process.env.QA_SPOT).offers;
    for(const proof of spots){
      const item=current.get(proof.store+':'+proof.sku);
      assert.ok(item,'Missing checked offer: '+proof.url);
      verify(item.row,item.p.pack,proof,parsePack);
      if(proof.ean)assert.equal(item.p.ean,proof.ean,'Barcode mismatch '+proof.url);
    }
    log.independentChecks=spots.length;
  }
  return latest;
}

async function expiry(log,file,latest) {
  const {readCatalog,STALE_HOURS}=await f.src('lib/catalog.mjs');
  const {compareBasket}=await f.src('lib/basket.mjs');
  const {searchCatalog}=await f.src('lib/search.mjs');
  assert.equal(STALE_HOURS,36);
  const at=latest+36*3600000;
  const last=await readCatalog({file,now:at});
  // An offer may legitimately expire before 36h, so use a non-campaign
  // observed product to verify the exact boundary, then age the entire file.
  const sample=last.products.find(p=>p.offers.some(o=>!o.stale));
  if(sample){
    const inTime=compareBasket(last,[{id:sample.id,quantity:1}]);
    assert.ok(inTime.items[0].minPriceCents>0,'Missing price at boundary');
  }
  const aged=await readCatalog({file,now:at+1});
  assert.ok(aged.products.every(p=>p.minPrice===null && p.offers.every(o=>o.stale)));
  assert.equal(searchCatalog(aged,{fresh:1}).total,0);
  const id=(sample||aged.products[0]).id;
  const expired=compareBasket(aged,[{id,quantity:1}]);
  assert.deepEqual(expired.unavailable,[id]);
  assert.equal(expired.mix,null);
  assert.equal(expired.best,null);
  Object.assign(log,{boundaryProduct:sample?.id||null,excludedAfter36h:aged.products.length});
}

async function audit(log,file) {
  const {parsePack}=await f.src('lib/catalog.mjs');
  ({extraRetailers:extras}=await f.src('lib/retailers-extra.mjs'));
  for(const [id,shop] of Object.entries(extras))hosts[id]=new URL(shop.origin).hostname;
  const latest=provenance(log,read(file),parsePack);
  await expiry(log,file,latest);
}
module.exports={audit};
