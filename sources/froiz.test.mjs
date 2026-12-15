import test from 'node:test';
import assert from 'node:assert/strict';
import {collectFroiz,parseFroizPage} from './froiz.mjs';

const origin='https://loja.froiz.com', path='/natal/bombons', at='2026-12-15T16:12:00.000Z';
const name='Bombons Ferrero Rocher T-30 375 g', slug='5794-bombons-ferrero-rocher-t-30-375-g';
const discount={type:'C',slug:'discount',code:null,quantity:null,order:null,description:'Poupe',
  price:8.24,date_from:'2026-12-03',date_to:'2026-12-16',discount_percentage:null};
const product={name,slug,id:5794,category_slug:'natal',section_slug:'bombons',brand_name:'Ferrero',
  enabled:true,age_control:false,external_logistics:false,fractional:false,per_unit:false,
  max_items:30,max_items_no_coverage:25,returnable_deposit:0,is_returnable:false,
  measurement_unit:'kg',measurement_unit_ratio:'0.375',unit_price:21.9733,
  price:8.24,price_before:10.95,base_price:'10.95',order_price:8.24,price_by_unit:null,offer:discount};

// Miniatura do contrato SSR. Os valores são índices, não código executável.
function fixture(patch={},number=1,menu=false){
  const item={...product,...patch};
  const here=menu?'/':path+(number===1?'':'?page='+number);
  const a=[{}],add=x=>a.push(x)-1;
  function pack(x) {
    if(Array.isArray(x))return add(x.map(pack));
    if(!x||typeof x!=='object')return add(x);
    return add(Object.fromEntries(Object.entries(x).map(([k,v])=>[k,pack(v)])));
  }
  const tree={categories:{productCategories:[{slug:'natal',sections:[{slug:'bombons'},{slug:'../x'}]}]},
    productSearch:{products:[item],stats:{pageNumber:number,productsInPage:1,productsPerPage:1,totalPages:2,productTotal:2}}};
  a[0]={path:add(here),serverRendered:add(true),pinia:add(['Reactive',pack(tree)])};
  const ld={'@type':'ItemList',numberOfItems:1,itemListElement:[{'@type':'ListItem',position:number,url:origin+'/product/'+item.slug,name:item.name}]};
  return '<html lang="pt-PT"><link rel="canonical" href="'+origin+here+'"><a href="/natal">Natal</a>'+
    '<script type="application/json" id="__NUXT_DATA__">'+JSON.stringify(a)+'</script>'+
    '<script type="application/ld+json" data-hid="ld-ItemList">'+JSON.stringify(ld)+'</script>'+
    '<article class="product-card" data-product-id="'+item.id+'"><span>'+(item.offer?'Poupe':'')+'</span>'+
    '<a href="/product/'+item.slug+'">'+item.name+'</a><span>8,24 €</span>'+
    '<span class="line-through">10,95 €</span><div>21,97 € /kg</div>un '+
    '<button type="button">Adicionar ao carrinho</button></article><a href="'+path+'?page=2">2</a></html>';
}
const parse=(html,stamp=at)=>parseFroizPage(html,origin+path,stamp);
test('Froiz: produto, SKU, preço visível e validade diária verificados separadamente',()=>{
  const {rows:[r],seen,next}=parse(fixture());
  assert.equal(seen,1);assert.equal(next,origin+path+'?page=2');
  assert.equal(r.store,'froiz');assert.equal(r.sku,'5794');assert.equal(r.quantity,'375 g');
  assert.equal(r.price,8.24);assert.equal(r.pricePerUnit,21.97);assert.equal(r.unit,'kg');
  assert.equal(r.url,origin+'/product/'+slug);assert.equal(r.capturedAt,at);
  assert.equal(r.validUntil,'2026-12-15');assert.equal(r.brand,'Ferrero');
  assert.equal(r.name,'Bombons Ferrero Rocher T-30');
  assert.equal(parse(fixture(),'2026-12-17T00:01:00Z').rows.length,0);
  assert.equal(parse(fixture().replace('?page=2','?page=2&extra=1')).next,null);
});
test('Froiz: rejeita preço divergente, oferta condicionada, indisponibilidade, peso incerto ou URL trocado',()=>{
  for(const patch of [{enabled:false},{max_items:0},{age_control:true},{is_returnable:true},{returnable_deposit:.1},
    {order_price:12},{per_unit:true},{fractional:true},{unit_price:19.97},{measurement_unit_ratio:'0.500'},
    {offer:{...discount,quantity:2}},{offer:{...discount,code:'cupao'}},{offer:{...discount,type:'?'}},
    {offer:{...discount,date_from:'2026-12-20'}},{offer:{...discount,date_from:'2026-02-31'}},{slug:'2-outro'}])
    assert.equal(parse(fixture(patch)).rows.length,0,JSON.stringify(patch));
  for (const [needle,value] of [['8,24 €','8,20 €'],['21,97','11,58'],['<button ','<button disabled '],
    ['Poupe</span>','Com cartão</span>'],['Adicionar ao carrinho','Esgotado'],['href="/product/','href="//fraude/']])
    assert.equal(parse(fixture().replace(needle,value)).rows.length,0,needle);
  assert.throws(()=>parse(fixture({},2)),/Formato/);
  assert.throws(()=>parse('<html>indisponível</html>'),/Formato/);
});
test('Froiz: embalagem múltipla normal sem promoção e hora de verão em Lisboa',()=>{
  const p={name:'Leite Mimosa sem lactose meio-gordo 4x200 ml',id:101,slug:'101-leite-mimosa-4x200ml',
    measurement_unit:'l',measurement_unit_ratio:'0.800',brand_name:'Mimosa',unit_price:2.6125,
    order_price:2.09,price:2.09,base_price:'2.09',price_before:null,offer:null};
  const html=fixture(p).replace('8,24 €','2,09 €').replace('<span class="line-through">10,95 €</span>','').replace('21,97 € /kg','2,61 € /l');
  const r=parse(html,'2026-07-14T23:10:00Z').rows[0];
  assert.equal(r.validUntil,'2026-07-15');assert.equal(r.quantity,'4 x 200 ml');assert.equal(r.unit,'L');
  assert.equal(r.price,2.09);assert.equal(r.pricePerUnit,2.61);
  assert.equal(r.name,'Leite Mimosa sem lactose meio-gordo');
});
test('Froiz: leitor comum só visita menu, secção aprovada e página seguinte indicada; pára na recusa e no cancelamento',async()=>{
  const urls=[];
  const open=async host=>{
    assert.equal(host,origin);
    return async url=>{
      urls.push(url);
      if(url===origin+'/')return fixture({},1,true);
      if(url===origin+path)return fixture();
      throw Object.assign(new Error('HTTP 429'),{stopFeed:true});
    };
  };
  const result=await collectFroiz(undefined,open);
  assert.deepEqual(urls,[origin+'/',origin+path,origin+path+'?page=2']);
  assert.equal(result.seen,1);assert.equal(result.failures.length,1);
  await assert.rejects(collectFroiz(AbortSignal.abort(),open),{name:'AbortError'});
});
