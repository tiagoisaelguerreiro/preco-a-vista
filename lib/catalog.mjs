// Public, file-backed price observations. All pack prices in the durable file are integer
// cents; the UI gets decimal euros. One observation per shop, product and Lisbon day.
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename, rmdir, stat, unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

export const DEFAULT_CATALOG_FILE = fileURLToPath(new URL('../data/catalog.json', import.meta.url));
export const STALE_HOURS = 36;
const labels = new Map(Object.entries({
  continente: 'Continente', 'pingo-doce': 'Pingo Doce', lidl: 'Lidl', auchan: 'Auchan',
  celeiro: 'Celeiro', apolonia: 'Apolónia', intermarche: 'Intermarché', mercadona: 'Mercadona', minipreco: 'Minipreço',
  aldi: 'ALDI', 'el-corte-ingles': 'El Corte Inglés', 'e-leclerc': 'E.Leclerc',
  coviran: 'Coviran', amanhecer: 'Amanhecer', froiz: 'Froiz', 'meu-super': 'Meu Super',
}));
const lisbon = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Lisbon', year:'numeric', month:'2-digit', day:'2-digit',
});
const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
const timeWithZone = /^\d{4}-\d{2}-\d{2}T\d\d:\d\d(?::\d\d(?:\.\d{1,9})?)?(?:Z|[+-]\d\d:\d\d)$/i;
const freshStatuses = new Set(['ok','success','complete','completed','available']);
const fold = value => String(value ?? '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
const text = (value, max = 250) => {
  if(typeof value !== 'string' && typeof value !== 'number') return '';
  const out = String(value).replace(/[\u0000-\u001f\u007f\s]+/gu,' ').trim();
  return out.length <= max ? out : '';
};
const normalize = s => fold(s).replace(/[^a-z0-9]+/g,' ').trim();
const euros = cents => cents == null ? null : cents/100;
const safeId = value => createHash('sha256').update(value).digest('hex').slice(0,20);
function instant(value) {
  if(value instanceof Date || typeof value === 'number') {
    const d = new Date(value);
    return Number.isFinite(d.getTime()) ? d.toISOString() : null;
  }
  if(typeof value !== 'string' || !timeWithZone.test(value) || !calendarDay(value.slice(0,10)))return null;
  const n = Date.parse(value);
  return Number.isFinite(n) ? new Date(n).toISOString() : null;
}
function calendarDay(value) {
  if(typeof value !== 'string' || !dateOnly.test(value))return false;
  const ms = Date.parse(value+'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0,10) === value;
}
export function lisbonDay(value = new Date()) {
  const d = new Date(value);
  if(!Number.isFinite(d.getTime())) throw new TypeError('Data de observação inválida');
  return lisbon.format(d);
}
function catalogTime(options) {
  const iso = instant(options.now ?? Date.now());
  if (!iso)throw new TypeError('A data de referência tem de incluir o fuso horário');
  return iso;
}
function storeOf(value) {
  let id = fold(text(value,70)).replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
  if(id === 'pingodoce')id = 'pingo-doce';
  if(!id || id==='constructor' || id==='prototype' || id==='proto')return '';
  return id;
}
function storeTitle(id,name) {
  return labels.get(id) || text(name,100) || id.split('-').map(t=>t.charAt(0).toUpperCase()+t.slice(1)).join(' ');
}
function validUrl(value) {
  const s = text(value,4096);
  if(!/^https:\/\//i.test(s))return null;
  try {
    const u = new URL(s);
    if(u.username || u.password || !u.hostname.includes('.') || u.hostname.endsWith('.local'))return null;
    return u.href;
  } catch {return null;}
}
function amount(value, digits = 2) {
  if(typeof value==='string') {
    const s = value.trim().replace(/^€\s*|\s*€$/g,'').replace(',','.');
    if(!/^\d+(?:\.\d+)?$/.test(s))return null;
    value = Number(s);
  }
  if(typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value>100000)return null;
  const scale=10**digits;
  const int = Math.round(value*scale);
  if(int<=0 || Math.abs(value*scale-int)>1e-6)return null;
  return int / scale;
}
function cents(value) {
  const n=amount(value);
  return n==null ? null : Math.round(n*100);
}
function gtin(value) {
  const s = text(value,40).replace(/[\s-]/g,'');
  if(!/^(?:\d{8}|\d{12,14})$/.test(s) || /^(\d)\1+$/.test(s))return '';
  let sum = 0;
  for(let i=s.length-2, w=3; i>=0; i--,w=4-w) sum += Number(s[i])*w;
  return (10-sum%10)%10 === Number(s.at(-1)) ? s : '';
}
const units = new Map();
for(const [unit,mult,items] of [
  ['kg',1,['kg','kgs','quilo','quilos','quilo(s)','quilograma','quilogramas']],
  ['kg',.001,['g','gr','grs','grama','gramas']], ['kg',.000001,['mg','mgs']],
  ['L',1,['l','lt','lts','litro','litros']],
  ['L',.1,['dl','dls']], ['L',.01,['cl','cls','centilitro','centilitros']], ['L',.001,['ml','mls','mililitro','mililitros']],
  ['un',1,['un','uns','und','unid','unidade','unidades','uds','u','unids','doses','dose','rolos','rolo','capsulas','capsula']],
])for (const name of items)units.set(name,{unit,mult});
const unitWord = '(?:quilogramas?|quilos?|kgs?|gramas?|grs?|g|mgs?|litros?|lts?|l|dls?|cls?|centilitros?|mls?|mililitros?|unidades?|unids?|und|uns?|uds|u|doses?|rolos?|capsulas?)';
const volumeEnd = new RegExp('(?:^|\\s)(?:\\d+\\s*(?:un\\.?\\s*)?x\\s*)?\\d+(?:[,.]\\d+)?\\s*'+unitWord+'\\.?(?:\\s*x\\s*\\d+)?\\s*$','i');
const volumePattern = new RegExp('^(?:(\\d+)\\s*(?:un\\s*)?x\\s*)?(\\d+(?:\\.\\d+)?)\\s*('+unitWord+')(?:\\s*x\\s*(\\d+))?$');
const packPrefix = /^(?:(?:emb(?:alagem)?|pacote|caixa|garrafa|frasco|pack|unid|saco|lata|peso liquido|de)\.?\s+)+/;
function unitRecord(source) {
  const k=fold(text(source,32)).replace(/^\s*(?:€|eur)?\s*\/\s*/,'').replace(/\.$/,'').trim();
  return units.get(k) || null;
}
// Normalize pack size while keeping retail units separate: 6 x 1 L is not 1 x 6 L.
export function parsePack(raw) {
  const pack = text(raw,180);
  if(!pack)return null;
  const s=fold(pack).replace(/[×*]/g,'x').replace(/,/g,'.').replace(/\.(?=\s|$)/g,'')
    .replace(packPrefix,'').replace(/\s+/g,' ').trim();
  const match=s.match(volumePattern);
  if(!match || (match[1] && match[4]))return null;
  const count=Number(match[1] || match[4] || 1), value=Number(match[2]);
  const unitRecord=units.get(match[3]);
  if(!unitRecord || !Number.isSafeInteger(count) || count<=0 || count>10000 || value<=0 || value>1000000)return null;
  const size=Number((value*unitRecord.mult).toFixed(7));
  if(!size || (unitRecord.unit==='un'&&!Number.isInteger(size)))return null;
  const unit=unitRecord.unit;
  const unitKind = unit === 'un' && /^(?:capsula|rolo|dose)/.test(match[3]) ? match[3].replace(/s$/,'') : unit;
  return {count, size, total:Number((size*count).toFixed(7)),unit,key:count+'x'+size+':'+unitKind};
}
function signature(name,brand,packInfo) {
  const mark=normalize(brand);
  let title=fold(name).replace(/[×*]/g,'x');
  const end=title.match(volumeEnd);
  if(end && packInfo && parsePack(end[0].trim())?.key===packInfo.key)title=title.slice(0,end.index);
  let core=' '+normalize(title)+' ';
  if(mark)core=core.replace(' '+mark+' ',' ');
  core=core.trim().split(' ').filter(x=>x&&!/^(?:a|as|o|os|da|do|de|dos|das)$/.test(x)).join(' ');
  return mark+'|'+core;
}
function windowBound(v) {
  if(v==null || v==='')return null;
  if(calendarDay(v))return v;
  return instant(v) ?? false;
}
function inWindow(row,at) {
  const {validFrom,validUntil}=row;
  return (!validFrom || (validFrom.length===10 ? lisbonDay(at) : at)>=validFrom) &&
         (!validUntil || (validUntil.length===10 ? lisbonDay(at) : at)<=validUntil);
}
function restrictions(v) {
  if(v==null || v===false)return false;
  if(typeof v==='string')return !!v.trim();
  if(typeof v==='object')return Object.keys(v).length>0;
  return !!v;
}
function tidyRow(raw, fallback, now) {
  if(!isRecord(raw))return null;
  if(raw.conditional || raw.requiresCard || raw.requiresLoyaltyCard || raw.requiresMembership || raw.memberOnly || raw.cardOnly ||
      raw.requiresCoupon || raw.available===false || raw.inStock===false || raw.verified===false ||
      /^(?:conditional|card|club|member|coupon|cartao|cupao|multibuy|loyalty|memberonly|cardonly)$/.test(normalize(raw.priceType).replace(/ /g,'')) ||
      restrictions(raw.terms) || restrictions(raw.condition) || restrictions(raw.conditions))return null;
  const store=storeOf(raw.store ?? raw.storeId), name=text(raw.name), brand=text(raw.brand,100);
  const price=cents(raw.price), url=validUrl(raw.url ?? raw.sourceUrl);
  const observedAt=instant(raw.observedAt ?? raw.capturedAt ?? fallback);
  if(!store || !name || !url || !price || !observedAt || Date.parse(observedAt)>Date.parse(now)+5*60e3)return null;
  const validFrom=windowBound(raw.validFrom), validUntil=windowBound(raw.validUntil);
  if(validFrom===false || validUntil===false || !inWindow({validFrom,validUntil},observedAt))return null;
  const ean=gtin(raw.ean ?? raw.gtin);
  const pack=text(raw.pack ?? raw.quantity,180);
  if(!pack && !ean)return null;
  const packInfo = parsePack(pack);
  const packKey = packInfo?.key || 'raw:'+fold(pack).replace(/\s+/g,'');
  const canonical=text(raw.productId,170);
  const sign=signature(name,brand,packInfo);
  const title=sign.slice(sign.indexOf('|')+1);
  const sameTitle=brand && title && packInfo && !/^(?:sem marca|generico|outra|marca propria|desconhecida)$/.test(normalize(brand));
  const signatureKey=(sameTitle ? '' : store+'|')+sign+'|'+packKey;
  const explicitKey=canonical && pack ? canonical+'|'+packKey : '';
  const barcodeKey=ean ? ean.padStart(14,'0')+'|'+packKey : '';
  const unitPrice=amount(raw.unitPrice ?? raw.pricePerUnit,4);
  const declared=unitRecord(raw.unit);
  // Retailers can report a drained weight (e.g. tinned beans). Preserve the
  // published denominator, then compute a transparent pack fallback only
  // when the source has no usable unit price.
  const official = unitPrice && declared && (!packInfo || packInfo.unit===declared.unit);
  const per = official ? Math.round(unitPrice/declared.mult*10000)/10000 :
    packInfo ? Math.round((price/100)/packInfo.total*10000)/10000 : null;
  const unit = packInfo?.unit ?? declared?.unit ?? null;
  const unitBasis = per ? (official ? 'source' : 'pack') : null;
  const regularPrice = cents(raw.regularPrice);
  // Refundable bottle/can deposits are not part of the comparable shelf price.
  const deposit = cents(raw.deposit);
  return {
    store, storeName:storeTitle(store,raw.storeName), observedAt, date:lisbonDay(observedAt),
    name,brand,pack,packKey,ean,signatureKey,explicitKey,barcodeKey,
    sku:text(raw.sku,128),sourceSignature:signatureKey,
    image:validUrl(raw.image),category:text(raw.category,120),
    price,url,unitPrice:unit&&per?per:null,unit:unit&&per?unit:null,unitBasis,
    deposit,depositRequired:raw.depositRequired===true || deposit!=null,
    validFrom, validUntil, regularPrice:regularPrice>price ? regularPrice : null,
  };
}

// A withdrawal isn't proof that an earlier price was wrong. Quarantine only
// the exact observation whose own shelf price, fixed size AND published unit
// price contradict one another. Keep the receipt privately even after a newer
// observation replaces it on the same day. Match the collector's half-cent
// tolerance; a drained-weight label isn't an unambiguous fixed size.
function quarantineMismatch(p,o,at) {
  if(!o.sku || o.unitBasis!=='source' || !o.unitPrice || !['kg','L'].includes(o.unit) ||
      o.observedAt>at || o.quarantine?.some(q=>q.observedAt===o.observedAt))return false;
  const size=parsePack(p.pack);
  if(!size || size.unit!==o.unit || Math.abs(euros(o.price)/size.total-o.unitPrice)<=.005001)return false;
  (o.quarantine ||= []).push({observedAt:o.observedAt,withdrawnAt:at,price:o.price,
    url:o.url,unitPrice:o.unitPrice,unit:o.unit});
  return true;
}
function verifiedOffer(o) {
  if(!o.quarantine?.length)return o;
  const blocked=new Set(o.quarantine.map(q=>q.observedAt));
  const history=o.history.filter(point=>!blocked.has(point[2]));
  const last=history.at(-1);
  if(!last)return null;
  if(last[2]===o.observedAt)return {...o,history};
  // An older valid point can be shown as historical only. Never transfer a
  // more recent offer's unit price, deposit or campaign terms to that point.
  return {history,name:o.name,brand:o.brand,price:last[1],observedAt:last[2],
    url:last[3]||o.url,missingAt:o.missingAt||o.observedAt,unit:null,unitPrice:null,
    validFrom:null,validUntil:null};
}
function emptyState() {return {version:1,historyReview:1,stores:{},products:{}};}
function isRecord(v){return v!=null && typeof v==='object' && !Array.isArray(v);}
function validateState(s) {
  const fail=()=>{throw new Error('Catálogo inválido. Os dados existentes não foram alterados.');};
  // Many prices share one page timestamp. Validate each unique instant
  // once instead of paying a time-zone lookup for every product and day.
  const recordedDays=new Map();
  function sampledOn(stamp) {
    if(!recordedDays.has(stamp)) {
      if(typeof stamp!=='string' || instant(stamp)!==stamp)fail();
      recordedDays.set(stamp,lisbonDay(stamp));
    }
    return recordedDays.get(stamp);
  }
  if(!isRecord(s) || s.version!==1 || !isRecord(s.products) || !isRecord(s.stores) ||
      (s.historyReview!==undefined && s.historyReview!==1))fail();
  for(const [id,store] of Object.entries(s.stores)) {
    if(!isRecord(store) || !id || storeOf(id)!==id || store.id!==id || !instant(store.updatedAt) ||
        (store.sourceUrl!=null && !validUrl(store.sourceUrl)))fail();
  }
  for(const [id,p] of Object.entries(s.products)){
    if(!isRecord(p) || p.id!==id || !/^[0-9a-f]{20}$/.test(id) || !isRecord(p.offers) ||
        typeof p.name!=='string' || !p.name || typeof p.pack!=='string' || !Array.isArray(p.signatures) ||
        (p.image!=null && !validUrl(p.image)))fail();
    for(const [shop,o] of Object.entries(p.offers)) {
      if(!Object.hasOwn(s.stores,shop) || !isRecord(o) || !Array.isArray(o.history) || !o.history.length ||
          (o.image!=null && !validUrl(o.image)) ||
          (o.missingAt!=null && !instant(o.missingAt)) ||
          (o.regularPrice!=null && (!Number.isSafeInteger(o.regularPrice) || o.regularPrice<=o.price)) ||
          (o.unitPrice!=null && (!Number.isFinite(o.unitPrice) || o.unitPrice<=0 || !['kg','L','un'].includes(o.unit))) ||
          (o.deposit!=null && (!Number.isSafeInteger(o.deposit) || o.deposit<=0)) ||
          !validUrl(o.url) || !instant(o.observedAt) || !Number.isSafeInteger(o.price) || o.price<=0)fail();
      if(windowBound(o.validFrom)===false || windowBound(o.validUntil)===false || !inWindow(o,o.observedAt))fail();
      const last=o.history.at(-1);
      if(!Array.isArray(last) || last[1]!==o.price || last[2]!==o.observedAt)fail();
      let previous='';
      for(const point of o.history) {
        if(!Array.isArray(point) || sampledOn(point[2])!==point[0] || point[0]<=previous ||
           !Number.isSafeInteger(point[1]) || point[1]<1 ||
           (point[3]!=null && !validUrl(point[3])))fail();
        previous=point[0];
      }
      if(o.quarantine!==undefined && (!Array.isArray(o.quarantine) || o.quarantine.some(q=>
         !isRecord(q) || !instant(q.observedAt) || !instant(q.withdrawnAt) || q.observedAt>q.withdrawnAt ||
         !Number.isSafeInteger(q.price) || q.price<1 || !validUrl(q.url) ||
         !Number.isFinite(q.unitPrice) || q.unitPrice<=0 || !['kg','L'].includes(q.unit))))fail();
      // Older files recorded withdrawals as missingAt only. Recheck just
      // those withdrawn fixed packs in memory; persist on the next write.
      // A regular disappearance in newer files is never an exclusion.
      if(!s.historyReview && o.missingAt)quarantineMismatch(p,o,o.missingAt);
    }
  }
  s.historyReview=1;
  return s;
}
async function load(file) {
  let data;
  try {data=await readFile(file,'utf8');}
  catch(e) {if(e.code==='ENOENT')return emptyState(); throw e;}
  try {return validateState(JSON.parse(data.replace(/^\uFEFF/,'')));}
  catch(e){throw new Error('Não foi possível ler o catálogo. A versão armazenada foi preservada.',{cause:e});}
}
async function atomicSave(file,state) {
  const tmp=file+'.'+randomUUID()+'.tmp';
  try {
    const handle=await open(tmp,'wx',0o600);
    try {await handle.writeFile(JSON.stringify(state)+'\n','utf8');await handle.sync();}
    finally {await handle.close();}
    for(let i=0;;i++){
      try {await rename(tmp,file);break;}
      catch(e){
        if(!['EPERM','EBUSY','EACCES'].includes(e.code) || i>=5)throw e;
        await wait(15*2**i);
      }
    }
  } finally {await unlink(tmp).catch(()=>{});}
}
// Process-safe lock: the unique marker prevents a second stale-lock reaper
// from unlinking a new writer. A running process is never displaced by age.
async function serialized(file, task) {
  await mkdir(dirname(file),{recursive:true});
  const lock=file+'.lock', owner=join(lock,process.pid+'-'+randomUUID()+'.pid');
  const end=Date.now()+15000;
  for(;;){
    try {
      await mkdir(lock);
      try {
        const handle=await open(owner,'wx',0o600);
        await handle.close();
      } catch(e) { await rmdir(lock).catch(()=>{}); throw e; }
      break;
    } catch(e) {
      if(e.code!=='EEXIST')throw e;
      try {
        const entries=await readdir(lock);
        const marker=entries.length===1 && /^(\d+)-[a-f0-9-]{36}\.pid$/i.exec(entries[0]);
        let abandoned = !entries.length && Date.now()-(await stat(lock)).mtimeMs>120000;
        if(marker && Number(marker[1])>0) {
          try {process.kill(Number(marker[1]),0);}
          catch(probe){abandoned=probe.code==='ESRCH';}
        }
        if(abandoned) {
          if(marker)await unlink(join(lock,entries[0]));
          await rmdir(lock);continue;
        }
      } catch(err){if(!['ENOENT','EBUSY','EPERM','ENOTEMPTY'].includes(err.code))throw err;}
      if(Date.now()>end)throw new Error('Outra recolha de preços está em curso.');
      await wait(30+Math.round(Math.random()*35));
    }
  }
  try {return await task();}
  finally {
    await unlink(owner).catch(()=>{});
    await rmdir(lock).catch(()=>{});
  }
}
// A store may sell two identically labelled packs under different SKUs (e.g.
// glass and returnable plastic). Do not choose whichever was parsed last.
// Preserve both series; a cross-store link then needs explicit evidence.
function isolateAmbiguous(state,rows) {
  const sources=new Map(), collisions=new Set();
  const key=(store,o)=>store+'|'+o.sourceSignature;
  const unique=(store,o)=>'sku:'+safeId(JSON.stringify([store,o.sku,o.sourceSignature]));
  function register(store,o) {
    if(!o.sku || !o.sourceSignature)return;
    const k=key(store,o);
    if(sources.has(k) && sources.get(k)!==o.sku)collisions.add(k);
    else sources.set(k,o.sku);
  }
  for(const p of Object.values(state.products))for(const [store,o] of Object.entries(p.offers))register(store,o);
  for(const row of rows)register(row.store,row);
  if(!collisions.size)return;
  for(const row of rows)if(row.sku && collisions.has(key(row.store,row)))row.signatureKey=unique(row.store,row);
  for(const p of Object.values(state.products)){
    let changed=false;
    for(const [store,o] of Object.entries(p.offers)){
      if(!o.sku || !collisions.has(key(store,o)))continue;
      const signature=unique(store,o);
      if(o.signatureKey===signature)continue;
      changed=true;
      o.signatureKey=signature;
      // A variant first seen on a later day can invalidate an earlier title
      // match. Move that shop's own observations intact, never copy prices.
      if(!o.trusted && Object.keys(p.offers).length>1) {
        const id=safeId('title:'+signature);
        if(state.products[id])throw new Error('Conflito de identificação no catálogo.');
        state.products[id]={id,name:o.name,brand:o.brand,pack:p.pack,category:p.category,ean:'',
          image:o.image || null,signatures:[signature],offers:{[store]:o}};
        delete p.offers[store];
      }
    }
    if(changed) {
      const remaining=Object.values(p.offers);
      p.signatures=[...new Set(remaining.map(o=>o.signatureKey).filter(Boolean))];
      p.name=remaining[0].name || p.name;
      p.image=remaining.find(o=>o.image)?.image || null;
    }
  }
}
function buildIndex(state) {
  const bars=new Map(),explicit=new Map(),signs=new Map();
  function add(map,key,product){
    if(!key)return;
    let list=map.get(key);
    if(!list){list=new Set();map.set(key,list);}
    list.add(product);
  }
  function index(p) {
    add(bars,p.barcodeKey,p);
    add(explicit,p.explicitKey,p);
    for(const key of p.signatures)add(signs,key,p);
  }
  for(const p of Object.values(state.products))index(p);
  return row=>{
    let product;
    for(const [map,key] of [[bars,row.barcodeKey],[explicit,row.explicitKey],[signs,row.signatureKey]]) {
      if(!key) continue;
      const candidates = [...(map.get(key)||[])].filter(p=>
        !(row.sku && p.offers[row.store]?.sku && row.sku!==p.offers[row.store].sku) &&
        !(row.barcodeKey && p.barcodeKey && row.barcodeKey!==p.barcodeKey) &&
        !(map===signs && row.explicitKey && p.explicitKey && row.explicitKey!==p.explicitKey));
      if(candidates.length===1){product=candidates[0];break;}
      if(candidates.length>1) {
        const sameSource=candidates.filter(p=>p.offers[row.store]?.url===row.url);
        if(sameSource.length===1){product=sameSource[0];break;}
      }
    }
    if(!product) {
      const key = row.barcodeKey ? 'gtin:'+row.barcodeKey : row.explicitKey ? 'id:'+row.explicitKey : 'title:'+row.signatureKey;
      let id=safeId(key);
      if(state.products[id])id=safeId(key+'|'+row.store+'|'+row.url);
      product=state.products[id] ||= {id,name:row.name,brand:row.brand,pack:row.pack,
        category:row.category,ean:row.ean,image:row.image,signatures:[],offers:{}};
    }
    product.brand ||= row.brand;
    product.image ||= row.image;
    product.category ||= row.category;
    product.ean ||= row.ean;
    product.explicitKey ||= row.explicitKey;
    product.barcodeKey ||= row.barcodeKey;
    if(!product.signatures.includes(row.signatureKey))product.signatures.push(row.signatureKey);
    index(product);
    return product;
  };
}
function putRow(state,p,row) {
  const shop = state.stores[row.store] ||= {id:row.store,name:row.storeName,updatedAt:row.observedAt};
  if(row.observedAt>shop.updatedAt)shop.updatedAt=row.observedAt;
  const old=p.offers[row.store];
  if(old?.quarantine?.some(q=>q.observedAt===row.observedAt))return false;
  const history=old?.history || [];
  const n=history.length;
  const point=[row.date,row.price,row.observedAt];
  const last=history.at(-1);
  // An old link is only stored separately if it differs from the live link.
  // Normal daily sampling therefore has no repeated URL overhead.
  if(old && old.url!==row.url) {
    if(row.observedAt>=old.observedAt) {
      for(const day of history)if(!day[3])day[3]=old.url;
    } else point[3]=row.url;
  }
  if(!last || row.date>last[0])history.push(point);
  else {
    let i=n-1;
    while(i>=0 && history[i][0]>row.date)i--;
    if(i<0 || history[i][0]!==row.date)history.splice(i+1,0,point);
    else if(row.observedAt>=history[i][2])history[i]=point;
    else return false;
  }
  if(!old || row.observedAt>=old.observedAt){
    p.offers[row.store]={
      price:row.price,url:row.url,observedAt:row.observedAt,unitPrice:row.unitPrice,unit:row.unit,unitBasis:row.unitBasis,
      sku:row.sku,signatureKey:row.signatureKey,sourceSignature:row.sourceSignature,
      trusted:!!(row.barcodeKey || row.explicitKey),image:row.image,
      name:row.name,brand:row.brand,deposit:row.deposit,depositRequired:row.depositRequired,
      regularPrice:row.regularPrice,validFrom:row.validFrom,validUntil:row.validUntil,
      ...(old?.quarantine ? {quarantine:old.quarantine} : {}),
      missingAt:old?.missingAt && old.missingAt>row.observedAt ? old.missingAt : null,history,
    };
    return true;
  }
  return false;
}
function storeRecords(meta) {
  if(!Array.isArray(meta))return [];
  return meta.map(s=>typeof s==='string'?{store:s}:s).filter(isRecord)
    .map(s=>({...s,store:storeOf(s.store??s.id)})).filter(s=>s.store);
}
function present(state,now,requestedStores=[]) {
  const clock=Date.parse(now), threshold=clock-STALE_HOURS*3600000;
  let updatedAt=null;
  const shops = new Map(), products=[];
  for(const {store,name,storeName,sourceUrl} of storeRecords(requestedStores)){
    shops.set(store,{id:store,name:storeTitle(store,name??storeName),updatedAt:null,stale:true,count:0,sourceUrl:validUrl(sourceUrl)});
  }
  for(const s of Object.values(state.stores)) {
    if(!updatedAt||s.updatedAt>updatedAt)updatedAt=s.updatedAt;
    shops.set(s.id,{id:s.id,name:s.name,updatedAt:s.updatedAt,stale:true,count:0,
      sourceUrl:s.sourceUrl ?? shops.get(s.id)?.sourceUrl ?? null});
  }
  for(const p of Object.values(state.products)) {
    const offers=[], alternateTitles=new Set();
    let minPrice=null,maxPrice=null;
    for(const [store,raw] of Object.entries(p.offers)) {
      const v=verifiedOffer(raw);
      if(!v)continue;
      // Only public merchant descriptions, not internal identifiers, can
      // supplement a search when a verified match has a different title.
      if(v.name && v.name!==p.name)alternateTitles.add(v.name);
      if(v.brand && v.brand!==p.brand)alternateTitles.add(v.brand);
      const shop=shops.get(store);
      const expired=!inWindow(v,now);
      const staleReason = expired?'expired':v.missingAt?'missing':Date.parse(v.observedAt)<threshold?'old':null;
      const stale=staleReason!==null;
      const price=euros(v.price),previousPoint=v.history.at(-2),previous=previousPoint?.[1]??null;
      if(!stale) {
        minPrice=minPrice===null?price:Math.min(minPrice,price);
        maxPrice=maxPrice===null?price:Math.max(maxPrice,price);
        shop.count++;shop.stale=false;
      }
      offers.push({
        store,storeName:shop.name,price,previousPrice:euros(previous),
        previousObservedAt:previousPoint?.[2]??null,previousUrl:previousPoint ? (previousPoint[3] || v.url) : null,
        change:previous==null?null:euros(v.price-previous),
        unitPrice:v.unitPrice,unit:v.unit,unitBasis:v.unitBasis ?? null,observedAt:v.observedAt,url:v.url,
        depositRequired:v.depositRequired===true,deposit:euros(v.deposit),
        regularPrice:euros(v.regularPrice),validUntil:v.validUntil,validFrom:v.validFrom,
        history:v.history.map(([date,c])=>({date,price:euros(c)})),stale,expired,staleReason,
      });
    }
    if(!offers.length)continue;
    // Lidl's public campaign feed gives only the shelf price. For a matched
    // beverage where another live, verified source flags a deposit, absence
    // of that field is not evidence that the charge is zero. Never copy a
    // different merchant's amount or change the stored observation.
    const promo=offers.find(o=>o.store==='lidl' && !o.stale && !o.depositRequired &&
      o.deposit==null && o.unit==='L' && o.url.startsWith('https://www.lidl.pt/p/'));
    if(promo && p.category==='Bebidas' && p.offers.lidl.trusted &&
       offers.some(o=>o.store!=='lidl' && !o.stale && o.depositRequired && p.offers[o.store].trusted)) {
      promo.depositRequired=true;
      promo.depositUnconfirmed=true;
    }
    offers.sort((a,b)=>a.stale-b.stale || a.price-b.price || a.store.localeCompare(b.store));
    products.push({id:p.id,name:p.name,searchTerms:[...alternateTitles],brand:p.brand||null,pack:p.pack||null,
      category:p.category||null,ean:p.ean||null,image:p.image||null,offers,minPrice,maxPrice});
  }
  return {updatedAt,stores:[...shops.values()],products};
}
export async function readCatalog(options={}) {
  const file=resolve(options.file || DEFAULT_CATALOG_FILE);
  const t=catalogTime(options);
  return present(await load(file),t,options.stores);
}
export async function recordObservations(batch,options={}) {
  const file=resolve(options.file || DEFAULT_CATALOG_FILE);
  const now=catalogTime(options);
  const rows=Array.isArray(batch)?batch:batch?.offers;
  if(!Array.isArray(rows))throw new TypeError('Esperava uma lista de observações de preços.');
  const stores=storeRecords(options.stores ?? batch.stores);
  const fallback=batch.capturedAt ?? batch.observedAt;
  const valid=rows.map(r=>tidyRow(r,fallback,now)).filter(Boolean);
  const rejectedCount=rows.length-valid.length;
  // A positive source contradiction may withdraw the same offer even if the
  // whole store was only partly read. Unreachable or omitted URLs do not qualify.
  const excluded=new Map();
  const offerKey=(store,sku,url)=>JSON.stringify([store,sku,url]);
  for(const entry of (Array.isArray(batch.excluded)?batch.excluded:[])){
    const store=storeOf(entry?.store),sku=text(entry?.sku,128),url=validUrl(entry?.url);
    const at=instant(entry?.capturedAt ?? entry?.observedAt);
    if(!store||!sku||!url||!at||Date.parse(at)>Date.parse(now)+5*60e3)continue;
    const key=offerKey(store,sku,url);
    if(!excluded.has(key)||excluded.get(key)<at)excluded.set(key,at);
  }
  for(const row of valid){
    const key=offerKey(row.store,row.sku,row.url);
    if(excluded.has(key)&&row.observedAt>=excluded.get(key))excluded.delete(key);
  }
  if(!valid.length&&!excluded.size)return {...await readCatalog({...options,now,stores}),acceptedCount:0,acceptedByStore:{},rejectedCount};
  return serialized(file,async()=>{
    const state=await load(file);
    isolateAmbiguous(state,valid);
    // Let an existing, exact source SKU claim a newly verified identifier
    // before an earlier capture from a new shop can create a second card.
    const existing=new Map();
    for(const p of Object.values(state.products))for(const [store,o] of Object.entries(p.offers)){
      if(!o.sku)continue;
      const key=offerKey(store,o.sku,o.url);
      existing.set(key,existing.has(key)?null:{p,o});
    }
    const enrichesExisting=row=>{
      const match=existing.get(offerKey(row.store,row.sku,row.url));
      if(!match||!row.sourceSignature||match.o.sourceSignature!==row.sourceSignature)return 0;
      if(row.barcodeKey&&match.p.barcodeKey&&row.barcodeKey!==match.p.barcodeKey)return 0;
      if(row.explicitKey&&match.p.explicitKey&&row.explicitKey!==match.p.explicitKey)return 0;
      return Number(!!row.barcodeKey&&!match.p.barcodeKey||!!row.explicitKey&&!match.p.explicitKey);
    };
    const priority=new Map(valid.map(row=>[row,enrichesExisting(row)]));
    valid.sort((a,b)=>priority.get(b)-priority.get(a)||Number(!!b.barcodeKey)-Number(!!a.barcodeKey) ||
      Number(!!b.explicitKey)-Number(!!a.explicitKey) || a.observedAt.localeCompare(b.observedAt));
    const identify=buildIndex(state);
    const seen=new Map();
    for(const row of valid) {
      const product=identify(row);
      const current=putRow(state,product,row);
      if(current && !product.offers[row.store].missingAt && inWindow(row,now) && Date.parse(now)-Date.parse(row.observedAt)<=STALE_HOURS*3600000) {
        if(!seen.has(row.store))seen.set(row.store,new Set());
        seen.get(row.store).add(product.id);
      }
    }
    for(const meta of stores){
      const shop=state.stores[meta.store], collected=seen.get(meta.store);
      if(!shop || !collected?.size)continue;
      shop.sourceUrl=validUrl(meta.sourceUrl) ?? shop.sourceUrl ?? null;
      if(!freshStatuses.has(meta.status) || meta.partial || meta.complete===false || meta.error)continue;
      const timestamp=instant(meta.capturedAt ?? fallback) || shop.updatedAt;
      if(timestamp>now && Date.parse(timestamp)-Date.parse(now)>300000)continue;
      for(const p of Object.values(state.products)) {
        const o=p.offers[meta.store];
        if(o && !collected.has(p.id) && o.observedAt<timestamp && (!o.missingAt || o.missingAt<timestamp))o.missingAt=timestamp;
      }
    }
    let withdrew=false;
    if(excluded.size)for(const p of Object.values(state.products))for(const [store,o] of Object.entries(p.offers)){
      const at=excluded.get(offerKey(store,o.sku,o.url));
      if(!at||o.observedAt>at)continue;
      if(!o.missingAt||o.missingAt<at){o.missingAt=at;withdrew=true;}
      if(quarantineMismatch(p,o,at))withdrew=true;
      seen.get(store)?.delete(p.id);
    }
    if(valid.length||withdrew)await atomicSave(file,state);
    const result=present(state,now,stores);
    const acceptedByStore=Object.fromEntries([...seen].map(([store,ids])=>[store,ids.size]));
    const acceptedCount=Object.values(acceptedByStore).reduce((a,b)=>a+b,0);
    return {...result,acceptedCount,acceptedByStore,rejectedCount};
  });
}



