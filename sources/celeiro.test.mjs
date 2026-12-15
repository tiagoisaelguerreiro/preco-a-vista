import test from 'node:test';
import assert from 'node:assert/strict';
import {celeiroPages,parseCeleiro} from './celeiro.mjs';

// Campos públicos mínimos da grelha de 15/12/2026, sem chaves nem dados de sessão.
const base='https://www.celeiro.pt',url=base+'/546119-arroz-basmati-bio-1-kgs-kg-naturefoods';
const image=base+'/media/catalog/product/5/4/546119-arroz-basmati-bio-1-kgs-kg-naturefoods20220502030904.jpg';
const page={url:base+'/produtos/alimentacao/arroz',category:'Mercearia',capturedAt:'2026-12-15T16:12:12.392Z'};
const card='<li class="item product product-item col-md-4">'+
  '<div itemscope itemtype="http://schema.org/Product" class="product-item-info" data-container="product-grid">'+
  '<span itemprop="sku" content="546119"></span><span itemprop="mpn" content="546119"></span>'+
  '<span itemprop="image" content="'+image+'"></span>'+
  '<a href="'+url+'" class="product-item-photo"></a>'+
  '<strong itemprop="name" class="product-item-name"><a title="Arroz Basmati Bio" href="'+url+'" class="product-item-link"> Arroz Basmati Bio </a></strong>'+
  '<div class="brand"><div><a href="'+base+'/marcas/naturefoods">Naturefoods</a></div></div>'+
  '<div class="apresentacao">1 Kgs • 6.59€ por Kg</div>'+
  '<div itemprop="offers" itemscope itemtype="http://schema.org/Offer">'+
  '<meta itemprop="price" content="6.59" /><meta itemprop="priceCurrency" content="EUR" />'+
  '<link itemprop="availability" href="https://schema.org/InStock" />'+
  '<span itemprop="url" content="'+url+'"></span>'+
  '<span id="product-price-14031" data-price-amount="6.59" data-price-type="finalPrice" class="price-wrapper "><span class="price">6,59 €</span></span></div>'+
  '<form data-role="tocart-form" data-product-fresco="0"><input type="number" name="qty" min="1" max="99" step="1" value="1">'+
  '<button class="action tocart primary"><span>Adicionar</span></button></form></div></li>';
const read=html=>parseCeleiro(page,html).offers;
test('Celeiro: seleção fixa de páginas de alimentação públicas, sem pesquisa, álcool ou filtros',()=>{
  const urls=celeiroPages().map(p=>p.url);
  assert.ok(urls.includes(page.url));
  assert.ok(urls.length>=20&&urls.length<=45);
  assert.equal(new Set(urls).size,urls.length);
  for(const u of urls){
    assert.match(u,/^https:\/\/www\.celeiro\.pt\/produtos\/alimentacao\/[a-z0-9-]+$/);
    assert.doesNotMatch(u,/vinho|cerveja|suplemento/);
  }
});
test('Celeiro: oferta em euros, preço por kg, SKU e prova da categoria, sem inferir EAN',()=>{
  assert.deepEqual(read(card),[{store:'celeiro',sku:'546119',name:'Arroz Basmati Bio',brand:'Naturefoods',
    price:6.59,quantity:'1 kg',unit:'kg',pricePerUnit:6.59,url,image,
    sourceUrl:page.url,capturedAt:page.capturedAt,category:'Mercearia'}]);
  assert.deepEqual(read(card.replace(' data-price-type=', '\n   data-price-type=')),read(card));
  assert.equal(parseCeleiro({...page,url:'https://example.org/'},card).offers.length,0);
  assert.equal(parseCeleiro({...page,capturedAt:null},card).offers.length,0);
});
test('Celeiro: não mistura grelha com sugestões, cartões cortados ou referências divergentes',()=>{
  const bad=card.replace('content="546119"','content="546120"');
  assert.equal(read(card.replace('data-container="product-grid"','data-container="related"')).length,0);
  assert.equal(read(card.split('<meta')[0]+bad).length,0);
  assert.equal(read(card.split('<meta')[0]+card).length,1);
  assert.equal(read(card.replaceAll(url,url+'?outro=1')).length,0);
  assert.equal(read(card.replaceAll(url,url.replace('.pt/','.pt.evil/'))).length,0);
  assert.equal(read(card.replaceAll(url,url.replace('546119','546118'))).length,0);
  assert.equal(read(card.replace('href="'+url+'" class="product-item-link"','href="https://example.org/" class="product-item-link"')).length,0);
  assert.equal(read(card.replace(image,'https://example.org/img.png'))[0].image,null);
  assert.equal(parseCeleiro(page,bad+card).total,2);
});
test('Celeiro: recusa preço parcial, contraditório ou condicionado, ruturas e entregas especializadas',()=>{
  for(const [a,b] of [
    ['6,59','6,58'],['content="6.59"','content="6.51"'],['amount="6.59"','amount="6.79"'],
    ['6.59€','7.50€'],['por Kg','por Ltr.'],['1 Kgs','500 Gramas'],['1 Kgs','peso variável'],
    ['EUR','GBP'],['finalPrice','oldPrice'],['InStock','OutOfStock'],['fresco="0"','fresco="2740"'],
    ['min="1"','min="2"'],['Adicionar','Apenas com cartão'],['Adicionar','Compre 2 e pague 1'],
    ['Adicionar','<span class="special-price">Adicionar</span>'],['Adicionar','Adicionar + 0,10€ depósito'],
    ['Adicionar','<span class="price">7,00 €</span> Adicionar']
  ])assert.deepEqual(read(card.replace(a,b)),[],a+' → '+b);
});
test('Celeiro: a apresentação publicada valida litros, gramas e cápsulas, sem calcular preços avulsos',()=>{
  const samples=[
    ['678902','Azeite Virgem Extra Oliveira Da Serra 0,75L','Oliveira da Serra','azeite-virgem-extra-oliveira-da-serra-075l-750-ml-ltr-oliveira-da-serra','750 ML • 9.72€ por Ltr.',7.29,'750 ml','L',9.72],
    ['457385','Delta Bio Café Torrado Moído','Delta','delta-bio-cafe-torrado-moido-220-gramas-kg-delta','220 Gramas • 28.59€ por Kg',6.29,'220 g','kg',28.59],
    ['558358','Delta Q Bio 10 Cápsulas','Delta','delta-q-bio-10-capsulas-10-capsulas-cps-delta','10 Capsulas • 0.50€ por Cps.',4.99,'10 cápsulas','un',.5],
  ];
  for(const [code,name,brand,slug,label,price,quantity,unit,pricePerUnit] of samples){
    const html=card.replaceAll(url,base+'/'+code+'-'+slug).replaceAll('546119',code)
      .replaceAll('Arroz Basmati Bio',name).replace('Naturefoods',brand)
      .replace('1 Kgs • 6.59€ por Kg',label).replaceAll('6.59',price.toString())
      .replace('6,59',price.toFixed(2).replace('.',','));
    const [row]=read(html);
    assert.deepEqual([row.quantity,row.unit,row.pricePerUnit,row.price],[quantity,unit,pricePerUnit,price]);
  }
});
test('Celeiro: exclui limites dissimulados, erros de embalagem, preços suplementares ou datas sem fuso',()=>{
  for(const label of ['Com cart&atilde;o','S&#243; no clube','Em packs de 2','Mais 2,00 €','A partir de 3 unidades'])
    assert.equal(read(card.replace('Adicionar',label+' Adicionar')).length,0,label);
  assert.equal(read(card.replaceAll('Basmati Bio','Basmati Bio 500 g')).length,0);
  assert.equal(read(card.replaceAll('Basmati Bio','Basmati Bio 2 x 500 g')).length,0);
  assert.equal(parseCeleiro({...page,capturedAt:'2026-12-15'},card).offers.length,0);
});
test('Celeiro: usa a fotografia alternativa só quando a loja a apresenta e o SKU coincide',()=>{
  const cached=base+'/media/catalog/product/cache/73b5ff14b6aeec1558a6e6da3b5b5b92/546119-arroz.jpg';
  const fallback=card.replace(image,'').replace('</a>','<img class="product-image-photo" src="'+cached+'"></a>');
  assert.equal(read(fallback)[0].image,cached);
  assert.equal(read(fallback.replace(cached,cached.replace('546119','546120')))[0].image,null);
  assert.equal(read(fallback.replace(cached,cached.replace('www.celeiro.pt','example.org')))[0].image,null);
});
test('Celeiro: distingue uma mudança de estrutura de uma seleção esgotada',()=>{
  const unknown=parseCeleiro(page,card.replace('itemprop="price"','itemprop="other"'));
  assert.equal(unknown.total,1);
  assert.equal(unknown.invalid,1);
  const out=parseCeleiro(page,card.replace('InStock','OutOfStock'));
  assert.equal(out.total,1);
  assert.equal(out.invalid,0);
  assert.equal(out.offers.length,0);
});
