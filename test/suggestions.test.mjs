import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, readdir, readFile, realpath, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename, dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isSameOrigin, validateSuggestion} from '../lib/suggestions.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const example = {product:' Café  Moído 250 g ',store:'pingo-doce',message:'Torrado\nsem açúcar.'};
const cleaned = {product:'Café Moído 250 g',store:'pingo-doce',message:'Torrado sem açúcar.'};

async function site(t) {
  const parent = await realpath(tmpdir());
  const dir = await mkdtemp(join(parent,'preco-inbox-'));
  const box = join(dir,'suggestions');
  const env = {...process.env,PORT:'0',PRICE_SUGGESTIONS_DIR:box,PRICE_DATA_DIR:dir,
    PRICE_CATALOG_FILE:join(dir,'catalog.json'),PRICE_REFRESH_STATUS:join(dir,'refresh-status.json')};
  const child = spawn(process.execPath,['server.mjs'],{cwd:root,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
  t.after(async()=>{
    if(child.exitCode === null && child.signalCode === null) {
      const stopped = once(child,'exit'); child.kill(); await stopped;
    }
    const actual = await realpath(dir);
    assert.equal(dirname(actual),parent);
    assert.match(basename(actual),/^preco-inbox-[a-zA-Z0-9]+$/);
    await rm(actual,{recursive:true,force:true});
  });
  const [line] = await once(child.stdout,'data',{signal:AbortSignal.timeout(6000)});
  const origin = line.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0];
  const send = async (value,headers={})=>fetch(origin+'/api/suggestions',{
    method:'POST',headers:{origin,'content-type':'application/json',...headers},
    body:typeof value === 'string'?value:JSON.stringify(value),signal:AbortSignal.timeout(5000)
  });
  const read = ()=>spawnSync(process.execPath,['scripts/suggestions.mjs'],{cwd:root,env,windowsHide:true,encoding:'utf8'});
  return {dir,box,origin,send,read};
}

test('Suggestions: the published site accepts its own https origin and rejects other sites',()=>{
  const req=(origin,host,site)=>({headers:{origin,host,'sec-fetch-site':site}});
  assert.equal(isSameOrigin(req('https://preco.example','preco.example')),true);
  assert.equal(isSameOrigin(req('http://127.0.0.1:3217','127.0.0.1:3217')),true);
  assert.equal(isSameOrigin(req('http://localhost:3217','localhost:3217')),true);
  assert.equal(isSameOrigin(req('https://evil.example','preco.example')),false);
  assert.equal(isSameOrigin(req('https://preco.example','preco.example','cross-site')),false);
  assert.equal(isSameOrigin(req('null','preco.example')),false);
});

test('Suggestions: required product, known stores, bounded text and no extra data fields',()=>{
  assert.deepEqual(validateSuggestion(example),cleaned);
  assert.deepEqual(validateSuggestion({product:'Açúcar'}),{product:'Açúcar',store:'',message:''});
  assert.ok(validateSuggestion({product:'a'.repeat(160),message:'b'.repeat(500)}));
  for(const input of [null, [], 123, {}, {product:'  '}, {product:'?!'}, {product:'a'.repeat(161)},
    {...example,store:'outra'}, {...example,store:4}, {...example,price:1}, {...example,contact:'QA'},
    {...example,message:null}, {...example,message:'a'.repeat(501)}, {...example,message:'\u001b[0m'},
    {...example,product:'ABC\u202e'}, {...example,message:'\udc00'}]) assert.equal(validateSuggestion(input),null);
});

test('Suggestions: supported supermarket IDs survive the inbox round trip; similar strings are rejected',async t=>{
  const {send,read}=await site(t);
  for(const [store,name] of [['el-corte-ingles','El Corte Inglés'],['froiz','Froiz'],['celeiro','Celeiro'],['aldi','ALDI']]){
    const entry={...cleaned,store};
    assert.deepEqual(validateSuggestion(entry),entry);
    assert.equal((await send(entry)).status,201);
    assert.ok(read().stdout.includes(name));
    assert.equal(validateSuggestion({...entry,store:store+'!'}),null);
  }
});

test('Suggestions: one private record on simultaneous retries; reader works; no catalogue writes',async t=>{
  const {dir,box,origin,send,read} = await site(t);
  assert.match(read().stdout,/Ainda não há/);
  const responses = await Promise.all([send(example),send(cleaned),send(example)]);
  for(const res of responses) {
    assert.equal(res.status,201);
    assert.equal(res.headers.get('cache-control'),'no-store');
    assert.deepEqual(await res.json(),{ok:true});
  }
  assert.deepEqual(await readdir(dir),['suggestions']);
  const names = await readdir(box);
  assert.equal(names.length,1);
  const {receivedAt,...entry}=JSON.parse(await readFile(join(box,names[0]),'utf8'));
  assert.ok(Number.isFinite(Date.parse(receivedAt)));
  assert.deepEqual(entry,cleaned);
  const cli=read();
  assert.equal(cli.status,0);
  assert.match(cli.stdout,/Café Moído 250 g/);
  assert.match(cli.stdout,/Pingo Doce/);
  assert.match(cli.stdout,/Torrado sem açúcar\./);
  for(const path of ['/api/suggestions','/data/suggestions/'+names[0],'/scripts/suggestions.mjs','/data/catalog.json']) {
    const res=await fetch(origin+path);
    assert.ok([404,405].includes(res.status));
    assert.doesNotMatch(await res.text(),/Café|Torrado/);
  }
  assert.equal((await fetch(origin+'/suggest.html')).status,200);
});

test('Suggestions: other origins, malformed or oversized submissions never persist',async t=>{
  const {dir,send}=await site(t);
  assert.equal((await send(example,{origin:'null'})).status,403);
  assert.equal((await send(example,{origin:'https://example.invalid'})).status,403);
  assert.equal((await send(example,{'sec-fetch-site':'cross-site'})).status,403);
  assert.equal((await send(example,{'content-type':'text/plain'})).status,415);
  assert.equal((await send({})).status,400);
  assert.equal((await send('{')).status,400);
  assert.equal((await send('a'.repeat(8193))).status,413);
  assert.deepEqual(await readdir(dir),[]);
});

test('Suggestions: storage failure cannot yield false confirmation',async t=>{
  const {box,send}=await site(t);
  await writeFile(box,'not a directory');
  const res=await send(example);
  assert.equal(res.status,503);
  assert.deepEqual(Object.keys(await res.json()),['error']);
  assert.equal((await send(example)).status,503);
  assert.equal(await readFile(box,'utf8'),'not a directory');
});

test('Suggestions: burst limit, duplicate acknowledgements and server-side count',async t=>{
  const {box,send}=await site(t);
  for(let n=0;n<12;n++) assert.equal((await send({product:'QA '+n})).status,201);
  const denied=await send({product:'Outra sugestão'});
  assert.equal(denied.status,429);
  assert.equal(denied.headers.get('retry-after'),'60');
  assert.equal((await send({product:'QA 4'})).status,201);
  assert.equal((await readdir(box)).length,12);
});
