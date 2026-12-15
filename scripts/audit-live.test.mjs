import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {auditLiveBatch} from './audit-live.mjs';
const date=new Date('2026-12-15T14:00:00Z');
const ct={store:'continente',name:'Bombons Ferrero Rocher',quantity:'200 g',sku:'2627789',price:6.99,url:'https://www.continente.pt/produto/bombons-ferrero-rocher-2627789.html',capturedAt:'2026-12-15T13:00:00Z'};
const batch=(...offers)=>({offers,stores:[{store:'continente',count:offers.length}]});
test('lote auditável com URL de produto e instante de recolha',()=>{
 const r=auditLiveBatch(batch(ct),{now:date});assert.equal(r.ok,true);assert.equal(r.total,1);
});
test('o URL e a insígnia da oferta têm de corresponder, não basta existir um preço',()=>{
 const r=auditLiveBatch(batch({...ct,url:'https://www.auchan.pt/pt/alimentacao/bombons/75895.html'}),{now:date});
 assert.equal(r.ok,false);assert.match(r.errors[0].reason,/Ligação oficial/);
});
test('exclui registos sem embalagens, antigos, condicionados, duplicados ou mal contabilizados',()=>{
 const d=batch(ct,ct,{...ct,sku:'4',price:2.545,quantity:'',requiresCoupon:true,capturedAt:'2026-12-10T00:00:00Z'});
 d.stores[0].count=8;
 const r=auditLiveBatch(d,{now:date,requireAll:true});
 assert.equal(r.ok,false);assert.equal(r.errors.filter(e=>e.reason!=='Relatório da loja em falta').length,6);assert.ok(r.errors.some(e=>e.store==='lidl'&&e.reason==='Relatório da loja em falta'));
});

test('loja adicional: preço, domínio, caminho e SKU oficial coincidem',()=>{
 const o={...ct,store:'froiz',sku:'85214',url:'https://loja.froiz.com/product/85214-bombons-200-g'};
 const proof=row=>auditLiveBatch({offers:[row],stores:[{store:row.store,count:1}]},{now:date});
 assert.ok(proof(o).ok);
 for(const row of [{...o,sku:'85215'},{...o,url:o.url+'?price=1'},{...o,url:o.url.replace('loja.froiz.com','froiz.example')},{...o,requiresLoyaltyCard:true}])assert.equal(proof(row).ok,false);
});
