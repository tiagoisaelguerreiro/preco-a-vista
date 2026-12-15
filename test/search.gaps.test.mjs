// Isolated labels and artificial prices. Nothing here enters the live catalogue.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {searchCatalog} from '../lib/search.mjs';

const one={store:'one',price:2}, two={store:'two',price:1};
const row=(id,name,pack,extra={})=>({id,name,pack,brand:'Ferrero Rocher',offers:[one],...extra});
const items=[
  row('tree','Árvore de Bombons de Chocolate Ferrero Rocher','150 g'),
  row('mix','Bombons de Chocolate Collection Ferrero Rocher','175 g',{offers:[one,two]}),
  row('moments','Bombons Ferrero Rocher Moments','160 g'),
  row('bar','Tablete de Chocolate Ferrero Rocher','90 g'),
  row('plain','Bombons de Chocolate com Recheio de Creme e Avelã Ferrero Rocher','200 g',
    {searchTerms:['Bombons Ferrero Rocher 16 un']}),
  row('big','Bombons Ferrero Rocher Tipo 24','300 g'),
  row('other','Bombons de Chocolate Ferrero Collection','150 g',{brand:'Ferrero Collection'}),
  row('other2','Roches','100 g',{brand:'Casa'}),
];
const lookup=(q,params={},products=items)=>searchCatalog(products,{q,...params});
const ids=(...args)=>lookup(...args).items.map(p=>p.id);

test('a brand typo still resolves when the catalogue has unrelated Roches; only attested hits trigger correction',()=>{
  assert.equal(lookup('ferrero roches').correction,'ferrero rocher');
  assert.deepEqual(ids('ferrero roches'),ids('ferrero rocher'));
  assert.deepEqual(ids('ferreroroches'),ids('ferrero rocher'));
  assert.deepEqual(ids('roches'),['other2']);
  assert.equal(lookup('Ferrero Roches 914g').correction,null);
  assert.deepEqual(ids('Ferrero Roches 914g'),[]);
  assert.deepEqual(ids('ferrero roches',{stores:'missing'}),[]);
  assert.deepEqual(ids('ferrero roches',{},[...items,row('literal','Ferrero Roches','110 g',{brand:'Ferrero'})]),['literal']);
});

test('prefer plain bonbons without losing special editions, explicit sorting or package identity',()=>{
  for(const q of ['Ferrero Rocher','rocher ferrero','FERRÉRO-ROCHER','ferrerorocher','ferrero','ferrero roches','Rocher','ferrero roche','bombom ferrero']){
    assert.deepEqual(ids(q).slice(0,2).sort(),['big','plain'],q);
  }
  assert.deepEqual(ids('Ferrero Rocher').sort(),['bar','big','mix','moments','plain','tree']);
  assert.deepEqual(ids('Ferrero Rocher Collection'),['mix']);
  assert.deepEqual(ids('Ferrero roches árvore'),['tree']);
  assert.deepEqual(ids('ferrero rocher moments'),['moments']);
  assert.deepEqual(ids('ferrero rocher tablete'),['bar']);
  assert.deepEqual(ids('Ferrero roches 0,3kg'),['big']);
  assert.deepEqual(ids('Ferrero roches 2 x 100g'),[]);
  assert.equal(ids('Ferrero Rocher',{sort:'price'})[0],'mix');
  assert.deepEqual(ids('Ferrero Rocher',{comparable:1}),['mix']);
  assert.equal(ids('chocolates ferrero')[0],'plain');
});

test('unit counts must be present in labels, never calculated from weight or a model number',()=>{
  for(const q of ['16 bombons Ferrero Rocher','Ferrero Rocher 16','Ferrero Rocher 16 un','Ferrero roches 16 unidades 200g']){
    assert.deepEqual(ids(q),['plain'],q);
  }
  assert.deepEqual(ids('Ferrero Rocher 16 un 300g'),[]);
  assert.deepEqual(ids('Ferrero Rocher 24 un'),[]);
  assert.deepEqual(ids('Ferrero Rocher Tipo 24'),['big']);
  assert.deepEqual(ids('Ferrero Rocher 24'),['big']);
  assert.deepEqual(ids('Ferrero Rocher 200'),[]);
  assert.deepEqual(ids('Ferrero Rocher 914'),[]);
});

test('availability covers the full query, not the current page or excluded offers',()=>{
  const rows=[items[4],row('old','Bombons Ferrero Rocher','100 g',{offers:[{...two,stale:true}]}),
    row('club','Bombons Ferrero Rocher','375 g',{offers:[{...two,requiresCard:true}]})];
  const page2=lookup('ferrero roches',{limit:1,page:2},rows);
  assert.equal(page2.total,2);
  assert.equal(page2.currentTotal,1);
  assert.equal(page2.items[0].bestPrice,null);
  assert.equal(lookup('ferrero rocher',{stores:'two'},rows).currentTotal,0);
  assert.equal(lookup('ferrero rocher',{stores:'one'},rows).currentTotal,1);
  assert.equal(lookup('ferrero rocher 914g',{},rows).currentTotal,0);
});

test('a missing household product cannot turn into a similarly spelled unrelated item',()=>{
  const rows=[
    row('a','Salmão das Ilhas Faroé','300 g',{brand:''}),
    row('b','Creme de Avelãs','100 g',{brand:''}),
    row('c','Pão Padas','75 g',{brand:''}),
    row('d','Papel Higiénico Duas Folhas','6 un',{brand:''}),
    row('e','Água Mineral Caldas','1 L',{brand:''}),
    row('f','Batatas Fritas Lisas','150 g',{brand:''}),
    row('g','Papaia','1 kg',{brand:''}),
    row('h','Anti-Calcário','1 L',{brand:''}),
  ];
  for (const q of ['pilhas','velas','papas','rolhas','calças','lixas']) assert.deepEqual(ids(q,{},rows),[],q);
});

test('pet-food wording stays in pet articles and distinguishes food, species, texture and pack',()=>{
  const pet=(id,name,pack='1 kg')=>row(id,name,pack,{category:'Animais',brand:'QA'});
  const rows=[
    pet('dog','Alimento Seco para Cães'),
    pet('dog2','Comida Seca Cão','2 kg'),
    pet('cat','Comida Húmida Gato','80 g'),
    pet('cat2','Ração Seca para Gato'),
    pet('sand','Areia para Gatos','5 L'),
    row('drink','Achocolatado Cola Cao','400 g',{brand:'Cola Cao',category:'Mercearia'}),
  ];
  const find=q=>ids(q,{},rows).sort();
  for (const q of ['ração seca de cão','racao caes','cães','cão','comida para cão','alimento seco para cães']) assert.deepEqual(find(q),['dog','dog2'],q);
  assert.deepEqual(find('comida seca cão 2kg'),['dog2']);
  assert.deepEqual(find('rações para gatos'),['cat','cat2']);
  assert.deepEqual(find('ração seca gato'),['cat2']);
  assert.deepEqual(find('alimento húmido para gato'),['cat']);
  assert.deepEqual(find('ração húmida cão'),[]);
  assert.deepEqual(find('areia gatos'),['sand']);
  assert.deepEqual(find('cola cao'),['drink']);
});

test('half-fat M/Gordo is not whole milk',()=>{
  const rows=[row('a','Leite sem Lactose Luz M/Gordo','6 x 1 L',{brand:'Luz'}),
    row('b','Leite Meio-Gordo','1 L',{brand:'Luz'})];
  assert.deepEqual(ids('leite meio gordo sem lactose',{},rows),['a']);
  assert.deepEqual(ids('leite gordo',{},rows),[]);
  assert.deepEqual(ids('leite m/gordo 1L',{},rows),['b']);
});
