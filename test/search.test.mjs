// Deliberately isolated unit-test fixtures, never used to seed user-visible data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSearch, searchCatalog } from '../lib/search.mjs';

const day = '2026-03-08T07:09:10Z';
const old = '2026-03-06T07:00:00Z';
const label = {'loja-a':'Loja A','loja-b':'Loja B','loja-c':'Loja C'};
const offer = (store,price,fields={}) => ({
  store, storeName:label[store], price, observedAt:day, stale:false, previousPrice:null,
  unitPrice:null, unit:null, history:[], ...fields,
});
const a = (price, fields={}) => offer('loja-a', price, fields);
const b = (price, fields={}) => offer('loja-b', price, fields);
const c = (price, fields={}) => offer('loja-c', price, fields);
const item = (id,name,pack,offers,props={}) => ({
  id,name,pack,offers,category:'Bebidas',brand:'',ean:null,...props,
});
const milk = item('mid','Leite Meio-Gordo UHT','1 L',[
  c(.12,{stale:true,observedAt:old,previousPrice:3}),
  b(1.02,{unitPrice:1.02,unit:'L'}),
  a(.91,{unitPrice:.91,unit:'L',previousPrice:.95,history:[{date:'2026-03-07',price:.95}]}),
],{brand:'São Lourenço',category:'Laticínios e Ovos',ean:'0001234567890'});
const milkPack = item('six','Leite Meio-Gordo UHT','6 x 1 L',[a(5.1,{unitPrice:.85,unit:'L'})],
  {brand:'São Lourenço',category:'Laticínios e Ovos'});
const tea = item('tea','Chá Gelado Limão','1,50 L',[a(1.8,{unitPrice:1.2,unit:'L'}),c(1.8,{unitPrice:1.2,unit:'L'})],
  {brand:'Vale-Sol'});
const inactive = item('gone','Água Mineral','500 ml',[
  a(.4,{stale:true,observedAt:old}), b(.2,{available:false,observedAt:old}), c(.3,{availability:'Esgotado'}),
]);
const rice = item('rice','Arroz Agulha','500 g',[a(1.11,{unitPrice:2.22,unit:'kg'}),b(1.35,{unitPrice:2.7,unit:'kg'})],
  {category:'Mercearia',brand:'Arroz & Grão'});
const olive = item('olive','Azeite Virgem Extra','750 ml',[b(4.5,{unitPrice:6,unit:'L'}),a(5.4,{unitPrice:7.2,unit:'L'})],
  {category:'Mercearia'});
const catalog = {updatedAt:day,stores:Object.entries(label).map(([id,name])=>({id,name})),
  products:[milk,milkPack,tea,inactive,rice,olive]};
const search = (params={},data=catalog) => searchCatalog(data,params);
const ids = (q,params={}) => search({q,...params}).items.map(x=>x.id);
test('Portuguese diacritics, word order, punctuation, brand and plurals',()=>{
  assert.equal(normalizeSearch('  CAFÉ São-cão!  '),'cafe sao cao');
  assert.deepEqual(ids('  cHa    lImAo '),['tea']);
  assert.deepEqual(ids('limões gelado'),['tea']);
  assert.deepEqual(ids('CHA gel'),['tea']);
  assert.deepEqual(ids('ValeSol'),['tea']);
  assert.deepEqual(ids('leites sao lourenco').sort(),['mid','six']);
  assert.deepEqual(ids('leite de sao lourenco meio gordo').sort(),['mid','six']);
  assert.deepEqual(ids('leite SEM lactose'),[]);
  assert.deepEqual(ids('mercearia'),[]); // category does not make irrelevant products match
});
test('exact EAN search preserves leading zeroes; full EAN never matched as loose tokens',()=>{
  assert.deepEqual(ids('0001234567890'),['mid']);
  assert.deepEqual(ids('0001-234 567 890'),['mid']);
  assert.deepEqual(ids('0001234567891'),[]);
  assert.deepEqual(ids('1234567890'),[]);
});
test('PT and international pack notation; do not merge multiples with singles',()=>{
  assert.deepEqual(ids('leite 1L'),['mid']);
  assert.deepEqual(ids('leite 6×1litro'),['six']);
  assert.deepEqual(ids('6 x 1000 ml'),['six']);
  assert.deepEqual(ids('0,5 kg'),['rice']);
  assert.deepEqual(ids('500 gr'),['rice']);
  assert.deepEqual(ids('1500ml'),['tea']);
  assert.deepEqual(ids('1.5 litros LImão'),['tea']);
  assert.deepEqual(ids('75 cl'),['olive']);
  assert.deepEqual(ids('azeite 750 g'),[]);
  assert.deepEqual(ids('6 L'),[]);
});
test('fresh-only and correctly rounded savings, stale excluded even if cheaper',()=>{
  const [rec] = search({q:'0001234567890'}).items;
  assert.equal(rec.minPrice,.91);
  assert.equal(rec.maxPrice,1.02);
  assert.equal(rec.savings,.11);
  assert.equal(rec.bestStore,'loja-a');
  assert.equal(rec.unitPrice,.91);
  assert.equal(rec.unit,'L');
  assert.equal(rec.storeCount,2);
  assert.equal(rec.stale,false);
  assert.deepEqual(rec.offers.map(x=>x.store),['loja-a','loja-b','loja-c']);
  assert.deepEqual(rec.offers[0].history,[{date:'2026-03-07',price:.95}]);
  assert.equal(search({q:'chá'}).items[0].savings,0);
});
test('stale-only keeps historical observations but no live recommendation',()=>{
  const [historical]=search({q:'agua'}).items;
  assert.equal(historical.stale,true);
  assert.ok(historical.offers.every(o=>o.stale));
  assert.equal(historical.storeCount,0);
  assert.equal(historical.minPrice,null);
  assert.equal(historical.maxPrice,null);
  assert.equal(historical.bestPrice,null);
  assert.equal(historical.bestStore,null);
  assert.equal(historical.savings,0);
  assert.deepEqual(ids('agua',{fresh:'1'}),[]);
  assert.deepEqual(ids('leite',{stores:'loja-c',comparable:true}),[]);
  assert.deepEqual(ids('leite',{stores:'loja-c',promo:1}),[]);
  assert.equal(search({sort:'price'}).items.at(-1).id,'gone');
});
test('drop is a fresh previous observation, not an arbitrary discount field',()=>{
  assert.deepEqual(ids('',{promo:1}),['mid']);
  assert.deepEqual(ids('leite',{stores:'loja-b',promo:1}),[]);
  assert.equal(search({promo:'true'},[item('f','Fixture','1kg',[a(1,{regularPrice:3})])]).total,0);
});
test('a retailer cannot count twice; newest price wins; invalid prices ignored',()=>{
  const goods=[item('single','Fixture','1 un.',[
    a(0),a(-1),a(1,{observedAt:old}),a(2),a(.3,{stale:true}),c(NaN),b(null),c(Infinity),
  ])];
  const [p]=search({},goods).items;
  assert.equal(p.storeCount,1);
  assert.equal(p.minPrice,2);
  assert.equal(p.offers.length,1);
  assert.equal(search({comparable:1},goods).total,0);
  assert.equal(search({},[item('empty','None','1 un.',[a(0)])]).total,0);
});
test('store selection changes best store, price, gap and comparison count',()=>{
  const [p]=search({q:'1 L',stores:'loja-b'}).items;
  assert.equal(p.minPrice,1.02); assert.equal(p.bestStore,'loja-b'); assert.equal(p.maxPrice,1.02);
  assert.equal(p.storeCount,1); assert.equal(p.savings,0);
  assert.deepEqual(ids('leite',{stores:'loja-a,loja-b',comparable:1}),['mid']);
  assert.deepEqual(ids('leite',{store:'loja-a,loja-c',comparable:1}),[]);
  assert.deepEqual(ids('leite',{stores:'sem-loja'}),[]);
  assert.equal(search(new URLSearchParams('store=loja-b&store=loja-a&comparable=1')).total,3);
  assert.deepEqual(ids('',{category:'laticinios-e-ovos'}).sort(),['mid','six']);
  assert.deepEqual(ids('',{category:'Laticínios e Ovos',brand:'São Lourenço'}).sort(),['mid','six']);
  assert.deepEqual(ids('',{ids:'rice,tea'}).sort(),['rice','tea']);
});
test('facets are disjunctive and based on the full result, not the current page',()=>{
  const r=search({q:'leite',stores:'loja-b',category:'laticinios-e-ovos',limit:1});
  assert.equal(r.total,1);
  assert.equal(r.facets.stores.find(x=>x.id==='loja-a').count,2);
  assert.equal(r.facets.stores.find(x=>x.id==='loja-b').count,1);
  assert.equal(r.facets.categories.find(x=>x.id==='laticinios-e-ovos').count,1);
  assert.equal(r.updatedAt,day);
});
test('sort modes keep units separate; pagination clamps without duplicates',()=>{
  assert.deepEqual(ids('',{sort:'price'}),['mid','rice','tea','olive','six','gone']);
  assert.deepEqual(ids('',{sort:'savings'}).slice(0,3),['olive','rice','mid']);
  assert.deepEqual(ids('',{sort:'unit',unit:'l'}),['six','mid','tea','olive']);
  const pages = [1,2,3].map(page=>search({page,limit:2}));
  assert.deepEqual(pages.flatMap(p=>p.items.map(t=>t.id)),ids(''));
  assert.equal(pages[0].pages,3);
  assert.equal(search({page:999,limit:2}).page,3);
  assert.equal(search({limit:-5}).limit,24);
  assert.equal(search({limit:1e6}).limit,100);
});
test('no mutation or accidental catalogue-wide match on query syntax',()=>{
  const copy=structuredClone(catalog);
  for(const q of ['!!!','.*','((**))','\u0302','-','(a+)+$','[9]','  Ω️']) assert.deepEqual(ids(q),[]);
  assert.deepEqual(search({q:'---',limit:2}).items,[]);
  assert.equal(search(new URLSearchParams('q=%C3%A1gua')).total,1);
  assert.equal(search({},null).total,0);
  assert.deepEqual(catalog,copy);
});

test('retailer-specific pack notations, GTIN padding and named units',()=>{
  const packs=['1 L x 6','6un x 100cl','6*1000 ml','6 x 1 litro'];
  for (const pack of packs) {
    const rows=[item('x','Bebida',pack,[a(1)])];
    assert.equal(search({q:'6x1l'},rows).total,1,pack);
    assert.equal(search({q:'1 L'},rows).total,0,pack);
  }
  assert.deepEqual(ids('00001234567890'),['mid']);
  const rows=[item('det','Detergente','30 doses',[a(1)]), item('pap','Papel','30 rolos',[a(1)]),
    item('caf','Café','30 cápsulas',[a(1)]),item('tea','Chá cápsulas','30 un.',[a(1)])];
  assert.deepEqual(search({q:'30 capsulas'},rows).items.map(p=>p.id).sort(),['caf','tea']);
  assert.deepEqual(search({q:'papel 30 rolo'},rows).items.map(p=>p.id),['pap']);
  assert.deepEqual(search({q:'detergente 30 doses'},rows).items.map(p=>p.id),['det']);
  assert.equal(search({q:'30 und'},rows).total,4);
  assert.equal(search({q:'30 uds'},rows).total,4);
  assert.equal(search({q:'30 un.'},rows).total,4);
  assert.equal(search({q:'30 u'},rows).total,4);
});

test('quantity searches permit normal Portuguese packaging words, not stray symbols',()=>{
  assert.equal(normalizeSearch('*** × *'),'');
  assert.deepEqual(ids('pack de 6x1L de leite'), ['six']);
  assert.deepEqual(ids('leite embalagem 1 litro'), ['mid']);
  assert.deepEqual(ids('leite pack de 6'), ['six']);
  assert.deepEqual(ids('leite pack de 1'), []);
  assert.deepEqual(ids('leite pack de 5'), []);
  assert.deepEqual(ids('leite pack 6 unidades'), ['six']);
  assert.deepEqual(ids('leite pack de 6 6L'), []);
  assert.deepEqual(ids('leite 6*1L'), ['six']);
});
test('expired or missing status always prevents a current comparison',()=>{
  const rows=[item('x','Bebida','1L',[
    a(.2,{expired:true,previousPrice:1}), b(.3,{staleReason:'missing'}), c(1),
  ])];
  assert.equal(search({comparable:1},rows).total,0);
  assert.equal(search({promo:1},rows).total,0);
  assert.equal(search({},rows).items[0].bestPrice,1);
});

test('stocking list bulk lookup returns all 50 full-length IDs',()=>{
  const rows=Array.from({length:50},(_,i)=>item(String(i).padStart(20,'0'),'Produto','1 L',[a(2)]));
  const params=new URLSearchParams({ids:rows.map(p=>p.id).join(','),limit:'50'});
  assert.equal(search(params,rows).total,50);
});
test('broad searches prioritize close text matches with real comparison options',()=>{
  const rows=[
    item('single','Água sem Gás','1,5 L',[a(1)]),
    item('pair','Água sem Gás Garrafão','5 L',[a(2),b(3)]),
    item('lower','Água com Gás Limão','300 ml',[a(1),b(2),c(3)]),
  ];
  assert.equal(search({q:'água sem gás'},rows).items[0].id,'pair');
  assert.equal(search({q:'água sem gás',sort:'price'},rows).items[0].id,'single');
  assert.equal(search({q:'água sem gás',store:'loja-a'},rows).items[0].id,'single');
  assert.equal(search({q:'água com gás'},rows).items[0].id,'lower');
});
test('do not mix opposite product claims or unrelated Portuguese word prefixes',()=>{
  const rows=[
    item('sal','Manteiga Light com Sal sem Lactose','125 g',[a(2)]),
    item('sem','Manteiga sem Sal','125 g',[b(2)]),
    item('gas','Água com Gás sem Sabor','1 L',[a(1)]),
    item('zero','Refrigerante Zero Açúcar Zero Cafeína','1 L',[a(2)]),
    item('cha','Chá Verde','100 g',[c(2)]),
    item('coffee','Café Lote Chávena','250 g',[c(2)]),
    item('nata','Nata para Bater','200 ml',[c(2)]),
    item('christmas','Bolachas de Natal','250 g',[c(2)]),
    item('salt','Arroz Agulha','1 kg',[c(2)],{brand:'Salinas'}),
  ];
  const find=q=>search({q},rows).items.map(p=>p.id);
  assert.deepEqual(find('manteiga sem sal'),['sem']);
  assert.deepEqual(find('manteiga s/ sal'),['sem']);
  assert.deepEqual(find('manteiga c/ sal'),['sal']);
  assert.deepEqual(find('agua sem gas'),[]);
  assert.deepEqual(find('água com gás'),['gas']);
  assert.deepEqual(find('sem açúcar'),['zero']);
  assert.deepEqual(find('sem cafeina'),['zero']);
  assert.deepEqual(find('zero'),['zero']);
  assert.deepEqual(find('café'),['coffee']);
  assert.deepEqual(find('cha'),['cha']);
  assert.deepEqual(find('natas'),['nata']);
  assert.deepEqual(find('sal').sort(),['sal','sem']);
});
test('alternate public names count as matching phrases, even if the primary label is shorter',()=>{
  const rows=[
    item('multi','Água com Gás','6x330ml',[a(1),b(1),c(1)],{brand:'Casa Azul',searchTerms:['Água com Gás Casa Azul']}),
    item('pair','Água com Gás Casa Azul PET','6x330ml',[a(1),b(1)],{brand:'Casa Azul'}),
  ];
  assert.equal(search({q:'casa 6x330ml'},rows).items[0].id,'multi');
});
