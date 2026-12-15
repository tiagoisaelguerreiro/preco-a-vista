import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {recordObservations} from '../lib/catalog.mjs';

const day='2026-12-15T12:00:00Z', later='2026-12-15T13:00:00Z', latest='2026-12-15T15:00:00Z';
const entries=['Alfa','Beta','Gama'].map((name,i)=>({store:'continente',name,brand:'Marca Teste',pack:'200 g',sku:'test'+i,price:2+i,url:'https://www.continente.pt/produto/ensaio-'+i+'.html',capturedAt:day}));
test('contradição registada retira só a oferta exata numa recolha parcial e preserva o histórico',async()=>{
 const root=await mkdtemp(join(tmpdir(),'preco-contradicao-'));const file=join(root,'catalog.json');
 try{
  await recordObservations(entries,{file,now:new Date(day)});
  const [a,b,c]=entries;
  const r=await recordObservations({offers:[{...c,capturedAt:later}],stores:[{store:c.store,status:'partial'}],excluded:[{store:a.store,sku:a.sku,url:a.url,capturedAt:later}]},{file,now:new Date(later)});
  const get=(name,cat=r)=>cat.products.find(p=>p.name===name).offers[0];
  assert.equal(get(a.name).staleReason,'missing');
  assert.equal(get(a.name).history.length,1);
  assert.equal(get(b.name).stale,false);
  const fixed=await recordObservations({offers:[{...a,capturedAt:latest}],excluded:[{...a,capturedAt:later}]},{file,now:new Date(latest)});
  assert.equal(get(a.name,fixed).stale,false);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('EAN confirmado enriquece o SKU anterior antes de uma nova loja e mantém o identificador do carrinho',async()=>{
 const root=await mkdtemp(join(tmpdir(),'preco-gtin-'));const file=join(root,'catalog.json');
 try{
  const eixo={name:'Bombons Clássicos',brand:'Marca Teste',pack:'200 g',price:6.99,sku:'123',capturedAt:day};
  const ct={...eixo,store:'continente',url:'https://www.continente.pt/produto/ensaio-123.html'};
  const before=await recordObservations([ct],{file,now:new Date(day)});
  const ean='8000500003787';
  const after=await recordObservations([
   {...eixo,store:'auchan',sku:'456',url:'https://www.auchan.pt/pt/alimentacao/ensaio/456.html',ean,capturedAt:later},
   {...ct,ean,capturedAt:latest}
  ],{file,now:new Date(latest)});
  assert.equal(after.products.length,1);
  assert.equal(after.products[0].id,before.products[0].id);
  assert.equal(after.products[0].ean,ean);
  assert.deepEqual(after.products[0].offers.map(o=>o.store),['auchan','continente']);
 }finally{await rm(root,{recursive:true,force:true});}
});
