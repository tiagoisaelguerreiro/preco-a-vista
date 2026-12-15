import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {extraRetailers} from '../lib/retailers-extra.mjs';

const storeHosts=new Map([
  ['continente','www.continente.pt'],['pingo-doce','www.pingodoce.pt'],
  ['auchan','www.auchan.pt'],['lidl','www.lidl.pt']
]);
const productPaths=new Map([
  ['continente', /^\/produto\/[\w%.-]+-\d+\.html$/u],
  ['pingo-doce', /^\/home\/produtos\/.+\/[^/]+-\d+\.html$/u],
  ['auchan', /^\/pt\/.+\/\d+\.html$/u],
  ['lidl', /^\/p\/[^/]+\/p\d+$/u],
]);
for(const [id,shop] of Object.entries(extraRetailers)){
  storeHosts.set(id,new URL(shop.origin).hostname);
  productPaths.set(id,shop.productPath);
}
function validExtra(store,u,sku){
  const extra=extraRetailers[store];
  return !extra||(!u.search&&!u.hash&&extra.productPath.exec(u.pathname)?.[1]===String(sku??''));
}
export function auditLiveBatch(batch,{now=new Date(),requireAll=false}={}){
  if(!Array.isArray(batch?.offers)||!Array.isArray(batch?.stores))throw new Error('Lote sem formato reconhecido');
  const current=+now,keys=new Set(),counts=new Map(),reports=new Set(),errors=[];
  if(!Number.isFinite(current))throw new Error('Relógio de auditoria inválido');
  for(const [i,row] of batch.offers.entries()){
    const n=i+1,key=String(row?.store)+'|'+String(row?.sku);
    const fail=reason=>errors.push({line:n,store:row?.store,sku:row?.sku,reason});
    const host=storeHosts.get(row?.store),product=productPaths.get(row?.store);
    let u;try{u=new URL(row?.url)}catch{}
    if(!u||!host||u.protocol!=='https:'||u.hostname!==host||u.username||u.password||u.port||!product.test(u.pathname)||!validExtra(row.store,u,row.sku))fail('Ligação oficial de produto em falta ou incompatível');
    if(!row?.name?.trim()||!row?.quantity?.trim()||!String(row?.sku??'').trim())fail('Nome, embalagem ou referência em falta');
    if(typeof row?.price!=='number'||!Number.isFinite(row.price)||row.price<=0||Math.abs(row.price*100-Math.round(row.price*100))>1e-6)fail('Preço em euros inválido');
    const seen=Date.parse(row?.capturedAt??row?.observedAt);
    if(!Number.isFinite(seen)||seen>current+5*60e3||seen<current-38*3600e3)fail('Observação ausente ou fora do intervalo');
    if(row?.conditional||row?.requiresCard||row?.requiresLoyaltyCard||row?.requiresMembership||row?.memberOnly||row?.requiresCoupon||row?.available===false||row?.inStock===false||row?.verified===false)fail('Oferta sem preço público confirmado');
    if(keys.has(key))fail('Referência duplicada');else keys.add(key);
    counts.set(row?.store,(counts.get(row?.store)||0)+1);
  }
  if(batch.excluded!==undefined&&!Array.isArray(batch.excluded))errors.push({reason:'Formato de exclusões inválido'});
  for(const row of Array.isArray(batch.excluded)?batch.excluded:[]){
    const host=storeHosts.get(row?.store),pattern=productPaths.get(row?.store);
    let u;try{u=new URL(row?.url)}catch{}
    const stamp=Date.parse(row?.capturedAt??row?.observedAt);
    if(!u||!host||u.protocol!=='https:'||u.hostname!==host||u.username||u.password||u.port||
       !pattern.test(u.pathname)||!validExtra(row.store,u,row.sku)||!String(row?.sku??'').trim()||!Number.isFinite(stamp)||
       stamp>current+5*60e3||stamp<current-38*3600e3)errors.push({store:row?.store,sku:row?.sku,reason:'Exclusão sem origem ou instante confirmados'});
  }
  for(const shop of batch.stores){
    const id=shop?.store;
    if(!storeHosts.has(id)||reports.has(id)||shop?.count!==(counts.get(id)||0))errors.push({store:id,reason:'Relatório não corresponde ao lote'});
    reports.add(id);
  }
  for(const id of (requireAll?storeHosts.keys():counts.keys()))if(!reports.has(id))errors.push({store:id,reason:'Relatório da loja em falta'});
  return {ok:errors.length===0,total:batch.offers.length,counts:Object.fromEntries(counts),errors};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const filename=process.argv[2];if(!filename)throw new Error('Indica o ficheiro JSON da recolha.');
  const raw=await readFile(filename,'utf8');
  const result=auditLiveBatch(JSON.parse(raw.replace(/^\uFEFF/,'')),{requireAll:process.argv.includes('--todas-lojas')});
  console.log(JSON.stringify({...result,errors:result.errors.slice(0,20)}));
  if(!result.ok)process.exitCode=1;
}

