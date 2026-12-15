import {extraRetailers} from '../lib/retailers-extra.mjs';
import {lidlLinks,lidlGrid,lidlPlan,isLidlRetailPack} from './lidl.mjs';
import {parsePack} from '../lib/catalog.mjs';
import {sources, listingPages, lidlPages} from './pages.mjs';
import {reader} from './http.mjs';
import {parsePage} from './parsers.mjs';
import {mapped} from './identities.mjs';
import {verifiedProductPages,parseVerifiedProduct} from './verified-products.mjs';

// Uma tentativa pode demorar até 16 s mais a pausa definida por robots.txt.
// Reservar essa margem no limite global de 510 s, sem perder as outras lojas.
const STORE_BUDGET_MS=260_000, LIDL_BUDGET_MS=465_000, LIDL_MENU_MS=90_000;
const HALF_CENT=0.005001;

// Embalagens e preços incoerentes ficam de fora. Se há peso escorrido
// explicitamente declarado a base publicada pode ser diferente do peso bruto.
function checkPack(item) {
  if(isLidlRetailPack(item))return 'ok';
  const size=parsePack(item.quantity);
  if(!size) {
    const weights=item.quantity?.match(/^(.+) \(escorrido: ([\d,]+ (?:kg|g))\)$/);
    if(!weights||!item.pricePerUnit||item.unit!=='kg')return 'unknown';
    const full=parsePack(weights[1]),drained=parsePack(weights[2]);
    return full?.unit==='kg'&&drained?.unit==='kg'&&drained.total<=full.total&&
      [full,drained].some(p=>Math.abs(item.price/p.total-item.pricePerUnit)<=HALF_CENT)?'ok':'unknown';
  }
  if(!item.unit&&!item.pricePerUnit)return 'ok';
  // Adoçantes vendidos à caixa podem ter «0,00 €/un» por arredondamento.
  // Conservar o preço da embalagem, nunca apresentar zero como preço avulso.
  if(item.unit==='un'&&item.pricePerUnit===null)return 'ok';
  if(item.unit!==size.unit||!item.pricePerUnit)return 'unknown';
  const expected=item.price/size.total;
  if(Math.abs(expected-item.pricePerUnit)<=HALF_CENT)return 'ok';
  return size.unit==='kg'||size.unit==='L'?'conflict':'unknown';
}
const scope={
  continente:'Continente Online · seleção de categorias, sem código postal',
  'pingo-doce':'Pingo Doce Online · seleção de categorias e fichas públicas, sem código postal',
  auchan:'Auchan Online · seleção de categorias, sem código postal',
  lidl:'Lidl Portugal · seleção de artigos em loja e campanhas dentro da validade',
};
export function finalizeStore(store,rows,{pages=0,seen=0,failures=[]}={}) {
  const unique=new Map(),conflicts=new Map();
  function conflict({sku,url,capturedAt}){
    if(!conflicts.has(sku)||capturedAt>conflicts.get(sku).capturedAt)
      conflicts.set(sku,{store,sku,url,capturedAt});
  }
  for(const raw of rows) {
    const result=checkPack(raw);
    if(result==='conflict')conflict(raw);
    if(result!=='ok')continue;
    const row=mapped(raw),old=unique.get(row.sku);
    if(old&&(old.price!==row.price||old.quantity!==row.quantity)) {
      conflict(old);
      conflict(row);
      continue;
    }
    if(!old||row.capturedAt>old.capturedAt)unique.set(row.sku,row);
  }
  for(const key of conflicts.keys())unique.delete(key);
  const offers=[...unique.values()];
  const status=!offers.length?'error':failures.length?'partial':'ok';
  const extra=extraRetailers[store];
  const report={store,status,...(store==='lidl'||extra?{complete:false}:{}),count:offers.length,sourceUrl:extra?.sourceUrl||sources[store].origin+'/',scope:extra?.scope||scope[store],
    pages,seen,excluded:Math.max(0,seen-offers.length),failedPages:failures.length};
  if(failures.length)report.error=failures[0];
  else if(!offers.length)report.error='Nenhum preço válido na seleção de hoje.';
  return {offers,report,excluded:[...conflicts.values()]};
}

export function sourcePages(store,sitemap,at=new Date(),grids=[]) {
  if(store==='lidl')return lidlPlan(sitemap,lidlPages(sitemap),grids,at);
  return [...listingPages(store,at),...verifiedProductPages(store)];
}

export function parseSourcePage(store,page,html) {
  const parse=page.sku?parseVerifiedProduct:parsePage;
  const {offers,total,invalid}=parse(store,page,html);
  if(!total||invalid===total||(!offers.length&&store!=='lidl')||
    (store==='lidl'&&(!html.includes('application/ld+json')||!html.includes('data-nuxt-data="pdp-view"')))) {
    throw new Error('Formato da página não reconhecido.');
  }
  return {offers,total};
}

// Uma ficha movida não implica uma falha de ligação à loja. Uma recusa
// explícita (robots, bloqueio, pedido de autenticação) interrompe tudo.
function stalePage(error) {return /^HTTP (?:30[1278]|404|410)$/.test(error?.message||'');}

async function lidlMenu(get,signal,started,failures,stats) {
  const {origin,prefix}=sources.lidl;
  const grids=[];
  let sitemap='',home='';
  async function index(url) {
    signal?.throwIfAborted();
    try {return await get(url);}
    catch(error) {
      signal?.throwIfAborted();
      if(error.stopFeed)throw error;
      failures.push(reason(error));
      return '';
    }
  }
  sitemap=await index(origin+prefix);
  home=await index(origin+'/');
  const links=lidlLinks(home);
  stats.menuPages=0;stats.menuPlanned=links.length;
  if(home&&!links.length)failures.push('Não foi possível reconhecer o menu público do Lidl.');
  let missed=0;
  for(const url of links){
    if(Date.now()-started>=LIDL_MENU_MS){
      failures.push('Tempo para ler as categorias do Lidl atingido.');
      break;
    }
    const html=await index(url);
    if(!html){
      if(++missed>=3)break;
      continue;
    }
    missed=0;stats.menuPages++;
    grids.push(...lidlGrid(html));
  }
  stats.cards=grids.length;
  if(stats.menuPages&&!grids.length)failures.push('Formato das categorias do Lidl não reconhecido.');
  return sourcePages('lidl',sitemap,new Date(),grids);
}


async function collectExtra(store, signal, onProgress, open) {
  const shop = extraRetailers[store];
  const started=Date.now();
  let stats={rows:[],pages:0,seen:0,failures:[]};
  try{
    const get=await open(shop.origin,signal);
    if(store==='el-corte-ingles'){
      const {collectEci}=await import('./eci.mjs');
      stats=await collectEci({signal,get,budgetMs:225_000});
    }else if(store==='froiz'){
      const {collectFroiz}=await import('./froiz.mjs');
      stats=await collectFroiz(signal,async()=>get);
    }else if(store==='aldi'){
      const {collectAldi}=await import('./aldi.mjs');
      stats=await collectAldi(signal,async()=>get);
    }else if(store==='celeiro'){
      const {celeiroPages,parseCeleiro}=await import('./celeiro.mjs');
      for(const page of celeiroPages()){
        signal?.throwIfAborted();
        if(Date.now()-started>=STORE_BUDGET_MS){
          stats.failures.push('Tempo de recolha desta loja atingido; seleção incompleta.');
          break;
        }
        try{
          const html=await get(page.url), capturedAt=new Date().toISOString();
          const p=parseCeleiro({...page,capturedAt},html);
          if(!p?.total || p.invalid===p.total)throw new Error('Formato da página não reconhecido.');
          stats.lastRead=capturedAt;stats.pages++;stats.seen+=p.total;stats.rows.push(...p.offers);
        }catch(error){
          signal?.throwIfAborted();
          stats.failures.push(reason(error));
          if(error.stopFeed)break;
        }
      }
    }
  }catch(error){
    signal?.throwIfAborted();
    stats.failures.push(reason(error));
  }
  signal?.throwIfAborted();
  const result=finalizeStore(store,stats.rows.filter(r=>r.store===store),stats);
  if(stats.lastRead)result.report.capturedAt=stats.lastRead;
  onProgress?.(result.report);
  return result;
}

export async function collectStore(store,signal,onProgress,open=reader) {
  if(extraRetailers[store])return collectExtra(store,signal,onProgress,open);
  const {origin}=sources[store];
  const rows=[],failures=[];
  let pages=0,seen=0,consecutive=0,lastRead=null;
  const started=Date.now(),budget=store==='lidl'?LIDL_BUDGET_MS:STORE_BUDGET_MS;
  const stats={};
  try {
    const get=await open(origin,signal);
    const list=store==='lidl'?await lidlMenu(get,signal,started,failures,stats):sourcePages(store);
    if(store==='lidl')stats.plannedPages=list.length;
    if(!list.length)failures.push('Não foi possível reconhecer o índice desta loja.');
    for(const page of list){
      signal?.throwIfAborted();
      if(Date.now()-started>=budget){
        failures.push('Tempo de recolha desta loja atingido; seleção incompleta.');
        break;
      }
      try{
        const html=await get(page.url);
        const capturedAt=new Date().toISOString();
        const {offers,total}=parseSourcePage(store,{...page,capturedAt},html);
        lastRead=capturedAt;
        seen+=total;pages++;consecutive=0;
        rows.push(...offers);
      }catch(error){
        signal?.throwIfAborted();
        failures.push(reason(error));
        if(error.stopFeed)break;
        if(store==='lidl'&&stalePage(error))consecutive=0;
        else if(++consecutive>=3)break;
      }
    }
  }catch(error){
    signal?.throwIfAborted();
    failures.push(reason(error));
  }
  const result=finalizeStore(store,rows,{pages,seen,failures});
  Object.assign(result.report,stats);
  if(lastRead)result.report.capturedAt=lastRead;
  onProgress?.(result.report);
  return result;
}
function reason(error){
  if(error?.name==='TimeoutError')return 'Tempo de resposta excedido.';
  if(error?.stopFeed||/^HTTP \d{3}$|^Formato da página/.test(error?.message||''))return error.message;
  return 'Não foi possível obter uma página pública da loja.';
}

/** Recolha direta para o agendador. Não grava HTML, não inventa observações
 * em caso de falha e não revalida o histórico com um timestamp artificial. */
export async function collectPrices({signal,onProgress,storeIds}={}) {
  signal?.throwIfAborted();
  const ids=[...Object.keys(sources),...Object.keys(extraRetailers)].filter(id=>storeIds===undefined||storeIds.includes(id));
  const result=await Promise.all(ids.map(store=>collectStore(store,signal,onProgress)));
  signal?.throwIfAborted();
  return {offers:result.flatMap(x=>x.offers),excluded:result.flatMap(x=>x.excluded),
    stores:result.map(x=>x.report),capturedAt:new Date().toISOString()};
}
