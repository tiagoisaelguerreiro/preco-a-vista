import {withRegions} from './lidl-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {listingPages,lidlPages,sources} from './pages.mjs';
import {quantity,parsePage} from './parsers.mjs';
import {finalizeStore,sourcePages,parseSourcePage} from './index.mjs';

for (const store of ['continente','auchan','pingo-doce']) {
  test(store+': categorias alargadas, sem pesquisas, repetições ou paginação',()=>{
    const pages=listingPages(store);
    assert.ok(pages.length>=160&&pages.length<=210);
    assert.equal(new Set(pages.map(p=>p.url)).size,pages.length);
    assert.ok(pages.every(({url})=>new URL(url).origin===sources[store].origin&&!/[?#]/.test(url)&&(
      new URL(url).pathname.startsWith(sources[store].prefix)||
      store==='continente'&&/^\/(?:animais|bebe|mercearia\/chocolate-gomas-e-rebucados\/chocolates)\//.test(new URL(url).pathname))));
    const categories=new Set(pages.map(p=>p.category));
    for (const type of ['Fruta e legumes','Congelados','Padaria e pastelaria','Carne e peixe','Charcutaria','Limpeza','Higiene pessoal','Animais','Bebé','Refeições prontas'])
      assert.ok(categories.has(type),'Falta: '+type);
    for(const word of ['iogurtes','banana','frango','azeite','leite','pizzas','chocolate','detergente','bombons','fraldas','gato','gomas','pipocas'])
      assert.ok(pages.some(p=>p.url.includes(word)),'Falta: '+word);
  });
}
test('Lidl: atribuir prioridade aos essenciais sem excluir o resto do índice',()=>{
  const slugs=['mimosa-nata-cremosa','camarao-20-30','fairy-pastilha-para-maquina-de-loica','banana','bife-de-frango','vinho-de-frango','silvercrest-cortador-de-legumes','alimentacao-para-gato-com-frango'];
  const sitemap=(slugs)=>slugs.map((s,i)=>'<loc>https://www.lidl.pt/p/'+s+'/p'+(11000001+i)+'</loc>').join('');
  assert.deepEqual(new Set(lidlPages(sitemap(slugs)).map(p=>p.url.split('/')[4])),new Set(slugs.slice(0,5)));
  assert.equal(sourcePages('lidl',sitemap(Array(500).fill('leite'))).length,500);
  assert.deepEqual(new Set(sourcePages('lidl',sitemap(slugs)).map(p=>p.url.split('/')[4])),new Set(slugs));
});

test('Só consultar campanhas de Natal em novembro e dezembro; produtos permanentes mantêm-se',()=>{
  for(const store of ['continente','auchan','pingo-doce']){
    const summer=listingPages(store,new Date('2026-06-10T00:00:00Z'));
    const winter=listingPages(store,new Date('2026-12-15T00:00:00Z'));
    assert.ok(winter.some(({url})=>url.includes('natal')));
    assert.ok(!summer.some(({url})=>url.includes('natal')));
    assert.ok(summer.some(({url})=>url.includes('bombons')));
    assert.ok(summer.every(p=>winter.some(other=>other.url===p.url)));
    assert.equal(new Set(winter.map(p=>p.url)).size,winter.length);
  }
  assert.ok(listingPages('continente').some(({url})=>url.endsWith('bombons/ferrero-rocher/')));
});

test('Lidl: separar alimento animal, bebé, bombons e carne, sem inventar endereços de produtos',()=>{
  const slugs=['max-mila-s-world-guisado-de-frango-e-atum-para-gato','mimosa-leite','lupilu-fraldas-t3','ferrero-rocher-bombons-de-chocolate','frango','areia-para-gato-absorvente','lindt-tablete-de-chocolate','eletrodomestico-para-gato'];
  const xml=slugs.map((slug,i)=>'<loc>https://www.lidl.pt/p/'+slug+'/p'+(11000001+i)+'</loc>').join('');
  const pages=lidlPages(xml+xml);
  assert.equal(pages.length,7);
  assert.deepEqual(slugs.map(slug=>pages.find(p=>p.url.includes('/'+slug+'/'))?.category),
    ['Animais','Laticínios e ovos','Bebé','Mercearia','Carne e peixe','Animais','Mercearia',undefined]);
  assert.equal(lidlPages('').length,0);
});

test('embalagens com total e contagem: separar a quantidade total do peso por dose',()=>{
  assert.equal(quantity('emb. 960 gr (8 un)'),'8 x 120 g');
  assert.equal(quantity('emb. 1 kg (1 un)'),'1 kg');
  assert.equal(quantity('emb. 1000 gr (8 un)'),'8 x 125 g');
  assert.equal(quantity('emb. 3 x 120 g (4 un)'),null);
  assert.equal(quantity('emb. 840 g (aprox.)'),null);
  assert.equal(quantity('emb. 1 kg (0 un)'),null);
  assert.equal(quantity('emb. 12 rolos'),'12 rolos');
  assert.equal(quantity('76 Dos'),'76 doses');
  assert.equal(quantity('6 rolos = 12 rolos'),null);
});

const page={capturedAt:'2026-12-15T10:00:00Z',url:'https://www.example.org/list',category:'Fruta e legumes'};

test('Fichas específicas completam as categorias sem substituir o catálogo nem aceitar HTML de outro produto',()=>{
  const plan=sourcePages('pingo-doce'),details=plan.filter(p=>p.sku);
  assert.ok(details.some(p=>p.sku==='41469'));
  assert.equal(new Set(plan.map(p=>p.url)).size,plan.length);
  assert.equal(plan.length,listingPages('pingo-doce').length+details.length);
  assert.throws(()=>parseSourcePage('pingo-doce',{...details[0],capturedAt:page.capturedAt},'<html></html>'),/Formato da página/);
  assert.deepEqual(sourcePages('lidl','<urlset/>'),[]);
});

test('Só retirar preços por contradição explícita; não preencher falhas com alterações de stock',()=>{
  const p={store:'continente',sku:'12345',url:'https://www.continente.pt/produto/banana-12345.html',capturedAt:page.capturedAt};
  const base={...p,brand:'Teste',name:'Banana',quantity:'175 g',price:7.09,pricePerUnit:41.22,unit:'kg'};
  const bad=finalizeStore('continente',[base,base]);
  assert.deepEqual(bad.excluded,[p]);
  assert.equal(bad.offers.length,0);
  const missing=finalizeStore('continente',[{...base,quantity:'indefinido'}],{failures:['HTTP 404']});
  assert.deepEqual(missing.excluded,[]);
  const ok={...base,pricePerUnit:40.51},ok2={...base,price:7.10,pricePerUnit:40.57};
  assert.equal(finalizeStore('continente',[ok,ok]).offers.length,1);
  assert.deepEqual(finalizeStore('continente',[ok,ok2]).excluded,[p]);
  const drained={...base,quantity:'250 g (escorrido: 175 g)',pricePerUnit:40.51};
  assert.equal(finalizeStore('continente',[drained]).offers.length,1);
  const tiny={...base,quantity:'1200 un',price:1.45,unit:'un',pricePerUnit:null};
  assert.equal(finalizeStore('continente',[tiny]).offers[0].price,1.45);
});
const asHTML=value=>JSON.stringify(value).replaceAll('"','&quot;');
const get=(store,html)=>finalizeStore(store,parsePage(store,page,html).offers).offers;
function check(s,html) {
  const [offer]=get(s,html);
  assert.equal(offer.price,1.19);
  assert.equal(offer.pricePerUnit,1.19);
  assert.equal(offer.unit,'kg');
  assert.equal(offer.quantity,'1 kg');
  assert.match(offer.name,/· Ao peso$/);
}

test('Continente: apenas peso mínimo publicado e €/kg explícito; não confundir com €/un',()=>{
  const item=asHTML({id:'23456',name:'Banana',brand:'Marca',price:1.19});
  const html='<div data-product-tile-impression=\''+item+'\'>'+
    '<a href="https://www.continente.pt/produto/banana-23456.html"><p class="pwc-tile--quantity">Quant. M&iacute;nima = 600 gr (3 un)</p></a>'+
    '<span class="pwc-tile--price-primary">1<span class="decimalPrice">,19&euro;/kg</span></span>'+
    '<div class="pwc-tile--price-secondary ">0,24&euro;/un</div><button class="js-add-to-cart-tile"></button></div>';
  check('continente',html);
  for(const other of [html.replace('600 gr','1,6 kg'),html.replace('/kg','/un'),html.replace('600 gr','600 ml'),
    html.replace('Quant. M&iacute;nima = 600 gr (3 un)','emb. 2 kg (aprox.)')])assert.deepEqual(get('continente',other),[]);
});

test('Pingo Doce: não atribuir o preço por kg ao peso estimado de uma peça',()=>{
  const html='<div class="product-tile-pd" data-gtm-info=\''+JSON.stringify({items:[{
    item_id:'12345',item_name:'Banana',item_brand:'Teste'}]})+'\'><a class="product-tile-image-link" href="/home/produtos/banana-12345.html"><div class="product-unit">0.2 Kg</div>'+
    '<span class="sales "><span class="value" content="1.19"></span>1,19 &euro;/Kg</span>'+
    '<div data-min-qty="3.0"><div data-display-quantity="0.2" data-display-unit="Kg"></div><button class="btn-add-to-cart show"></button></div>';
  check('pingo-doce',html);
  for(const other of [html.replace('3.0','6.0'),html.replace('0.2 Kg','1.2 Kg'),html.replace('/Kg','/Lt'),
    html.replace('1,19 &euro;','3,99 &euro;'),html.replace('data-display-unit="Kg"','data-display-unit="L"')])
    assert.deepEqual(get('pingo-doce',other),[]);
});

test('Auchan: omitir embalagens de peso mínimo superior a 1 kg e não converter preço por unidade',()=>{
  const item=asHTML({item_id:'3456',item_name:'BANANA KG',item_brand:'MARCA'});
  const product=asHTML({absoluteProductUrl:'https://www.auchan.pt/pt/produtos-frescos/banana/3456.html'});
  const html='<div class="product-tile auc-product-tile auc-js-product-tile" data-gtm-new="'+item+'" data-urls="'+product+'">'+
    '<span class="auc-measures--avg-weight">Quant. M&iacute;nima = 250g (1 un)</span><span class="auc-measures--price-per-unit">0.30 &euro;/un</span>'+
    '<span class="sales"><span class="value" content="1.19">1,19 &euro; <span class="auc-avgWeight">/Kg</span></span></span><button class="auc-js-add-to-cart"></button></div>';
  check('auchan',html);
  for(const other of [html.replace('250g','1.5kg'),html.replace('250g','5 un'),html.replace('/Kg','/un')])
    assert.deepEqual(get('auchan',other),[]);
});

test('Lidl: não transformar «Leve 2 por» nem um cupão num preço livre de condições',()=>{
  const url='https://www.lidl.pt/p/produto-teste/p11000000';
  const product={'@type':'Product',name:'Produto',sku:'11000000',url,
    offers:[{'@type':'Offer',price:2,priceCurrency:'EUR',availability:'InStoreOnly',url}]};
  const table=[{erpNumber:1,price:2,stockAvailability:6,lidlPlus:13},'11000000',
    {price:3,packaging:4,discount:11},2,{text:5},'Emb. 100 unid.',{badgeInfoV2:7},[8],{validFrom:9,validUntil:10},
    Date.parse('2026-12-14T00:00:00Z')/1000,Date.parse('2026-12-20T23:59:59Z')/1000,{bargainHintText:12},'Leve 2 por',[]];
  const read=()=>parsePage('lidl',{...page,url},'<script type="application/ld+json">'+JSON.stringify(product)+'</script>'+
    '<script type="application/json" data-nuxt-data="pdp-view">'+JSON.stringify(withRegions(table))+'</script>').offers;
  assert.equal(read().length,0);
  table[12]='Super desconto';
  assert.equal(read().length,1);
  table.push({discountText:15},'Leve 2 por');
  assert.equal(read().length,0);
  table.length=14;
  table[13]=[14];table.push({id:15});
  assert.equal(read().length,0);
  table[13]=[];table[5]='Vendido ao kg';
  const [fruit]=read();
  assert.equal(fruit.quantity,'1 kg');assert.match(fruit.name,/· Ao peso$/);
});
