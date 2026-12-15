'use strict';
// Browser-only overrides. Do not follow payment links or modify the owner's configuration.
const {chromium} = require('playwright-core');
const axe = require('axe-core').source;
const assert = require('node:assert/strict');
const {join} = require('node:path');
const f = require('./fixture.cjs');
const channel = process.env.QA_BROWSER || 'chrome';

async function verify() {
  const service = await f.launch(await f.createFixture('empty'));
  const {origin} = service;
  let browser;
  try {
    browser = await chromium.launch({channel,headless:true});
    const config = await f.get(origin,'/support-config.json');
    assert.deepEqual(Object.keys(config), ['url']);
    const errors = [];
    for (const width of [1440,320,390,768]) {
      const touch = width < 800;
      const ctx = await browser.newContext({locale:'pt-PT',viewport:{width,height:840},isMobile:touch,hasTouch:touch});
      const page = await ctx.newPage();
      page.setDefaultTimeout(5000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', msg => {if(msg.type()==='error') errors.push(msg.text());});
      let body = '{"url":""}';
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) {
          errors.push('unexpected external request');
          return route.abort();
        }
        if (url.pathname === '/support-config.json') return route.fulfill({contentType:'application/json',body});
        return route.continue();
      });
      const address = origin + '/support.html#q=produto+QA&store=lidl&ignore=yes';
      const link = page.locator('#support-donate');
      async function screenshot(state) {
        await page.evaluate(axe);
        const issues = await page.evaluate(async () => (await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations.map(v=>v.id));
        assert.deepEqual(issues,[]);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= document.documentElement.clientWidth));
        await page.screenshot({path:join(f.output,channel+'-support-'+width+'-'+state+'.png'),fullPage:true});
      }
      async function visit() {
        await page.goto(address,{waitUntil:'networkidle'});
        assert.equal(await page.locator('#support-back').getAttribute('href'),'/?q=produto+QA&store=lidl');
        assert.equal(await page.locator('#support-suggest').getAttribute('href'),'/suggest.html#q=produto+QA&store=lidl');
      }
      await visit();
      assert.equal(await link.getAttribute('href'),null);
      assert.ok(await page.locator('#support-unavailable').isVisible());
      await screenshot('off');
      await page.locator('#support-suggest').press('Enter');
      await page.locator('#suggest-product').waitFor();
      assert.equal(await page.locator('#suggest-product').inputValue(), 'produto QA');
      assert.equal(await page.locator('#suggest-store').inputValue(), 'lidl');
      body = '{"url":"https://www.buymeacoffee.com/support-fixture"}';
      await visit();
      assert.equal(await link.getAttribute('href'), JSON.parse(body).url);
      assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
      assert.ok(await link.isVisible());
      assert.ok(await link.locator('b').evaluate(el => el.clientWidth > 80 && el.clientHeight > 12));
      assert.equal(await link.locator('b').innerText(),'Doar via Buy Me a Coffee');
      await screenshot('on');
      if (width === 1440) {
        for (body of ['{broken', '{"url":"https://example.invalid/"}']) {
          await page.goto(origin+'/support.html',{waitUntil:'networkidle'});
          assert.equal(await link.getAttribute('href'),null);
          assert.ok(await page.locator('#support-unavailable').isVisible());
        }
      }
      await ctx.close();
    }
    assert.deepEqual(errors,[]);
    console.log(channel, browser.version(), 'PASS support: 4 widths, on/off, invalid, prefill, axe, no external traffic');
  } finally { if(browser) await browser.close(); await service.stop(); }
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
