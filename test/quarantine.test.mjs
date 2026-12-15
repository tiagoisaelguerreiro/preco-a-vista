import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readCatalog,recordObservations} from '../lib/catalog.mjs';
import {searchCatalog} from '../lib/search.mjs';
import {compareBasket} from '../lib/basket.mjs';

// Fictional labels and shops. The mismatch reproduces a pack with a published
// €/kg that does not agree with the shelf price divided by the fixed weight.
const prior='2026-12-14T12:00:00.000Z', capturedAt='2026-12-15T12:00:00.000Z';
const withdrawn='2026-12-15T13:00:00.000Z', next='2026-12-16T08:00:00.000Z';
const bad={store:'continente',name:'Bombons Exemplo',brand:'Marca Fictícia',pack:'175 g',
  sku:'100',url:'https://shop.example/100',price:7.09,pricePerUnit:41.22,unit:'kg',capturedAt};
const good={...bad,sku:'200',url:'https://shop.example/200',price:8.75,pricePerUnit:50,store:'auchan'};
const exclusion=({store,sku,url})=>({store,sku,url,capturedAt:withdrawn});
async function setup(t) {
  const dir=await mkdtemp(join(tmpdir(),'price-quarantine-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'catalog.json');
  return {file,raw:async()=>JSON.parse(await readFile(file,'utf8')),
    save:(batch,now=withdrawn)=>recordObservations(batch,{file,now}),
    read:(now=withdrawn)=>readCatalog({file,now})};
}

test('legacy withdrawal: hide the contradictory minimum, not other shops; reads never modify the file',async t=>{
  const {file,raw,save,read}=await setup(t);
  const first=await save([bad,good]);
  const id=first.products[0].id;
  const state=await raw();
  delete state.historyReview;
  state.products[id].offers.continente.missingAt=withdrawn;
  const legacy=JSON.stringify(state);
  await writeFile(file,legacy);
  const data=await read(),product=data.products[0];
  assert.equal(await readFile(file,'utf8'),legacy);
  assert.equal(product.id,id);
  assert.deepEqual(product.offers.map(o=>o.store),['auchan']);
  assert.equal(Math.min(...product.offers.flatMap(o=>o.history.map(p=>p.price))),8.75);
  assert.equal(compareBasket(data,[{id,quantity:1}]).best.totalCents,875);
  const fresh=await save([{...bad,capturedAt:next,price:8.40,pricePerUnit:48}],next);
  const fixed=fresh.products[0].offers.find(o=>o.store==='continente');
  assert.equal(fixed.previousPrice,null);
  assert.deepEqual(fixed.history,[{date:'2026-12-16',price:8.40}]);
  const evidence=(await raw()).products[id].offers.continente;
  assert.equal(evidence.history.length,2);
  assert.deepEqual(evidence.quarantine.map(q=>[q.observedAt,q.price,q.unitPrice]),[[capturedAt,709,41.22]]);
  assert.deepEqual((await read(next)).products,fresh.products);
  assert.ok(!JSON.stringify(fresh).includes('quarantine'));
});

test('isolated contradiction: no public hit or quote, same-day corrections preserve proof and SKU',async t=>{
  const {save,raw,read}=await setup(t);
  const id=(await save([bad])).products[0].id;
  const removed=await save({offers:[],excluded:[exclusion(bad)]});
  assert.equal(removed.products.length,0);
  assert.equal(searchCatalog(await read(),{q:'bombons 175g'}).total,0);
  assert.equal(compareBasket(removed,[{id,quantity:1}]).best,null);
  assert.equal((await save([bad])).products.length,0,'repeating an earlier capture cannot reinstate it');
  const later='2026-12-15T14:00:00.000Z';
  const fixed=await save([{...bad,capturedAt:later,pricePerUnit:40.51}],later);
  assert.equal(fixed.products[0].id,id);
  assert.equal(fixed.products[0].offers[0].price,7.09);
  assert.equal(fixed.products[0].offers[0].stale,false);
  const receipt=(await raw()).products[id].offers.continente;
  assert.equal(receipt.history.length,1);
  assert.equal(receipt.quarantine[0].observedAt,capturedAt);
  assert.equal(receipt.quarantine[0].unitPrice,41.22);
});

test('preserve the last genuine observation; skip invalid points in previous prices and price drops',async t=>{
  const {save,read}=await setup(t);
  const old={...bad,url:'https://shop.example/older',price:8.75,pricePerUnit:50,capturedAt:prior};
  await save([old]);
  await save([{...bad,deposit:.10,regularPrice:7.99,validUntil:'2026-12-15'}]);
  await save({offers:[good],excluded:[exclusion(bad)]});
  const missing=(await read()).products[0].offers.find(o=>o.store===bad.store);
  assert.equal(missing.staleReason,'missing');
  assert.equal(missing.url,old.url);
  assert.equal(missing.observedAt,prior);
  assert.equal(missing.price,8.75);
  for(const key of ['deposit','regularPrice','unitPrice','validUntil'])assert.equal(missing[key],null);
  const corrected=await save([{...bad,capturedAt:next,price:8.40,pricePerUnit:48}],next);
  const current=corrected.products[0].offers.find(o=>o.store===bad.store);
  assert.equal(current.previousUrl,old.url);
  assert.equal(current.previousPrice,8.75);
  assert.equal(current.change,-.35);
  assert.deepEqual(current.history.map(p=>p.price),[8.75,8.40]);
  assert.equal(searchCatalog(await read(next),{promo:1}).total,1);
});

test('ordinary missing products, declared drained weights and valid rounding are not invalid history',async t=>{
  const {save,read}=await setup(t);
  const drained={...bad,sku:'101',url:'https://shop.example/101',pack:'250 g (escorrido: 175 g)',pricePerUnit:40.51};
  const rounded={...bad,sku:'102',url:'https://shop.example/102',name:'Arredondado',pricePerUnit:40.51};
  const other={...bad,sku:'103',url:'https://shop.example/103',name:'Outra observação',pricePerUnit:40.51,capturedAt:withdrawn};
  await save([bad,drained,rounded]);
  await save({offers:[other],capturedAt:withdrawn,stores:[{store:'continente',status:'ok'}],
    excluded:[exclusion(drained),exclusion(rounded)]});
  const stale=(await read()).products.flatMap(p=>p.offers).filter(o=>o.stale);
  assert.equal(stale.length,3);
  assert.ok(stale.every(o=>o.history.length===1 && o.staleReason==='missing'));
});

test('a matched Lidl beverage with no deposit signal cannot win by assuming zero, even on a possible tie',async t=>{
  const {save,raw}=await setup(t);
  const lidl={store:'lidl',name:'Sumo Fictício',brand:'Marca Fictícia',pack:'1,5 L',category:'Bebidas',
    productId:'demo-juice',sku:'101',url:'https://www.lidl.pt/p/qa-exemplo/p101',price:1.29,capturedAt};
  const ct={...lidl,store:'continente',sku:'102',url:'https://shop.example/102',deposit:.10};
  const cat=await save([lidl,ct]);
  const id=cat.products[0].id;
  const basket=data=>compareBasket(data,[{id,quantity:1}]);
  const promo=cat.products[0].offers.find(o=>o.store==='lidl');
  assert.equal(promo.price,1.29);
  assert.equal(promo.deposit,null);
  assert.equal(promo.depositRequired,true);
  assert.equal(promo.depositUnconfirmed,true);
  assert.equal((await raw()).products[id].offers.lidl.depositRequired,false);
  const uncertain=basket(cat);
  assert.equal(uncertain.uncertain,true);
  assert.equal(uncertain.best,null);
  assert.equal(uncertain.mix.totalCents,null);
  assert.equal(uncertain.stores.find(o=>o.store==='lidl').totalCents,null);
  const tied=basket(await save([{...ct,price:1.19}]));
  assert.equal(tied.best,null);
  assert.equal(tied.uncertain,true);
  assert.deepEqual(tied.winners,[]);
  assert.equal(tied.mix.totalCents,129);
  const known=basket(await save([{...ct,price:1.18}]));
  assert.equal(known.best.store,'continente');
  assert.equal(known.best.totalCents,128);
  const clear=await save([{...lidl,deposit:.10}]);
  assert.equal(basket(clear).stores.find(o=>o.store==='lidl').totalCents,139);
  assert.ok(!clear.products[0].offers.some(o=>o.depositUnconfirmed));
});
