import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePage} from './parsers.mjs';
import {mapped} from './identities.mjs';
import {finalizeStore} from './index.mjs';

const capturedAt='2026-12-15T14:23:58.197Z';
const asAttr=value=>JSON.stringify(value).replaceAll('"','&quot;');
const listing={capturedAt,category:'Mercearia',
  url:'https://www.auchan.pt/pt/alimentacao/mercearia/chocolates-e-achocolatados/bombons-e-snacks/'};
const ctListing={...listing,url:'https://www.continente.pt/supermercado/mercearia/chocolate-gomas-e-rebucados/bombons/'};

function box({sku='75895',type='16',g=200,price='6.99',per='34.95',brand='FERRERO ROCHER',coupon=''}={}) {
  const item={item_id:sku,item_brand:brand,item_name:'BOMBONS FERRERO ROCHER TIPO '+type+' '+g+'G',
    coupon,quantity:'1',price,discount:'0.00'};
  const path='bombons-ferrero-rocher-tipo-'+type+'-'+g+'g/'+sku+'.html';
  return '<div class="product-tile auc-product-tile auc-js-product-tile" data-pid="'+sku+'" data-gtm-new="'+asAttr(item)+
    '" data-urls="'+asAttr({absoluteProductUrl:listing.url+path})+'">'+
    '<span class="auc-measures--price-per-unit">'+per+' &euro;/Kg</span>'+
    '<span class="sales"><span class="value" content="'+price+'">'+price.replace('.',',')+' &euro;</span></span>'+
    '<button class="auc-js-add-to-cart"></button></div>';
}
const cards=html=>parsePage('auchan',listing,html).offers;
test('Auchan: TIPO 16, 24 ou 30 não multiplica o peso da caixa de bombons',()=>{
  const offers=cards(box()+box({sku:'75886',type:'24',g:300,price:'10.69',per:'35.63',brand:'FERRERO'})+
    box({sku:'75897',type:'30',g:375,price:'10.99',per:'29.31',brand:'FERRERO'}));
  assert.deepEqual(offers.map(o=>[o.sku,o.quantity,o.price,o.pricePerUnit]),
    [['75895','200 g',6.99,34.95],['75886','300 g',10.69,35.63],['75897','375 g',10.99,29.31]]);
  assert.deepEqual(offers.map(o=>o.ean),['8000500003787','8000500045565','8000500032237']);
  for(const h of [box({sku:'75894'}),box({brand:'FERRERO'}),box().replace('/bombons-ferrero-','/outros-ferrero-')])
    assert.equal(cards(h)[0].ean,undefined);
  for(const h of [box({coupon:'cartão'}),box({per:'26.63'}),box({type:'24'}),box({brand:'FERRERO COLLECTION'}),
    box().replace('TIPO 16','16'),box().replace('6,99 &euro;','5,19 &euro;'),box().replace('<button','<button disabled'),
    box().replace('6.99&quot;', '6.29&quot;'),box().replace('content="6.99"','content="5.99"'),
    box().replace('TIPO 16','TIPO 16 + 3')])assert.deepEqual(cards(h),[]);
});

test('Continente: GTIN confirmado requer SKU, URL, marca, designação e peso exatos',()=>{
  const name='Bombons de Chocolate com Recheio de Creme e Avelã Ferrero Rocher';
  const sku='2627789';
  const item=asAttr({name,id:sku,brand:'Ferrero Rocher',price:6.99});
  const url='https://www.continente.pt/produto/bombons-de-chocolate-com-recheio-de-creme-e-avela-ferrero-rocher-2627789.html';
  const html='<div data-product-tile-impression=\''+item+'\'><a href="'+url+'">'+
    '<p class="pwc-tile--quantity">emb. 200 gr</p></a><span class="pwc-tile--price-primary">6,99&euro;</span>'+
    '<div class="pwc-tile--price-secondary">34,95&euro;/kg</div><button class="js-add-to-cart-tile"></button></div>';
  const get=h=>parsePage('continente',ctListing,h).offers[0];
  assert.equal(get(html).ean,'8000500003787');
  for(const h of [html.replaceAll(sku,'2627790'),html.replace(name,name+' Collection'),
    html.replace('200 gr','100 gr').replace('34,95','69,90'),html.replace('produto/bombons','produto/collection')])
    assert.equal(get(h).ean,undefined);
});

test('Continente: excluir preço por kg incompatível, não corrigir a gramagem nem o preço',()=>{
  const item=asAttr({name:'Bombons de Chocolate Collection Ferrero Rocher',id:'4965201',brand:'Ferrero Rocher',price:7.09});
  const html='<div data-product-tile-impression=\''+item+'\'>'+
    '<a href="https://www.continente.pt/produto/bombons-de-chocolate-collection-ferrero-rocher-4965201.html">'+
    '<p class="pwc-tile--quantity">emb. 175 gr</p></a><span class="pwc-tile--price-primary">7,09&euro;</span>'+
    '<div class="pwc-tile--price-secondary">41,22&euro;/kg</div><button class="js-add-to-cart-tile"></button></div>';
  const result=finalizeStore('continente',parsePage('continente',ctListing,html).offers);
  assert.deepEqual(result.offers,[]);
  assert.deepEqual(result.excluded.map(o=>o.sku),['4965201']);
});

async function pingo() {
  const {verifiedProductPages,parseVerifiedProduct}=await import('./verified-products.mjs');
  const pages=verifiedProductPages('pingo-doce');
  const page={...pages.find(p=>p.sku==='32350'),capturedAt};
  const name='Bombons de Chocolate Ferrero Rocher',brand='Ferrero Rocher';
  const ld={'@type':'Product','@id':page.url,sku:'32350',name,brand:{name:brand}};
  const gtm={currency:'EUR',value:7.99,items:[{item_id:'32350',item_name:name,item_brand:brand,
    item_category:'Bombons',price:7.99,quantity:1,coupon:'',item_variant:''}]};
  const html='<script type="application/ld+json">'+JSON.stringify(ld)+'</script>'+
    '<div class="container product-detail product-wrapper" data-pid="32350" data-gtm-info="'+asAttr(gtm)+'">'+
    '<h1 class="product-name">'+name+'</h1><h1 class="product-brand">'+brand+'</h1>'+
    '<h1 class="product-unit-measure">0.3 Kg | 26,63 €/Kg</h1>'+
    '<div class="prices-add-to-cart-actions" data-min-qty="1.0">'+
    '<div class="product-promotion-info"><img alt="Poupe 25%"/>'+
    '<span class="product-promo-end">Promo&ccedil;&atilde;o at&eacute; 27/12</span></div>'+
    '<span class="sales"><span class="value" content="7.99"></span>7,99 &euro;</span>'+
    '<span class="strike-through list"><span class="value" content="10.69">10,69 &euro;</span></span>'+
    '<div class="add-to-cart" data-pid="32350"><button class="tile-add-to-cart btn-add-to-cart show">Adicionar</button></div>'+
    '<div class="pdp-bottom-bar d-none"></div></div></div>';
  const read=(h=html,p=page)=>parseVerifiedProduct('pingo-doce',p,h).offers;
  return {read,html,page,pages};
}

test('Pingo Doce: a ficha exige preço visível, dados do próprio SKU, promoção ativa, embalagem e botão de compra',async()=>{
  const {read,html,page,pages}=await pingo();
  assert.equal(new Set(pages.map(p=>p.url)).size,pages.length);
  assert.ok(pages.every(p=>/^https:\/\/www\.pingodoce\.pt\/home\/produtos\/[^?#]+\.html$/.test(p.url)));
  const [o]=read();
  assert.deepEqual([o.store,o.sku,o.quantity,o.price,o.pricePerUnit,o.unit,o.validUntil,o.regularPrice,o.sourceUrl,o.capturedAt],
    ['pingo-doce','32350','300 g',7.99,26.63,'kg','2026-12-27',10.69,page.url,capturedAt]);
  for(const h of [html.replace('26,63','21,84'),html.replace('0.3 Kg','0.2 Kg'),html.replace('7,99 &euro;','9,99 &euro;'),
    html.replace('content="7.99"','content="6.99"'),html.replace('7.99,&quot;items','6.99,&quot;items'),
    html.replace('1.0"','2.0"'),html.replace('27/12','01/12'),html.replace('27/12','31/11'),html.replace('27/12','27/12 com cartão'),
    html.replace('Poupe 25%','Leve 2 Pague 1'),html.replace('btn-add-to-cart show','esgotado'),
    html.replace('<button','<button disabled'),html.replace('Rocher','Collection'),
    html.replace('"sku":"32350"','"sku":"41469"'),html.replace('coupon&quot;:&quot;&quot;','coupon&quot;:&quot;cupão&quot;'),
    html.replace('product-promo-end','outra-promocao'),html.replace('add-to-cart" data-pid="32350','add-to-cart" data-pid="41469'),
    html.replace('"sku":"32350"','"sku":"32350","offers":{"availability":"OutOfStock","priceCurrency":"EUR","price":7.99}'),
    html.replace('"sku":"32350"','"sku":"32350","offers":{"availability":"InStock","priceCurrency":"EUR","price":7.99,"priceValidUntil":"2026-12-01"}')])
    assert.deepEqual(read(h),[],h.slice(-450));
  for(const bad of [{url:page.url+'?x=1'},{sku:'41469'},{capturedAt:'2026-12-29T00:00:00Z'},
    {capturedAt:'2027-01-02T00:00:00Z'},{capturedAt:'inválido'}])
    assert.deepEqual(read(html,{...page,...bad}),[]);
});

test('apenas os formatos confirmados são associados; códigos divergentes mantêm-se separados',async()=>{
  const {read}=await pingo();
  const [other]=read();
  assert.equal(mapped(other).productId,undefined);
  const [o]=cards(box());
  assert.ok(mapped(o).productId);
  for(const delta of [{name:o.name+' Collection'},{brand:'Ferrero Collection'},{quantity:'300 g'},{sku:'0001'}])
    assert.equal(mapped({...o,...delta}).productId,undefined);
});
