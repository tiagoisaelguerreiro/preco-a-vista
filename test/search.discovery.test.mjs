// Isolated labels and offers; none of these are merchant observations.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchCatalog } from '../lib/search.mjs';

const ct={store:'continente',price:1};
const pd={store:'pingo-doce',price:2};
const au={store:'auchan',price:3};
const article=(id,name,pack,extra={})=>({id,name,pack,brand:'Campo Sul',offers:[ct],...extra});
const rows=[
  article('light','Leite Meio-Gordo UHT','1 L',{offers:[ct,pd],ean:'0001234567890'}),
  article('pack','Leite Meio Gordo','6 x 1 L',{offers:[pd]}),
  article('full','Leite Gordo','1 L',{offers:[au]}),
  article('whole','Leite Inteiro','1 L',{offers:[pd],brand:'Pingo Doce'}),
  article('skim','Leite Magro sem Lactose','1 L',{offers:[ct,{...pd,stale:true}]}),
  article('eggs','Ovos Classe L','12 un'),
  article('six','Ovos Classe M','6 un'),
  article('pasta','Esparguete N.º 3','500 g'),
  article('soda','Refrigerante Zero Açúcar','6 x 330 ml',{brand:'Vila-Sol'}),
  article('juice','Sumo de Laranja sem Açúcares Adicionados','1 L'),
  article('yog','Iogurte Grego Natural','4 x 125 g'),
  article('drink','Bebida Vegetal de Aveia','1 L'),
  article('bio','Maçã Biológica','1 kg',{category:'Fruta e legumes'}),
  article('veg','Cenoura','1 kg',{category:'Fruta e legumes'}),
  article('tuna','Atum ao Natural','120 g (escorrido: 78 g)'),
  article('sugar','Açúcar em Saquetas 50 Un','200 g'),
  article('cookies','Bolacha Maria sem Açúcar 2X200G','400 g'),
];
const lookup=(q,params={},products=rows)=>searchCatalog(products,{q,...params});
const ids=(q,params={},products=rows)=>lookup(q,params,products).items.map(p=>p.id).sort();

test('retailer names include all stocked brands without losing cheaper competitors',()=>{
  assert.deepEqual(ids('pingo doce'),['light','pack','whole']);
  assert.deepEqual(ids('leite do Pingo-Doce'),['light','pack','whole']);
  assert.deepEqual(ids('leite pingodoce',{comparable:1}),['light']);
  assert.deepEqual(ids('leite pingo doce',{stores:'auchan'}),[]);
  assert.deepEqual(ids('leite pingo doce',{brand:'Pingo Doce'}),['whole']);
  assert.deepEqual(ids('leite pingo doce continente'),['light']);
  assert.deepEqual(ids('leite auchan 1L'),['full']);
  const result=lookup('leite pingo doce');
  assert.equal(result.items[0].id,'whole');
  assert.equal(result.items.find(p=>p.id==='light').bestStore,'continente');
});
test('a single transparent typo correction never changes count, store, variant or barcode',()=>{
  const corrected=lookup('letie 1L');
  assert.equal(corrected.correction?.toLowerCase(),'leite 1l');
  assert.deepEqual(corrected.items.map(p=>p.id).sort(),['full','light','skim','whole']);
  assert.deepEqual(ids('leitw sem lactose 1L'),['skim']);
  assert.deepEqual(ids('iourte grego 4 x 125g'),['yog']);
  assert.deepEqual(ids('leitte pingo doce 6x1l'),['pack']);
  assert.deepEqual(ids('letie 6L'),[]);
  assert.deepEqual(ids('letie 1L',{store:'auchan'}),['full']);
  assert.deepEqual(ids('leite sem gluten'),[]);
  assert.deepEqual(ids('leite magro sem sal'),[]);
  assert.deepEqual(ids('leite zero lactosx'),[]);
  assert.deepEqual(ids('leite s/lactose'),['skim']);
  assert.equal(lookup('leite').correction??null,null);
  assert.deepEqual(ids('EAN: 0001 234 567 890'),['light']);
  assert.deepEqual(ids('GTIN 0001-234-567-891'),[]);
  assert.deepEqual(ids('0001234567891'),[]);
  assert.deepEqual(ids('magoo',{},[article('a','Magro','1 L'),article('b','Magoa','1 L')]),[]);
  assert.deepEqual(ids('caf',{},[article('a','Chá','1 L')]),[]);
});
test('Portuguese egg counts and shopping shorthand keep the requested pack intact',()=>{
  for(const q of ['ovos 12','12 ovos','uma dúzia de ovos','1 duzia ovos','dúzia de ovos','ovos L 12','12 ovos classe L'])assert.deepEqual(ids(q),['eggs'],q);
  for(const q of ['6 ovos','ovos 6','meia dúzia de ovos','ovos meia-dúzia'])assert.deepEqual(ids(q),['six'],q);
  assert.deepEqual(ids('12 ovos classe M'),[]);
  assert.deepEqual(ids('4 iogurtes de 125g'),['yog']);
  assert.deepEqual(ids('iogurte 125 g'),[]);
  assert.deepEqual(ids('sumo ou refrigerante de 1L'),[]);
  assert.deepEqual(ids('6 garrafas de 33 cl de refrigerante'),['soda']);
  assert.deepEqual(ids('leite mg 6x1L'),['pack']);
  assert.deepEqual(ids('pacote de leite 1l'),['full','light','skim','whole']);
  assert.deepEqual(ids('leite meio gordo 1l'),['light']);
  assert.deepEqual(ids('leite gordo'),['full','whole']);
  assert.deepEqual(ids('leite inteiro'),['full','whole']);
  assert.deepEqual(ids('leite magro 0% lactose'),['skim']);
});
test('high-recall aliases respect explicit product claims and unrelated prefixes',()=>{
  assert.deepEqual(ids('frutas'),['bio']);
  assert.deepEqual(ids('legumes'),['veg']);
  assert.deepEqual(ids('maçãs bio'),['bio']);
  assert.deepEqual(ids('cenouras'),['veg']);
  assert.deepEqual(ids('espar'),['pasta']);
  assert.deepEqual(ids('massa esparguete'),['pasta']);
  assert.deepEqual(ids('spaghetti'),['pasta']);
  assert.deepEqual(ids('leite de aveia'),['drink']);
  assert.deepEqual(ids('leite'),['full','light','pack','skim','whole']);
  assert.deepEqual(ids('vilasol 0'),['soda']);
  assert.deepEqual(ids('sem açúcar'),['cookies','soda']);
  assert.deepEqual(ids('zero açúcares'),['cookies','soda']);
  assert.deepEqual(ids('sem açúcares adicionados'),['juice']);
  assert.deepEqual(ids('massa',{},[article('a','Óleo de Massagem','100 ml')]),[]);
  assert.deepEqual(ids('agua sem gas',{},[article('a','Água com Gás sem Sabor','1 L')]),[]);
});
test('copied product names, secondary quantities and exact pack abbreviations round-trip',()=>{
  for(const r of rows)assert.ok(ids(r.name+' '+r.pack).includes(r.id),r.name);
  assert.deepEqual(ids('atum 120g escorrido 78g'),['tuna']);
  assert.deepEqual(ids('atum 120g escorrido 70g'),[]);
  assert.deepEqual(ids('açucar 50un 200g'),['sugar']);
  assert.deepEqual(ids('bolacha maria 2x200g'),['cookies']);
  assert.deepEqual(ids('bolacha maria 200g'),[]);
  assert.deepEqual(ids('6x1 L',{},[article('a','Leite 1 L','6 x 1 L')]),['a']);
  assert.deepEqual(ids('1 L',{},[article('a','Leite 1 L','6 x 1 L')]),[]);
});
test('more than 100 matches remain discoverable across all pages; no cross-query cache bleed',()=>{
  const products=Array.from({length:233},(_,i)=>article(String(i),'Iogurte Grego Natural','125 g',{offers:i%2?[ct,pd]:[ct],searchTerms:['Iogurte Clássico']}));
  const query={q:'iogurtes classicos',limit:100};
  const pages=[1,2,3].map(page=>searchCatalog(products,{...query,page}));
  assert.deepEqual(pages.map(r=>r.items.length),[100,100,33]);
  assert.equal(new Set(pages.flatMap(r=>r.items.map(p=>p.id))).size,233);
  assert.equal(pages[0].facets.stores.find(s=>s.id==='pingo-doce').count,116);
  products[1].searchTerms[0]='Iogurte Cremoso';
  products[1].offers=[{...ct,stale:true}];
  assert.equal(searchCatalog(products,query).total,232);
  assert.equal(searchCatalog(products,{q:'iogurte cremoso',fresh:true}).total,0);
  assert.equal(searchCatalog(products,{q:'iogurte cremoso'}).items[0].bestPrice,null);
});

test('typed retailer and selected shops intersect consistently with the displayed facet counts',()=>{
  const facet=lookup('leite pingo doce').facets.stores.find(s=>s.id==='continente');
  assert.equal(facet.count,1);
  assert.deepEqual(ids('leite pingo doce',{store:'continente'}),['light']);
  assert.equal(lookup('leite pingo doce',{store:'continente'}).items[0].offers.length,1);
});
test('invalid sizes and ambiguous variants do not silently broaden useful searches',()=>{
  for(const q of ['leite 0l','leite 0x1l','leite 6x0l','leite 6x1l x2','ovos 0','ovos 0 dúzias','ovos 1,5un'])assert.deepEqual(ids(q),[],q);
  assert.deepEqual(ids('leite 1 mg'),[]);
  assert.deepEqual(ids('leite 1L mg'),['light']);
  assert.deepEqual(ids('leite mg 1L'),['light']);
});
test('safe short typos, original spelling variants and fresh produce ranking',()=>{
  const products=[
    article('water','Água Mineral','1 L'),
    article('rice','Arroz Agulha','1 kg'),
    article('cola','Refrigerante Cola','1 L'),
    article('juice','Sumo de Fruta','1 L'),
    article('pear','Pera Rocha','1 kg',{category:'Fruta e legumes'}),
    article('tea','Ice Tea Pêssego','1 L'),
    article('tea2','Icetea Limão','1 L'),
  ];
  assert.deepEqual(ids('aroz',{},products),['rice']);
  assert.deepEqual(ids('auga',{},products),['water']);
  assert.deepEqual(ids('cola',{},products),['cola']);
  assert.deepEqual(ids('bola',{},products),[]);
  assert.deepEqual(ids('icetea',{},products),['tea','tea2']);
  assert.deepEqual(ids('ice tea',{},products),['tea','tea2']);
  assert.equal(lookup('fruta',{},products).items[0].id,'pear');
});

test('commercial pack overrides an indicative size or marketing count without hiding a pasted full label',()=>{
  const products=[
    article('fish','Dourada até 600g · Ao peso','1 kg'),
    article('paper','Papel Higiénico Compacto 6=12 Rolos','6 un'),
  ];
  for (const p of products) {
    assert.deepEqual(ids(p.name,{},products),[p.id]);
    assert.deepEqual(ids(p.name+' '+p.pack,{},products),[p.id]);
  }
  assert.deepEqual(ids('papel 12 rolos',{},products),[]);
  assert.deepEqual(ids('papel 6 rolos',{},products),['paper']);
  assert.deepEqual(ids('dourada 600g',{},products),[]);
  assert.deepEqual(ids('dourada 1kg',{},products),['fish']);
});
test('a known grocery word is never corrected to a different product; primary families lead incidental mentions',()=>{
  const products=[
    article('cherry','Cereja','1 kg',{category:'Fruta e legumes'}),
    article('melon','Melão','1 kg',{category:'Fruta e legumes'}),
    article('soap','Gel de Banho com Leite de Aveia','1 L',{category:'Higiene pessoal'}),
    article('milk','Bebida Vegetal de Aveia','1 L',{category:'Laticínios e ovos'}),
    article('gel','Gelado de Aveia','1 L',{category:'Congelados'}),
  ];
  assert.deepEqual(ids('cerveja',{},products),[]);
  assert.deepEqual(ids('mel',{},products),[]);
  assert.deepEqual(ids('gel',{},products),['soap']);
  assert.equal(lookup('leite aveia',{},products).items[0].id,'milk');
  assert.deepEqual(ids('higiene',{},products),['soap']);
  assert.deepEqual(ids('laticinios',{},products),['milk']);
  assert.deepEqual(ids('congelados',{},products),['gel']);
});

test('supplementary counts in verified alternate labels remain searchable but mismatched pack sizes do not leak',()=>{
  const products=[
    article('sugar','Açúcar Branco 125 Saquetas','750 g',{searchTerms:['Açúcar Branco 125Un']}),
    article('milk','Leite Magro','6x1 L',{searchTerms:['Leite Magro 1 L']}),
    article('tuna','Atum ao Natural','120 g (escorrido: 78 g)'),
  ];
  assert.deepEqual(ids('açúcar branco 125un',{},products),['sugar']);
  assert.deepEqual(ids('açúcar branco 125un 750g',{},products),['sugar']);
  assert.deepEqual(ids('leite magro 1l',{},products),[]);
  assert.deepEqual(ids('atum 78g',{},products),[]);
  assert.deepEqual(ids('atum escorrido 78g',{},products),['tuna']);
});
test('unconditional shop prices only; subtotal precision and availability match the basket',()=>{
  const products=[article('x','Bebida','1 L',{offers:[
    {...ct,price:1.55},{...ct,price:.5,requiresCard:true,observedAt:'2026-03-08T07:09:10Z'},
    {...pd,price:.31,verified:false},{...au,price:.21,requiresMembership:true},
    {store:'a',price:1.501},{store:'b',price:.01,conditional:true},{store:'c',price:.1,requiresCoupon:true},
  ]})];
  assert.equal(lookup('',{},products).items[0].bestPrice,1.55);
  assert.equal(lookup('',{},products).items[0].storeCount,1);
  assert.equal(lookup('',{comparable:true},products).total,0);
});
test('a simple fruit lookup starts with the fruit rather than a multi-store flavoured product',()=>{
  const products=[
    article('fresh','Pera Rocha · Ao peso','1 kg',{category:'Fruta e legumes'}),
    article('juice','Néctar de Pera Rocha','1 L',{category:'Bebidas',offers:[ct,pd,au]}),
  ];
  assert.deepEqual(lookup('peras',{},products).items.map(p=>p.id),['fresh','juice']);
  assert.deepEqual(ids('néctar pera',{},products),['juice']);
});

test('only primary produce words get a fresh boost; compact brands preserve their particles',()=>{
  const products=[
    article('pumpkin','Abóbora Manteiga · Ao peso','1 kg',{category:'Fruta e legumes'}),
    article('butter','Manteiga com Sal','250 g',{category:'Laticínios e ovos'}),
    article('oil','Azeite Virgem Extra','750 ml',{brand:'Margem da Serra'}),
  ];
  assert.equal(lookup('manteiga',{},products).items[0].id,'butter');
  assert.deepEqual(ids('margemdaserra',{},products),['oil']);
  assert.deepEqual(ids('azeite margemdaserra',{},products),['oil']);
});
