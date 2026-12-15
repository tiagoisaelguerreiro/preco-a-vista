import {lidlDetail} from './lidl.mjs';
import {sources} from './pages.mjs';
import verifiedGTIN from './verified-gtin.json' with {type:'json'};

// Subconjunto das entidades usadas nos atributos HTML públicos dos catálogos.
const entities={
  amp:'&',lt:'<',gt:'>',nbsp:' ',euro:'€',quot:'"',apos:"'",times:'x',reg:'®',
  ordm:'º',ordf:'ª',deg:'°',ndash:'–',mdash:'—',rsquo:'’',laquo:'«',raquo:'»',trade:'™',
};
for(const [suffix,base,accent] of [
  ['acute','aeiou','áéíóú'],['cedil','c','ç'],['tilde','aon','ãõñ'],
  ['circ','aeiou','âêîôû'],['grave','aeiou','àèìòù'],['uml','aeiou','äëïöü']
]) [...base].forEach((letter,i)=>{
  entities[letter+suffix]=accent[i];
  entities[letter.toUpperCase()+suffix]=accent[i].toUpperCase();
});
function decode(s) {
  return String(s??'').replace(/&([A-Za-z]+|#x[\da-fA-F]+|#\d+);/g,(entity,key)=>{
    if(key[0]!=='#')return Object.hasOwn(entities,key)?entities[key]:entity;
    const cp=Number(key.slice(1).replace(/^x/,'0x'));
    return cp>0&&cp<=1114111?String.fromCodePoint(cp):'';
  });
}
const clean=s=>String(s??'').replace(/[\u200b\u00ad]/g,'').replace(/\s+/g,' ').trim();
const text=s=>clean(decode(String(s??'').replace(/<[^>]*>/g,'')));
const fold=s=>String(s).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const field=(s,r)=>s.match(r)?.[1];
function data(s,r) {
  try{return JSON.parse(decode(field(s,r)));}catch{return null;}
}
function amount(s) {
  const match=String(s??'').trim().match(/^(\d{1,5}(?:[.,]\d{1,4})?)\s*€?$/);
  const n=Number(match?.[1].replace(',','.'));
  return n>0?n:null;
}
function asPrice(s) {
  const n=amount(s);
  return n&&Math.abs(n*100-Math.round(n*100))<1e-6?n:null;
}
const keepCase=new Set(['uht','bio','xl','xxl','s','m','l','sdr','pvp','zero%','iq','nfc','do','ml']);
function proper(s) {
  const t=clean(s);
  if(!t||t.toUpperCase()!==t)return t;
  return t.toLocaleLowerCase('pt-PT').replace(/[\p{L}]+/gu,(w,index)=>{
    if(keepCase.has(w)&&w!=='do'&&w!=='ml')return w.toUpperCase();
    if(index&&/^(e|de|da|do|dos|das|a|o|ao|com|em|sem|para|no|na|ou)$/.test(w))return w;
    return w[0].toLocaleUpperCase('pt-PT')+w.slice(1);
  }).replace(/\bC\/\s*/g,'com ').replace(/\bS\/\s*/g,'sem ');
}
const packRE=/(?:(\d{1,3})\s*[x×]\s*)?(\d{1,5}(?:[.,]\d{1,4})?)\s*(kg|grs?|g|ml|cl|lts?|litros?|l|unidades?|unids?|und|un|uds|dos|doses?|cápsulas?|rolos?|u)\.?(?:\s*[x×]\s*(\d{1,3}))?$/i;
const fmtnum=n=>String(Number(n.toFixed(5))).replace('.',',');
export function quantity(value) {
  const s=clean(value).replace(/^(?:cada\s*)?(?:emb(?:alagem)?\.?|pack|lata|frasco|garrafa|saco)\s*/i,'');
  // Um total e uma contagem declarados pela loja, não uma estimativa.
  // Ex.: «emb. 960 gr (8 un)» são 8 x 120 g (e não 8 x 960 g).
  const group=s.match(/^([\d.,]+)\s*(kg|grs?|g|ml|cl|lts?|l)\s*\((\d{1,3})\s*un(?:id)?\.?\)$/i);
  if(group){
    const count=Number(group[3]);
    if(!count)return null;
    const label=quantity(group[1]+group[2]);
    return count===1?label:splitTotal(label,count);
  }
  const drained=field(s,/\(\s*peso escorrido:?\s*(\d+(?:[,.]\d+)?\s*(?:g|gr|kg))\s*\)$/i);
  const raw=drained?s.split('(')[0].trim():s;
  const m=raw.match(packRE);
  if(!m||m.index!==0||m[1]&&m[4])return null;
  let v=Number(m[2].replace(',','.')),unit=fold(m[3]),count=Number(m[1]||m[4]||1);
  if(v<=0||count<1)return null;
  if(/^l/.test(unit))unit='L';
  else if(/^g/.test(unit))unit='g';
  else if(/^u/.test(unit))unit='un';
  else if(unit.startsWith('dos'))unit='doses';
  else if(unit.startsWith('rolo'))unit='rolos';
  else if(unit.startsWith('capsula'))unit='cápsulas';
  if(unit==='cl'){v*=10;unit='ml';}
  if(v<1&&(unit==='kg'||unit==='L')){v*=1000;unit=unit==='kg'?'g':'ml';}
  if(!['kg','g','L','ml'].includes(unit)&&!Number.isInteger(v))return null;
  const label=(count>1?count+' x ':'')+fmtnum(v)+' '+unit;
  return drained?label+' (escorrido: '+quantity(drained)+')':label;
}
function splitTotal(label,count) {
  const size=label?.match(/^([\d,]+) (g|kg|L|ml)$/);
  if(!size||!Number.isInteger(count)||count<=1||count>999)return null;
  const single=Number(size[1].replace(',','.'))/count;
  // Não arredondar 1 kg / 3 nem inferir um segundo nível de embalagem.
  if(!Number.isInteger(Number((single*(size[2]==='L'||size[2]==='kg'?1000:1)).toFixed(7))))return null;
  return quantity(count+' x '+fmtnum(single)+' '+size[2]);
}
function rate(s) {
  const m=fold(text(s)).match(/(\d+(?:[.,]\d+)?)\s*€\s*\/\s*(kg|l|lt|un|unid|dos|dose|capsula)s?\.?\s*$/);
  if(!m)return {};
  const unit=m[2]==='kg'?'kg':m[2].startsWith('l')?'L':'un';
  return {pricePerUnit:amount(m[1]),unit};
}
// As lojas por vezes mostram o total de várias unidades, mas cobram o
// preço de uma só. Não corrigir o peso ou o preço por dedução.
function matchesGrams(pack,price,measure) {
  const m=pack?.match(/^(\d+(?:,\d+)?) g$/);
  const {pricePerUnit,unit}=rate(measure);
  return !!m&&unit==='kg'&&pricePerUnit>0&&
    Math.abs(price*1000/Number(m[1].replace(',','.'))-pricePerUnit)<=.005001;
}
function href(raw,store,image=false) {
  if(!raw)return null;
  try{
    const origin=sources[store].origin;
    const u=new URL(decode(raw),origin);
    if(u.username||u.password||u.port||u.protocol!=='https:')return null;
    if(u.origin!==origin&&!(image&&store==='pingo-doce'&&u.origin==='https://static.pingodoce.pt'))return null;
    if(image)return /^\/(?:dw\/image\/|assets\/)/.test(u.pathname)?u.href:null;
    return !u.search&&!u.hash&&/^(?:\/produto\/[^/]+\.html|\/home\/produtos\/.+\.html|\/pt\/.+\/\d+\.html|\/p\/[\w-]+\/p\d+)$/.test(u.pathname)?u.href:null;
  }catch{return null;}
}
const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'});
function promotionEnd(message,at) {
  if(!message)return null;
  const date=fold(message).match(/ate\s+(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/);
  if(!date)return false;
  const today=day.format(new Date(at));
  const monthDay=date[2].padStart(2,'0')+'-'+date[1].padStart(2,'0');
  // Sem ano, apenas a passagem de dezembro para janeiro cruza o ano.
  const year=Number(date[3])||(+today.slice(0,4)+(today.slice(5,7)==='12'&&monthDay.startsWith('01-')?1:0));
  const end=year+'-'+monthDay;
  const d=Date.parse(end+'T00:00:00Z');
  if(!Number.isFinite(d)||new Date(d).toISOString().slice(0,10)!==end||end<today)return false;
  return end;
}

// O preço indicado em €/kg NÃO é o preço da peça ou da cuvete. Mostrar
// sempre uma referência de 1 kg, nunca multiplicar pelo peso estimado.
function weightReference(name,price) {
  return {name:name+' · Ao peso',quantity:'1 kg',unit:'kg',pricePerUnit:price};
}
function allowedMinimum(label) {
  const value=fold(label).match(/^quant\.\s*minima\s*=\s*(\d+(?:[.,]\d+)?)\s*(gr?|kg)(?:\s*\(\d+\s*un\))?$/);
  if(!value)return false;
  const grams=Number(value[1].replace(',','.'))*(value[2]==='kg'?1000:1);
  return grams>0&&grams<=1000;
}
function continent(t) {
  const item=data(t,/^'([^']+)'/);
  if(!item||!t.includes('js-add-to-cart-tile')||/<button[^>]*\bjs-add-to-cart-tile\b[^>]*\sdisabled\b/i.test(t))return;
  const primary=text(field(t,/class="pwc-tile--price-primary[^"]*">([\s\S]{1,250}?)<\/span>/));
  const loose=/€\s*\/kg$/i.test(primary);
  const price=asPrice(loose?primary.replace(/\/kg$/i,''):primary);
  if(!price||asPrice(item.price)!==price)return;
  const label=text(field(t,/class="pwc-tile--quantity[^"]*">([^<]+)</));
  if(loose&&!allowedMinimum(label))return;
  const pack=quantity(label);
  const bio=t.includes("/badges/general/col/biologico.png")&&!/\bbio(?:logico|logica)?\b/.test(fold(item.name));
  const name=bio?item.name+" · Bio":item.name;
  const deposit=text(field(t,/class="pwc-tile--price-sdr[^"]*">([^<]+)</));
  const dash=asPrice(field(t,/class="value pwc-tile--price-value" content="([\d.]+)"/));
  return {
    sku:item.id,name,brand:item.brand,quantity:pack,price,
    ...rate(field(t,/class="pwc-tile--price-secondary[^"]*">([^<]+)</)),
    ...(loose?weightReference(name,price):{}),
    url:field(t,/href="(https:\/\/www\.continente\.pt\/produto\/[^"]+)"/),
    image:field(t,/<img[^>]*class="ct-tile-image[^"]*"[^>]*data-src="([^"]+)"/),
    ...(deposit?{depositRequired:true,deposit:asPrice(field(deposit,/\+\s*([\d,]+)\s*€/))}:{}),
    ...(dash>price&&/alt="Desconto Imediato:/.test(t)?{regularPrice:dash}:{}),
  };
}
function sale(t) {
  return asPrice(field(t,/<span class="sales[^"]*">[\s\S]{0,450}?<span class="value" content="([\d.]+)"/));
}
function pingo(t,at) {
  const item=data(t,/data-gtm-info='([^']+)'/)?.items?.[0];
  const price=sale(t);
  if(!item||!price||!t.includes('btn-add-to-cart show'))return;
  const minimum=Number(field(t,/data-min-qty="([^"]+)"/));
  const quoted=text(field(t,/<span class="sales[^"]*">[\s\S]{0,450}?<span class="value"[^>]+>\s*<\/span>\s*([^<]*)</));
  const loose=/€\s*\/\s*kg$/i.test(quoted);
  if(!loose&&(minimum>1||/€\s*\//.test(quoted)))return;
  const [label,per]=text(field(t,/class="product-unit">\s*([^<]+)</)).split('|');
  let pack=quantity(label);
  const title=clean(item.item_name);
  const count=Number(field(title,/\bpack\s*(\d+)\b/i));
  if(loose){
    const weight=Number(field(t,/data-display-quantity="([\d.]+)"/));
    if(!Number.isInteger(minimum)||minimum<1||!(weight>0)||minimum*weight>1||
      !/data-display-unit="Kg"/i.test(t)||count>1||per||pack!==quantity(weight+' kg')||
      rate(quoted).pricePerUnit!==price)return;
  }
  if(count>1&&pack&&!pack.includes(' x '))pack=splitTotal(pack,count);
  const msg=text(field(t,/class="promo-message">([\s\S]{1,240}?)<\/span>/));
  const until=promotionEnd(msg,at);
  if(until===false)return;
  const dash=asPrice(field(t,/class="strike-through list">\s*<span class="value" content="([\d.]+)"/));
  return {
    sku:item.item_id,name:title,brand:item.item_brand,quantity:pack,price,...rate(per),
    ...(loose?weightReference(title,price):{}),
    url:field(t,/class="product-tile-image-link" href="([^"]+)"/),
    image:field(t,/class="product-tile-component-image" src="([^"]+)"/),
    ...(t.includes('returnablePackage-plp')?{depositRequired:true}:{}),
    ...(until?{validUntil:until}:{}),...(dash>price&&until?{regularPrice:dash}:{}),
  };
}

// Uma ficha não é uma lista: não usar o botão, a quantidade ou o preço
// das recomendações nem da barra de compra secundária. O JSON-LD do
// Pingo Doce identifica o produto, mas nem sempre contém uma oferta.
export function parsePingoDetail({url,sku,capturedAt,category},html) {
  const store='pingo-doce';
  if(!Number.isFinite(Date.parse(capturedAt))||href(url,store)!==url||!url.endsWith('-'+sku+'.html'))return;
  const start=html.indexOf('class="container product-detail product-wrapper"');
  const end=html.indexOf('class="pdp-bottom-bar',start);
  if(start<0||end<=start)return;
  const t=html.slice(start,end);
  const id=field(t,/^class="container product-detail product-wrapper"[^>]*\bdata-pid="(\d+)"/);
  const gtm=data(t,/^class="container product-detail product-wrapper"[^>]*\bdata-gtm-info="([^"]+)"/);
  const item=gtm?.items?.[0];
  if(!item||gtm.currency!=='EUR'||gtm.items.length!==1||id!==sku||item.item_id!==sku||
    item.coupon||item.item_variant||item.location_id||Number(item.quantity)!==1)return;
  const products=[];
  for(const [,body] of html.matchAll(/<script\b[^>]*\btype="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {const value=JSON.parse(body);if(value?.['@type']==='Product')products.push(value);}catch{}
  }
  const ld=products[0];
  const name=text(field(t,/<h1 class="product-name">([^<]+)</));
  const brand=text(field(t,/<h1 class="product-brand">([^<]+)</));
  if(products.length!==1||ld['@id']!==url||ld.sku!==sku||ld.mpn&&ld.mpn!==sku||
    !name||!brand||name!==clean(ld.name)||name!==clean(item.item_name)||
    brand!==clean(ld.brand?.name)||brand!==clean(item.item_brand))return;
  const cart=t.match(/<div class="add-to-cart"\s+data-pid="(\d+)"[^>]*>\s*(<button\b[^>]+>)/);
  if(!cart||cart[1]!==sku||!/\bbtn-add-to-cart show\b/.test(cart[2])||/\bdisabled\b|\bhidden\b/.test(cart[2])||
    Number(field(t,/\bdata-min-qty="([^"]+)"/))!==1||t.includes('returnablePackage'))return;
  const [label,per,...extra]=text(field(t,/<h1 class="product-unit-measure">([^<]+)</)).split('|');
  const pack=quantity(label),price=sale(t);
  const visible=text(field(t,/<span class="sales[^"]*">\s*<span class="value"[^>]*>\s*<\/span>\s*([^<]+)</));
  if(extra.length||!price||asPrice(visible)!==price||!visible.endsWith('€')||asPrice(item.price)!==price||
    asPrice(gtm.value)!==price||!matchesGrams(pack,price,per))return;
  if(ld.offers&&(!/^(?:https?:\/\/schema\.org\/)?InStock$/.test(ld.offers.availability)||
    ld.offers.priceCurrency!=='EUR'||asPrice(ld.offers.price)!==price))return;
  const today=day.format(new Date(capturedAt));
  const deadline=ld.offers?.priceValidUntil;
  if(deadline!==undefined&&(!/^\d{4}-\d{2}-\d{2}$/.test(deadline)||!Number.isFinite(Date.parse(deadline))||
    new Date(deadline).toISOString().slice(0,10)!==deadline||deadline<today))return;
  const msg=text(field(t,/class="product-promo-end">([^<]+)</));
  const promo=fold(decode(t));
  if(/(?:cupao|cartao|lidl plus|leve \d|compre \d|na compra|a partir de|por cada|preco exclusivo)/.test(promo))return;
  const dash=asPrice(field(t,/class="strike-through list">\s*<span class="value" content="([\d.]+)"/));
  const until=promotionEnd(msg,capturedAt);
  if(msg||dash||/product-promo-end|product-tile-promo-label|strike-through list/.test(t)) {
    if(!/^promocao ate \d{1,2}\/\d{1,2}(?:\/\d{4})?$/.test(fold(msg))||!until||!(dash>price))return;
    // Sem ano explícito não promover uma data antiga de dezembro a uma
    // campanha de quase um ano no início de janeiro.
    if(!/\/\d{4}$/.test(msg)&&Date.parse(until)-Date.parse(today)>62*86400000)return;
    if(deadline&&deadline<until)return;
  }
  const asset=Array.isArray(ld.image)?ld.image[0]:ld.image;
  return {store,sku,name,brand,quantity:pack,price,...rate(per),url,sourceUrl:url,category,capturedAt,
    image:href(asset,store,true),...(until?{validUntil:until,regularPrice:dash}:deadline?{validUntil:deadline}:{})};
}
function auchan(t) {
  const item=data(t,/data-gtm-new="([^"]+)"/);
  const price=sale(t);
  if(!item||!price||!t.includes('auc-js-add-to-cart'))return;
  const measure=text(field(t,/class="auc-measures--price-per-unit">([^<]+)</));
  let title=clean(item.item_name).replace(/\s*\(SDR\)\s*$/i,'');
  const label=text(field(t,/class="auc-measures--avg-weight">([^<]+)</));
  const loose=/<span class="sales[^"]*">[\s\S]{0,300}?<span class="auc-avgWeight">\s*\/kg\s*</i.test(t);
  if(loose&&!allowedMinimum(label))return;
  if(!loose&&/€\s*\/dose$/i.test(measure))title=title.replace(/(\d+)D$/i,'$1 doses');
  if(!loose&&/papel higi[eé]nico|rolo de cozinha/i.test(title))title=title.replace(/(\d+)R$/i,'$1 rolos');
  const pack=title.match(packRE);
  if(!loose&&!pack)return;
  if(!loose&&/[\d,.\-+=]\s*$/.test(title.slice(0,pack.index).trim())) {
    // Nestes três formatos revistos, TIPO identifica a caixa. O peso total
    // é o último campo; o número anterior não é um multiplicador.
    const type=title.match(/^BOMBONS FERRERO ROCHER TIPO (16 200G|24 300G|30 375G)$/i);
    if(!type||!/^FERRERO(?: ROCHER)?$/i.test(item.item_brand)||item.coupon||Number(item.quantity)!==1||
       !matchesGrams(quantity(pack[0]),price,measure))return;
    const btn=field(t,/(<button\b[^>]*\bauc-js-add-to-cart\b[^>]*>)/i);
    const displayed=field(t,/<span class="sales[^"]*">[\s\S]{0,450}?<span class="value"[^>]*>([^<]+)</);
    const base=asPrice(item.price),discount=Number(item.discount);
    if(!btn||/\bdisabled\b/i.test(btn)||!base||!(discount>=0)||
      Math.abs(base-discount-price)>.00001||asPrice(text(displayed))!==price||
      field(t,/\bdata-pid="(\d+)"/)!==String(item.item_id))return;
  }
  const name=proper(loose?title.replace(/\s+kg$/i,''):title.slice(0,pack.index).trim());
  const dash=asPrice(field(t,/class="strike-through value" content="([\d.]+)"/));
  return {
    sku:item.item_id,name,brand:proper(item.item_brand),price,
    ...(loose?weightReference(name,price):{quantity:quantity(pack[0]),...rate(measure)}),
    url:data(t,/data-urls="([^"]+)"/)?.absoluteProductUrl,
    image:field(t,/<img[^>]*data-src="(https:\/\/www\.auchan\.pt\/dw\/image\/[^"]+)"[^>]*class="tile-image/),
    ...(t.includes('Volta_logo')||/\(SDR\)/.test(item.item_name)?{depositRequired:true}:{}),
    ...(dash>price&&Math.abs(Number(item.discount)-(dash-price))<0.005?{regularPrice:dash}:{}),
  };
}

function lidl(t,at){return lidlDetail(t,at,{quantity,proper,asPrice,rate,clean,weightReference});}

const combos={
  continente:['data-product-tile-impression=',continent],
  'pingo-doce':['class="product-tile-pd"',pingo],
  auchan:['class="product-tile auc-product-tile auc-js-product-tile',auchan],
  lidl:[null,lidl],
};
export function parsePage(store,{url:sourceUrl,category,capturedAt},html) {
  const [separator,parse]=combos[store], offers=[];
  const tiles=separator?html.split(separator).slice(1):[html];
  let invalid=0;
  for(const tile of tiles) {
    try {
      const row=parse(tile,capturedAt);
      if(!row||!row.price||!row.quantity||!clean(row.name)||!/^\d{1,18}$/.test(row.sku))continue;
      const url=href(row.url,store);
      if(!url||!new URL(url).pathname.includes(row.sku)||store==='lidl'&&url!==sourceUrl)continue;
      const {sourceCategory,...info}=row;
      const offer={...info,store,name:clean(row.name),brand:clean(row.brand),sku:String(row.sku),
        url,image:href(row.image,store,true),category:sourceCategory||category,capturedAt,sourceUrl};
      // GTIN conferido no JSON-LD da ficha. Nunca substituir um código
      // observado agora nem transferi-lo para embalagens ou variantes novas.
      const proof=verifiedGTIN[store+':'+offer.sku];
      if(!offer.ean&&proof&&proof.url===url&&proof.name===offer.name&&
        proof.brand===offer.brand&&proof.quantity===offer.quantity)offer.ean=proof.ean;
      offers.push(offer);
    } catch { invalid++; }
  }
  return {offers,total:tiles.length,invalid};
}
