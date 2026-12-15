import test from 'node:test';
import assert from 'node:assert/strict';
import {withRegions} from './lidl-fixture.mjs';
import {lidlLinks,lidlGrid} from './lidl.mjs';
import {sources} from './pages.mjs';
import {collectStore,sourcePages,finalizeStore} from './index.mjs';
import {parsePage} from './parsers.mjs';

const {origin,prefix}=sources.lidl;
const at='2026-12-15T13:00:00Z',sku='11000000',productPath='/p/teste/p'+sku,url=origin+productPath;
const menu='/h/promocoes/h10000001';
const tags=paths=>paths.map(p=>'<a href="'+p+'">Promo</a>').join('');
const xml=paths=>paths.map(p=>'<loc>'+origin+p+'</loc>').join('');
const card=(path,id,extra={})=>'<div data-grid-data="'+JSON.stringify({canonicalPath:path,erpNumber:id,...extra}).replaceAll('"','&quot;')+'"></div>';
function sample(){
  const product={'@type':'Product',name:'Produto',sku,url,
    offers:[{'@type':'Offer',price:2,priceCurrency:'EUR',availability:'InStoreOnly',url}]};
  const t=withRegions([{erpNumber:1,price:2,stockAvailability:6},sku,
    {price:3,packaging:4,basePrice:11},2,{text:5},'Emb. 500 g',{badgeInfoV2:7},[8],{validFrom:9,validUntil:10},
    Date.parse('2026-12-14T00:00:00Z')/1000,Date.parse('2026-12-20T23:59:59Z')/1000,{text:12},'1 kg = 4,00']);
  const push=value=>t.push(value)-1;
  const html=()=>'<script type="application/ld+json">'+JSON.stringify(product)+'</script>'+
    '<script type="application/json" data-nuxt-data="pdp-view">'+JSON.stringify(t)+'</script>';
  const read=(address=url)=>parsePage('lidl',{url:address,capturedAt:at,category:'Mercearia'},html()).offers;
  const prices=t[t[0].regionsPrices],regions=t[t[0].regionsV2],regional=t[t[prices.regular].currentPrice];
  return {t,push,product,read,regions,regional,prices};
}

test('Lidl: novas referências e aliases vêm das grelhas oficiais; ignorar preços, links externos e parâmetros',()=>{
  const baby='/c/bebe/a10000002';
  assert.deepEqual(lidlLinks(tags([menu,menu,origin+baby,'/h/lidl-plus/h10000003','/c/vinho/a10000001',
    'https://outra.pt'+menu,menu+'?pesquisa=1',menu+'#fragmento','//outra.pt'+menu])),[origin+menu,origin+baby]);
  const cards=lidlGrid(card(productPath,sku,{price:1})+
    card(productPath+'005',sku+'005',{productId:sku})+card('/p/novo/p11000001','11000001')+
    card('https://outra.pt'+productPath,sku)+card('/p/falso/p11000002',sku));
  const result=sourcePages('lidl',xml(['/p/antigo/p'+sku]),new Date(at),cards);
  assert.deepEqual(result.map(p=>p.url),[url,origin+'/p/novo/p11000001']);
  assert.ok(result.every(p=>!('price' in p)));
});

test('Lidl: seis regiões com oferta ativa, preço, embalagem e preço por medida iguais',()=>{
  const {read}=sample();
  assert.equal(read()[0].price,2);
  for(const change of [
    ({t})=>{delete t[0].regionsPrices;delete t[0].regionsV2;},
    ({regions})=>{delete regions['902'];},
    ({t,regions,push})=>{t[regions['91']].status=push('OFFLINE');},
    ({regional,push})=>{regional.startDate=push('2026-12-16T00:00:00Z');},
    ({regional,push})=>{regional.endDate=push('2026-12-14T00:00:00Z');},
    ({regional,push})=>{regional.currencyCode=push('USD');},
    ({regional,push})=>{regional.price=push(3);},
    ({regional,push})=>{regional.packaging=push({text:push('Emb. 300 g')});},
    ({regional,push})=>{regional.basePrice=push({text:push('1 kg = 5,00')});},
    ({prices,push,t})=>{t[prices.regular].currentLidlPlusPrice=push({});},
    ({t,push})=>{t[0].ageRestriction=push(18);},
    ({product})=>{product.name='Vinho Branco';}
  ]){
    const fixture=sample();change(fixture);
    assert.deepEqual(fixture.read(),[],String(change));
  }
});

test('Lidl: a variante tem de estar ligada à própria ficha e manter o preço e a embalagem',()=>{
  const {t,product,push,read}=sample();
  product.sku=sku+'005';assert.deepEqual(read(),[]);
  const head=t[0];
  head.keyfacts=push({title:push(product.name)});
  head.category=push('Food');head.productType=push('RETAIL_HEAD');
  const child={...head,erpNumber:push(product.sku),canonicalPath:push(productPath+'005'),titleForVariantGridbox:push('Produto (Morango)')};
  const variants={[product.sku]:push(child)};head.variants=push(variants);
  assert.equal(read()[0].name,'Produto (Morango)');
  variants[sku+'006']=push(child);assert.deepEqual(read(),[]);delete variants[sku+'006'];
  child.price=push({...t[head.price],price:push(3)});assert.deepEqual(read(),[]);
  child.price=push({...t[head.price],packaging:push({text:push('Emb. 300 g')})});assert.deepEqual(read(),[]);
});

test('Lidl: «Cada emb.» preserva o texto da loja sem inventar quantidades ou preços por peça',()=>{
  const {t,read}=sample();t[5]='Cada emb.';t[12]='';
  const [offer]=finalizeStore('lidl',read()).offers;
  assert.equal(offer.quantity,'Cada emb.');assert.equal(offer.pricePerUnit,undefined);
  t[5]='Embalagem desconhecida';assert.deepEqual(read(),[]);
});

test('Lidl: o agendador consulta a campanha mas não anuncia cartões sem ficha; uma recusa interrompe a loja',async()=>{
  for(const denied of [false,true]){
    const requested=[];
    const result=await collectStore('lidl',undefined,undefined,async()=>async address=>{
      requested.push(address);
      if(address===origin+prefix)return xml(['/p/antigo/p'+sku]);
      if(address===origin+'/')return tags([menu]);
      if(address===origin+menu){
        if(denied)throw Object.assign(new Error('Recusa'),{stopFeed:true});
        return card(productPath,sku,{price:1});
      }
      throw new Error('HTTP 404');
    });
    assert.deepEqual(requested,[origin+prefix,origin+'/',origin+menu,...(denied?[]:[url])]);
    assert.deepEqual(result.offers,[]);assert.equal(result.report.complete,false);
    assert.equal(result.report.failedPages,1);
  }
});

function permanent(){
  const item=sample(),{t,push}=item;
  const badge={type:push('IN_STORE'),text:push('Em loja')};
  t[8]={badges:push([push(badge)])};
  t[0].productType=push('RETAIL');
  t[0].canonicalPath=push(productPath);
  t[0].productId=push(sku);
  t[0].keyfacts=push({title:push(item.product.name)});
  return {...item,badge};
}
test('Lidl: preço normal tem de estar explicitamente em loja e em vigor nas seis regiões',()=>{
  const [offer]=permanent().read();
  assert.equal(offer.price,2);assert.equal(offer.validUntil,undefined);
  assert.equal(offer.validFrom,undefined);
  for(const change of [
    ({badge,push})=>{badge.type=push('IN_STORE_ON_FUTURE');},
    ({badge,push})=>{badge.text=push('A partir de sexta');},
    ({t,push})=>{t[8].validFrom=push(Date.parse(at)/1000+3600);},
    ({t})=>{t[7]=[];},
    ({t,push})=>{t[7].push(push({}));},
    ({t,push})=>{t[2].discount=push({});},
    ({t,push})=>{t[0].lidlPlus=push([push({})]);},
    ({product})=>{product.offers[0].availability='OutOfStock';},
    ({regional,push})=>{regional.startDate=push('2026-12-16T00:00:00Z');},
    ({regional,push})=>{regional.endDate=push('2026-12-14T00:00:00Z');},
    ({regional,push})=>{regional.discount=push({});},
    ({regions})=>{delete regions['902'];},
    ({t,regions,push})=>{t[regions['91']].status=push('CREATED');},
    ({regional,push})=>{regional.price=push(3);}
  ]){
    const fixture=permanent();change(fixture);
    assert.deepEqual(fixture.read(),[],String(change));
  }
});
function selectedVariant(){
  const fixture=permanent(),{t,product,push,read}=fixture;
  const head=t[0],ean='5601234567892',another='5601234567885';
  product.sku=sku+'001';product.gtin13=[ean,another];product.brand={name:'Teste'};
  head.eans=push([push(ean),push(another)]);
  head.category=push('Food');head.productType=push('RETAIL_HEAD');
  const child={...head,erpNumber:push(product.sku),canonicalPath:push(productPath+'001'),ean:push(ean),
    titleForVariantGridbox:push('Produto (Morango)'),fullTitle:push('Teste Produto (Morango)')};
  const sibling={...child,erpNumber:push(sku+'002'),canonicalPath:push(productPath+'002'),ean:push(another),
    titleForVariantGridbox:push('Produto (Banana)'),fullTitle:push('Teste Produto (Banana)')};
  head.variants=push({[product.sku]:push(child),[sku+'002']:push(sibling)});
  return {...fixture,child,sibling,readChild:()=>read(url+'001')};
}
test('Lidl: o endereço de variante exige SKU, EAN, formato e sabor individuais; não somar a família',()=>{
  const {read,readChild,product}=selectedVariant();
  const [offer]=readChild();
  assert.deepEqual([offer.sku,offer.url,offer.ean,offer.name],[sku+'001',url+'001','5601234567892','Produto (Morango)']);
  assert.deepEqual(read(),[]);assert.deepEqual(read(url+'002'),[]);
  product.sku=sku;
  assert.deepEqual(read(),[]);
  for(const change of [
    ({child,push})=>{child.ean=push('123');},
    ({child,sibling})=>{child.ean=sibling.ean;},
    ({child,push})=>{child.titleForVariantGridbox=push('Produto');},
    ({child,push})=>{child.canonicalPath=push('/p/outra/p'+sku+'001');},
    ({child,push,t})=>{child.price=push({...t[child.price],price:push(3)});},
    ({child,push,t})=>{child.price=push({...t[child.price],packaging:push({text:push('250 g')})});},
    ({child,push})=>{child.regionsV2=push({});},
    ({child,push})=>{child.stockAvailability=push({});},
    ({product})=>{product.gtin13=[];}
  ]){
    const fixture=selectedVariant();change(fixture);
    assert.deepEqual(fixture.readChild(),[],String(change));
  }
});
test('Lidl: só rever endereços de variantes observados enquanto a família ainda consta do índice',()=>{
  const base='/p/max-mila-s-world-pate-para-cao-sem-cereais/p11677959';
  const pages=sourcePages('lidl',xml([base]),new Date(at));
  assert.deepEqual(new Set(pages.map(p=>p.url)),new Set([origin+base,origin+base+'001',origin+base+'002']));
  assert.ok(pages.every(p=>!('price' in p)));
  assert.equal(sourcePages('lidl',xml(['/p/outra/p11677959']),new Date(at)).length,1);
});

test('Lidl: para foto repetida entre sabores, utilizar a legenda inequívoca da galeria da mesma ficha',()=>{
  const {t,product,push,child,sibling,readChild}=selectedVariant();
  const urlA=origin+'/assets/banana.png',urlB=origin+'/assets/morango.png';
  const picture=(url,text)=>push({mediumUrl:push(url),accessibility:push(text)});
  const a=picture(urlA,'Produto com banana'),b=picture(urlB,'Produto com morango');
  const media=images=>push({imageMap:push(images)});
  product.image=[urlA];child.media=media({a});sibling.media=media({a});
  t[0].media=media({a,b});assert.equal(readChild()[0].image,urlB);
  t[0].media=media({a,b,c:picture(origin+'/assets/dupla.png','Com morango')});
  assert.equal(readChild()[0].image,urlA);
});
