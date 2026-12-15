import http from 'node:http';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {postSuggestion} from './lib/suggestions.mjs';
import {extraRetailers} from './lib/retailers-extra.mjs';

const project=path.dirname(fileURLToPath(import.meta.url));
const port=Number(process.env.PORT||3217);
const host=process.env.HOST||'127.0.0.1';
const dataDir=process.env.PRICE_DATA_DIR?path.resolve(process.env.PRICE_DATA_DIR):path.join(project,'data');
const catalogFile=path.resolve(process.env.PRICE_CATALOG_FILE||path.join(dataDir,'catalog.json'));
const refreshFile=path.resolve(process.env.PRICE_REFRESH_STATUS||path.join(dataDir,'refresh-status.json'));
const staticRoot=path.join(project,'public');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.avif':'image/avif','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ico':'image/x-icon','.woff2':'font/woff2'};
const knownStores=[{id:'continente',name:'Continente'},{id:'pingo-doce',name:'Pingo Doce'},{id:'lidl',name:'Lidl'},{id:'auchan',name:'Auchan'}];
const notices={unavailable:'Sem preços verificados',empty:'Ainda não há registos'};
const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; connect-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
const storeOptions=()=>catalogFile?{file:catalogFile}:undefined;
function nextMorning(now=new Date()){
  const dt=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
  const o=Object.fromEntries(dt.formatToParts(now).map(x=>[x.type,x.value]));
  const t=new Date(Date.UTC(+o.year,+o.month-1,+o.day+(+o.hour>=7?1:0),7));
  const offset=new Intl.DateTimeFormat('en',{timeZone:'Europe/Lisbon',timeZoneName:'shortOffset'}).formatToParts(t).find(x=>x.type==='timeZoneName').value;
  const m=offset.match(/GMT([+-])(\d+)(?::(\d+))?/);
  if(m)t.setUTCMinutes(t.getUTCMinutes()-(m[1]==='-'?-1:1)*(Number(m[2])*60+Number(m[3]||0)));
  return t.toISOString();
}
function respond(res,status,body,mime='application/json; charset=utf-8',head=false) {
  const b=Buffer.isBuffer(body)?body:Buffer.from(mime.startsWith('application/json')?JSON.stringify(body):String(body));
  res.writeHead(status,{...headers,'Content-Type':mime,'Content-Length':b.length,'Cache-Control':res.getHeader('Cache-Control')||'no-cache'});
  res.end(head?undefined:b);
}
let imports,cache;
const extraFor=id=>Object.hasOwn(extraRetailers,id)?extraRetailers[id]:null;
function addStoreScopes(data){
  const stores=new Map(knownStores.map(s=>[s.id,{...s,count:0,stale:true,updatedAt:null,status:'unavailable'}]));
  for(const s of data.stores||[]){
    const extra=extraFor(s.id);
    const scope=extra?{scope:extra.scope,regionalOnly:extra.regionalOnly}:{};
    stores.set(s.id,{...stores.get(s.id),...s,...scope,status:s.status||(s.count>0?(s.stale?'stale':'ok'):'unavailable')});
  }
  const products=data.products.map(p => p.offers.some(o=>extraFor(o.store)) ? {...p,offers:p.offers.map(o=>{
    const shop=extraFor(o.store);
    return shop?{...o,scope:shop.scope,regionalOnly:shop.regionalOnly}:o;
  })}:p);
  return {...data,products,stores:[...stores.values()]};
}
async function catalog(){
  imports ||= Promise.all([import('./lib/catalog.mjs'),import('./lib/search.mjs')]).catch(error=>{imports=null;throw error;});
  const [{readCatalog},{searchCatalog}]=await imports;
  const snapshot=()=>readCatalog(storeOptions()).then(addStoreScopes);
  let revision='empty';
  try{const a=await fs.stat(catalogFile);revision=a.mtimeMs+':'+a.size+':'+a.ino;}catch(e){if(e.code!=='ENOENT')throw e;}
  const key=revision+':'+Math.floor(Date.now()/30000);
  if(cache?.key!==key){const request=snapshot();cache={key,request};try{await request;}catch(e){if(cache?.request===request)cache=null;throw e;}}
  const data=await (cache?.key===key?cache.request:snapshot());
  return {data,searchCatalog};
}
async function statusFile(){
  try{return JSON.parse(await fs.readFile(refreshFile,'utf8'));}catch(e){if(e.code!=='ENOENT')console.warn('Estado da atualização indisponível.');return null;}
}
let basketModule;
async function basketBody(req) {
  const size=Number(req.headers['content-length']||0);
  if(size>24_576) throw Object.assign(new Error('Cabaz demasiado grande.'),{status:413});
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')) throw Object.assign(new Error('Formato do pedido inválido.'),{status:415});
  const chunks=[];let n=0;
  for await (const part of req){
    n+=part.length;
    if(n>24_576) throw Object.assign(new Error('Cabaz demasiado grande.'),{status:413});
    chunks.push(part);
  }
  let body;
  try {body=JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {throw Object.assign(new Error('Pedido inválido.'),{status:400});}
  if(!body||!Array.isArray(body.items))throw Object.assign(new Error('Falta a lista de artigos.'),{status:400});
  return body.items;
}
async function basketEndpoint(req,res) {
  try {
    const items=await basketBody(req);
    const {data}=await catalog();
    basketModule ||= import('./lib/basket.mjs').catch(e=>{basketModule=null;throw e;});
    const {compareBasket}=await basketModule;
    return respond(res,200,await compareBasket(data,items));
  } catch(e) {
    const status=e.statusCode||e.status;
    if([400,413,415].includes(status))return respond(res,status,{error:e.message});
    throw e;
  }
}
async function handle(req,res){
  const head=req.method==='HEAD';
  const u=new URL(req.url,'http://127.0.0.1');
  if(u.pathname==='/api/suggestions'){
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Allow','POST');
    if(req.method!=='POST')return respond(res,405,{error:'Método não permitido.'},undefined,head);
    const {status,body}=await postSuggestion(req);
    if(status===429)res.setHeader('Retry-After','60');
    return respond(res,status,body);
  }
  if(u.pathname==='/api/basket'&&req.method==='POST')return basketEndpoint(req,res);
  if(req.method!=='GET'&&!head)return respond(res,405,{error:'Método não permitido.'},undefined,head);
  if(u.pathname.startsWith('/api/')){
    if(!['/api/catalog','/api/search','/api/product','/api/health'].includes(u.pathname))return respond(res,404,{error:'Página não encontrada.'},undefined,head);
    const {data,searchCatalog}=await catalog();
    if(u.pathname==='/api/catalog')return respond(res,200,data,undefined,head);
    if(u.pathname==='/api/search')return respond(res,200,await searchCatalog(data,u.searchParams),undefined,head);
    if(u.pathname==='/api/product'){
      const id=u.searchParams.get('id');const product=data.products.find(p=>p.id===id);
      return respond(res,product?200:404,product||{error:'Produto não encontrado.'},undefined,head);
    }
    const refresh=await statusFile();
    const counts=data.stores.filter(x=>x.count>0&&!x.stale);
    const present=new Set(counts.map(x=>x.id));
    return respond(res,200,{app:'preco-a-vista',status:knownStores.every(x=>present.has(x.id))?'ready':counts.length?'partial':'empty',updatedAt:data.updatedAt??null,stores:data.stores,refresh,nextUpdate:nextMorning(),timezone:'Europe/Lisbon',notice:counts.length?null:notices.empty},undefined,head);
  }
  let asset;
  try{asset=decodeURIComponent(u.pathname);}catch{return respond(res,400,{error:'Endereço inválido.'},undefined,head);}
  if(asset==='/')asset='/index.html';
  const mime=asset==='/support-config.json'?'application/json; charset=utf-8':types[path.extname(asset)];
  if(!/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+$/.test(asset)||!mime)return respond(res,404,{error:'Página não encontrada.'},undefined,head);
  const file=path.join(staticRoot,...asset.slice(1).split('/'));
  try{return respond(res,200,await fs.readFile(file),mime,head);}
  catch(e){if(e.code!=='ENOENT'&&e.code!=='EISDIR')throw e;return respond(res,404,{error:'Página não encontrada.'},undefined,head);}
}
const service=http.createServer((req,res)=>{handle(req,res).catch(e=>{console.error('Erro ao servir pedido:',e.code||e.message);if(!res.headersSent)respond(res,500,{error:'Não foi possível carregar os dados. Tenta novamente.'},undefined,req.method==='HEAD');else res.end();});}).on('error',e=>{console.error(e.code==='EADDRINUSE'?'A porta já está em uso.':e.message);process.exitCode=1;});
service.listen(port,host,()=>{
  console.log('Preço à Vista: http://'+host+':'+service.address().port+'/');
  if(process.env.PRICE_SCHEDULE==='1'){
    import('./scripts/schedule.mjs').then(({startMorningSchedule})=>startMorningSchedule()).catch(e=>{
      console.error('Agenda indisponível:',e.message);
    });
  }
  if(process.env.PRICE_CATALOG_URL){
    import('./scripts/sync-catalog.mjs').then(({startCatalogSync})=>startCatalogSync({catalogFile,refreshFile})).catch(e=>{
      console.error('Cópia do catálogo indisponível:',e.message);
    });
  }
});




