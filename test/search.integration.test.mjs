// A real read/write round-trip with entirely synthetic, isolated price records.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { recordObservations, readCatalog } from '../lib/catalog.mjs';
import { searchCatalog } from '../lib/search.mjs';

test('daily import → search: synonyms respect pack, fresh comparisons and dated changes',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'search-case-'));
  const file=join(dir,'catalog.json');
  t.after(async()=>{
    await unlink(file).catch(err=>{if(err.code!=='ENOENT')throw err;});
    await rmdir(dir);
  });
  const first='2026-03-20T08:18:00Z', today='2026-03-21T08:18:00Z';
  const drink=(store,price,details={})=>({
    store,price,brand:'Vila Teste',name:'Refrigerante de laranja',pack:'emb. 6 x 33 cl',
    productId:'vila-teste-laranja',category:'Bebidas',url:'https://'+store+'.example/sumo',...details,
  });
  await recordObservations([
    drink('loja-norte',5.49,{capturedAt:first}),
    drink('loja-sul',4.59,{capturedAt:first,validUntil:'2026-03-20'}),
  ],{file,now:first});
  const result=await recordObservations([
    drink('loja-norte',5.19,{capturedAt:today,depositRequired:true,deposit:.6}),
    drink('loja-oeste',5.39,{capturedAt:today,name:'Vila Teste Laranja Original',pack:'6 x 330 ml'}),
    drink('loja-leste',2.99,{capturedAt:today,pack:'1,98 L'}),
    drink('loja-ilhas',2.79,{capturedAt:today,productId:'vila-teste-laranja-zero',name:'Refrigerante Laranja Zero'}),
    drink('loja-clube',2.65,{capturedAt:today,requiresCard:true}),
  ],{file,now:today});
  assert.equal(result.rejectedCount,1);
  const catalog=await readCatalog({file,now:today});
  assert.equal(catalog.products.length,3);
  const query=new URLSearchParams({q:'laranja original 6×330ml',comparable:1,promo:1});
  const search=searchCatalog(catalog,query);
  assert.equal(search.total,1);
  const [hit]=search.items;
  assert.equal(hit.bestStore,'loja-norte');
  assert.equal(hit.storeCount,2);
  assert.equal(hit.bestPrice,5.19);
  assert.equal(hit.maxPrice,5.39);
  assert.equal(hit.savings,.2);
  assert.equal(hit.unit,'L');
  assert.equal(hit.unitPrice,2.6212);
  assert.equal(hit.offers[0].deposit,.6);
  assert.equal(hit.offers[0].previousPrice,5.49);
  assert.equal(hit.offers[0].change,-.3);
  assert.deepEqual(hit.offers[0].history,[{date:'2026-03-20',price:5.49},{date:'2026-03-21',price:5.19}]);
  assert.equal(hit.offers.at(-1).staleReason,'expired');
  assert.equal(searchCatalog(catalog,{q:'laranja 1.98 L',comparable:1}).total,0);
  assert.equal(searchCatalog(catalog,{q:'laranja zero',promo:1}).total,0);
  assert.equal(searchCatalog(catalog,{store:'loja-oeste,loja-sul',comparable:1}).total,0);
  const older=await readCatalog({file,now:'2026-03-23T09:00:00Z'});
  assert.equal(searchCatalog(older,{comparable:1}).total,0);
  assert.equal(searchCatalog(older,{promo:1}).total,0);
  assert.equal(searchCatalog(older,{q:'laranja original'}).items[0].bestPrice,null);
});
