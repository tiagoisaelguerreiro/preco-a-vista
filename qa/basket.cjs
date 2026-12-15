'use strict';
// A separate arithmetic check of the JSON sent to the browser. Do not import
// the production basket module here: it is what this test is validating.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const f=require('./fixture.cjs');

async function post(origin,items,status=200) {
 const response=await fetch(origin+'/api/basket',{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items}),
   signal:AbortSignal.timeout(10000)
 });
 const data=await response.json();
 assert.equal(response.status,status,'POST /api/basket: '+JSON.stringify(data).slice(0,200));
 if(status>=400)assert.ok(data.error);
 return data;
}
const cents=value=>Math.round(value*100);
const active=o=>!o.stale&&!o.expired&&o.price>0;
const known=o=>!o.depositRequired||o.deposit>0;
function oracle(products,quantities,compare){
 // All rows passed to this oracle are freshly observed and have known deposits.
 const stores=new Set(products.flatMap(p=>p.offers.filter(active).map(o=>o.store)));
 const rows=products.map((p,i)=>
   p.offers.filter(active).map(o=>{
    assert.ok(known(o));
    const subtotal=cents(o.price)*quantities[i],deposit=cents(o.deposit||0)*quantities[i];
    return {store:o.store,id:p.id,subtotal,deposit,total:subtotal+deposit,reference:!!o.regionalOnly};
   }));
 const complete=[];
 for(const store of stores){
   const lines=rows.flatMap(row=>row.filter(o=>o.store===store));
   const observed=compare.stores.find(v=>v.store===store);
   assert.ok(observed,'Missing store '+store);
   const full=lines.length===products.length;
   assert.equal(observed.complete,full);
   const missing=products.map(p=>p.id).filter(k=>!lines.some(v=>v.id===k));
   assert.deepEqual([...observed.missing].sort(),missing.sort(),store+' missing IDs');
   const total=lines.reduce((sum,v)=>sum+v.total,0);
   assert.equal(observed.totalCents,full?total:null,store+' final price');
   assert.equal(observed.subtotalCents,lines.reduce((sum,v)=>sum+v.subtotal,0),store+' shelf subtotal');
   assert.equal(observed.depositCents,lines.reduce((sum,v)=>sum+v.deposit,0),store+' deposit');
   for(const line of lines){
    const checked=observed.lines.find(v=>v.id===line.id);
    assert.ok(checked);
    assert.equal(checked.totalCents,line.total);
    assert.equal(checked.depositCents,line.deposit);
    assert.equal(checked.subtotalCents,line.subtotal);
   }
   assert.equal(!!observed.reference,lines.every(x=>x.reference));
   if(full && !observed.reference)complete.push({store,total});
 }
 const minimum=complete.length?Math.min(...complete.map(x=>x.total)):null;
 assert.equal(compare.best?.totalCents??null,minimum);
 const winners=complete.filter(x=>x.total===minimum).map(x=>x.store).sort();
 assert.deepEqual([...compare.winners].sort(),winners);
 if(winners.length)assert.ok(winners.includes(compare.best.store));
 else assert.equal(compare.best,null);
 const eligible=rows.map(row=>row.filter(o=>!o.reference));
 if(eligible.some(row=>!row.length)){
  assert.equal(compare.mix,null);
  return {winningStores:winners,minimum,mixed:null};
 }
 const mixed=eligible.reduce((sum,row)=>sum+Math.min(...row.map(o=>o.total)),0);
 assert.equal(compare.mix?.totalCents,mixed);
 assert.equal(compare.mix.savingsCents,minimum===null?null:minimum-mixed);
 assert.equal(compare.mix.depositCents+compare.mix.subtotalCents,mixed);
 assert.deepEqual(compare.mix.groups.flatMap(g=>g.lines.map(x=>x.id)).sort(),products.map(p=>p.id).sort());
 for (const group of compare.mix.groups)for(const chosen of group.lines){
  const row=eligible.find(list=>list[0].id===chosen.id);
  const low=Math.min(...row.map(x=>x.total));
  assert.equal(chosen.totalCents,low);
  assert.ok(row.some(line=>line.store===group.store&&line.total===low));
 }
 return {winningStores:winners,minimum,mixed};
}
async function basket(log,fixture){
 const service=await f.launch(fixture),origin=service.origin;
 const product=n=>fixture.catalog.products.find(x=>x.ean===f.id(n));
 const line=(n,quantity=1)=>({id:product(n).id,quantity});
 const read=async(...pairs)=>post(origin,pairs.map(([n,q])=>line(n,q)));
 try{
  const snapshot=fs.readFileSync(fixture.file);
  const empty=await read();
  assert.equal(empty.quantity,0);assert.equal(empty.best,null);assert.equal(empty.mix,null);
  const both=await read([1,2],[11,3]);
  assert.equal(both.quantity,5);assert.equal(both.items.length,2);
  assert.equal(both.best.store,'pingo-doce');
  assert.equal(both.best.subtotalCents,1343);
  assert.equal(both.best.depositCents,180);assert.equal(both.best.totalCents,1523);
  assert.equal(both.mix.totalCents,1475);assert.equal(both.mix.savingsCents,48);
  assert.ok(!both.mix.groups.some(g=>g.store==='lidl'),'Stale coffee price in split basket');
  const lidl=both.stores.find(s=>s.store==='lidl');
  assert.deepEqual(lidl.missing,[line(1).id]);
  assert.equal(lidl.complete,false);assert.equal(lidl.totalCents,null);
  log.knownExample=oracle([product(1),product(11)],[2,3],both);
  const duplicate=await read([1,1],[11,3],[1,1]);
  assert.equal(duplicate.items.length,2);assert.equal(duplicate.quantity,5);
  assert.equal(duplicate.best.totalCents,both.best.totalCents);
  const tie=await read([10,1]);
  assert.deepEqual([...tie.winners].sort(),['continente','pingo-doce']);
  const splitOnly=await read([2],[7]);
  assert.equal(splitOnly.best,null);assert.equal(splitOnly.mix.totalCents,744);
  assert.ok(splitOnly.stores.every(s=>!s.complete&&s.totalCents==null));
  for (const oldId of [product(6).id,'ffffffffffffffffffff']){
   const unlisted=await post(origin,[line(1),{id:oldId,quantity:1}]);
   assert.equal(unlisted.best,null);assert.equal(unlisted.mix,null);
   assert.ok(unlisted.unavailable.includes(oldId));
   assert.ok(unlisted.items.some(x=>x.id===oldId&&x.unavailable));
  }
  const unknown=await read([12]);
  assert.equal(unknown.uncertain,true);
  assert.equal(unknown.best,null);assert.equal(unknown.mix.uncertain,true);
  assert.equal(unknown.mix.totalCents,null);assert.equal(unknown.mix.savingsCents,null);
  assert.equal(unknown.stores.find(s=>s.store==='pingo-doce').depositCents,null);
  for (const q of [0,-1,.5,100,'2',null])await post(origin,[line(1,q)],400);
  await post(origin,[line(1,99),line(1)],400);
  await post(origin,Array.from({length:101},()=>line(1)),400);
  const max=await read([3,99]);assert.equal(max.best.totalCents,9801);
  // All non-empty subsets of a representative six-item shopping list.
  const numbers=[1,2,3,7,10,11];let n=0;
  for(let subset=1;subset<2**numbers.length;subset++){
   const ids=numbers.filter((_,idx)=>subset&(1<<idx));
   const quantities=ids.map((k,i)=>1+(k+subset+i)%4);
   const result=await read(...ids.map((k,i)=>[k,quantities[i]]));
   oracle(ids.map(product),quantities,result);n++;
  }
  assert.ok(snapshot.equals(fs.readFileSync(fixture.file)),'Basket comparison must not write product history');
  // Simulate a later catalog correction. A saved basket holds IDs, never old prices.
  const change=f.current(true);
  change.offers.find(o=>o.store==='continente'&&o.ean===f.id(1)).price=3.00;
  const {recordObservations}=await f.src('lib/catalog.mjs');
  await recordObservations(change,{file:fixture.file,now:f.now});
  const repriced=await read([1,2],[11,3]);
  assert.equal(repriced.best.store,'continente');assert.equal(repriced.best.totalCents,1515);
  Object.assign(log,{exhaustiveBaskets:n,repricedWinner:repriced.best.store,staleExcluded:true,unknownDepositBlocked:true,splitOnly:splitOnly.mix.totalCents});
 }finally{await service.stop();}
}
module.exports={basket,post,oracle,active,known};
