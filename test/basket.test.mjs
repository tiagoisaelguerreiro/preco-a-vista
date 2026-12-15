import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareBasket } from '../lib/basket.mjs';

// Like readCatalog: prices/deposits are euros per retail pack; stale is
// calculated by the catalogue (expiry, absence or age) before comparison.
const shops = ['a', 'b', 'c', 'd'];
const catalog = (...products) => ({
  stores: shops.map(id => ({id, name: 'Loja ' + id, stale: false})), products,
});
const product = (id, ...offers) => ({id, name: 'Produto ' + id, pack: '6 x 1 L', brand: 'Teste', offers});
const offer = (store, price, extra={}) => ({
  store, price, url: 'https://' + store + '.example/pack', stale: false,
  depositRequired: false, deposit: null, ...extra,
});
const item = (id, quantity=1) => ({id, quantity});
const row = (result, id) => result.stores.find(s => s.store === id);

test('cabaz: totais em cêntimos, quantidades repetidas, faltas e divisão real por loja', () => {
  const cat = catalog(
    product('leite', offer('a', 1.15), offer('b', 1.01), offer('c', 0.99)),
    product('arroz', offer('a', 1.19), offer('b', 1.89), offer('c', 0.25, {stale:true})),
  );
  const input = [{...item('leite', 2), price: 0.01}, item('arroz', 2), item('leite')];
  const before = JSON.stringify([cat, input]);
  const result = compareBasket(cat, input);
  assert.equal(JSON.stringify([cat, input]), before);
  assert.equal(result.quantity, 5);
  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].minPriceCents, 99);
  assert.equal(result.items[0].subtotalCents, 297);
  assert.equal(result.items[0].quantity, 3);
  assert.deepEqual(result.stores.map(s => s.store), ['a', 'b', 'c', 'd']);
  assert.equal(result.best.totalCents, 583);
  assert.equal(row(result, 'b').totalCents, 681);
  assert.deepEqual(result.winners, ['a']);
  assert.equal(row(result,'c').subtotalCents, 297);
  assert.equal(row(result,'c').totalCents, null);
  assert.deepEqual(row(result,'c').missing, ['arroz']);
  assert.deepEqual(row(result,'d').missing, ['leite', 'arroz']);
  assert.equal(result.mix.totalCents, 535);
  assert.equal(result.mix.savingsCents, 48);
  assert.deepEqual(result.mix.groups.map(g => [g.store, g.lines[0].id, g.totalCents]),
    [['a', 'arroz', 238], ['c', 'leite', 297]]);
});

test('cabaz: não substitui tamanhos nem usa promoções caducadas, condicionadas ou lojas inativas', () => {
  const cat = catalog(
    product('lata', offer('a', 2), offer('b', .01, {expired:true}), offer('c', .02, {requiresCard:true}), offer('d', .03)),
    {...product('lata-xl', offer('a', .9), offer('b', .99)), pack:'12 x 1 L'},
    product('pao', offer('b', 1.89)),
  );
  cat.stores[3].stale = true;
  const result = compareBasket(cat, [item('lata'), item('pao')]);
  assert.equal(result.best, null);
  assert.deepEqual(result.winners, []);
  assert.equal(result.mix.totalCents, 389);
  assert.equal(result.mix.savingsCents, null);
  assert.equal(result.mix.groups.length, 2);
  assert.deepEqual(row(result, 'b').missing, ['lata']);
  assert.deepEqual(row(result, 'a').missing, ['pao']);
});

test('cabaz: artigos sem cobertura nunca desaparecem nem dão totais enganosos', () => {
  const cat = catalog(product('ok', offer('a', .29)), product('velho',
    offer('a', .01, {stale:true}), offer('b', .1, {staleReason:'missing'}),
    offer('c', .02, {available:false}), offer('d', 1.341)));
  const result = compareBasket(cat, [item('ok', 3), item('velho'), item('apagado')]);
  assert.deepEqual(result.unavailable, ['velho','apagado']);
  assert.equal(result.items[2].unavailable, true);
  assert.equal(result.items[2].minPriceCents, null);
  assert.equal(result.best, null);
  assert.equal(result.mix, null);
  assert.equal(row(result, 'a').subtotalCents, 87);
  assert.equal(row(result, 'a').totalCents, null);
  assert.equal(result.quantity, 5);
});

test('cabaz: empate explícito e menor número de deslocações entre opções equivalentes', () => {
  const cat = catalog(product('x', offer('b', 1), offer('a', 1), offer('c', 1)),
    product('y', offer('c', 2), offer('b', 2), offer('d', 2)));
  const result = compareBasket(cat, [item('x'),item('y')]);
  assert.deepEqual(result.winners, ['b', 'c']);
  assert.equal(result.best.store, 'b');
  assert.equal(result.mix.groups.length, 1);
  assert.equal(result.mix.groups[0].store, 'b');
  assert.equal(result.mix.savingsCents, 0);
});

test('cabaz: depósitos por embalagem já incluem o multipack e alteram o melhor total a pagar', () => {
  const cat = catalog(product('pack', offer('a', 1.89, {depositRequired:true, deposit:.6}), offer('b', 2.19)));
  const result = compareBasket(cat, [item('pack', 3)]);
  const a = row(result, 'a');
  assert.equal(a.subtotalCents, 567);
  assert.equal(a.depositCents, 180);
  assert.equal(a.totalCents, 747);
  assert.equal(a.lines[0].depositCents, 180);
  assert.equal(a.lines[0].priceCents, 189);
  assert.equal(result.best.store, 'b');
  assert.equal(result.mix.totalCents, 657);
  assert.equal(result.mix.depositCents, 0);
});

test('cabaz: depósito não publicado não vale zero; sem falsa poupança', () => {
  const cat = catalog(product('pack', offer('a', 2.59, {deposit:.6}), offer('b', 2.59, {depositRequired:true})),
    product('lata', offer('a', .79, {deposit:.1}), offer('b', .79, {deposit:.1})));
  const result = compareBasket(cat, [item('pack'), item('lata',2)]);
  assert.equal(result.uncertain, true);
  assert.equal(result.best, null);
  assert.deepEqual(result.winners, []);
  assert.equal(row(result, 'b').knownDepositCents, 20);
  assert.equal(row(result, 'b').depositCents, null);
  assert.equal(row(result, 'b').totalCents, null);
  assert.equal(result.mix.uncertain, true);
  assert.equal(result.mix.totalCents, null);
  assert.equal(result.mix.savingsCents, null);
  const proven = compareBasket(catalog(product('pack', offer('a', 1, {deposit:.6}),
    offer('b', 1.70, {depositRequired:true}))), [item('pack')]);
  assert.equal(proven.uncertain, false);
  assert.equal(proven.best.totalCents, 160);
  assert.equal(proven.mix.totalCents, 160);
});

test('cabaz: vazio, quantidades, limites e pedidos malformados', () => {
  const cat = catalog();
  const empty = compareBasket(cat, []);
  assert.equal(empty.best, null);
  assert.deepEqual(empty.winners, []);
  assert.equal(empty.mix, null);
  assert.equal(empty.quantity, 0);
  for (const bad of [null, {}, [null], ['x'], [{}], [item('')], [item(' x ')], [item('<b>')], [item(5)],
    [item('x', 0)], [item('x', -1)], [item('x', 1.5)], [item('x', '2')], [item('x', Infinity)],
    [item('x', 100)], [item('x', 79), item('x', 21)], Array.from({length:101}, (_,i) => item('p'+i))]) {
    assert.throws(() => compareBasket(cat, bad), {name:'TypeError',statusCode:400,status:400});
  }
  assert.equal(compareBasket(cat, Array.from({length:100}, (_,i) => item('p'+i, 99))).quantity, 9900);
});

test('cabaz: peso de referência explícito, não confundir com pacote de 1 kg', () => {
  const cat = catalog(
    {...product('peso', offer('a', 1.49)), name:'Maçã · Ao peso', pack:'1 kg'},
    {...product('saco', offer('a', 1.99)), name:'Maçã em saco', pack:'1 kg'},
  );
  const result = compareBasket(cat, [item('peso',2), item('saco')]);
  assert.deepEqual(result.items.map(x => x.weightReference), [true, false]);
  assert.deepEqual(result.mix.groups[0].lines.map(x => x.weightReference), [true, false]);
  assert.equal(result.best.totalCents, 497);
});

test('cabaz: mesmos critérios de disponibilidade que a pesquisa, uma só oferta por loja', () => {
  const cat = catalog(product('p',
    offer('a', 0.1, {availability:'Esgotado'}), offer('b', 0.2, {availability:'Out of stock'}),
    offer('c', 0.3, {requiresMembership:true}),
    offer('d', 1.79, {observedAt:'2026-03-08T07:09:10Z',deposit:0}),
    offer('d', 0.4, {observedAt:'2026-03-08T06:09:10Z'}),
  ));
  const result = compareBasket(cat, [item('p')]);
  assert.equal(result.best.store, 'd');
  assert.equal(result.best.totalCents, 179);
  assert.equal(result.best.lines.length, 1);
  assert.equal(result.items[0].minPriceCents, 179);
});

// Every possible set of participating shops for three items. Compare with
// a brute-force assignment of all three lines, including equal prices.
test('cabaz: 4096 matrizes de disponibilidade, resultado mínimo contra todas as combinações', () => {
  const items = [item('p0'), item('p1',2), item('p2',3)];
  for (let matrix=0; matrix<4096; matrix++) {
    const prices = items.map((x, i) => shops.map((store, j) =>
      matrix & (1 << (4*i+j)) ? 100 + (matrix + i*j + 2*j) % 3 : Infinity));
    const cat = catalog(...prices.map((list, i) => product('p'+i, ...list.flatMap((p,j) =>
      Number.isFinite(p) ? [offer(shops[j], p/100)] : []))));
    const r = compareBasket(cat,items);
    let minCost=Infinity, stops=Infinity, single=Infinity;
    for (let x=0; x<4; x++) for (let y=0; y<4; y++) for (let z=0; z<4; z++) {
      const cost = prices[0][x] + 2*prices[1][y] + 3*prices[2][z];
      if (x===y && y===z) single = Math.min(single,cost);
      if (cost < minCost) {minCost=cost; stops=Infinity;}
      if (cost === minCost && cost < Infinity) stops=Math.min(stops,new Set([x,y,z]).size);
    }
    assert.equal(r.best?.totalCents ?? Infinity, single);
    assert.equal(r.mix?.totalCents ?? Infinity, minCost);
    assert.equal(r.mix?.groups.length ?? Infinity, stops);
  }
});

test('cabaz: preços de referência regionais continuam visíveis mas não ganham nem entram na combinação',()=>{
 const a={id:'a',name:'A',stale:false};const b={id:'b',name:'B',stale:false,regionalOnly:true,scope:'Lisboa'};
 const products=[product('leite',offer('a',1.25),offer('b',.89,{regionalOnly:true})),product('arroz',offer('b',1.49,{regionalOnly:true}))];
 const cat={stores:[a,b],products};
 const complete=compareBasket(cat,[item('leite')]);
 assert.deepEqual(complete.winners,['a']);assert.equal(complete.best.totalCents,125);assert.equal(complete.mix.totalCents,125);
 assert.equal(row(complete,'b').reference,true);assert.equal(row(complete,'b').totalCents,89);
 assert.equal(complete.items[0].minPriceCents,125);
 const missing=compareBasket(cat,[item('arroz')]);
 assert.equal(missing.best,null);assert.equal(missing.mix,null);assert.deepEqual(missing.referenceOnly,['arroz']);
 assert.equal(missing.items[0].referenceOnly,true);assert.equal(missing.items[0].minPriceCents,149);
 assert.equal(row(missing,'b').lines[0].priceCents,149);
});
