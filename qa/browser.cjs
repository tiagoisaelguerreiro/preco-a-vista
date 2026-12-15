'use strict';
// Browser tests use an isolated loopback server backed only by qa/output, or
// a read-only live visit explicitly requested by "node qa/verify.cjs live".
const assert=require('node:assert/strict');
const {join}=require('node:path');
const f=require('./fixture.cjs');
const {output,id,get}=f;
const pw=require('playwright-core');
const axeSource=require('axe-core').source;
const channel=process.env.QA_BROWSER||'chrome';
const list='#results article.product[data-id]';
const settled=async page=>{await page.waitForFunction(()=>document.querySelector('#results')?.getAttribute('aria-busy')!=='true');};
const text=async(page,sel='body')=>(await page.locator(sel).innerText()).replace(/[\u00a0\u202f]/g,' ').replace(/\s+/g,' ').trim();
const shot=async(page,name)=>page.screenshot({path:join(output,channel+'-'+name+'.jpg'),type:'jpeg',quality:90,animations:'disabled'});
const format=(money)=>Number(money).toFixed(2).replace('.',',');
async function open(page,origin) {
 await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await page.locator('#search-input').waitFor();
 await settled(page);
 assert.equal(await page.locator('html').getAttribute('lang'),'pt-PT','Document language');
 const body=await text(page);
 assert.doesNotMatch(body,/\uFFFD|\bundefined\b|\bNaN\b|\bInvalid Date\b|\[object Object\]/i,'Possible corrupt text');
}
async function search(page,query,expected) {
 const input=page.locator('#search-input');
 await input.fill(query);await input.press('Enter');
 if(expected!=null)await page.waitForFunction(([selector,count])=>document.querySelectorAll(selector).length===count,[list,expected]);
 else await page.waitForTimeout(420);
 await settled(page);
}
async function layout(page,label,log) {
 const dims=await page.evaluate(()=>{
  const doc=document.documentElement;
  const visible=x=>{const b=x.getBoundingClientRect(),s=getComputedStyle(x);return b.width>0&&b.height>0&&s.display!=='none'&&s.visibility!=='hidden'&&!x.closest('[hidden]')&&!x.closest('details:not([open]) > :not(summary)');};
  const description=x=>[x.tagName,x.id,x.className?.baseVal||x.className,x.getAttribute('aria-label')||x.innerText?.trim().slice(0,40)].join(' ');
  const buttonset=[...document.querySelectorAll('button,a[href],select,input')].filter(visible).filter(x=>!x.matches('.skip,.sr,[type=checkbox]'));
  const clipped=buttonset.filter(x=>{const r=x.getBoundingClientRect();return (r.right>doc.clientWidth+1||r.left< -1)&&!x.closest('.store-row,.table-scroll,.product-scroll');}).map(description);
  const unreadable=buttonset.filter(x=>x.scrollWidth>x.clientWidth+4&&getComputedStyle(x).overflowX==='hidden'&&x.tagName!=='SELECT'&&x.tagName!=='INPUT').map(description);
  const unlabelled=buttonset.filter(x=>!x.getAttribute('aria-label')&&!x.getAttribute('aria-labelledby')&&!x.getAttribute('title')&&!x.innerText?.trim()&&!x.labels?.length&&!x.querySelector('img[alt]')).map(description);
  const mod=document.querySelector('dialog[open]'),shopRow=document.querySelector('.store-row');
  return {width:doc.clientWidth,scroll:doc.scrollWidth,storesWidth:shopRow?.clientWidth||0,storesScroll:shopRow?.scrollWidth||0,modalWidth:mod&&mod.clientWidth,modalScroll:mod&&mod.scrollWidth,clipped,unreadable,unlabelled};
 });
 log.layout??={};log.layout[label]=dims;
 assert.ok(dims.scroll<=dims.width+1,label+' horizontal scroll: '+JSON.stringify(dims));
 if(dims.modalWidth)assert.ok(dims.modalScroll<=dims.modalWidth+1,label+' dialog scroll: '+JSON.stringify(dims));
 assert.ok(dims.storesScroll<=dims.storesWidth+1,label+' some shop filters need horizontal scrolling');
 assert.deepEqual(dims.unlabelled,[],label+' unnamed controls');
}
async function axe(page,label,log) {
 await page.evaluate(async()=>{
  await document.fonts.ready;
  await Promise.allSettled(document.getAnimations().filter(a=>a.playState==='running'&&a.effect?.getTiming()?.iterations<Infinity).map(a=>a.finished));
 });
 await page.evaluate(axeSource);
 const result=await page.evaluate(async()=>{
  const results=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});
  return {rulesPassed:results.passes.length,issues:results.violations.map(v=>({id:v.id,impact:v.impact,count:v.nodes.length,examples:v.nodes.slice(0,3).map(n=>({target:n.target,summary:n.failureSummary}))}))};
 });
 log.axe??={};log.axe[label]=result;
}
async function modalEsc(page,sel,opener) {
 if(opener)await opener.focus();
 if(opener)await opener.press('Enter');
 const modal=page.locator(sel+'[open]');await modal.waitFor();
 for(let i=0;i<8;i++){
   await page.keyboard.press(i===0?'Shift+Tab':'Tab');
   assert.ok(await modal.evaluate(e=>e.contains(document.activeElement)||document.activeElement===document.body),'Focus escaped '+sel);
 }
 await page.keyboard.press('Escape');await modal.waitFor({state:'hidden'});
 if(opener)assert.ok(await opener.evaluate(x=>x===document.activeElement),'Focus not restored '+sel);
}
async function verifyFocusAfterRemoval(page,log) {
 // Keyboard users should never have to find their place after a DOM replacement.
 const searchVisible=async()=>assert.ok(await page.locator('#search-input').evaluate(x=>{
   const r=x.getBoundingClientRect();
   return x===document.activeElement && r.top>=document.querySelector('.site-header').getBoundingClientRect().bottom && r.bottom<=innerHeight;
 }),'Search field must be focused and visible under the sticky header');
 const saves=page.locator(list+' [data-save]');
 await saves.nth(0).click();await saves.nth(1).click();
 const remaining=await saves.nth(1).getAttribute('data-save');
 await page.locator('#favorites').click();
 const first=page.locator('#saved .saved-row [data-save]').first();
 await first.press('Enter');
 assert.equal(await first.evaluate(x=>x===document.activeElement && x.dataset.save),remaining,'Removal did not focus the next saved item');
 await page.locator('#saved .saved-row [data-open]').first().press('Enter');
 await page.locator('#detail[open] [data-save]').press('Enter');
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>document.activeElement?.dataset.action==='browse');
 await page.keyboard.press('Enter');await searchVisible();
 await search(page,'nao-existe-qa-zxvvw',0);
 await page.locator('#results [data-action="reset"]').click();
 await page.locator(list).first().waitFor();await settled(page);await searchVisible();
 log.visibleFocusAfterRemoval=true;
}
async function desktop(page,origin,log) {
 await open(page,origin);
 assert.ok(await page.locator(list).count()>=10,'Catalog did not render initial results');
 await layout(page,'desktop',log);await shot(page,'fixture-initial');await axe(page,'desktop',log);
 await verifyFocusAfterRemoval(page,log);
 const next=page.locator('#pagination [data-page="2"]').first();
 if(await next.count()){const first=await page.locator(list).first().getAttribute('data-id');await next.click();
 await page.waitForFunction(([selector,old])=>document.querySelector(selector)?.getAttribute('data-id')!==old,[list,first]);
 await settled(page);log.pageTwo=true;}
 await search(page,'CAFE MOIDO',2);
 const results=await text(page,'#results');log.coffee=results;assert.match(results,/3,25/);assert.match(results,/5,45/);
 await page.locator('#sort').selectOption('unit');
 await page.waitForFunction(s=>/500\s*g/.test(document.querySelector(s)?.innerText||''),list);
 await page.locator('#comparable').check();await page.waitForFunction(s=>document.querySelectorAll(s).length===1,list);
 await page.locator('#promo').check();await settled(page);
 const small=page.locator(list).first();await small.waitFor();
 const smallText=await text(page,list);
 assert.match(smallText,/250\s*g/);assert.match(smallText,/3,25/);
 const saved=small.locator('[data-save]').first();await saved.click();
 await page.waitForFunction(()=>document.querySelector('#saved-count')?.innerText.trim()==='1');
 const openButton=small.locator('[data-open]').first();
 await openButton.focus();await openButton.press('Enter');
 await page.locator('#detail[open]').waitFor();await page.locator('#history-chart').waitFor({state:'attached'});
 await layout(page,'detail',log);await shot(page,'fixture-history');await axe(page,'history',log);
 const detail=await text(page,'#detail');log.detail=detail;
 assert.match(detail,/3,25/);assert.match(detail,/3,91/);
 assert.ok(await page.locator('#detail a[href^="https://"]').count()>0,'Missing price source links');
 await require('./details.cjs').verifySeries(page,log,{text});
 const chart=await page.locator('#history-chart svg.graph').evaluate(el=>({dots:el.querySelectorAll('circle').length,role:el.getAttribute('role'),label:el.getAttribute('aria-label')}));
 log.chart=chart;
 assert.equal(chart.dots,3);assert.equal(chart.role,'img');assert.match(chart.label,/3,80.*3,25/);
 await page.locator('#history-chart summary').click();
 const readings=await page.locator('#history-chart tbody tr').evaluateAll(rows=>rows.map(r=>Array.from(r.cells,x=>x.textContent)));
 assert.deepEqual(readings.map(row=>row[1].slice(0,4)),['3,25','3,91','3,80']);
 assert.equal(new Set(readings.map(row=>row[0])).size,3);
 log.readings=readings;
 const choices=await page.locator('#history-store option').evaluateAll(o=>o.map(x=>[x.value,x.innerText]));
 const pd=choices.find(([id,label])=>id==='pingo-doce'||/Pingo Doce/i.test(label));
 if(pd){await page.locator('#history-store').selectOption(pd[0]);await page.waitForTimeout(100);
 const changed=await text(page,'#detail');assert.ok(/3,40|3,49/.test(changed));log.historyChanged=changed.slice(-280);}
 await modalEsc(page,'#detail');
 assert.ok(await openButton.evaluate(e=>e===document.activeElement),'Close did not return focus to product');
 await page.reload();await settled(page);await page.locator('#favorites').click();await page.locator('#saved[open]').waitFor();
 await page.locator('#saved .saved-row').first().waitFor();
 await axe(page,'saved',log);
 assert.match(await text(page,'#saved'),/Café Moído Seleção/i,'Favorite lost on reload');
 const savedOpen=page.locator('#saved [data-open]').first();
 await savedOpen.click();await page.locator('#detail[open] #history-chart').waitFor();
 await page.keyboard.press('Escape');
 await page.locator('#saved[open]').waitFor();
 assert.equal(await savedOpen.evaluate(x=>x===document.activeElement),true,'No return to saved dialog after closing detail');
 await page.keyboard.press('Escape');
 await modalEsc(page,'#data-info',page.locator('#sources'));
 await page.locator('#sources').click();await page.locator('#data-info[open] .source-row').first().waitFor();
 await axe(page,'sources',log);await shot(page,'fixture-sources');await page.keyboard.press('Escape');
 log.favoritesAndKeyboard=true;
 await page.goto(origin);await settled(page);await search(page,'bebida-nao-existe-qa-zxvvw',0);
 await page.waitForTimeout(120);
 log.noResult=(await text(page,'#results')).slice(0,370);
 assert.match(log.noResult,/Sem resultados/);await axe(page,'noMatch',log);
 await page.locator('#clear-search').click();await page.locator(list).first().waitFor();
 await search(page,id(23),1);
 await page.locator(list+' .history-button[data-open]').click();
 await require('./details.cjs').verifyRange(page,log,{text,layout,axe,shot});
 await page.keyboard.press('Escape');
 await search(page,id(1),1);assert.match(await text(page,'#results'),/250\s*g/);
 await search(page,'maca',2);
 await search(page,'letie 1L',1);
 assert.match(await text(page,'#search-hint'),/leite 1L/i,'Misspelling correction must be announced to the reader');
 assert.match(await text(page,'#results'),/1\s*L/);assert.doesNotMatch(await text(page,'#results'),/6\s*x/);
 await search(page,'leite 6x1l',1);
 assert.match(await text(page,'#results'),/6\s*x\s*1\s*L/);
 assert.equal(await page.locator('#search-hint').evaluate(x=>x.hidden),true);
 await search(page,'manteiga sem sal',1);
 assert.match(await text(page,'#results'),/Manteiga Sem Sal/);
 await search(page,'cafe 500g',1);assert.match(await text(page,'#results'),/500\s*g/);
 await page.goto(origin);await settled(page);
 const chip=page.locator('[data-store="pingo-doce"]').first();await chip.click();
 await search(page,'cafe',1);assert.match(await text(page,'#results'),/3,49/);
 await page.locator('#reset-filters').click();await settled(page);
 const value=await page.locator('#category option').evaluateAll(xs=>xs.find(x=>/Bebidas/i.test(x.innerText))?.value);
 assert.ok(value,'Bebidas category unavailable');await page.locator('#category').selectOption(value);
 await page.waitForFunction(s=>/gua Mineral/.test(document.querySelector(s)?.innerText||''),list);
 log.filtered=true;
 await page.reload();await settled(page);
 assert.match(await text(page,'#results'),/gua Mineral/);
 assert.equal(await page.locator('#category').inputValue(),value,'Category lost on reload');
 const historyButton=page.locator(list+' .history-button').first();
 await historyButton.click();await page.locator('#history-chart .no-history').waitFor();
 assert.equal(await page.locator('#history-chart svg.graph').count(),0);
 assert.match(await text(page,'#history-chart'),/Primeiro registo/);
 await require('./details.cjs').verifyBars(page,[{storeName:'Pingo Doce',price:.75},{storeName:'Lidl',price:.90}],log);
 await axe(page,'firstDay',log);
 await page.keyboard.press('Escape');
 await page.goto(origin);await settled(page);
 let raced=false;
 await page.route('**/api/search**',async r=>{
  if(new URL(r.request().url()).searchParams.get('q')==='arroz'){
   raced=true;await new Promise(resolve=>setTimeout(resolve,240));
  }
  await r.continue().catch(()=>{});
 });
 const input=page.locator('#search-input');
 const delayed=page.waitForRequest(r=>r.url().includes('q=arroz'));
 await input.fill('arroz');await input.press('Enter');await delayed;
 await search(page,'maca',2);await page.waitForTimeout(320);
 assert.ok(raced);assert.doesNotMatch(await text(page,'#results'),/Arroz/);
 assert.match(await text(page,'#results'),/Golden/);
 await page.goBack();await settled(page);await page.locator(list).filter({hasText:'Arroz'}).first().waitFor();
 await page.goForward();await settled(page);await page.locator(list).filter({hasText:'Golden'}).first().waitFor();
 log.historyStateAndRace=true;
}
async function mobile(page,origin,log) {
 await open(page,origin);await shot(page,'fixture-mobile-home');await axe(page,'mobileHomepage',log);
 await verifyFocusAfterRemoval(page,log);await search(page,'cafe',2);
 for(const [w,h] of [[320,680],[390,844],[768,1024],[1024,840],[844,390]]){
  await page.setViewportSize({width:w,height:h});await page.waitForTimeout(100);
  await layout(page,'w'+w,log);await shot(page,'fixture-mobile-'+w);
  if(w===390||w===320||w===844){
   const b=page.locator(list+' [data-open]').first();await b.tap();
   await page.locator('#detail[open] #history-chart').waitFor({state:'attached'});
   await layout(page,'detail'+w,log);await shot(page,'fixture-detail-'+w);
   if(w===390)await axe(page,'mobileDetail',log);
   const graph=page.locator('#history-chart svg.graph');
   if(await graph.count()){
    await graph.scrollIntoViewIfNeeded();
    await shot(page,'fixture-scroll-detail-'+w);
    assert.ok(await graph.evaluate(x=>x.getBoundingClientRect().right<=innerWidth),'History graph is clipped');
   }
   await page.locator('#detail [data-close]').first().tap();await page.locator('#detail[open]').waitFor({state:'hidden'});
  }
 }
 await page.setViewportSize({width:390,height:844});await page.locator('#comparable').tap();await page.waitForFunction(s=>document.querySelectorAll(s).length===1,list);
 await page.locator(list+' [data-save]').first().tap();await page.locator('#favorites').tap();await page.locator('#saved[open]').waitFor();
 await page.locator('#saved .saved-row').first().waitFor();
 assert.match(await text(page,'#saved'),/Moído/);
 log.tapAndFilters=true;
}
async function stale(page,origin,log){
 await open(page,origin);
 const body=await text(page);
 log.summary=body.slice(0,750);
 assert.equal(await page.locator('.saving-pill').count(),0,'Stale savings advertised');
 assert.equal(await page.locator('.short-offer.best').count(),0,'Stale price selected as best');
 await shot(page,'stale');await layout(page,'stale',log);await axe(page,'stale',log);
 assert.match(body,/sem preç|desatualiz|antig|indispon|sem dados|fora de prazo|sem ofertas|sem recolha|última observa|pendente|não há preços|sem registos/i);
 assert.ok(!/poupa\s+\d/i.test(body),'Stale offers counted for savings');
 await search(page,'cafe 250g',1);
 const notice=page.locator('#results .history-notice');
 await notice.waitFor();
 assert.match(await text(page,'#results .history-notice'),/Sem preços atuais nesta pesquisa/);
 assert.equal(await notice.locator('.store-search a').count(),4);
 assert.equal(await page.locator('#results .history-notice + .product.is-old').count(),1);
 assert.equal(await page.locator('#results [data-add]').count(),0);
 await page.locator('#results .product [data-open]').first().click();
 await page.locator('#detail[open] [data-history-min]').waitFor();
 assert.equal(await page.locator('#detail [data-add]:not(:disabled)').count(),0);
 log.historyOnly=true;
}
async function empty(page,origin,log){
 await open(page,origin);
 const body=await text(page);
 log.summary=body.slice(0,740);
 assert.equal(await page.locator(list).count(),0);
 await shot(page,'empty');await layout(page,'empty',log);await axe(page,'empty',log);
 assert.match(body,/aguard|ainda|recolh|sem dados|nenhum|sem preços|não há|sem produtos|catálogo/i);
}
async function outage(page,origin,log) {
 let down=true;
 await page.route('**/api/search**',route=>down?route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Indisponível neste teste.'})}):route.continue());
 await page.goto(origin);const retry=page.getByRole('button',{name:/tentar|repetir|recarregar|atualizar/i}).first();
 await retry.waitFor();await shot(page,'recoverable-error');await axe(page,'outage',log);
 log.before=(await text(page,'#results')).slice(0,240);down=false;
 await retry.click();await page.locator(list).first().waitFor();log.recovered=true;
 await page.locator(list+' [data-add]').first().click();
 let shoppingDown=true;
 await page.route('**/api/basket',route=>shoppingDown?route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Indisponível neste teste.'})}):route.continue());
 await page.locator('#cart').click();
 const retryBasket=page.locator('#basket [data-action="retry-basket"]');
 await retryBasket.waitFor();
 assert.equal(await text(page,'#cart-count'),'1');
 await axe(page,'outageCart',log);
 shoppingDown=false;await retryBasket.click();
 await page.locator('#basket .basket-line').waitFor();
 assert.equal(await text(page,'#cart-count'),'1');
 log.cartRecovered=true;
}
async function live(page,origin,log) {
 await open(page,origin);
 const got=await get(origin,'/api/search?comparable=1&limit=10');
 const h=await get(origin,'/api/health');
 log.health={status:h.status,stores:h.stores.map(s=>[s.name,s.count,s.stale]),updatedAt:h.updatedAt};
 const viewport=page.viewportSize().width<600?'mobile':'desktop';
 await page.locator(list).first().waitFor();
 await page.waitForFunction(()=>[...document.querySelectorAll('#results .photo-button img')].filter(img=>img.getBoundingClientRect().top<innerHeight).every(img=>img.complete));
 log.homeLoadedPhotos=await page.locator('#results .photo-button img').evaluateAll(imgs=>imgs.filter(img=>img.naturalWidth>0).length);
 await shot(page,'real-home-'+viewport);await layout(page,'real',log);await axe(page,'real',log);
 log.totalComparable=got.total;
 const shown=await text(page);
 assert.ok(!shown.includes('Fábrica QA')&&!shown.includes('Fictícia QA'));
 assert.ok(got.total>0,'Live source comparison has no verified overlapping products');
 await page.locator('#comparable').check();await page.locator(list).first().waitFor();await page.waitForTimeout(260);await settled(page);
 const article=page.locator(list).first();
 const fid=await article.getAttribute('data-id');
 const p=await get(origin,'/api/product?id='+encodeURIComponent(fid));
 const prices=p.offers.filter(o=>!o.stale).map(o=>o.price);
 assert.ok(prices.length>1);assert.ok((await text(page,list+':first-of-type')).includes(format(Math.min(...prices))));
 if(p.image){
   const click=el=>viewport==='mobile'?el.tap():el.click();
   await require('./details.cjs').photo(page,article,{click,layout,log,shot,tag:'real-'+viewport});
 }else await article.locator('[data-open]').first().click();
 await page.locator('#detail[open] #history-chart').waitFor({state:'attached'});
 log.sample={name:p.name,pack:p.pack,prices,stores:p.offers.map(o=>o.store),historyCounts:p.offers.map(o=>o.history.length),visible:(await text(page,'#detail')).slice(0,900)};
 const links=await page.locator('#detail .offer-link').evaluateAll(xs=>xs.map(x=>x.href));
 for(const o of p.offers)if(o.url)assert.ok(links.includes(new URL(o.url).href),'Price source lost: '+o.store);
 if(p.offers.every(o=>o.history.length===1)){
  assert.equal(await page.locator('#history-chart svg.graph').count(),0,'Unexpected first-day chart');
  assert.match(await text(page,'#history-chart'),/Primeiro registo/);
  const day=p.offers.find(o=>!o.stale).history[0].date;
  await require('./details.cjs').verifyBars(page,p.offers.filter(o=>!o.stale&&o.history[0].date===day),log);
 }
 await shot(page,'real-history-'+viewport);await layout(page,'liveDetail',log);await axe(page,'realDetail',log);
 await page.keyboard.press('Escape');
 await page.locator('#comparable').uncheck();await settled(page);
 for(const q of ['leite','cafe','azeite','arroz','mimosa','pedras 6x330ml']){
   const ref=await get(origin,'/api/search?limit=24&q='+encodeURIComponent(q));
   await search(page,q,Math.min(24,ref.total));
   if(ref.total)await page.locator(list).first().waitFor();
   const n=await page.locator(list).count();assert.equal(n,Math.min(ref.total,24),q+' rendered count differs from catalog');
   const rendered=await page.locator(list).evaluateAll(xs=>xs.map(x=>x.dataset.id));
   assert.deepEqual(rendered,ref.items.slice(0,24).map(x=>x.id),q+' results disagree with search API');
   log.queries??={};log.queries[q]=[ref.total,n];
 }
 await require('./cart.cjs').liveCart(page,origin,log,{open,search,layout,shot,axe,text,list,viewport});
}
async function runBrowser(origin,name,log) {
 const browser=await pw.chromium.launch({channel,headless:true});
 const mobileMode=['mobile','liveMobile','cartMobile'].includes(name);
 log.channel=channel;log.version=browser.version();
 let page;const failures=[],network=new Set();
 try{
  const c=await browser.newContext({locale:'pt-PT',timezoneId:'Europe/Lisbon',viewport:mobileMode?{width:390,height:844}:{width:1440,height:950},isMobile:mobileMode,hasTouch:mobileMode,deviceScaleFactor:1});
  page=await c.newPage();page.setDefaultTimeout(5800);
  page.on('console',m=>{if(m.type()==='error'&&!(name==='outage'&&m.text().includes('503')))failures.push('console '+m.text().slice(0,280));});
  page.on('pageerror',e=>failures.push('script '+e.message));
  page.on('request',r=>{if(!name.startsWith('live')&&r.url()==='https://www.continente.pt/qa-cafe.svg')return;
   if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==origin)network.add(new URL(r.url()).hostname);});
  page.on('response',r=>{if(r.status()>=400&&!(name==='outage'&&r.status()===503))failures.push(r.status()+' '+r.url().slice(0,260));});
  if(!name.startsWith('live')){
    // A real <img> element, served from the test process without a retailer request.
    await page.route('https://www.continente.pt/qa-cafe.svg',r=>r.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect x="110" y="40" width="380" height="520" rx="50" fill="#bd6634"/><text x="300" y="320" font-size="75" fill="white" text-anchor="middle">QA</text></svg>'}));
  }
  if(name==='cart'||name==='cartMobile')await require('./cart.cjs').cart(page,origin,log,{mobile:mobileMode,open,search,layout,shot,axe,text,list});
  else if(name==='liveRocher')await require('./rocher.cjs').browser(page,origin,log,{list,layout,axe,shot,text,search});
  else await ({desktop,mobile,empty,stale,outage,live,liveMobile:live})[name](page,origin,log);
  if(!name.startsWith('live'))assert.equal(network.size,0,'Unexpected external host in an isolated test: '+[...network].join(', '));
  assert.deepEqual(failures,[],'Browser errors: '+failures.join('; '));
  const blocking=Object.entries(log.axe||{}).flatMap(([view,out])=>out.issues.map(x=>view+': '+x.id+' ('+x.impact+')'));
  assert.deepEqual(blocking,[],'Accessibility failures: '+blocking.join('; '));
 }catch(e){
  if(page){await shot(page,'fail-'+name).catch(()=>{});log.failurePage=(await text(page).catch(()=>'' )).slice(0,1050);}
  throw e;
 }finally{log.errors=failures;log.externalHosts=[...network];await browser.close();}
}
module.exports={runBrowser,channel};
