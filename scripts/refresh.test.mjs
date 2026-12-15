import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, copyFile, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readRefreshStatus, runRefresh, shouldRefresh } from './refresh.mjs';
import { readCatalog } from '../lib/catalog.mjs';

async function temp(t) {
  const parent = await realpath(tmpdir());
  const dir = await mkdtemp(join(parent, 'pt-prices-check-'));
  t.after(async () => {
    const actual = await realpath(dir);
    assert.equal(dirname(actual),parent);
    assert.match(basename(actual),/^pt-prices-check-[a-zA-Z0-9]+$/);
    await rm(actual,{recursive:true, force:true});
  });
  return dir;
}

const time = '2026-12-15T07:05:00Z';
const clock = (iso = time) => () => new Date(iso);
const batch = (at = time, price = 1.24) => ({
  capturedAt:at,
  offers:[{ store:'continente',name:'Leite meio gordo',brand:'Marca Teste',
    quantity:'1 L',price,capturedAt:at,url:'https://www.continente.pt/produto/123.html' }],
  stores:[{store:'continente',status:'ok',count:1}]
});

test('Lisbon cutoff in winter, summer and both 2026 clock changes',()=>{
  for (const [day,hour] of [['2026-12-15',7],['2026-07-14',6],['2026-03-29',6],['2026-10-25',7]]) {
    const instant = Date.parse(day+'T0'+hour+':00:00Z');
    assert.equal(shouldRefresh(null,new Date(instant-1)),false,day);
    assert.equal(shouldRefresh(null,new Date(instant)),true,day);
  }
  assert.equal(shouldRefresh({attemptDay:'2026-12-15',status:'ok',finishedAt:'2026-12-15T06:40:00Z'},new Date(time)),true);
  assert.equal(shouldRefresh({attemptDay:'2026-12-15',status:'ok',finishedAt:time},new Date(time)),false);
});

test('manual & morning runs with real catalog: history and duplicate-day guard', async t=>{
  const dataDir = await temp(t);
  const a = await runRefresh({dataDir,now:clock(),ifDue:true,collect:async()=>batch()});
  assert.equal(a.status,'ok'); assert.equal(a.offers,1); assert.equal(a.products,1);
  assert.equal(a.stores[0].count,1);
  const skipped = await runRefresh({dataDir,now:clock(),ifDue:true,collect:()=>assert.fail()});
  assert.deepEqual(skipped,{status:'skipped',reason:'complete'});
  const later = '2026-12-16T08:30:00Z';
  const b = await runRefresh({dataDir,now:clock(later),ifDue:true,collect:async()=>batch(later,1.08)});
  assert.equal(b.status,'ok'); assert.equal(b.attemptsToday,1);
  const catalog=await readCatalog({file:join(dataDir,'catalog.json'),now:later});
  assert.equal(catalog.products.length,1);
  const offer=catalog.products[0].offers[0];
  assert.equal(offer.price,1.08);assert.equal(offer.previousPrice,1.24);
  assert.equal(offer.history.length,2);
  assert.equal((await readRefreshStatus(dataDir)).lastSuccessAt,new Date(later).toISOString());
  assert.equal((await readdir(dataDir)).includes('.refresh.lock'),false);
});

test('error, timeout, empty batch and invalid price preserve last catalog byte-for-byte', async t=>{
  const dataDir = await temp(t);
  await runRefresh({dataDir,now:clock(),collect:async()=>batch()});
  const file=join(dataDir,'catalog.json'), snapshot=await readFile(file,'utf8');
  let signal;
  for (const collect of [
    async()=>{ throw new Error('confidential diagnostic'); },
    async({signal:s})=>{signal=s;return new Promise(()=>{});},
    async()=>({offers:[],stores:[{store:'lidl',status:'error',error:'confidential diagnostic'}]}),
    async()=>batch(time,-1)
  ]) {
    const status=await runRefresh({dataDir,now:clock('2026-12-15T08:00:00Z'),collect,timeoutMs:30});
    assert.equal(status.status,'error');assert.equal(status.lastSuccessAt,new Date(time).toISOString());
    assert.equal(await readFile(file,'utf8'),snapshot); assert.equal(status.offers,0);
    assert.equal(JSON.stringify(status).includes('confidential diagnostic'),false);
  }
  assert.ok(signal.aborted);
  assert.equal((await readFile(join(dataDir,'refresh.log'),'utf8')).includes('confidential diagnostic'),false);
});

test('partial data and retry limit: healthy observations survive', async t=>{
  const dataDir = await temp(t);
  const payload=batch();
  payload.stores.push({store:'lidl',status:'error',error:'check failed'});
  const status=await runRefresh({dataDir,now:clock(),collect:async()=>payload});
  assert.equal(status.status,'partial'); assert.equal(status.offers,1);
  assert.equal(status.stores[1].status,'error'); assert.equal(status.stores[1].count,0);
  assert.equal(shouldRefresh(status,new Date('2026-12-15T07:10:00Z')),false);
  assert.equal(shouldRefresh(status,new Date('2026-12-15T07:30:00Z')),true);
  assert.equal(shouldRefresh({...status,attemptsToday:4},new Date('2026-12-15T12:10:00Z')),false);
  assert.equal(shouldRefresh({...status,attemptsToday:4},new Date('2026-12-16T07:10:00Z')),true);
});

test('scheduled retries only query incomplete shops and do not lose successful shops', async t=>{
  const dataDir=await temp(t);
  const payload=batch();
  payload.stores.push({store:'lidl',status:'error',count:0});
  const first=await runRefresh({dataDir,now:clock(),ifDue:true,collect:async()=>payload});
  const queries=[];
  const fetchMissing=async ({storeIds})=>{
    queries.push(storeIds);
    return {stores:[{store:'lidl',status:'ok',count:0}],offers:[]};
  };
  const stillMissing=await runRefresh({dataDir,now:clock('2026-12-15T07:30:00Z'),ifDue:true,collect:fetchMissing});
  assert.deepEqual(queries,[['lidl']]);
  assert.equal(stillMissing.status,'partial');
  assert.equal(stillMissing.lastSuccessAt,first.lastSuccessAt);
  assert.equal(stillMissing.offers,1); assert.equal(stillMissing.attemptOffers,0);
  assert.equal(stillMissing.stores[0].status,'ok');
  assert.equal(stillMissing.stores[0].capturedAt,time);
  assert.equal(stillMissing.stores[1].status,'error');
  const later='2026-12-15T07:55:00Z';
  const second=await runRefresh({dataDir,now:clock(later),ifDue:true,collect:async({storeIds})=>{
    queries.push(storeIds);
    return {capturedAt:later,stores:[{store:'lidl',status:'ok',count:1}],
      offers:[{...batch(later).offers[0],store:'lidl',url:'https://www.lidl.pt/p/leite-meio-gordo/p10000584'}]};
  }});
  assert.deepEqual(queries,[['lidl'],['lidl']]);
  assert.equal(second.status,'ok'); assert.equal(second.offers,2); assert.equal(second.attemptOffers,1);
  assert.equal(second.stores[0].capturedAt,time); assert.equal(second.stores[1].capturedAt,later);
  const catalog=await readCatalog({file:join(dataDir,'catalog.json'),now:later});
  assert.equal(catalog.products.flatMap(p=>p.offers).length,2);
  const manual=await runRefresh({dataDir,now:clock(later),collect:async({storeIds})=>{
    queries.push(storeIds);return payload;
  }});
  assert.equal(manual.status,'partial'); assert.equal(queries.at(-1),undefined);
  const tomorrow='2026-12-16T07:00:00Z';
  const next=await runRefresh({dataDir,now:clock(tomorrow),ifDue:true,collect:async({storeIds})=>{
    queries.push(storeIds);return batch(tomorrow);
  }});
  assert.equal(next.status,'ok'); assert.equal(next.attemptsToday,1); assert.equal(queries.at(-1),undefined);
});

test('concurrency: 12 simultaneous requests run a single collector', async t=>{
  const dataDir=await temp(t);
  let count=0;
  const responses=await Promise.all(Array.from({length:12},()=>runRefresh({
    dataDir,now:clock(),collect:async()=>{ count++;await new Promise(r=>setTimeout(r,150));return batch(); }
  })));
  assert.equal(count,1);
  assert.equal(responses.filter(r=>r.status==='ok').length,1);
  assert.equal(responses.filter(r=>r.reason==='busy').length,11);
});

test('a crashed process cannot leave a permanent lock', async t=>{
  const dataDir=await temp(t);
  const child=spawnSync(process.execPath,['-e','console.log(process.pid)'],{encoding:'utf8',windowsHide:true});
  assert.equal(child.status,0);
  const dead=+child.stdout.trim();
  assert.ok(dead>0);
  const folder=join(dataDir,'.refresh.lock');
  await mkdir(folder);
  await writeFile(join(folder,dead+'-'+randomUUID()+'.pid'),'');
  await writeFile(join(dataDir,'refresh-status.json'),JSON.stringify({
    status:'running',startedAt:time,attemptsToday:1,attemptDay:time.slice(0,10)
  }));
  assert.equal((await readRefreshStatus(dataDir)).interrupted,true);
  const status=await runRefresh({dataDir,now:clock(),ifDue:true,collect:async()=>batch()});
  assert.equal(status.status,'ok');
  assert.equal((await readdir(dataDir)).includes('.refresh.lock'),false);
});

test('malformed state is recoverable without exposing its contents',async t=>{
  const dataDir=await temp(t);
  for (const raw of ['null','[false]','{bad']) {
    await writeFile(join(dataDir,'refresh-status.json'),raw);
    assert.equal((await readRefreshStatus(dataDir)).status,'error');
    const result=await runRefresh({dataDir,now:clock(),ifDue:true,collect:async()=>batch()});
    assert.equal(result.status,'ok');
  }
});

test('isolated CLI through project path with spaces and cedilla; no live feeds', async t=>{
  const dir=join(await temp(t),'teste preços');
  await Promise.all(['scripts','lib','sources'].map(part=>mkdir(join(dir,part),{recursive:true})));
  const entry=join(dir,'scripts','refresh.mjs');
  await copyFile(new URL('./refresh.mjs',import.meta.url),entry);
  await copyFile(new URL('./audit-live.mjs',import.meta.url),join(dir,'scripts','audit-live.mjs'));
  await copyFile(new URL('../lib/catalog.mjs',import.meta.url),join(dir,'lib','catalog.mjs'));
  await copyFile(new URL('../lib/retailers-extra.mjs',import.meta.url),join(dir,'lib','retailers-extra.mjs'));
  const ready=batch(new Date().toISOString());
  const urls=[['continente','https://www.continente.pt/produto/ensaio-1.html'],['pingo-doce','https://www.pingodoce.pt/home/produtos/ensaio/ensaio-1.html'],['auchan','https://www.auchan.pt/pt/alimentacao/ensaio/1.html'],['lidl','https://www.lidl.pt/p/ensaio/p1'], ['aldi','https://www.aldi.pt/produto-detalhe/ensaio-1.html'], ['el-corte-ingles','https://www.elcorteingles.pt/supermercado/B052020602301150-ensaio/','B052020602301150'], ['froiz','https://loja.froiz.com/product/1-ensaio'], ['celeiro','https://www.celeiro.pt/1234-ensaio','1234']];
  ready.offers=urls.map(([store,url,sku='1'])=>({...ready.offers[0],store,url,quantity:'1 L',sku}));
  ready.stores=urls.map(([store])=>({store,status:'ok',count:1}));
  await writeFile(join(dir,'sources','index.mjs'),'export async function collectPrices(){return '+JSON.stringify(ready)+';}');
  const start=(...args)=>spawnSync(process.execPath,[entry,...args],{cwd:dir,encoding:'utf8',windowsHide:true});
  assert.equal(JSON.parse(start('--status').stdout).status,'never');
  const result=start();
  assert.equal(result.status,0,result.stderr);assert.equal(JSON.parse(result.stdout).offers,urls.length);
  assert.equal(JSON.parse(start('--status').stdout).status,'ok');
  assert.equal(start('--timeout-sec','nope').status,1);
  const duplicate=start('--if-due');
  assert.equal(duplicate.status,0);
  assert.equal(JSON.parse(duplicate.stdout).status,'skipped');
});

test('PRICE_DATA_DIR is the catalog folder for --status', async t => {
  const dataDir = await temp(t);
  const project = fileURLToPath(new URL('..', import.meta.url));
  const result = spawnSync(process.execPath, ['scripts/refresh.mjs', '--status'], {
    cwd: project, encoding:'utf8', windowsHide:true,
    env: { ...process.env, PRICE_DATA_DIR: dataDir }
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).status, 'never');
});

