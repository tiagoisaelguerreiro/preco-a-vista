import test from 'node:test';
import assert from 'node:assert/strict';
import {parseEci, collectEci, eciPages} from './eci.mjs';

// Campos relevantes de duas listagens públicas. Não se usa este conteúdo na recolha.
const host='https://www.elcorteingles.pt';
const path='/supermercado/lacticinios-e-ovos/leite/';
const page={url:host+path,category:'Laticínios e ovos',capturedAt:'2026-12-15T16:11:10Z'};
const milk={
  type:'item',page_type:'PLP',observer_id:'item-1',catalog:'supermercado',seller_id:'001',origin_id:'SUPER',
  id:'B052020616600027',url:'/supermercado/B052020616600027-mimosa-leite-meio-gordo-pack-4-unidades-embalagem-200-ml/',
  description:'Leite Meio Gordo Pack 4 unidades embalagem 200 ml - Mimosa',brand:{name:'mimosa'},
  additional_product_descriptions:'Leite Meio Gordo Pack 4 unidades  Mimosa',
  presentation_detail_description:'embalagem',presentation_detail_quantity:'200 ml',
  show_sell_data:{button_add_to_cart:true,price:true},sale_type:{identifier:'U'},
  preparation:{saleType:'SALE_TYPE_UNIT',measureType:'MEASURE_UNIT',minQuantity:1,maxQuantity:999,incrementQuantity:1},
  temporalDescription:'',promotional_actions:[],pum:'Litro',
  priceSpecification:{price:'1,72',salePrice:'1,72',measurementUnitPrice:'2,15',pum_description:'Litro'},
  image:'https://cdn.grupoelcorteingles.es/SGFM/dctm/teste.jpg'
};
function fixture(change={},modify=()=>{}) {
  const p={...milk,...change},spec=p.priceSpecification;
  const data={host,locale:'pt_PT',shop:'52',delivery:{isDefault:true,center:{identifier:'520140',
    center_names:[{scope:'supermarket',name_super:'El Corte Inglés Lisboa'}]}},
    plp:{products:[p],catalogType:'PLP',category_path:path,pagination:{page:1,path:path+'1/'}}};
  modify(data);
  const surcharge=spec.sddr?'+ '+spec.sddr.packaging_price+' € depósito | Total: '+spec.sddr.total_price+' €':'';
  return '<li id="item-1" data-type="item"><a href="'+p.url+'"><img alt="'+p.description+'"></a>'+
    '<button class="food-a2c-button food-a2c-button--add" data-fs-identifier="btn-food-a2c-plp-'+p.id+'">Adicionar</button>'+
    '<div class="food-prices__price">'+spec.salePrice+' €</div>'+surcharge+
    '<div class="food-prices__measurement-unit">('+spec.measurementUnitPrice+' € / '+(spec.pum_description==='Kilo'?'Kg':spec.pum_description)+')</div>'+
    '<a class="food-product-preview-responsive__description" href="'+p.url+'">'+p.additional_product_descriptions+'</a>'+
    '<span class="food-product-preview-responsive__sale_type">'+(p.presentation_detail_description||'')+' | '+(p.presentation_detail_quantity||'')+'</span></li>'+
    '<script id="moonshine" type="text/javascript">window.__MOONSHINE_STATE__ = '+JSON.stringify({viewData:data})+';\n</script>';
}
test('ECI: cruza cartão visível, tamanho por unidade, marca, preço por litro e SKU da ficha',()=>{
  const {offers,total}=parseEci(page,fixture());
  assert.equal(total,1);assert.equal(offers.length,1);
  assert.deepEqual(offers[0],{store:'el-corte-ingles',sku:milk.id,url:host+milk.url,
    category:page.category,capturedAt:page.capturedAt,sourceUrl:page.url,name:'Leite Meio Gordo Pack 4 unidades',
    brand:'Mimosa',quantity:'4 x 200 ml',price:1.72,pricePerUnit:2.15,unit:'L',image:milk.image});
});
test('ECI: caixa com 16 bombons e peso total publicado não multiplica o peso por 16',()=>{
  const p={id:'B052020602301150',url:'/supermercado/B052020602301150-ferrero-rocher-bombons-pack-16-embalagem-200-g/',
    description:'Bombons Pack 16 embalagem 200 g - Ferrero Rocher',brand:{name:'ferrero rocher'},
    additional_product_descriptions:'Bombons Pack 16  Ferrero Rocher',presentation_detail_quantity:'200 g',pum:'Kilo',
    priceSpecification:{price:'7,15',salePrice:'7,15',measurementUnitPrice:'35,75',pum_description:'Kilo'}};
  const [offer]=parseEci(page,fixture(p)).offers;
  assert.equal(offer.ean,'8000500003787');assert.equal(offer.quantity,'200 g');assert.equal(offer.price,7.15);assert.equal(offer.unit,'kg');
  assert.equal(parseEci(page,fixture({...p,brand:{name:'outra'}})).offers.length,0);
  assert.equal(parseEci(page,fixture(p).replaceAll('Bombons Pack 16','Sortido Pack 16')).offers[0].ean,undefined);
});
test('ECI: nunca estima peso, preço ou condições e recusa cartões de outros SKU',()=>{
  for(const delta of [
    {show_sell_data:{button_add_to_cart:false,price:true}},{available:false},{inStock:false},
    {promotional_actions:[{discount:'3x2'}]},{temporalDescription:'Exclusivo cartão'},
    {priceSpecification:{...milk.priceSpecification,price:'1,99'}},
    {priceSpecification:{...milk.priceSpecification,measurementUnitPrice:'1,05'}},
    {url:'/supermercado/B052020602301150-ferrero/'},{url:milk.url+'?x=3'},
    {preparation:{...milk.preparation,minQuantity:2}},{preparation:{...milk.preparation,saleType:'SALE_TYPE_PIECE'}},
    {presentation_detail_quantity:'150 ml'},{origin_id:'OTHER'},{seller_id:'002'},{requiresCard:true}
  ])assert.deepEqual(parseEci(page,fixture(delta)).offers,[],JSON.stringify(delta));
  for (const [a,b] of [['1,72 €','1,99 €'],['2,15 €','1,99 €'],['Adicionar','Indisponível'],['200 ml</span>','150 ml</span>'],
    ['btn-food-a2c-plp-B052020616600027','btn-food-a2c-plp-B052020616600097'],['Adicionar','Adicionar com cupão']])
    assert.deepEqual(parseEci(page,fixture().replace(a,b)).offers,[],a);
});
test('ECI: depósito separado e cruzado com o total e o cartão',()=>{
  const p={priceSpecification:{...milk.priceSpecification,sddr:{packaging_price:'0,40',total_price:'2,12'}}};
  const [offer]=parseEci(page,fixture(p)).offers;
  assert.equal(offer.depositRequired,true);assert.equal(offer.deposit,.4);assert.equal(offer.price,1.72);
  for(const html of [fixture(p).replace('2,12 €','2,30 €'),fixture(p).replace('0,40 €','0,30 €'),fixture(p).replaceAll('2,12','2,13')])
    assert.equal(parseEci(page,html).offers.length,0);
});
test('ECI: nunca executa scripts nem mistura referências geográficas, catálogos ou lojas',()=>{
  for(const change of [d=>d.delivery.center.identifier='520141',d=>d.delivery.isDefault=false,d=>d.locale='es_ES',d=>d.host='https://example.com',d=>d.plp.category_path='/outra/'])
    assert.throws(()=>parseEci(page,fixture({},change)));
  assert.throws(()=>parseEci(page,fixture().replace('{"viewData":','{"viewData":alert(1),')));
  assert.equal(parseEci(page,fixture({},d=>d.banner='SINAL').replace('SINAL','\\x3C')).offers.length,1);
});
test('ECI: só categorias HTTPS públicas e termina na primeira recusa da loja',async()=>{
  const plan=eciPages();
  assert.ok(plan.length>35);
  assert.equal(new Set(plan.map(p=>p.url)).size,plan.length);
  for(const p of plan)assert.match(p.url,/^https:\/\/www\.elcorteingles\.pt\/supermercado\/(?:[a-z][a-z0-9-]+\/){2,3}$/);
  let calls=0;
  const result=await collectEci({get:async()=>{calls++;throw Object.assign(new Error('HTTP 429'),{stopFeed:true});}});
  assert.equal(calls,1);assert.equal(result.failures.length,1);assert.equal(result.rows.length,0);
  const controller=new AbortController();controller.abort();
  await assert.rejects(collectEci({signal:controller.signal,get:async()=>fixture()}),{name:'AbortError'});
});
test('ECI: conserva a marca e a contagem visíveis, exige o preço por litro de todo o pack',()=>{
  const delta={description:milk.description.replace('Mimosa','MIMOSA')};
  assert.equal(parseEci(page,fixture(delta)).offers[0].brand,'Mimosa');
  // Se o preço por litro tiver sido calculado só para uma garrafa das quatro,
  // o tamanho real do pack de leite não está confirmado.
  const wrong={...milk.priceSpecification,measurementUnitPrice:'8,60'};
  assert.deepEqual(parseEci(page,fixture({priceSpecification:wrong})).offers,[]);
  const packCard={description:'Leite Meio Gordo Pack 4 200 ml - Mimosa',additional_product_descriptions:'Leite Meio Gordo Mimosa',
    presentation_detail_description:'Pack 4'};
  assert.equal(parseEci(page,fixture(packCard)).offers[0].quantity,'4 x 200 ml');
});
test('ECI: rejeita condições no cartão mesmo sem uma ação promocional estruturada',()=>{
  for(const term of ['cartão','oferta','grátis','exclusivo','cashback','cupão'])
    assert.equal(parseEci(page,fixture().replace('Adicionar','Adicionar · '+term)).offers.length,0);
});
test('ECI: recolha parcial guarda as observações reais, não tenta outros pedidos após um bloqueio',async()=>{
  let calls=0;
  const first=eciPages()[0];
  const result=await collectEci({get:async url=>{
    if(++calls===1){
      assert.equal(url,first.url);
      return fixture().replaceAll(path,new URL(first.url).pathname);
    }
    throw Object.assign(new Error('HTTP 403'),{stopFeed:true});
  }});
  assert.equal(calls,2);assert.equal(result.pages,1);assert.equal(result.rows.length,1);
  assert.equal(result.rows[0].capturedAt,result.lastRead);assert.equal(result.rows[0].sourceUrl,first.url);
  assert.equal(result.failures.length,1);
});
test('ECI: a última ficha visível também é um artigo, mesmo quando é a única da grelha',()=>{
  const html=fixture({type:'next',observer_id:'next-1'}).replace('id="item-1" data-type="item"','id="next-1" data-type="next"');
  assert.equal(parseEci(page,html).offers[0].sku,milk.id);
  assert.deepEqual(parseEci(page,html.replace('Adicionar','Indisponível')).offers,[]);
  assert.throws(()=>parseEci(page,html.replace('id="next-1"','id="item-1"')));
});
