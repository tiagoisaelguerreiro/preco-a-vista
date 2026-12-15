import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lisbonDay, parsePack, readCatalog, recordObservations } from '../lib/catalog.mjs';

// Synthetic fixtures live in private temporary folders only. No test calls a
// supermarket, changes the installed schedule or reads / writes the real data.
const current = '2026-07-14T08:00:00Z';
const lastDay = '2026-07-13T08:00:00Z';
const row = x => ({ store:'continente',name:'Leite UHT Meio Gordo',brand:'Marca Fictícia',
  quantity:'1 L', price:1.04,capturedAt:current,url:'https://shop.example/123', ...x });
const batch = (rows,params={}) => ({offers:rows,stores:[{store:'continente',status:'ok',count:rows.length}],capturedAt:current,...params});
async function fixture(t){
  const root=await realpath(tmpdir());
  const dir=await mkdtemp(join(root,'catalog-case-'));
  t.after(async()=>{
    const actual=await realpath(dir);
    assert.equal(dirname(actual),root);
    assert.match(basename(actual),/^catalog-case-[a-zA-Z0-9]+$/);
    await rm(actual,{recursive:true,force:true});
  });
  const file=join(dir,'catalog.json');
  return {
    file,dir,
    save:(rows,now=current)=>recordObservations(rows,{file,now}),
    read:(now=current)=>readCatalog({file,now}),
  };
}

test('normalização de quantidades respeita a embalagem de venda',()=>{
  for(const size of ['1 lt','1 L','1 litro','1000 ML','emb. 1 L','100 cl'])assert.equal(parsePack(size).key,'1x1:L');
  for(const size of ['1g','0,001 kg','0.001kgs'])assert.equal(parsePack(size).key,'1x0.001:kg');
  for(const size of ['4 x 125 g','125 g x 4','4×0,125 kg','pack de 4 x 125 gr.'])assert.equal(parsePack(size).total,.5);
  assert.notEqual(parsePack('6 x 1 lt').key,parsePack('6 L').key);
  assert.equal(parsePack('1.5 L').key,'1x1.5:L');
  assert.equal(parsePack('1.5 UN'),null);
  for(const size of ['6 x 33 cl + 1 grátis','0 kg','-100g','1 L - 2 L','1 L 20%','0,5','58 unidades aprox.','1 x 2kg x 3',''])assert.equal(parsePack(size),null);
});

test('Lisbon date, daylight saving transitions and offset timestamps',()=>{
  assert.equal(lisbonDay('2026-06-30T23:10:00.000Z'),'2026-07-01');
  assert.equal(lisbonDay('2026-12-30T23:10:00.000Z'),'2026-12-30');
  assert.equal(lisbonDay('2026-07-14T00:02:00+01:00'),'2026-07-14');
  assert.equal(lisbonDay('2026-03-29T23:05:00Z'),'2026-03-30');
});

test('title matching retains brand, package size, variants, and shop boundaries',async t=>{
  const {save}=await fixture(t);
  const c=await save([
    row({}), row({store:'Pingo Doce',price:'0,95 €',name:'Leite UHT Meio Gordo Marca Fictícia 1 L',quantity:'1000ml'}),
    row({store:'auchan',name:'Leite UHT Sem Lactose Meio Gordo'}),row({store:'lidl',brand:'Fabricante diferente'}),
    row({store:'pingo-doce',quantity:'6 x 1L',price:5.94}),row({store:'auchan',quantity:'6L',price:5.01}),
    row({brand:null}),row({store:'Lidl',brand:null}),
  ]);
  assert.equal(c.acceptedCount,8);
  assert.equal(c.products.length,7);
  const pair=c.products.find(p=>p.offers.length===2);
  assert.deepEqual(pair.offers.map(o=>o.store),['pingo-doce','continente']);
  assert.deepEqual([pair.minPrice,pair.maxPrice],[.95,1.04]);
  assert.equal(pair.offers[0].storeName,'Pingo Doce');
  assert.equal(pair.offers[0].unit,'L');
  assert.equal(pair.offers[1].previousPrice,null);
  assert.equal(c.products.find(p=>p.pack==='6 x 1L').offers[0].unitPrice,.99);
});

test('verified identifiers win over title variations, never over conflicting packs',async t=>{
  const {save}=await fixture(t);
  const c=await save([
    row({ean:'4006381333931'}), row({store:'lidl',name:'Outro título',brand:null,quantity:'100 cl',ean:'04006381333931'}),
    row({store:'auchan',ean:'4006381333931',quantity:'6 x 1 L'}),
    row({store:'auchan',name:'Embalagem alternativa',ean:'4006381333930'}),
    row({store:'pingo-doce',name:'Outro título',ean:'0000000000000'}),
    row({store:'pingo-doce',name:'Produto X',brand:null,productId:'catalog-group-1'}),
    row({store:'auchan',name:'Produto Y',brand:null,productId:'catalog-group-1'}),
    row({store:'lidl',name:'Produto Z',brand:null,productId:'catalog-group-1',quantity:'750 ml'}),
  ]);
  assert.equal(c.products.length,6);
  assert.equal(c.products.find(p=>p.ean==='4006381333931'&&p.pack==='1 L').offers.length,2);
  assert.equal(c.products.filter(p=>p.offers.length===2).length,2);
  assert.equal(c.products.find(p=>p.name==='Embalagem alternativa').ean,null);
});

test('different verified EANs and variants never merge, even if names match', async t=>{
  const {save}=await fixture(t);
  const c=await save([row({ean:'4006381333931'}),row({store:'auchan',ean:'5012345678900'}),row({store:'lidl'})]);
  assert.equal(c.products.length,3);
  assert.deepEqual(c.products.map(p=>p.offers.length),[1,1,1]);
});

test('same-day updates are idempotent and prior values follow actual observed days',async t=>{
  const {read,save,file}=await fixture(t);
  const r=row({price:.97,capturedAt:'2026-07-12T22:56:00Z'});
  const first=await save([r],r.capturedAt);
  const id=first.products[0].id;
  await save([row({price:1.10,capturedAt:'2026-07-12T23:05:00Z'})],lastDay);
  await save([row({capturedAt:lastDay,price:'1,01'})],lastDay);
  const c=await save([row({price:1.02}),row({price:1.02})]);
  assert.equal(c.acceptedCount,1);
  assert.equal(c.acceptedByStore.continente,1);
  assert.equal(c.products[0].id,id);
  const earlier=await save([row({capturedAt:'2026-07-14T03:00:00Z',price:.54})]);
  assert.equal(earlier.acceptedCount,0);
  const digest=await readFile(file,'utf8');
  await save([row({price:1.02})]);
  assert.equal(await readFile(file,'utf8'),digest);
  const item=(await read()).products[0].offers[0];
  assert.deepEqual(item.history,[{date:'2026-07-12',price:.97},{date:'2026-07-13',price:1.01},{date:'2026-07-14',price:1.02}]);
  assert.equal(item.previousPrice,1.01);
  assert.equal(item.change,.01);
  await save([row({capturedAt:'2026-07-11T03:00:00Z',price:.99})]);
  const backfilled=(await read()).products[0].offers[0];
  assert.equal(backfilled.history.length,4);
  assert.equal(backfilled.price,1.02);
  assert.equal(backfilled.previousPrice,1.01);
});

test('no incident, invalid row or expired-on-capture discount can replace a valid price',async t=>{
  const {save,read,dir,file}=await fixture(t);
  assert.deepEqual(await read(),{products:[],stores:[],updatedAt:null});
  const empty=await save([]);
  assert.equal(empty.acceptedCount,0);
  assert.deepEqual(await readdir(dir),[]);
  await save([row({price:.89,regularPrice:1.09,image:'javascript:bad()'})]);
  const data=await readFile(file,'utf8');
  const malformed=[{price:0},{price:-1},{price:Infinity},{price:'1.00-2.00'},{price:'2.4234'},{conditional:true},{requiresCard:true},
    {memberOnly:true},{verified:false},{inStock:false},{requiresCoupon:true},{available:false},{url:'http://example.test/x'},
    {url:'https://secret:token@shop.example/url'},{url:'javascript:bad()'},{validUntil:'2026-07-13'},{validFrom:'2026-07-15'},
    {validUntil:'2026-07-32'},{capturedAt:'2026-07-15T10:00:00Z'},{capturedAt:'2026-01-01'},{capturedAt:'2026-02-31T12:06:00Z'},
    {store:''},{name:''},{quantity:null},{price:'-0,80'}];
  const failed=await save(batch(malformed.map(row)));
  assert.equal(failed.acceptedCount,0);
  assert.equal(failed.rejectedCount,malformed.length);
  assert.equal(await readFile(file,'utf8'),data);
  await save(batch([]));
  assert.equal(await readFile(file,'utf8'),data);
  const product=failed.products[0];
  assert.equal(product.image,null);
  assert.equal(product.offers[0].regularPrice,1.09);
  assert.equal(product.offers[0].previousPrice,null);
});

test('failed or partial coverage never erases history; complete disappearance is marked',async t=>{
  const {save}=await fixture(t);
  const original=[row({capturedAt:lastDay}),row({name:'Queijo flamengo',quantity:'200g',capturedAt:lastDay})];
  await save(original,lastDay);
  for(const status of ['partial','failed']) {
    const partial=await save(batch([row({})],{stores:[{store:'continente',status}]}));
    assert.equal(partial.products.find(p=>p.name==='Queijo flamengo').offers[0].stale,false);
  }
  const done=await save(batch([row({})]));
  const missing=done.products.find(p=>p.name==='Queijo flamengo');
  assert.equal(missing.minPrice,null);
  assert.equal(missing.maxPrice,null);
  assert.equal(missing.offers[0].staleReason,'missing');
  assert.equal(missing.offers[0].history.length,1);
  assert.equal(done.stores[0].count,1);
  const restored=await save([row({name:'Queijo flamengo',quantity:'200g',price:1.99})]);
  assert.equal(restored.stores[0].count,2);
});

test('store staleness and offer expiry are computed on read, not only on refresh',async t=>{
  const {read,save}=await fixture(t);
  await save([
    row({price:.91,validUntil:'2026-07-14'}),row({price:1.12,store:'auchan'}),
    row({price:.88,store:'lidl',validUntil:'2026-07-14T20:00:00+01:00'}),
  ]);
  const evening=await read('2026-07-14T22:59:00Z');
  assert.equal(evening.products[0].minPrice,.91);
  assert.equal(evening.products[0].offers.find(o=>o.store==='lidl').expired,true);
  const midnight=await read('2026-07-14T23:01:00Z');
  assert.equal(midnight.products[0].minPrice,1.12);
  assert.equal(midnight.products[0].offers[0].store,'auchan');
  assert.equal(midnight.stores.filter(s=>s.stale).length,2);
  const late=await read('2026-07-16T05:00:00Z');
  assert.ok(late.stores.every(s=>s.stale));
  assert.equal(late.products[0].minPrice,null);
  assert.equal(late.products[0].offers.find(o=>o.store==='auchan').staleReason,'old');
});

test('overlapping writers preserve distinct products and leave no partial files',async t=>{
  const {save,read,dir}=await fixture(t);
  await Promise.all(Array.from({length:10},(_,i)=>save([row({name:'Artigo '+i,price:.81+i})])));
  const data=await read();
  assert.equal(data.products.length,10);
  assert.equal(data.stores[0].count,10);
  assert.deepEqual(await readdir(dir),['catalog.json']);
});

test('corrupt persisted data is never replaced with an empty or fresh catalog',async t=>{
  const {save,read,file}=await fixture(t);
  for(const contents of ['{"products":', '{"version":42,"stores":{},"products":{}}', '{"version":1,"stores":{},"products":{"x":"bad"}}']){
    await writeFile(file,contents);
    await assert.rejects(read());
    await assert.rejects(save([row({})]));
    assert.equal(await readFile(file,'utf8'),contents);
  }
});

test('retailer unit price for drained weight and traceability survive link changes',async t=>{
  const {save,read}=await fixture(t);
  await save([row({quantity:'400 g',store:'auchan',price:1.04,capturedAt:lastDay,unit:'€/kg',pricePerUnit:'4,33'})],lastDay);
  const first=(await read(lastDay)).products[0].offers[0];
  assert.equal(first.unitPrice,4.33);
  assert.equal(first.unitBasis,'source');
  assert.equal(first.previousUrl,null);
  await save([row({quantity:'400 g',store:'auchan',url:'https://shop.example/renamed',price:.99,unit:'kg',pricePerUnit:'4,12'})]);
  const final=(await read()).products[0].offers[0];
  assert.equal(final.unit,'kg');
  assert.equal(final.unitPrice,4.12);
  assert.equal(final.previousPrice,1.04);
  assert.equal(final.previousObservedAt,new Date(lastDay).toISOString());
  assert.equal(final.previousUrl,'https://shop.example/123');
  assert.equal(final.url,'https://shop.example/renamed');
});

test('missing-offer recovery cannot be forged by replaying an older row',async t=>{
  const {save}=await fixture(t);
  await save([row({capturedAt:lastDay})],lastDay);
  await save(batch([row({name:'Outro artigo'})]));
  const c=await save([row({capturedAt:'2026-07-14T03:00:00Z'})]);
  assert.equal(c.acceptedCount,0);
  assert.equal(c.products.find(p=>p.name==='Leite UHT Meio Gordo').offers[0].staleReason,'missing');
});

test('interrupted invalid historical contents do not become false prior prices',async t=>{
  const {save,read,file}=await fixture(t);
  await save([row({capturedAt:lastDay}),row({})]);
  const state=JSON.parse(await readFile(file,'utf8'));
  const o=Object.values(state.products)[0].offers.continente;
  o.history[0][1]=-1;
  await writeFile(file,JSON.stringify(state));
  await assert.rejects(read());
  await assert.rejects(save([row({price:1.20})]));
  assert.equal(await readFile(file,'utf8'),JSON.stringify(state));
});

test('crashed writer lock is recovered without deleting unrelated files',async t=>{
  const {save,file,dir}=await fixture(t);
  const proc=spawnSync(process.execPath,['-e','console.log(process.pid)'],{encoding:'utf8',windowsHide:true});
  assert.equal(proc.status,0);
  const deadPid=Number(proc.stdout);
  assert.ok(deadPid>0);
  const folder=file+'.lock';
  await mkdir(folder);
  await writeFile(join(folder,deadPid+'-'+randomUUID()+'.pid'),'');
  const x=await save([row({})]);
  assert.equal(x.acceptedCount,1);
  assert.deepEqual(await readdir(dir),['catalog.json']);
});

test('refundable deposits stay separate from the comparable base price',async t=>{
  const {save,read}=await fixture(t);
  await save([row({depositRequired:true,deposit:0.60,price:1.04}),
    row({store:'pingo-doce',depositRequired:true,price:1.09}),
    row({store:'lidl',price:1.20})]);
  const p=(await read()).products[0];
  assert.equal(p.minPrice,1.04);
  assert.deepEqual(p.offers.map(o=>[o.store,o.price,o.depositRequired,o.deposit]),[
    ['continente',1.04,true,0.6], ['pingo-doce',1.09,true,null],['lidl',1.2,false,null]
  ]);
  assert.equal(p.offers[0].history[0].price,1.04);
  const c=await save([row({depositRequired:true,deposit:-.1})]);
  assert.equal(c.products[0].offers[0].deposit,null);
  assert.equal(c.products[0].offers[0].depositRequired,true);
});

test('retailer title variants are searchable but private matching metadata is not exposed', async t=>{
  const {save,read}=await fixture(t);
  const a=row({productId:'catalog-secret',name:'Refrigerante com gás',brand:'Marca Fictícia'});
  const b={...a,name:'Cola Original',store:'auchan',brand:'Marca Fictícia',url:'https://shop.example/2'};
  await save([a,b]);
  const c=await read();
  assert.equal(c.products.length,1);
  assert.deepEqual(c.products[0].searchTerms,['Cola Original']);
  assert.ok(!JSON.stringify(c.products).includes('catalog-secret'));
  const d=await save([{...b,name:'Cola com gás'}]);
  assert.deepEqual(d.products[0].searchTerms,['Cola com gás']);
  assert.equal(d.products[0].offers[0].history.length,1);
});

test('conflicting same-store SKUs cannot overwrite or silently join another shop', async t=>{
  const {save,read}=await fixture(t);
  const a=row({sku:'A',url:'https://shop.example/a',price:5.34});
  const b=row({sku:'B',url:'https://shop.example/b',price:8.34});
  const c=row({store:'auchan',sku:'A',url:'https://shop.example/c',price:5.60});
  const d=row({store:'pingo-doce',sku:'D',url:'https://shop.example/d',price:5.61});
  const x=await save([a,b,c,d]);
  assert.equal(x.acceptedCount,4);
  assert.deepEqual(x.products.map(p=>p.offers.length).sort(),[1,1,2]);
  assert.deepEqual(x.products.find(p=>p.offers.length===2).offers.map(o=>o.store),['auchan','pingo-doce']);
  const old=Object.fromEntries(x.products.flatMap(p=>p.offers.map(o=>[o.url,p.id])));
  await save([b,a,d,c]);
  const tomorrow='2026-07-15T08:00:00Z';
  await save([{...a,capturedAt:tomorrow,price:5.49}],tomorrow);
  const y=await read(tomorrow);
  assert.deepEqual(y.products.map(p=>p.offers.length).sort(),[1,1,2]);
  for(const p of y.products)for(const o of p.offers)assert.equal(old[o.url],p.id);
  const pair=y.products.flatMap(p=>p.offers).filter(o=>o.store==='continente').sort((a,b)=>a.price-b.price);
  assert.deepEqual(pair.map(o=>[o.price,o.previousPrice]),[[5.49,5.34],[8.34,null]]);
});

test('if a conflicting SKU emerges later, separate history is preserved without a false match', async t=>{
  const {save}=await fixture(t);
  const a=row({sku:'A',url:'https://shop.example/a'});
  const c=row({store:'auchan',sku:'C',url:'https://shop.example/c'});
  const before=await save([a,c].map(o=>({...o,capturedAt:lastDay})),lastDay);
  assert.equal(before.products.length,1);
  const b={...a,sku:'B',url:'https://shop.example/b',price:8.34};
  const after=await save([b,c,{...a,price:1.02}]);
  assert.equal(after.acceptedCount,3);
  assert.equal(after.products.length,3);
  const values=Object.fromEntries(after.products.flatMap(p=>p.offers.map(o=>[o.url,o.previousPrice])));
  assert.deepEqual(values,{[a.url]:1.04,[b.url]:null,[c.url]:1.04});
});

test('only an explicit match can disambiguate look-alike merchant SKUs', async t=>{
  const {save}=await fixture(t);
  const a=row({sku:'A',url:'https://shop.example/a',productId:'approved-glass'});
  const b=row({sku:'B',url:'https://shop.example/b',depositRequired:true});
  const c=row({store:'auchan',sku:'C',url:'https://shop.example/c',productId:'approved-glass'});
  const x=await save([b,c,a]);
  assert.equal(x.acceptedCount,3);
  assert.equal(x.products.length,2);
  assert.deepEqual(x.products.find(p=>p.offers.length===2).offers.map(o=>o.url).sort(),[a.url,c.url]);
});

test('invalid saved dates or pricing conditions do not surface as trustworthy history',async t=>{
  const {save,read,file}=await fixture(t);
  await save([row({capturedAt:lastDay}),row({})]);
  const original=await readFile(file,'utf8');
  for(const damage of [
    o=>{o.history[0][0]='2026-07-12';}, // does not match the captured Lisbon day
    o=>{o.history[0][2]='2026-02-31T12:00:00Z';},
    o=>{o.validUntil='2026-13-77';},
    o=>{o.validFrom='2026-07-15';},
    o=>{o.regularPrice=-10;},
    o=>{o.unitPrice='€0,99';},
    o=>{o.image='javascript:alert(0)';},
  ]) {
    const state=JSON.parse(original);
    damage(Object.values(state.products)[0].offers.continente);
    const broken=JSON.stringify(state);
    await writeFile(file,broken);
    await assert.rejects(read());
    await assert.rejects(save([row({price:1.04})]));
    assert.equal(await readFile(file,'utf8'),broken);
  }
  await writeFile(file,original);
  assert.equal((await read()).products[0].offers[0].previousPrice,1.04);
});

test('reject conditional metadata even in an object; empty terms are acceptable',async t=>{
  const {save}=await fixture(t);
  const x=await save([row({terms:{membership:'club'}}),row({conditions:{minimumQuantity:3}}),
    row({requiresLoyaltyCard:true}),row({priceType:'cartão'}),row({priceType:'multi-buy'}),
    row({terms:[],conditions:{},price:1.07})]);
  assert.equal(x.rejectedCount,5);
  assert.equal(x.acceptedCount,1);
  assert.equal(x.products[0].minPrice,1.07);
});
