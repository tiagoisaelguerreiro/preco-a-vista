// O ALDI publica as ofertas da semana (incluindo dias futuros) numa única página.
// Conferir o cartão visível com os dados do mesmo artigo já incluídos no HTML;
// sem chamar APIs, ler folhetos por OCR, pedir imagens ou presumir stock local.
import {reader} from './http.mjs';
import {quantity} from './parsers.mjs';
import {parsePack} from '../lib/catalog.mjs';
import {extraRetailers} from '../lib/retailers-extra.mjs';

const {origin,sourceUrl,productPath}=extraRetailers.aldi;
const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'});
const clean=s=>typeof s==='string'?s.replace(/[\u200b\u00ad]/g,'').replace(/\s+/g,' ').trim():'';
const text=s=>clean(s.replace(/<!--.*?-->|<[^>]*>/gs,'').replaceAll('&#x27;',"'").replaceAll('&amp;','&').replaceAll('&quot;','"'));
const fold=s=>clean(s).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const money=n=>typeof n==='number'&&n>0&&n<=100000&&Math.abs(n*100-Math.round(n*100))<1e-6;
const conditions=/\b(?:cartao|cupao|clube|app|exclusiv[oa]s?|leve|pague|compre|oferta|na compra|por cada|desde|a partir de|deposito|escorrido|sortido|esgotado|indisponivel|limitado a|vinhos?|cervejas?|espumante|sangria|vodka|gin|rum|whisky|licor|aguardente)\b|\d+\s*(?:por\b|\+)/;
// Um campo de preço ou elegibilidade novo tem de ser revisto antes de ser usado.
const known=(o,keys)=>o&&typeof o==='object'&&Object.keys(o).every(k=>keys.includes(k));
const productFields=['_neuralsearch','isAvailable','isDrainedWeight','brandName','assets','campaigns',
  'isDepositProduct','salesUnit','name','currentPrice','productSlug','promotionPrices','objectID',
  'isCooling','nutriScore','isFreezing','hierarchicalCategories','categoryIDs','mainCategoryID','shortDescription'];
const fields=['priceValue','strikePrice','basePrice','validFrom','validUntil','validFromLocalDate','validUntilLocalDate'];
const extraInfo=info=>info!=null&&(!known(info,['richTextContent','cleanText'])||!!clean(info.cleanText)||!!info.richTextContent?.length);
const detail=/^\d{4}-\d\d-\d\d$/;
function formatError(){return new Error('Formato da página de campanhas do ALDI não reconhecido.');}
function weekly(html) {
  try {
    const scripts=[...html.matchAll(/<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/gi)];
    if(scripts.length!==1||!html.includes('rel="canonical" href="'+sourceUrl+'"'))return;
    const page=JSON.parse(scripts[0][1]).props.pageProps;
    const entries=JSON.parse(page.apiData).filter(([id])=>id==='OFFER_GET');
    const data=entries[0]?.[1];
    if(page.locale==='pt'&&entries.length===1&&known(data.req,['locale','week'])&&data.req.locale==='pt'&&data.req.week==='current'&&
       Array.isArray(data.res.categories)&&data.res.algoliaDataMap&&typeof data.res.algoliaDataMap==='object')
      return data.res;
  }catch{ /* formato diferente: não aceitar preços */ }
}

// Um SKU repetido ou um preço visível em duplicado não é uma confirmação.
function tiles(html) {
  const result=new Map();
  const segments=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').split('<div class="product-tile"').slice(1);
  for(const segment of segments) {
    const end=segment.indexOf('</a>');
    if(end<0)continue;
    const tile=segment.slice(0,end),url=tile.match(/<a\b[^>]*\bhref="([^"]+)"/)?.[1];
    if(!url?.startsWith(origin+'/'))continue;
    const sku=productPath.exec(url.slice(origin.length))?.[1];
    if(sku)result.set(sku,result.has(sku)?null:{url,tile});
  }
  return result;
}
function field(tile,key) {
  const parts=tile.split('data-testid="'+key+'"');
  if(parts.length!==2)return parts.length===1?'':null;
  const raw=parts[1].replaceAll('<!-- -->','').match(/^[^>]*>(?:<span>)?([^<]*)<\//);
  return raw?text(raw[1]):null;
}
function category(product,sku) {
  // Apenas o caminho publicado da imagem indica o departamento. Não pedir o ficheiro.
  const primary=product.assets?.filter(a=>a.type==='primary');
  if(primary?.length!==1)return;
  const path=primary[0].url;
  if(!path?.startsWith('https://prd.an-pcm.com/dam/products/')||!path.includes('/pt/'+sku+'/'))return;
  const [,dept,sub]=path.match(/\/products\/(\d\d)_[^/]+\/(\d\d-\d\d)_/)||[];
  if(sub==='05-69')return 'Charcutaria';
  if(sub==='05-71')return 'Carne e peixe';
  if(sub==='14-09')return 'Bebé';
  if(sub==='14-08')return 'Higiene pessoal';
  if(sub==='16-85')return 'Animais';
  if(sub==='16-06')return 'Limpeza';
  return {'02':'Padaria e pastelaria','03':'Pequeno-almoço','04':'Laticínios e ovos','05':'Refeições prontas',
    '06':'Carne e peixe','07':'Congelados','08':'Fruta e legumes','09':'Mercearia','10':'Bebidas','11':'Mercearia'}[dept];
}
function pack(sales,description) {
  if(/^kg - 1000 g$/i.test(sales))return {quantity:'1 kg',loose:true};
  const match=sales.match(/^(\d+(?:[.,]\d+)?\s*(?:g|kg|ml|cl|l))(?: (unidade|embalagem|saco|pack))?(?: - (\d+(?:[.,]\d+)?\s*(?:g|kg|ml|cl|l)))?$/i);
  if(!match)return;
  let label=quantity(match[1]);
  const size=parsePack(label);
  if(!size||match[3]&&parsePack(quantity(match[3]))?.key!==size.key)return;
  const group=description.match(/^pack de (\d{1,3}\s*x\s*\d+(?:[.,]\d+)?\s*(?:g|kg|ml|cl|l));?$/i);
  if(group){
    label=quantity(group[1]);
    const split=parsePack(label);
    if(!split||split.count<2||split.unit!==size.unit||split.total!==size.total)return;
  }else if(match[2]?.toLowerCase()==='pack'||/\bpack\b|\d+\s*[x×]/i.test(description))return;
  return {quantity:label,loose:false};
}
function active(value,now) {
  return Number.isSafeInteger(value?.validFrom)&&Number.isSafeInteger(value.validUntil)&&
    value.validFrom<=now&&now<=value.validUntil;
}
function offer(product,sku,{url,tile},capturedAt,now) {
  const name=clean(product.name),brand=clean(product.brandName),sales=clean(product.salesUnit);
  if(!name||!sales||!known(product,productFields)||product.isAvailable!==true||product.isDepositProduct!==false||
     product.isDrainedWeight!==false||product.objectID!==sku||
     url!==origin+'/produto-detalhe/'+product.productSlug+'.html'||field(tile,'product-name')!==name||
     field(tile,'brand-name')!==brand||field(tile,'tag-sales-unit')!==sales)return;
  const cat=category(product,sku);
  if(!cat||conditions.test(fold(text(tile.replaceAll('>','> '))+' '+[name,brand,sales,product.shortDescription].join(' '))))return;
  const item=pack(sales,clean(product.shortDescription));
  if(!item||!product.campaigns?.every(c=>known(c,['type','name','validFrom','validUntil']))||
     !product.campaigns.some(c=>c.type==='Promotion'&&c.name==='pt'&&active(c,now)))return;
  const promos=product.promotionPrices?.filter(p=>active(p,now)),price=product.currentPrice;
  if(promos?.length!==1||!active(price,now))return;
  const promo=promos[0],value=price.priceValue;
  if(!money(value)||promo.priceValue!==value||field(tile,'tag-current-price-amount')!==value.toFixed(2)||
    price.validFrom!==promo.validFrom||price.validUntil!==promo.validUntil||
    [promo,price].some(p=>!known(p,fields)||p.strikePrice!==undefined&&!known(p.strikePrice,['strikePriceValue'])))return;
  const start=new Date(price.validFrom*1000),end=new Date(price.validUntil*1000);
  if(day.format(start)!==promo.validFromLocalDate||day.format(end)!==promo.validUntilLocalDate)return;
  const crossed=price.strikePrice?.strikePriceValue;
  if(crossed!==promo.strikePrice?.strikePriceValue||
    (crossed!==undefined&&(!money(crossed)||crossed<=value))||
    field(tile,'tag-cross-price-label')!==(crossed===undefined?'':crossed.toFixed(2)))return;
  const base=price.basePrice,visible=field(tile,'tag-base-price'),rate={};
  if(base!==undefined||promo.basePrice!==undefined||visible!==''||item.loose){
    if(base?.length!==1||promo.basePrice?.length!==1||
       ![base[0],promo.basePrice[0]].every(b=>known(b,['basePriceValue','basePriceScale'])))return;
    const {basePriceValue:n,basePriceScale:scale}=base[0],size=parsePack(item.quantity);
    if(!money(n)||promo.basePrice[0].basePriceValue!==n||promo.basePrice[0].basePriceScale!==scale||
      scale!==size.unit.toLowerCase()||visible!==scale+' = '+n.toFixed(2)||Math.abs(value/size.total-n)>.005001)return;
    rate.unit=size.unit;rate.pricePerUnit=n;
  }
  return {store:'aldi',sku,name:item.loose?name+' · Ao peso':name,brand,quantity:item.quantity,category:cat,
    price:value,...rate,url,sourceUrl,capturedAt,validFrom:start.toISOString(),validUntil:end.toISOString()};
}
export function parseAldi(html,capturedAt) {
  const data=weekly(html),now=Date.parse(capturedAt)/1000;
  if(!data||!Number.isFinite(now))throw formatError();
  const on=day.format(new Date(capturedAt)),cards=tiles(html),allowed=new Set(),rows=[];
  const products=Object.entries(data.algoliaDataMap);
  if(!products.length||!cards.size||!data.categories.length)throw formatError();
  for(const group of data.categories) {
    if(!detail.test(group?.startDate)||!detail.test(group?.endDate)||group.startDate>on||group.endDate<on||
       !Array.isArray(group.content)||extraInfo(group.infoboxText))continue;
    for(const section of group.content) {
      if(!Array.isArray(section?.productIds)||extraInfo(section.informationText)||conditions.test(fold(section.title)))continue;
      for(const id of section.productIds)allowed.add(id);
    }
  }
  for(const [sku,product] of products) {
    const card=cards.get(sku);
    if(!card||!allowed.has(sku)||!/^\d{5,16}$/.test(sku))continue;
    try {
      const row=offer(product,sku,card,capturedAt,now);
      if(row)rows.push(row);
    }catch{ /* um campo ambíguo exclui apenas este artigo */ }
  }
  return {rows,seen:products.length};
}
export async function collectAldi(signal,open=reader) {
  signal?.throwIfAborted();
  try{
    const get=await open(origin,signal);
    const html=await get(sourceUrl),lastRead=new Date().toISOString();
    signal?.throwIfAborted();
    const result=parseAldi(html,lastRead);
    return {...result,pages:1,failures:[],lastRead};
  }catch(error){
    signal?.throwIfAborted();
    const message=error.stopFeed||/^HTTP \d{3}$|^Formato da página/.test(error.message)?error.message:
      'Não foi possível obter as campanhas públicas do ALDI.';
    return {rows:[],pages:0,seen:0,failures:[message],lastRead:null};
  }
}
