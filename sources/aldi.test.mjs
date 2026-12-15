import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAldi,collectAldi} from './aldi.mjs';

// Campos reduzidos da campanha pública de 14/12/2026. Não são dados do site.
const source='https://www.aldi.pt/oportunidades-da-semana.html';
const at='2026-12-15T12:00:00.000Z';
const span={validFrom:1797206400,validUntil:1798156799};
const initial={...span,priceValue:4.99,strikePrice:{strikePriceValue:6.99},basePrice:[{basePriceValue:24.95,basePriceScale:'kg'}]};
function fixture(change=()=>{}) {
  const product={
    objectID:'39950000',name:'Bombons de Chocolate Ferrero Rocher',brandName:'FERRERO',
    productSlug:'bombons-de-chocolate-ferrero-rocher-39950000',salesUnit:'200 g unidade',
    assets:[{type:'primary',url:'https://prd.an-pcm.com/dam/products/11_snacking/11-41_chocolates/11-41-03_soft-chocolates/pt/39950000/0/3995-uz.png'}],
    isAvailable:true,isDrainedWeight:false,isDepositProduct:false,
    campaigns:[{...span,type:'Promotion',name:'pt'}],currentPrice:structuredClone(initial),
    promotionPrices:[{...structuredClone(initial),validFromLocalDate:'2026-12-14',validUntilLocalDate:'2026-12-24'}]
  };
  const page={startDate:'2026-12-14',endDate:'2026-12-20',content:[{title:'Frescos',productIds:[product.objectID]}]};
  change(product,page);
  const apiData=JSON.stringify([['OFFER_GET',{req:{locale:'pt',week:'current'},res:{categories:[page],algoliaDataMap:{39950000:product}}}]]);
  const data=JSON.stringify({props:{pageProps:{locale:'pt',apiData}}});
  return '<link rel="canonical" href="'+source+'"/><div class="product-tile" role="link">'+
    '<div class="product-tile__content" data-testid="product-tile-content"><p data-testid="brand-name">FERRERO</p>'+
    '<h2 data-testid="product-name">Bombons de Chocolate Ferrero Rocher</h2>'+
    '<span data-testid="tag-current-price-amount">4.99</span>'+
    '<span data-testid="tag-cross-price-label"><span>6.99</span></span>'+
    '<span data-testid="tag-sales-unit">200 g unidade</span>'+
    '<span data-testid="tag-base-price">kg<!-- --> =<!-- --> <!-- -->24.95</span></div>'+
    '<a href="https://www.aldi.pt/produto-detalhe/bombons-de-chocolate-ferrero-rocher-39950000.html">Bombons de Chocolate Ferrero Rocher</a></div>'+
    '<script id="__NEXT_DATA__" type="application/json">'+data+'</script>';
}
test('ALDI: preço, unidade, ficha e datas vêm do mesmo cartão da semana',()=>{
  const {rows,seen}=parseAldi(fixture(),at);
  assert.equal(seen,1);assert.equal(rows.length,1);
  const row=rows[0];
  assert.equal(row.store,'aldi');assert.equal(row.sku,'39950000');
  assert.equal(row.name,'Bombons de Chocolate Ferrero Rocher');
  assert.equal(row.brand,'FERRERO');assert.equal(row.quantity,'200 g');
  assert.equal(row.price,4.99);assert.equal(row.pricePerUnit,24.95);assert.equal(row.unit,'kg');
  assert.equal(row.sourceUrl,source);assert.equal(row.url,'https://www.aldi.pt/produto-detalhe/bombons-de-chocolate-ferrero-rocher-39950000.html');
  assert.equal(row.validFrom,'2026-12-14T00:00:00.000Z');assert.equal(row.validUntil,'2026-12-24T23:59:59.000Z');assert.equal(row.capturedAt,at);
  assert.ok(!row.ean&&!row.productId&&!row.image);
});
test('ALDI: sem preços de campanhas futuras, findas, noutras lojas ou em conflito',()=>{
  for(const stamp of ['2026-12-13T23:59:59Z','2026-12-25T00:00:00Z'])
    assert.equal(parseAldi(fixture(),stamp).rows.length,0);
  for(const change of [
    p=>p.isAvailable=false,p=>p.isDepositProduct=true,p=>p.isDrainedWeight=true,p=>p.depositValue=0.1,
    p=>p.requiresCard=true,p=>p.exclusiveToLocalStores=true,p=>p.currency='USD',p=>p.currentPrice.basePrice[0].couponRequired=true,
    (p,c)=>c.content[0].informationText={cleanText:'Apenas na loja de Lisboa'},
    (p,c)=>c.infoboxText={cleanText:'Oferta sujeita a cupão'},
    p=>p.campaigns[0].requiresMembership=true,
    p=>p.currentPrice.priceTagLabels={additionalPromoTileText1:'COM CARTÃO'},
    p=>p.shortDescription='Na compra de duas unidades',p=>p.shortDescription='Sortido',
    p=>p.currentPrice.priceValue=7,p=>p.promotionPrices[0].priceValue=1,p=>p.promotionPrices[0].validUntilLocalDate='2026-12-17',
    p=>p.promotionPrices.push(p.promotionPrices[0]),p=>p.campaigns[0].name='local',p=>p.campaigns=[],
    (p,c)=>c.startDate='2026-12-16',(p,c)=>c.content[0].productIds=[],p=>p.objectID='12345678',
    p=>p.assets[0].url=p.assets[0].url.replace('11_snacking','01_alcoholic-beverages')
  ]) assert.equal(parseAldi(fixture(change),at).rows.length,0,String(change));
});
test('ALDI: o preço visível e o preço por kg têm de bater certo',()=>{
  for(const [a,b] of [['>4.99<','>7.90<'],['>6.99<','>8.99<'],['>24.95<','>24.55<'],['>FERRERO<','>Outra<'],
    ['200 g unidade','2 kg'],
    ['39950000.html','11111111.html'],['>Bombons de Chocolate','>Nome diferente'],['</h2>','</h2>Com cupão']])
    assert.equal(parseAldi(fixture().replace(a,b),at).rows.length,0,a);
  assert.throws(()=>parseAldi(fixture().replace('www.aldi.pt/produto-detalhe/','outra.pt/produto-detalhe/'),at));
  const mismatch=fixture().replaceAll('24.95','25.95');
  assert.equal(parseAldi(mismatch,at).rows.length,0);
  const duplicate=fixture().replace('<script','<div class="product-tile"><a href="https://www.aldi.pt/produto-detalhe/bombons-de-chocolate-ferrero-rocher-39950000.html"></a></div><script');
  assert.equal(parseAldi(duplicate,at).rows.length,0);
});
test('ALDI: peso solto não é preço por peça; pack explicitamente discriminado conserva contagem',()=>{
  const loose=fixture().replaceAll('200 g unidade','kg - 1000 g').replaceAll('24.95','4.99');
  const looseItem=parseAldi(loose,at).rows[0];
  assert.equal(looseItem.quantity,'1 kg');assert.match(looseItem.name,/Ao peso$/);
  for(const bad of ['2-3 kg embalagem - 1000 g','200 g unidade - 300 g','100/200 g','200 g pack'])
    assert.equal(parseAldi(fixture().replaceAll('200 g unidade',bad),at).rows.length,0);
  const pack=fixture(p=>p.shortDescription='Pack de 4 x 50 g;').replaceAll('200 g unidade','200 g pack - 200 g');
  assert.equal(parseAldi(pack,at).rows[0].quantity,'4 x 50 g');
  assert.equal(parseAldi(pack.replace('4 x 50 g','4 x 55 g'),at).rows.length,0);
});
test('ALDI: formato desconhecido não produz propostas; leitor é respeitado e cancelável',async()=>{
  for(const html of ['<html></html>',fixture().replace('oportunidades-da-semana','outra'),fixture().replace('OFFER_GET','OTHER')])
    assert.throws(()=>parseAldi(html,at));
  const result=await collectAldi(undefined,async origin=>{
    assert.equal(origin,'https://www.aldi.pt');
    return async url=>{assert.equal(url,source);return '<body/>';};
  });
  assert.equal(result.rows.length,0);assert.equal(result.failures.length,1);
  const controller=new AbortController();controller.abort();
  await assert.rejects(collectAldi(controller.signal,()=>assert.fail('cancelado')),{name:'AbortError'});
});
