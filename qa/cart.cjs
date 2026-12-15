'use strict';
const assert=require('node:assert/strict');
const {get,id}=require('./fixture.cjs');
const {active,known,oracle,post}=require('./basket.cjs');
const {photo}=require('./details.cjs');

const waitCount=(page,n)=>page.waitForFunction(count=>Number(document.querySelector('#cart-count')?.textContent)===count,n);
const waitText=(page,selector,content)=>page.waitForFunction(([selector,content])=>document.querySelector(selector)?.innerText.includes(content),[selector,content]);
const waitTotal=(page,amount)=>waitText(page,'#basket-best',amount);
const basketRow=k=>'#basket .basket-line[data-id="'+k+'"]';
const cardById=k=>'#results article.product[data-id="'+k+'"]';
const euro=c=>(c/100).toFixed(2).replace('.',',');
async function cart(page,origin,log,tools){
 const {mobile,open,search,layout,shot,axe,text,list}=tools;
 const tag=mobile?'cart-mobile':'cart-desktop';
 const click=el=>mobile?el.tap():el.click();
 const action=s=>click(page.locator(s).first());
 const catalog=await get(origin,'/api/catalog');
 const key=n=>catalog.products.find(x=>x.ean===id(n)).id;
 const row=n=>basketRow(key(n));
 const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('precoavista.carrinho.v1')||'[]'));
 const close=async()=>{await action('#basket [data-close]');await page.locator('#basket[open]').waitFor({state:'hidden'});};
 const show=async()=>{await action('#cart');await page.locator('#basket[open]').waitFor();};
 await open(page,origin);await search(page,'cafe 250g',1);
 const article=page.locator(list).first();
 assert.equal(await article.getAttribute('data-id'),key(1));
 await photo(page,article,{click,layout,log,shot,tag});
 await action('#detail [data-detail-step="1"]');
 await page.locator('#detail [data-add][data-quantity="2"]').waitFor();
 await action('#detail [data-add]');
 await waitCount(page,2);
 await action('#detail [data-view-basket]');
 await waitTotal(page,'6,50');
 await close();
 if(await page.locator('#detail[open]').count())await action('#detail [data-close]');
 await search(page,'sumo 6x330ml',1);
 await action(cardById(key(11))+' [data-add]');
 await waitCount(page,3);await show();
 await waitTotal(page,'9,55');
 assert.match(await text(page,'#basket-best'),/Continente/i);
 const adjust=async op=>action(row(11)+' [data-'+op+']');
 let delayed=false;
 await page.route('**/api/basket',async route=>{
   if(!delayed){delayed=true;await new Promise(r=>setTimeout(r,300));}
   await route.continue().catch(()=>{});
 });
 const sent=page.waitForRequest(r=>r.url().endsWith('/api/basket'));
 await adjust('increase');await waitCount(page,4);await sent;
 await adjust('increase');await waitCount(page,5);
 await waitTotal(page,'15,23');await page.waitForTimeout(330);
 assert.ok(delayed);assert.match(await text(page,'#basket-best'),/15,23/);
 log.ignoredOldBasket=true;
 await adjust('decrease');await waitCount(page,4);
 await waitTotal(page,'12,48');
 await adjust('increase');await waitCount(page,5);
 await waitTotal(page,'15,23');
 await waitText(page,'#basket-mix','14,75');
 assert.match(await text(page,'#basket-best'),/Pingo Doce/i);
 assert.match(await text(page,'#basket-mix'),/0,48/);
 assert.match(await text(page,'#basket'),/1,80/);
 assert.doesNotMatch(await text(page,'#basket'),/1,75/);
 assert.equal(await page.locator('#basket .basket-line').count(),2);
 log.best=await text(page,'#basket-best');log.mixed=await text(page,'#basket-mix');
 await shot(page,tag+'-filled');await layout(page,'filled',log);await axe(page,'cart',log);
 const mixed='#basket-mix .mix-lines';
 await action(mixed+' summary');
 const divided=await text(page,mixed);
 assert.match(divided,/Continente.+Café Moído Seleção.+Pingo Doce.+Sumo de Romã/i);
 assert.match(divided,/6,50/);assert.match(divided,/8,25/);
 await layout(page,'split',log);await shot(page,tag+'-split');await axe(page,'split',log);
 const lidl='#basket .store-basket[data-shop="lidl"]';
 if(!await page.locator(lidl).evaluate(d=>d.open))await action(lidl+' summary');
 const unavailable=await text(page,lidl);log.partial=unavailable;
 assert.match(unavailable,/Café Moído Seleção/i);
 await layout(page,'expanded',log);await shot(page,tag+'-partial');await axe(page,'partial',log);
 if(mobile){
   for(const [width,height] of [[320,680],[768,1024],[844,390],[390,844]]){
    await page.setViewportSize({width,height});await page.waitForTimeout(100);
    await layout(page,'cart'+width,log);await shot(page,tag+'-'+width);
   }
 }
 const stored=await saved();
 assert.deepEqual(stored.map(x=>[x.id,x.quantity]).sort(),[[key(1),2],[key(11),3]].sort());
 await page.reload();await waitCount(page,5);await show();await waitTotal(page,'15,23');
 await adjust('remove');await waitCount(page,2);await waitTotal(page,'6,50');
 assert.equal(await page.locator(row(11)).count(),0);
 await action(row(1)+' [data-remove]');await waitCount(page,0);
 assert.equal((await saved()).length,0);
 await shot(page,tag+'-empty');await axe(page,'emptyCart',log);
 if(await page.locator('#basket[open]').count())await close();
 await page.reload();await waitCount(page,0);await show();
 assert.equal(await page.locator('#basket .basket-line').count(),0);
 log.persistenceAndRemoval=true;
 if(mobile)return;

 // Isolated browser profile: simulate old saved items after a catalog refresh.
 const restore=async numbers=>{
   await page.evaluate(rows=>localStorage.setItem('precoavista.carrinho.v1',JSON.stringify(rows)),numbers.map(n=>({id:key(n),quantity:1})));
   await page.reload();await waitCount(page,numbers.length);await show();
   await page.locator(row(numbers[0])).waitFor();
 };
 await restore([2,7]);
 await waitText(page,'#basket-mix','7,44');
 assert.equal(await page.locator('#basket-best').count(),0);
 log.mixOnly=await text(page,'#basket-mix');
 await restore([1,6]);
 await page.locator(row(6)).waitFor();
 assert.equal(await page.locator('#basket-best').count(),0);
 assert.match(await text(page,'#basket'),/desatualiz|indispon|sem preço|sem dados|em falta/i);
 await shot(page,tag+'-stale');
 await restore([12]);
 const unknown=await text(page,'#basket');
 assert.match(unknown,/depósito|reembolsável/i);assert.equal(await page.locator('#basket-best').count(),0);
 await shot(page,tag+'-unknown');
 log.depositWarning=unknown.slice(0,480);
 await restore([10]);
 assert.match(await text(page,'#basket-best'),/Empate/i);
 assert.match(await text(page,'#basket-best'),/Continente/i);
 assert.match(await text(page,'#basket-best'),/Pingo Doce/i);
 await restore([22]);await waitTotal(page,'1,22');
 assert.match(await text(page,'#basket .weight-note'),/1 kg.*peso real/i);
 await action(row(22)+' [data-increase]');await waitTotal(page,'2,44');
 log.weightWarning=true;
 await restore([1,11]);
 const owner=page.locator(row(1)+' [data-open]');
 await owner.focus();await owner.press('Enter');
 await page.locator('#detail[open] [data-history-min]').waitFor();
 await page.keyboard.press('Escape');
 await page.locator('#basket[open]').waitFor();
 assert.equal(await owner.evaluate(x=>x===document.activeElement),true,'No return to cart after closing its product');
 log.nestedCart=true;
 await action('#basket [data-action="clear-basket"]');
 await action('#basket [data-action="cancel-clear"]');await waitCount(page,2);
 await action('#basket [data-action="clear-basket"]');
 await action('#basket [data-action="confirm-clear"]');await waitCount(page,0);
 assert.equal((await saved()).length,0);
 log.confirmClear=true;
}

function choosePair(items){
 // Read shelf prices independently; prefer a pair illustrating a real split saving.
 let suggestion=null;
 const cents=o=>Math.round(o.price*100)+Math.round((o.deposit||0)*100);
 for(const a of items)for(const b of items){
   if(a.id===b.id)continue;
   const one=a.offers.filter(active),two=b.offers.filter(active);
   if(!one.every(known)||!two.every(known)||!one.length||!two.length)continue;
   const complete=[];
   for(const first of one){
     const second=two.find(o=>o.store===first.store);
     if(second)complete.push(2*cents(first)+cents(second));
   }
   if(!complete.length)continue;
   const advantage=Math.min(...complete)-2*Math.min(...one.map(cents))-Math.min(...two.map(cents));
   if(!suggestion||suggestion.advantage<advantage)suggestion={a,b,advantage};
 }
 return suggestion;
}
async function liveCart(page,origin,log,tools){
 const {open,layout,shot,axe,text,list,viewport}=tools;
 const click=el=>viewport==='mobile'?el.tap():el.click();
 await open(page,origin);
 await page.locator('#comparable').check();
 const catalog=await get(origin,'/api/search?comparable=1&limit=24');
 await page.waitForFunction(([list,ids])=>[...document.querySelectorAll(list)].map(n=>n.dataset.id).join(',')===ids,[list,catalog.items.map(x=>x.id).join(',')]);
 const pair=choosePair(catalog.items);
 assert.ok(pair,'Cannot test a complete live basket: no overlap with priced deposits');
 const {a,b}=pair,rows=[{id:a.id,quantity:2},{id:b.id,quantity:1}];
 const observed=await post(origin,rows);
 const expected=oracle([a,b],[2,1],observed);
 const first=page.locator(cardById(a.id));
 await click(first.locator('[data-open]').first());
 await page.locator('#detail [data-history-min]').waitFor();
 const minimum=Math.min(...a.offers.flatMap(o=>o.history.map(x=>Math.round(x.price*100))));
 assert.ok((await text(page,'#detail [data-history-min]')).includes(euro(minimum)));
 await click(page.locator('#detail [data-detail-step="1"]'));
 await click(page.locator('#detail [data-add][data-quantity="2"]'));
 await waitCount(page,2);
 if(await page.locator('#detail[open]').count())await click(page.locator('#detail [data-close]').first());
 await click(page.locator(cardById(b.id)+' [data-add]').first());await waitCount(page,3);
 await click(page.locator('#cart'));
 await waitTotal(page,euro(expected.minimum));
 if(expected.mixed<expected.minimum)await waitText(page,'#basket-mix',euro(expected.mixed));
 const winner=await text(page,'#basket-best');
 assert.ok(winner.toLowerCase().includes(observed.best.storeName.toLowerCase()));
 log.realCart={products:[a,b].map(x=>[x.name,x.pack,x.brand]),quantities:[2,1],...expected,winner};
 await shot(page,'real-cart-'+viewport);await layout(page,'cartLive',log);await axe(page,'cartLive',log);
 await page.reload();await waitCount(page,3);
}
module.exports={cart,liveCart};
