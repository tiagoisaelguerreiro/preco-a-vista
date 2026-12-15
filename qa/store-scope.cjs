'use strict';
// In-memory fixture only. Do not fetch merchant pages or write test prices to the catalogue.
const {chromium}=require('playwright-core');
const axe=require('axe-core').source;
const assert=require('node:assert/strict');
const {join}=require('node:path');
const f=require('./fixture.cjs');
const channel=process.env.QA_BROWSER||'chrome';
const eci='el-corte-ingles';
const extra=[[eci,'El Corte Inglés'],['froiz','Froiz'],['aldi','ALDI'],['celeiro','Celeiro']];

async function check(){
  const service=await f.launch(await f.createFixture());
  const {origin}=service;
  const errors=[];
  let browser;
  try{
    const {compareBasket}=await f.src('lib/basket.mjs');
    const data=await f.get(origin,'/api/search?q=cafe');
    const health=await f.get(origin,'/api/health');
    const regional=extra.map(([id,name],index)=>({
      id,name,scope:'Cobertura QA '+name+'.',sourceUrl:'https://'+id+'.invalid/',
      count:1,status:'ok',stale:false,updatedAt:f.now,regionalOnly:index<2
    }));
    health.stores=health.stores.filter(x=>!extra.some(([id])=>id===x.id)).concat(regional);
    const item=data.items[0], ref=regional[0];
    const alternative=item.offers[1];
    item.image=null;
    item.offers=[{...item.offers[0],store:ref.id,storeName:ref.name,url:ref.sourceUrl+'QA',
      scope:ref.scope,regionalOnly:true}];
    const result={...data,total:1,currentTotal:1,items:[item]};
    const quote=product=>compareBasket({stores:health.stores,products:[product]},[{id:product.id,quantity:1}]);
    const basket=quote(item);
    const mixed=quote({...item,offers:[...item.offers,alternative]});
    assert.ok(basket.items[0].referenceOnly);
    browser=await chromium.launch({channel,headless:true});
    for(const width of [1440,390,320]){
      const touch=width<600;
      const ctx=await browser.newContext({locale:'pt-PT',viewport:{width,height:touch?740:880},isMobile:touch,hasTouch:touch});
      const page=await ctx.newPage();
      page.setDefaultTimeout(5800);
      page.on('pageerror',err=>errors.push(err.message));
      let offline=false,slow=false,release,compare=false;
      const gate=new Promise(resolve=>{release=resolve;});
      await page.route('**/*',async r=>{
        const url=new URL(r.request().url());
        if(url.origin!==origin)return r.abort();
        if(url.pathname==='/api/health'){
          if(offline)return r.fulfill({status:503,json:{}});
          if(slow)await gate;
          return r.fulfill({json:health});
        }
        if(url.pathname==='/api/search'){
          const noHits=url.searchParams.get('q')==='ausente';
          return r.fulfill({json:noHits?{...result,total:0,currentTotal:0,items:[]}:result});
        }
        if(url.pathname==='/api/product')return r.fulfill({json:item});
        if(url.pathname==='/api/basket')return r.fulfill({json:compare?mixed:basket});
        assert.equal(r.request().method(),'GET');
        return r.continue();
      });
      const settled=()=>page.locator('#results[aria-busy=false]').waitFor();
      const checkLayout=async selector=>{
        assert.ok(await page.locator(selector).evaluate(node=>node.scrollWidth<=node.clientWidth+1&&
          document.documentElement.scrollWidth<=document.documentElement.clientWidth),selector+' overflow at '+width);
      };
      const checkAxe=async()=>{
        await page.evaluate(axe);
        const issues=await page.evaluate(async ()=>(await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations.map(v=>[v.id,v.nodes[0].target]));
        assert.deepEqual(issues,[]);
      };
      const snap=name=>page.screenshot({path:join(f.output,channel+'-scope-'+width+'-'+name+'.jpg'),type:'jpeg',quality:90,animations:'disabled'});
      const chip=page.locator('[data-store="'+eci+'"]');
      await page.goto(origin+'/?q=cafe');
      await settled();await chip.waitFor();
      await checkLayout('#store-filter');
      assert.equal(await page.locator('#store-filter button').count(),9);
      assert.ok(await page.locator('#store-filter button').evaluateAll(nodes=>nodes.every(x=>x.offsetHeight>=44&&x.scrollWidth<=x.clientWidth+1)));
      assert.ok(await page.locator('[data-store="continente"] .shop-mark + span').evaluate(node=>
        node.clientHeight<=parseFloat(getComputedStyle(node).lineHeight)+1),'Continente split mid-word at '+width);
      await snap('catalog');
      await chip.press('Space');await settled();
      assert.equal(await chip.getAttribute('aria-pressed'),'true');
      assert.ok(await chip.evaluate(x=>x===document.activeElement));
      assert.ok((await page.locator('#store-scope').innerText()).includes(ref.scope));
      const categories=await page.locator('#category option:not([value=""])').evaluateAll(nodes=>nodes.map(option=>option.textContent));
      for(const cat of data.facets.categories)assert.ok(categories.includes(cat.name+' ('+cat.count+')'),'Filtered count missing: '+cat.name);
      assert.match(await page.locator('#results').innerText(),/regional|referência/i);
      await checkAxe();
      await page.locator('#sources').click();
      await checkLayout('#data-info');
      for(const shop of regional)assert.ok((await page.locator('#data-body').innerText()).includes(shop.scope));
      assert.match(await page.locator('#data-body').innerText(),/Amadora.*2650-435/);
      assert.match(await page.locator('#data-body').innerText(),/sem código postal/i);
      await snap('sources');await checkAxe();await page.keyboard.press('Escape');
      await page.locator('#results .photo-button').first().click();
      await page.locator('#detail .offer-link').waitFor();
      assert.equal(await page.locator('#detail .offer-link').getAttribute('href'),ref.sourceUrl+'QA');
      assert.ok((await page.locator('#detail').innerText()).includes(ref.scope));
      await checkLayout('#detail');await snap('product');await checkAxe();
      await page.locator('#detail [data-add]').click();
      await page.locator('#detail [data-view-basket]').click();
      await page.locator('#basket .basket-notice').waitFor();
      assert.equal(await page.locator('#basket-best,#basket-mix').count(),0);
      assert.match(await page.locator('#basket .basket-notice').innerText(),/preços regionais/i);
      assert.doesNotMatch(await page.locator('#basket .basket-line').innerText(),/sem preço/i);
      assert.equal(await page.locator('#basket .store-basket').first().getAttribute('data-shop'),eci,'A shop without the product precedes a real price');
      assert.doesNotMatch(await page.locator('#basket .basket-notice').innerText(),/restantes produtos/i);
      const row=page.locator('#basket [data-shop="'+eci+'"]');
      await row.locator('summary').click();
      assert.ok((await row.innerText()).includes(ref.scope));
      assert.equal(await row.locator('a').getAttribute('href'),ref.sourceUrl+'QA');
      await checkLayout('#basket');await snap('basket');await checkAxe();
      await page.keyboard.press('Escape');
      await page.locator('#suggest-search').click();
      await page.waitForFunction(store=>document.getElementById('suggest-store')?.value===store,eci);
      const ids=await page.locator('#suggest-store option').evaluateAll(xs=>xs.map(x=>x.value));
      assert.deepEqual(ids,['',...health.stores.map(s=>s.id)]);
      await checkLayout('#suggest-form');
      await page.locator('header [data-return]').click();
      await settled();
      assert.equal(await chip.getAttribute('aria-pressed'),'true');
      const input=page.locator('#search-input');
      await input.fill('ausente');await input.press('Enter');await settled();
      const links=page.locator('.store-search a');
      assert.equal(await links.count(),1);
      assert.equal(await links.getAttribute('href'),ref.sourceUrl);
      await checkLayout('#results');
      compare=true;
      await page.locator('#cart').click();
      await page.locator('#basket-best').waitFor();
      assert.ok((await page.locator('#basket-best').innerText()).includes(alternative.storeName));
      assert.doesNotMatch(await page.locator('#basket-best').innerText(),/El Corte Inglés/);
      assert.match(await page.locator('#basket .basket-rec').innerText(),/preços regionais/i);
      await page.keyboard.press('Escape');
      slow=true;await page.goto(origin+'/suggest.html#stores='+eci,{waitUntil:'domcontentloaded'});
      await page.locator('#suggest-store').selectOption('lidl');
      release();
      await page.waitForFunction(store=>[...document.getElementById('suggest-store').options].some(o=>o.value===store),eci);
      assert.equal(await page.locator('#suggest-store').inputValue(),'lidl','Late metadata overwrote manual store choice');
      offline=true;await page.goto(origin+'/suggest.html?offline=1#stores=lidl');
      assert.equal(await page.locator('#suggest-store').inputValue(),'lidl');
      assert.equal(await page.locator('#suggest-store option').count(),5);
      await ctx.close();
    }
    assert.deepEqual(errors,[]);
    console.log(channel,browser.version(),'PASS 8 stores, regional pricing, basket, source links, suggestions, a11y at 1440/390/320 px');
  }finally{if(browser)await browser.close();await service.stop();}
}
check().catch(e=>{console.error(e);process.exitCode=1;});
