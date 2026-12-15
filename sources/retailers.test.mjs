import {withRegions} from './lidl-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePage} from './parsers.mjs';
import {mapped} from './identities.mjs';
import verified from './verified.json' with {type:'json'};

const capturedAt='2026-12-15T13:00:00Z';
const listing={url:'https://www.continente.pt/supermercado/teste/',capturedAt,category:'Teste'};
const asHTML=value=>JSON.stringify(value).replaceAll('"','&quot;');
test('Continente: confirmar o preço principal e separar depósito, PVPR e Bio',()=>{
  const item=asHTML({id:'12345',name:'Produto',brand:'Marca',price:2.99});
  const html='<div data-product-tile-impression=\''+item+'\'><img data-src="/badges/general/col/biologico.png">'+
    '<a href="https://www.continente.pt/produto/produto-12345.html"><p class="pwc-tile--quantity">emb. 6 x 330 ml</p></a>'+
    '<span class="pvpr-info">PVPR</span> 4,99&euro;<span class="pwc-tile--price-primary">2<span class="decimalPrice">,99&euro;</span></span>'+
    '<div class="pwc-tile--price-secondary ">1,51&euro;/lt</div><div class="pwc-tile--price-sdr">+ 0,60&euro; dep&oacute;sito</div>'+
    '<button class="js-add-to-cart-tile"></button></div>';
  const read=s=>parsePage('continente',listing,s).offers;
  const [offer]=read(html);
  assert.equal(offer.price,2.99);
  assert.equal(offer.regularPrice,undefined);
  assert.equal(offer.pricePerUnit,1.51);
  assert.equal(offer.depositRequired,true);
  assert.equal(offer.deposit,.6);
  assert.match(offer.name,/Bio/);
  assert.equal(read(html.replace('js-add-to-cart-tile','esgotado')).length,0);
  assert.equal(read(html.replace(',99&euro;</span>',',89&euro;</span>')).length,0);
});
test('Auchan: preço de venda, não o valor não descontado da ficha',()=>{
  const item=asHTML({item_id:'12345',item_name:'LEITE UHT MARCA MAGRO 6X1L',item_brand:'MARCA',price:'6.00',discount:'.60'});
  const product=asHTML({absoluteProductUrl:'https://www.auchan.pt/pt/alimentacao/leite/12345.html'});
  const html='<div class="product-tile auc-product-tile auc-js-product-tile" data-gtm-new="'+item+'" data-urls="'+product+'">'+
    '<span class="auc-measures--price-per-unit">0.90 &euro;/Lt</span><span class="strike-through value" content="6.00">6,00 &euro;</span>'+
    '<span class="sales"><span class="value" content="5.40">5,40 &euro;</span></span><button class="auc-js-add-to-cart"></button></div>';
  const read=s=>parsePage('auchan',{...listing,url:'https://www.auchan.pt/pt/alimentacao/'},s).offers;
  const [offer]=read(html);
  assert.equal(offer.price,5.4);
  assert.equal(offer.regularPrice,6);
  assert.equal(offer.quantity,'6 x 1 L');
  assert.equal(offer.pricePerUnit,.9);
  assert.equal(read(html.replace('auc-js-add-to-cart','sem-stock')).length,0);
  assert.equal(read(html.replace('6X1L','1+0.5L OFERTA')).length,0);
});

test('Lidl: exigir oferta pública, embalagem e campanha ativa no momento observado',()=>{
  const url='https://www.lidl.pt/p/produto-teste/p11000000';
  const product={'@type':'Product',name:'Produto Teste',sku:'11000000',url,
    offers:[{'@type':'Offer',price:3.49,priceCurrency:'EUR',availability:'InStoreOnly',url}]};
  const table=[{erpNumber:1,price:2,stockAvailability:6},'11000000',
    {price:3,packaging:4},3.49,{text:5},'Emb. 750 ml',{badgeInfoV2:7},[8],{validFrom:9,validUntil:10},
    Date.parse('2026-12-14T00:00:00Z')/1000,Date.parse('2026-12-20T23:59:59Z')/1000];
  const read=(when=capturedAt)=>parsePage('lidl',{url,capturedAt:when,category:'Mercearia'},
    '<script type="application/ld+json">'+JSON.stringify(product)+'</script>'+
    '<script type="application/json" data-nuxt-data="pdp-view">'+JSON.stringify(withRegions(table))+'</script>').offers;
  assert.equal(read()[0].price,3.49);
  assert.equal(read()[0].quantity,'750 ml');
  assert.equal(read()[0].validUntil,'2026-12-20T23:59:59.000Z');
  assert.equal(read('2026-12-21T00:00:00Z').length,0);
  assert.equal(read('2026-12-13T23:59:59Z').length,0);
  table[3]=3.99;
  assert.equal(read().length,0);
  table[3]=3.49;
  delete product.offers[0].price;
  assert.equal(read().length,0);
});
test('equivalências verificadas exigem comerciante, código, nome, marca e formato',()=>{
  const row={store:'continente',sku:'4421406',name:'Leite UHT Meio Gordo Mimosa',brand:'Mimosa',quantity:'6 x 1 L'};
  assert.equal(mapped(row).productId,'mimosa-meio-gordo-6x1l');
  for(const delta of [{store:'auchan'},{sku:'1234'},{quantity:'18 x 1 L'},{name:'Leite Magro Mimosa'},{brand:'Outra'}])
    assert.equal(mapped({...row,...delta}).productId,undefined);
  assert.equal(new Set(verified.map(x=>x[0])).size,verified.length);
  assert.ok(verified.every(([,pack,shops])=>pack&&Object.keys(shops).length>=2));
});
