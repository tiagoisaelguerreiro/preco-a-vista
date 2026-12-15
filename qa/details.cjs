'use strict';
const assert=require('node:assert/strict');

async function verifySeries(page,log,{text}){
 const all=await text(page,'#detail [data-history-min]');
 assert.match(all,/1,75/);assert.match(all,/Lidl/i);
 assert.match(await text(page,'#detail [data-history-count]'),/\b7\b/);
 log.historyMin=all;
 const samples=[['continente','3,25',['3,80','3,91','3,25']],['pingo-doce','3,20',['3,20','3,40','3,49']],['lidl','1,75',['1,75']]];
 log.historyShops={};
 for(const [id,expected,series] of samples){
   await page.locator('#history-store').selectOption(id);
   const min=await text(page,'#history-chart [data-store-min]');
   assert.ok(min.includes(expected),'Incorrect historical store low: '+id+' / '+min);
   if(series.length===1){
     assert.equal(await page.locator('#history-chart svg.graph').count(),0);
     assert.match(await text(page,'#history-chart'),/Primeiro registo/);
   }else{
     const chart=await page.locator('#history-chart svg.graph').evaluate(el=>({
       points:[...el.querySelectorAll('circle')].map(dot=>({x:Number(dot.getAttribute('cx')),y:Number(dot.getAttribute('cy'))})),
       label:el.getAttribute('aria-label')
     }));
     assert.equal(chart.points.length,series.length);
     const table=await page.locator('#history-chart tbody tr').evaluateAll(rows=>rows.map(r=>Array.from(r.cells,x=>x.textContent)));
     assert.deepEqual(table.map(r=>r[1].slice(0,4)),series.slice().reverse());
     // Y coordinates follow the prices, not sample order.
     for(let i=1;i<series.length;i++){
       assert.ok(chart.points[i].x>chart.points[i-1].x);
       const above=series[i]>series[i-1];
       assert.equal(chart.points[i].y<chart.points[i-1].y,above,id+' dot order');
     }
     // Our sample is at day -7, -1, 0. The left gap is six times as long.
     const [a,b,c]=chart.points;
     assert.ok(Math.abs((b.x-a.x)/(c.x-b.x)-6)<.005,'Spacing lost the calendar gap');
     assert.equal(await page.locator('#history-chart .pd-gap').count(),1);
     await page.locator('#history-chart [data-point-step="-1"]').click();
     assert.ok((await text(page,'#history-chart [data-pd-index]')).includes(series[1]));
     await page.locator('#history-chart [data-point-step="1"]').click();
     assert.ok((await text(page,'#history-chart [data-pd-index]')).includes(series[2]));
     log.historyShops[id]={chart,table};
   }
 }
 await page.locator('#history-store').selectOption('continente');
}

async function photo(page,card,{click,layout,log,shot,tag}) {
 const photo=card.locator('button.photo-button[data-open]').first();
 await photo.scrollIntoViewIfNeeded();
 await page.waitForFunction(()=>document.querySelector('.product .photo-button img')?.naturalWidth>0);
 const src=await photo.locator('img').getAttribute('src');
 const width=async sel=>sel.evaluate(e=>e.getBoundingClientRect().width);
 const tile=await width(photo.locator('img'));
 await click(photo);
 await page.locator('#detail[open] [data-history-min]').waitFor();
 await page.waitForFunction(()=>document.querySelector('#detail .picture img')?.naturalWidth>0);
 const enlarged=page.locator('#detail .picture img').first();
 assert.equal(await enlarged.getAttribute('src'),src);
 const detail=await width(enlarged);
 const zoom=page.locator('#detail [data-zoom]').first();
 await click(zoom);
 await page.locator('#detail .pd-media.is-expanded').waitFor();
 await page.waitForTimeout(300);
 assert.equal(await zoom.getAttribute('aria-pressed'),'true');
 const full=await width(enlarged);
 assert.ok(full>tile,'Expanded product image must be larger than the card: '+[tile,detail,full]);
 log.photo={tile,detail,expanded:full};
 await layout(page,tag+'Zoom',log);
 await shot(page,tag+'-zoom');
 await click(zoom);
 assert.equal(await zoom.getAttribute('aria-pressed'),'false');
}
async function verifyBars(page,entries,log){
 const rows=await page.locator('#history-chart [data-stock-bars] [data-stock-bar]').evaluateAll(list=>list.map(x=>({
   shop:x.querySelector('span').textContent,
   amount:x.querySelector('strong').textContent,
   percent:parseFloat(x.querySelector('.pd-track>span').style.width),
   lowest:x.classList.contains('pd-low')
 })));
 assert.equal(rows.length,entries.length>=2?entries.length:0,'Wrong number of same-day shops');
 if(!rows.length)return;
 const high=Math.max(...entries.map(o=>o.price)),low=Math.min(...entries.map(o=>o.price));
 for(const item of entries){
   const data=rows.find(x=>x.shop===item.storeName);
   assert.ok(data,item.storeName+' missing in bar comparison');
   assert.ok(data.amount.includes(item.price.toFixed(2).replace('.',',')));
   assert.ok(Math.abs((item.price/high*100)-data.percent)<.006);
   assert.equal(data.lowest,item.price===low);
 }
 log.firstDayBars=rows;
}
async function verifyRange(page,log,{text,layout,axe,shot}){
 const scope='#history-chart';
 const field=page.locator(scope+' [data-pd-range]');
 await field.waitFor();assert.equal(await field.inputValue(),'30');
 const counts=[];
 for(const [range,size] of [['30',30],['90',90],['all',101]]){
   await field.selectOption(range);
   const dots=await page.locator(scope+' .graph circle').count();
   assert.equal(dots,size);counts.push(dots);
   assert.match(await text(page,'#detail [data-history-min]'),/0,49/);
   assert.match(await text(page,scope+' [data-store-min]'),/0,49/);
   const point=await text(page,scope+' [data-pd-index]');
   assert.match(point,/1,23/);
   assert.equal(await page.locator(scope+' tbody tr').count(),101);
 }
 await page.locator(scope+' summary').click();
 await page.locator(scope+' tbody tr').first().waitFor();
 assert.equal((await page.locator(scope+' tbody tr').evaluateAll(rows=>rows.map(r=>r.cells[1].textContent.slice(0,4))))[99],'0,49');
 await layout(page,'archive',log);await shot(page,'fixture-archive');await axe(page,'archive',log);
 log.windows=counts;
}
module.exports={verifySeries,photo,verifyBars,verifyRange};
