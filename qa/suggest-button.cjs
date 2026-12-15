'use strict';
// A single, sticky control should not depend on the result count or API success.
// Only visit a local form: never send suggestions or follow shop/payment links.
const {chromium}=require('playwright-core');
const axe=require('axe-core').source;
const assert=require('node:assert/strict');
const f=require('./fixture.cjs');

async function verify(){
  const local=process.env.QA_ORIGIN;
  if(local)assert.match(local,/^http:\/\/127\.0\.0\.1:\d+$/,'Use a loopback QA origin');
  const service=local?{origin:local,stop:async()=>{}}:await f.launch(await f.createFixture());
  const {origin}=service;
  const channel=process.env.QA_BROWSER||'chrome';
  const query=local?'chocolates':'cafe';
  const missing='produto-ausente-qa-zxvvw';
  const errors=[];
  let browser;
  try {
    browser=await chromium.launch({channel,headless:true});
    for(const width of [1440,390,320]){
      const touch=width<600;
      const ctx=await browser.newContext({locale:'pt-PT',viewport:{width,height:touch?740:860},hasTouch:touch,isMobile:touch});
      const page=await ctx.newPage();
      page.setDefaultTimeout(7500);
      page.on('pageerror',e=>errors.push(e.message));
      let release;
      const gate=new Promise(resolve=>{release=resolve;});
      await page.route('**/*',async r=>{
        const url=new URL(r.request().url());
        if(r.request().method()!=='GET'){
          errors.push('Unexpected request: '+r.request().method());
          return r.abort();
        }
        if(url.origin!==origin)return r.abort();
        if(url.pathname==='/api/search'){
          if(url.searchParams.get('q')==='qa-indisponivel')return r.fulfill({status:503,json:{error:'QA'}});
          if(!url.searchParams.get('q'))await gate;
        }
        return r.continue();
      });
      const link=page.getByRole('link',{name:'Sugerir produto',exact:true});
      const check=async(expected,stage)=>{
        assert.equal(await link.count(),1,stage+' control count');
        const href=new URL(await link.getAttribute('href'),origin);
        assert.equal(href.origin+href.pathname,origin+'/suggest.html');
        assert.equal(href.search,'');
        assert.equal(new URLSearchParams(href.hash.slice(1)).get('q')||'',expected);
        assert.ok(await link.evaluate(a=>{
          const rect=a.getBoundingClientRect();
          const doc=document.documentElement;
          const el=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
          return rect.height>=44 && rect.left>=0 && rect.right<=doc.clientWidth &&
            rect.top>=0 && rect.bottom<=innerHeight && a.contains(el) &&
            doc.scrollWidth<=doc.clientWidth && a.querySelector('span:last-child').clientHeight>1;
        }),stage+' link must be readable, sticky, and unobscured at '+width+'px');
      };
      const settle=()=>page.locator('#results[aria-busy=false]').waitFor();
      const input=page.locator('#search-input');
      const search=async q=>{
        await input.fill(q);
        await check(q,'before debounce');
        await input.press('Enter');
        await settle();
      };
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      await page.locator('#results[aria-busy=true]').waitFor();
      await check('','loading');
      release();
      await settle();
      await check('','homepage');
      await search(query);
      await page.locator('#results .product').first().waitFor();
      await check(query,'matches');
      await page.locator('[data-store="continente"]').click();
      await page.locator('#sort').selectOption('price');
      await settle();
      await page.locator('#results .product').first().waitFor();
      await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
      await page.locator('#find-again').waitFor();
      await check(query,'scroll');
      await page.evaluate(axe);
      const issues=await page.evaluate(async ()=>(await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations.map(v=>v.id));
      assert.deepEqual(issues,[]);
      if(touch)await link.tap();else await link.press('Enter');
      await page.locator('#suggest-form').waitFor();
      assert.equal(await page.locator('#suggest-product').inputValue(),query);
      assert.equal(await page.locator('#suggest-store').inputValue(),'continente');
      await page.locator('header [data-return]').click();
      await settle();
      assert.equal(await input.inputValue(),query);
      assert.equal(await page.locator('#sort').inputValue(),'price');
      assert.equal(await page.locator('[data-store="continente"]').getAttribute('aria-pressed'),'true');
      await check(query,'back');
      await search(missing);
      await page.locator('#results .empty').waitFor();
      await check(missing,'no matches');
      await search('qa-indisponivel');
      await page.locator('#results [data-action=retry]').waitFor();
      await check('qa-indisponivel','API failure');
      await link.click();
      await page.locator('#suggest-form').waitFor();
      assert.equal(await page.locator('#suggest-product').inputValue(),'qa-indisponivel');
      await ctx.close();
    }
    assert.deepEqual(errors,[]);
    console.log(channel,browser.version(),'PASS suggestion button:',query,'1440/390/320px, loading, typing, results, scroll, prefill, filters, back, empty state, outage, axe');
  } finally {if(browser)await browser.close();await service.stop();}
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
