import test from 'node:test';
import assert from 'node:assert/strict';
import {quantity,parsePage} from './parsers.mjs';
import {lidlPages,listingPages} from './pages.mjs';
import {policy,reader} from './http.mjs';
import {collectPrices,finalizeStore} from './index.mjs';
const capturedAt='2026-12-15T13:00:00Z';
const page={capturedAt,url:'https://www.pingodoce.pt/home/produtos/ovos',category:'Ovos'};
const pd=(msg='27/12',min=1)=>'<div class="product-tile-pd" data-gtm-info=\''+JSON.stringify({items:[{
  item_id:'12345',item_name:'Leite',item_brand:'Teste'}]})+'\'><a class="product-tile-image-link" href="/home/produtos/leite/leite-12345.html"><div class="product-unit">6 x0.2 L | 1,98 €/L</div>'+
  '<span class="sales "><span class="value" content="2.38"></span></span><span class="promo-message">Promo&ccedil;&atilde;o at&eacute; '+msg+
  '</span><div data-min-qty="'+min+'"><button class="btn-add-to-cart show"></button></div>';
test('normaliza embalagens sem misturar packs ou arredondar pesos',()=>{
  assert.equal(quantity('emb. 6 x 1 lt'),'6 x 1 L');
  assert.equal(quantity('4 x0.2 L'),'4 x 200 ml');
  assert.equal(quantity('Emb. 40 unid.'),'40 un');
  assert.equal(quantity('0.075 KG'),'75 g');
  assert.equal(quantity('3 x 25 cl'),'3 x 250 ml');
  assert.equal(quantity('100 g (peso escorrido: 77 gr)'),'100 g (escorrido: 77 g)');
  for (const q of ['1 kg + 10% grátis','6 x 3 x 100 g','1,2 un','12 oz','0 L']) assert.equal(quantity(q),null);
});
test('recusa mínimos, campanhas caducadas, links alterados e preços ausentes',()=>{
  const read=s=>parsePage('pingo-doce',page,s).offers;
  const [offer]=read(pd());
  assert.equal(offer.price,2.38);
  assert.equal(offer.quantity,'6 x 200 ml');
  assert.equal(offer.validUntil,'2026-12-27');
  assert.equal(read(pd('04/01'))[0].validUntil,'2027-01-04');
  for(const s of [pd('13/12'),pd('31/11'),pd('27/12',4),pd().replace('content="2.38"','content=""'),pd().replace('/home/','https://invalid.test/home/')]) assert.deepEqual(read(s),[]);
});
test('não visita links de terceiros nem rascunhos fora do índice do Lidl',()=>{
  const xml=['https://www.lidl.pt/p/gallo-azeite/p11000000','https://exemplo.pt/p/gallo-azeite/p12345678','https://www.lidl.pt/q/search?q=arroz','https://www.lidl.pt/p/gallo-azeite/p11000001?promo=1'].map(x=>'<loc>'+x+'</loc>').join('');
  assert.equal(lidlPages(xml).length,1);
  assert.ok(listingPages('continente').every(({url})=>!url.includes('?')));
});
test('robots: restrições e intervalo, parar antes de navegar em caso de recusa',async()=>{
  const rules='User-agent: *\nDisallow: /restrita/\nDisallow: /*?start=*\nCrawl-delay: 2\n';
  const p=policy(rules);
  assert.equal(p.allowed('/restrita/arroz'),false);assert.equal(p.allowed('/leite/?start=1'),false);
  assert.equal(p.allowed('/leite/'),true);assert.equal(p.delay,2000);
  let hits=0;
  const get=await reader('https://www.lidl.pt',undefined,async()=>{hits++;return new Response(rules);});
  await assert.rejects(get('https://example.net/'));
  await assert.rejects(get('https://www.lidl.pt/restrita/arroz'));
  assert.equal(hits,1);
});
test('separa indisponibilidade de falhas de extração, rejeita preços incoerentes',()=>{
  const row={...parsePage('pingo-doce',page,pd()).offers[0]};
  const bad={...row,sku:'12346',quantity:'4 x 15 L',pricePerUnit:0.4,price:2.39};
  const {offers,report}=finalizeStore('pingo-doce',[row,row,bad],{pages:1,seen:3,failures:[]});
  assert.equal(offers.length,1);assert.equal(report.status,'ok');assert.equal(report.count,1);
  assert.equal(finalizeStore('pingo-doce',[row],{pages:1,seen:1,failures:['HTTP 500']}).report.status,'partial');
  assert.equal(finalizeStore('pingo-doce',[],{pages:0,seen:0,failures:['HTTP 500']}).report.status,'error');
});
test('uma lista vazia de lojas não contacta servidores e o cancelamento é respeitado',async()=>{
  assert.deepEqual((await collectPrices({storeIds:[]})).offers,[]);
  await assert.rejects(collectPrices({signal:AbortSignal.abort()}),{name:'AbortError'});
});
