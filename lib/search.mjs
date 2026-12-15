// Public, side-effect-free search over a verified catalog. Product identity comes
// from catalog.mjs: similar words must NEVER merge separate packs or brands.
const alpha = new Intl.Collator('pt-PT', { numeric: true, sensitivity: 'base' });
const SKIP = new Set('a o as os de da do das dos e em no na nos nas para'.split(' '));
// Deliberate equivalents instead of a blanket removal of "s": gás, ananás
// and marcas survive intact. These are lookup aliases, never identity keys.
const FORMS = new Map();
for (const family of [
  'spaghetti esparguete esparguetes espaguete espaguetes spagheti',
  'iogurte iogurtes yogurt yoghurt yogurts yoghurts yogurte yogurtes',
  'lacticinio laticinio laticinios lacticinios lacteos',
  'champo shampoo shampoos champos', 'dentes dente dentifrica dentifricas dentifrico dentifricos',
  'bio biologico biologicos biologica biologicas', 'cha chas tea teas',
  'grao graos', 'pao paes', 'atum atuns', 'arroz arrozes', 'feijao feijoes',
  'limao limoes', 'maca macas', 'acucar acucares', 'garrafao garrafoes',
  'cereal cereais', 'sabao saboes', 'camarao camaroes', 'salmao salmoes',
  'natural naturais', 'vegetal vegetais', 'integral integrais', 'original originais',
  'avela avelas', 'ananas ananases', 'pessego pessegos', 'melao meloes', 'rissol rissois',
  'bombom bombons', 'cao caes', 'racao racoes', 'animal animais',
  'peixe peixes', 'louca loica loucas loicas', 'papel papeis', 'colher colheres',
  '0 zero', 'meio meia meios meias', 'adicionado adicionados adicionada adicionadas',
]) {
  const aliases = family.split(' ');
  for (const word of aliases) FORMS.set(word,aliases[0]);
}
for (const singular of (
  'nata morango ovo leite bebida oleo azeite cafe bebe refrigerante cerveja agua sumo manteiga pacote '+
  'garrafa lata massa queijo capsula rolo dose detergente bolacha tomate batata banana laranja '+
  'chocolate farinha fruta legume cenoura pera uva kiwi tangerina manga ameixa cereja figo amendoa mirtilo framboesa amora espinafre nabo '+
  'pepino pimento cogumelo cebola alho alface brocolo couve ervilha filete posta salsicha gelado '+
  'pizza batido hamburguer bife congelado congelada frango peito lombo dourada sardinha pescada '+
  'fralda toalhita tablete barra bolo biscoito floco tosta saqueta caixa saco canudo '+
  'pilha vela rolha lixa calca papa esponja goma trufa lenco escova caneta '+
  'gato alimento comida snack areia toalha prato molho empada '+
  'liquido liquida magro magra gordo gorda classico classica grego grega cremoso cremosa fresco fresca'
).split(' '))FORMS.set(singular+'s',singular);

const fold = value => String(value ?? '').normalize('NFKD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/(\d)\s*[×*]\s*(?=\d)/g,'$1 x ');
export const normalizeSearch = value => fold(value).replace(/[^\p{L}\d]+/gu, ' ').trim();
const key = value => normalizeSearch(value).replace(/ /g, '');
const slug = value => normalizeSearch(value).replace(/ /g, '-');
const canonical = token => FORMS.get(token) || token;
// "Chá" is not "chávena"; "café" is not "cafeína"; "massa" isn't "massagem".
const WHOLE_WORD = new Set(('sem com nao cha cafe sal nata gas massa ovo bio pao atum arroz leite agua mel dose pera lima '+
  'papa calca pilha vela lixa rolha cao gato').split(' '));
const QUALIFIER = /\b(?:com|sem) (?:sal|gas|acucar(?: adicionado)?|lactose|gluten|alcool|cafeina|gordura|sabor)\b/g;
function claimsIn(phrase) {
  return phrase.replace(/\b0 (?=acucar\b|lactose\b|cafeina\b|alcool\b|gordura\b)/g,'sem ')
    .replace(/\bsem adicao acucar\b/g,'sem acucar adicionado').match(QUALIFIER) || [];
}
const rawWords = text => normalizeSearch(text).split(' ').filter(token => token && !SKIP.has(token));
const words = text => rawWords(text).map(canonical);
const PACK_KIND = new Set(['capsula','rolo','dose','escorrido']);
const PLANTS = new Set('aveia soja amendoa arroz coco avela'.split(' '));
const PASTA = new Set('spaghetti farfalle fusilli macarrao macarronete penne espirais cotovelos aletria linguine tagliatelle'.split(' '));
const FRUIT = new Set('maca banana pera laranja uva kiwi ananas tangerina morango manga ameixa cereja figo melao melancia pessego limao abacate abacaxi clementina framboesa mirtilo mandarina toranja papaia maracuja pitaia coco mamao lichia granadilha tamarindo amora lima jaca anona arando roma groselha'.split(' '));
const VEGETABLE = new Set('cenoura tomate pepino pimento cogumelo cebola alho alface brocolo couve ervilha batata abobora espinafre nabo curgete courgette feijao aipo cebolinha rucula rabanete endivia bimi floretes agriao beterraba beringela chuchu manjericao'.split(' '));
const keywordHints = (title,category) => {
  const hints=[];
  if (PASTA.has(title[0])) hints.push('massa');
  if (/\b(?:fruta|legumes)\b/.test(category)) {
    // “Batata polpa laranja” is a vegetable, even though laranja is a fruit.
    const head=title.find(t=>FRUIT.has(t)||VEGETABLE.has(t));
    if (head) hints.push(FRUIT.has(head)?'fruta':'legume');
  }
  if (category==='higiene pessoal') hints.push('higiene','pessoal');
  if (category==='laticinios e ovos' && !title.includes('ovo'))hints.push('lacticinio');
  if (category==='limpeza' || category==='charcutaria') hints.push(category);
  if (category==='bebidas') hints.push('bebida');
  if (category==='animais') {
    hints.push('animal');
    if (title.some(t=>t==='racao'||t==='alimento'||t==='comida')) {
      hints.push('racao','comida','alimento');
      if (title.includes('seco')||title.includes('seca')) hints.push('seco','seca');
      if (title.includes('humido')||title.includes('humida')) hints.push('humido','humida');
    }
  }
  if (category==='congelados') hints.push('congelado','congelada');
  if (title.includes('leite') && title.includes('inteiro')) hints.push('gordo');
  if (title.includes('leite') && title.includes('gordo') && !title.includes('meio')) hints.push('inteiro');
  return hints;
};
const amount = value => Number.isFinite(value) && value > 0;
const sortMoney = value => Math.round(value * 100);
const asCount = (value, fallback, max) => {
  const num = Number(value);
  return Number.isSafeInteger(num) && num > 0 ? Math.min(num, max) : fallback;
};
const yes = value => /^(?:1|true|yes|sim)$/i.test(String(value ?? ''));

// Normalize common Portuguese formats ("6 x 20 cl"; "0,750L"; "24 un.").
// Count is deliberately distinct from aggregate volume: six bottles are not
// interchangeable with one big bottle, even when they contain the same amount.
const SIZE = /(^|[^\p{L}\d.,])(?:(\d{1,4})\s*(?:un\.?\s*)?x\s*)?(\d{1,7}(?:[.,]\d{1,6})?)\s*(quilogramas?|quilos?|kgs?|gramas?|grs?|g|mgs?|mililitros?|mls?|centilitros?|cls?|dls?|litros?|lts?|l|unidades?|unids?|und|uds|uns?|u|doses?|rolos?|capsulas?)\.?(?:\s*x\s*(\d{1,4}))?(?=$|[^\p{L}\d])/gu;
function measurement(code) {
  if (/^(?:ml|mililitro)/.test(code)) return ['L', .001];
  if (/^(?:cl|centilitro)/.test(code)) return ['L', .01];
  if (/^dl/.test(code)) return ['L', .1];
  if (/^l/.test(code)) return ['L', 1];
  if (/^mg/.test(code)) return ['kg', .000001];
  if (/^g/.test(code)) return ['kg', .001];
  if (/^(?:kg|quilo)/.test(code)) return ['kg', 1];
  return ['un', 1];
}
function extract(value) {
  const sizes = [];
  let invalid=false;
  const text = fold(value).replace(/\bicetea\b/g,'ice tea')
    .replace(/\bm\s*\/\s*gordo\b/g,'meio gordo')
    .replace(/\bs\s*\/\s*(?=[a-z])/g, 'sem ')
    .replace(/\bc\s*\/\s*(?=[a-z])/g, 'com ')
    .replace(/\b(\d{1,3})\s+(?=bomb(?:om|ons)\b)/g,'$1 un ')
    .replace(SIZE, (original, before, mult, value, code, tail) => {
      if (mult && tail) {invalid=true;return original;}
      const each = Number(value.replace(',', '.')), count = Number(mult || tail || 1);
      const [unit, scale] = measurement(code);
      const normalized=Math.round(each * scale * 1e6);
      if (normalized<1 || count<1 || (unit==='un' && !Number.isInteger(each)))invalid=true;
      else sizes.push({unit,each:normalized,count});
      const namedUnit = /^(?:capsula|rolo|dose)/.test(code);
      return before + (namedUnit ? ' ' + code + ' ' : ' ');
    });
  return {sizes,text,invalid};
}
const sameSize = (a,b) => a.unit === b.unit && a.each === b.each && a.count === b.count;
// Text retailer search means "sold by this shop", not just its own label.
// Keep all other eligible offers visible for a genuine cross-store comparison.
const retailerNames = /\b(?:pingo[\s-]*doce|continente|auchan|lidl|el[\s-]+corte[\s-]+ingles|froiz|celeiro|apolonia|intermarche|e[\s.-]+leclerc|minipreco|aldi)\b/g;
function shoppingText(q) {
  let s=fold(q)
    .replace(/\bferrerorocher\b/g,'ferrero rocher')
    .replace(/\bmeia[\s-]+duzia\b/g,'6 un')
    .replace(/\b(?:(uma|\d{1,2})\s+)?duzias?\b/g,(_,n)=>(!n||n==='uma'?1:Number(n))*12+' un')
    .replace(/\b(\d{1,3})\s+(garrafas?|pacotes?|latas?|iogurtes?)\s+(?:de\s+)?(?=\d)/g,(_,n,kind)=>(kind.startsWith('iogurte') || kind.startsWith('lata') ? kind+' ' : '')+n+' x ')
    .replace(/\b(?:pacotes?|embalagem|embalagens|caixas?)\s+(?:de\s+)?(?=\w)/g,'')
    .replace(/\b(\d{1,3})\s+ovos?\b/g,'$1 un ovo')
    .replace(/\bmeio-?gordo\b/g,'meio gordo');
  if (/\bovos?\b/.test(s)) s=s.replace(/\b(\d{1,3})\b(?!\s*(?:[.,×*]|\d|x|un|u\b|uds|g\b|kg|ml|mg|cl))/g,'$1 un');
  if (/\bleites?\b/.test(s)) s=s.replace(/(?<!\d\s*)\bmg\b/g,'meio gordo');
  return s;
}
function queryFor(raw) {
  const q = String(raw ?? '').trim().slice(0, 180);
  if (!q) return null;
  const barcode = fold(q).replace(/^(?:ean(?:-?13)?|gtin(?:-?14)?|codigo de barras)\b[\s:#-]*/,'').replace(/[\s-]/g, '');
  if (/^(?:\d{8}|\d{12,14})$/.test(barcode)) return {barcode};
  const stores = new Set();
  const shopping=shoppingText(q).replace(retailerNames,word=>{stores.add(key(word));return ' ';});
  const {text,sizes,invalid}=extract(shopping);
  if(invalid)return {invalid:true};
  const packMatch = /\bpacks?\s+(?:de\s+)?(\d{1,4})\b/.exec(text);
  const packCount = packMatch ? Number(packMatch[1]) : null;
  const terms = packMatch ? text.replace(packMatch[0],' ') : text;
  const termWords = words(terms);
  const claims = claimsIn(termWords.join(' '));
  const tokens = [...new Set(termWords)].filter(t =>
    !sizes.length || !['pack','packs','emb','embalagem','embalagens'].includes(t));
  return {raw:q,literal:normalizeSearch(q),stores,tokens,sizes,packCount,claims,phrase:tokens.join(' '),compact:tokens.join('')};
}
// Cache only expensive lexical work on the product itself, never a price,
// stock status, result set, user's query or page. A new snapshot is independent
// and is garbage-collectable when the server refreshes its catalog.
const cache=new WeakMap();
function documentFor(product) {
  const aliases=Array.isArray(product.searchTerms)?product.searchTerms:[];
  const old=cache.get(product);
  if (old && old.name===product.name && old.brand===product.brand && old.pack===product.pack &&
      old.category===product.category && old.aliases.length===aliases.length &&
      aliases.every((a,i)=>old.aliases[i]===a)) return old.doc;
  const pack=extract(product.pack), name=extract(product.name);
  const title=words(name.text), brand=words(product.brand);
  const aliasData=aliases.map(extract), aliasText=aliasData.map(a=>a.text);
  const alternate=aliasText.map(words);
  const labels=[title,...alternate], phrases=labels.map(l=>l.join(' '));
  const types=words(pack.text).filter(t=>PACK_KIND.has(t));
  const hints=keywordHints(title,normalizeSearch(product.category));
  const raw=[...rawWords(name.text), ...rawWords(product.brand), ...aliasText.flatMap(rawWords)];
  const all=[...new Set([...raw,...raw.map(canonical),...types,...hints])];
  // Public labels sometimes include an additional count ("50 un", 200 g),
  // or inner boxes (2×200 g). Never let "1 L" inside a title turn a 6×1 L
  // listing into a single bottle. Use only explicit and compatible dimensions.
  const sizes=[...pack.sizes];
  const drained=types.includes('escorrido') ? pack.sizes.at(1) : null;
  for (const z of [...name.sizes,...aliasData.flatMap(a=>a.sizes)]) {
    if (!pack.sizes.length || (z.unit==='un' && pack.sizes.every(s=>s.unit!=='un')) ||
        pack.sizes.some(s=>s.count===1 && z.count>1 && s.unit===z.unit && s.each===z.each*z.count))sizes.push(z);
  }
  // A range or “6=12 rolos” belongs to the label, not the shelf price.
  // Allow pasting that complete label but never infer a 12-roll pack.
  const copied=name.sizes.some(z=>!sizes.some(s=>sameSize(s,z))) ?
    [product.name,product.brand+' '+product.name].flatMap(t=>[normalizeSearch(t),normalizeSearch(t+' '+product.pack)]) : [];
  const doc={copied,drained,title,brand,alternate:alternate.flat(),types,all,raw,labels,phrases,sizes,hints,
    claims:phrases.map(claimsIn),brandPhrase:brand.join(' '),
    plantDrink:title.includes('bebida') && title.some(t=>PLANTS.has(t)),
    produce:(hints.includes('fruta')||hints.includes('legume')) && title.find(t=>FRUIT.has(t)||VEGETABLE.has(t)),
    halfFat:phrases.some(s=>/\bmeio gordo\b/.test(s)),
    brandKey:key(product.brand)};
  cache.set(product,{name:product.name,brand:product.brand,pack:product.pack,
    category:product.category,aliases:[...aliases],doc});
  return doc;
}

function match(product, q) {
  if (!q) return 0;
  if (q.invalid) return -1;
  if (q.barcode) {
    const ean = String(product.ean ?? '');
    return ean && ean.padStart(14,'0') === q.barcode.padStart(14,'0') ? 100 : -1;
  }
  if (!q.sizes.length && !q.tokens.length && q.packCount == null && !q.stores.size) return -1;
  const doc=documentFor(product);
  const {title,brand,alternate,types,all,labels,phrases,sizes,hints,claims,brandPhrase}=doc;
  if (doc.copied.includes(q.literal))return 126;
  const countMatches = n => sizes.some(z => n > 1 && (z.count === n ||
    (z.unit === 'un' && z.count === 1 && z.each === n * 1e6)));
  if (q.packCount != null && !countMatches(q.packCount)) return -1;
  if (q.sizes.some(s => !sizes.some(z => (z!==doc.drained || q.tokens.includes('escorrido')) && sameSize(s,z)) &&
      !(s.unit === 'un' && s.count === 1 && countMatches(s.each / 1e6)))) return -1;
  if (!q.tokens.length) return 10;
  // Match requirements within one observed label, never a bag of unrelated
  // words. "Sem açúcares adicionados" is not equivalent to "sem açúcar".
  if (q.claims.length && !claims.some(c=>q.claims.every(t=>c.includes(t))))return -1;
  if (doc.halfFat && q.tokens.includes('leite') && q.tokens.includes('gordo') && !q.tokens.includes('meio'))return -1;
  // Accent folding mustn't make a dog query return Cola Cao or Cao Kido.
  if (q.phrase==='cao' && !hints.includes('animal') && (title.includes('achocolatado')||title.includes('chocolate')||title.includes('cola'))) return -1;
  // Lead with fresh produce before fruit-flavoured drinks or brands.
  if (q.tokens.length===1 && doc.produce===q.phrase)return title[0]===q.phrase?136:130;
  if (q.tokens.length===1 && hints.includes(q.phrase))return 120;
  const plantQuery=doc.plantDrink && q.tokens.includes('leite') && q.tokens.some(t=>PLANTS.has(t) && title.includes(t));
  if (plantQuery && q.tokens.every(t=>t==='leite'||all.includes(t)))return 120;
  const phrase=phrases[0];
  if (phrases.includes(q.phrase)) return 125;
  if (brandPhrase && (brandPhrase + ' ' + phrase === q.phrase || phrase + ' ' + brandPhrase === q.phrase)) return 120;
  if (phrases.some(s => s.startsWith(q.phrase + ' '))) return 110;
  if ([...phrases,brandPhrase].some(s => (' '+s+' ').includes(' '+q.phrase+' '))) return 95;
  if (q.compact.length > 3 && (title.join('') === q.compact || doc.brandKey===q.compact || brand.join('') === q.compact)) return 84;
  let score = 0;
  for (const word of q.tokens) {
    if (title.includes(word)) score += 12;
    else if (brand.includes(word) || doc.brandKey===word) score += 10;
    else if (alternate.includes(word)) score += 9;
    else if ((word === 'sem' || word === '0') && q.claims.some(s => s.startsWith('sem '))) score += 8;
    else if (q.tokens.length>1 && /^\d{1,3}$/.test(word) && all.includes('bombom') && countMatches(Number(word))) score += 8;
    else if (types.includes(word)) score += 7;
    else if (hints.includes(word)) score += 6;
    else if (word==='leite' && plantQuery) score += 6;
    else if (word.length >= 4 && [brand,...labels].some(label=>label.some((t,i) => i+1<label.length && t+label[i+1]===word))) score += 8;
    else if (word.length >= 3 && !WHOLE_WORD.has(word) && q.phrase!=='gel' &&
             !/^\d+$/.test(word) && all.some(t => t.startsWith(word))) score += 4;
    else return -1;
  }
  return Math.min(score,80);
}
function options(params) {
  function values(k) {
    const data = typeof params?.getAll === 'function' ? params.getAll(k) : params?.[k];
    return (Array.isArray(data) ? data : [data]).filter(x => x != null).slice(0, 100);
  }
  const get = k => values(k)[0];
  const multi = (...names) => names.flatMap(k => values(k))
    .flatMap(v => String(v).slice(0,4096).split(',')).map(s => s.trim()).filter(Boolean);
  const stores = new Set(multi('store','stores').map(key).filter(s => s && !['all','todos'].includes(s)));
  const categories = new Set(values('category').concat(multi('categories')).map(key)
    .filter(s => s && !['all','todos','todas'].includes(s)));
  const ids = new Set(multi('ids','id'));
  return {
    query: queryFor(get('q') ?? get('query')), stores, categories, ids,
    sort: slug(get('sort') || 'relevance'), comparable: yes(get('comparable')),
    promo: yes(get('promo')) || yes(get('drop')), fresh: yes(get('fresh')) || yes(get('available')),
    brand: key(get('brand')), unit: key(get('unit')),
    page: asCount(get('page'),1,1e6), limit: asCount(get('limit'),24,100),
  };
}
function isUnavailable(o) {
  return o.stale === true || o.expired === true || !!o.staleReason ||
    o.available === false || o.inStock === false ||
    /^(?:unavailable|outofstock|indisponivel|esgotado)$/.test(key(o.availability));
}
// If a source happened to emit the same store twice, do not report the same
// retailer as two competitors. Prefer a live observation and then the newest.
export function offersOf(product) {
  const bestByStore = new Map();
  for (const offer of Array.isArray(product.offers) ? product.offers : []) {
    if (!offer?.store || !amount(offer.price) || offer.price>100000 ||
        Math.abs(offer.price*100-sortMoney(offer.price))>1e-6 || sortMoney(offer.price)<1 ||
        offer.verified===false || offer.conditional || offer.requiresCard || offer.requiresCoupon ||
        offer.memberOnly || offer.requiresLoyaltyCard || offer.requiresMembership || offer.cardOnly) continue;
    const id = key(offer.store);
    if (!id) continue;
    const stale = isUnavailable(offer);
    const o = stale === !!offer.stale ? offer : {...offer, stale};
    const old = bestByStore.get(id);
    if (!old || (!!old.stale !== stale ? !stale : String(o.observedAt || '') > String(old.observedAt || ''))) {
      bestByStore.set(id, o);
    }
  }
  return [...bestByStore.values()].sort((a,b) => Number(!!a.stale)-Number(!!b.stale) ||
    sortMoney(a.price)-sortMoney(b.price) || alpha.compare(a.storeName || a.store,b.storeName || b.store));
}
function isDrop(o) {
  return !o.stale && amount(o.previousPrice) && sortMoney(o.previousPrice) > sortMoney(o.price);
}
function eligible(offers, opt) {
  if (!offers.length) return false;
  if (opt.fresh && offers[0].stale) return false;
  if (opt.comparable && (offers.length < 2 || offers[1].stale)) return false;
  return !opt.promo || offers.some(isDrop);
}
function summarize(product, offers) {
  const active = offers.filter(o => !o.stale);
  const best = active[0];
  const minPrice = best?.price ?? null;
  const maxPrice = active.at(-1)?.price ?? null;
  const savings = active.length > 1 ? (sortMoney(maxPrice)-sortMoney(minPrice))/100 : 0;
  return {...product,offers,minPrice,maxPrice,bestPrice:minPrice,bestStore:best?.store ?? null,
    unitPrice:amount(best?.unitPrice) ? best.unitPrice : null, unit:best?.unit ?? null,
    stale:!best,storeCount:active.length,savings,hasPriceDrop:active.some(isDrop)};
}
function order(sort) {
  const byName = (a,b) => alpha.compare(a.name || '',b.name || '') ||
    alpha.compare(a.brand || '',b.brand || '') || alpha.compare(a.pack || '',b.pack || '') ||
    String(a.id).localeCompare(String(b.id));
  const price = (a,b) => (a.bestPrice ?? Infinity) - (b.bestPrice ?? Infinity);
  function specific(a,b) {
    switch (sort) {
      case 'name': case 'az': return byName(a,b);
      case 'price': case 'price-asc': case 'cheapest': case 'preco': return price(a,b);
      case 'price-desc': case 'expensive': return price(b,a);
      case 'unit': case 'unit-price': case 'price-per-unit':
        // Never rank €/kg directly against €/L or €/un as equivalent value.
        return Number(a.unitPrice == null) - Number(b.unitPrice == null) ||
          alpha.compare(a.unit || '',b.unit || '') || (a.unitPrice ?? Infinity) - (b.unitPrice ?? Infinity);
      case 'savings': case 'saving': case 'difference': return b.savings-a.savings;
      case 'updated': case 'date': case 'recent':
        return b.offers.reduce((m,o) => o.observedAt > m ? o.observedAt : m, '')
          .localeCompare(a.offers.reduce((m,o) => o.observedAt > m ? o.observedAt : m, ''));
      default: return 0;
    }
  }
  return (a,b) => Number(a.item.stale)-Number(b.item.stale) || specific(a.item,b.item) ||
    Number(b.regularBox)-Number(a.regularBox) || b.score-a.score || b.item.storeCount-a.item.storeCount ||
    b.item.savings-a.item.savings || byName(a.item,b.item);
}
function addFacet(map,id,name,inc) {
  const existing = map.get(id);
  if (existing) existing.count += inc;
  else map.set(id,{id,name:name || id,count:inc});
}

// Conservative, bounded typo recovery: only one unknown word, one edit
// (including a transposition), a single attested spelling and no exact hits.
// No change to a barcode, amount, unit, dietary claim or explicit filter.
const protectedTerms = new Set((
  'sem com zero sal gas gluten lactose acucar adicionado gordura cafeina sabor alcool inteiro meio '+
  'magro magra gordo gorda leve light bio original natural integral descafeinado doce continente auchan lidl'
).split(' '));
function oneEdit(a,b) {
  if (Math.abs(a.length-b.length)>1 || a===b) return false;
  let i=0;
  while (a[i]===b[i]) i++;
  if (a.length!==b.length) return a.length>b.length ? a.slice(i+1)===b.slice(i) : b.slice(i+1)===a.slice(i);
  return a.slice(i+1)===b.slice(i+1) ||
    (a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2));
}
function correctionFor(q,products) {
  if (!q?.tokens?.length || q.tokens.length>10) return null;
  // A brand-specific spelling can also be a valid word in unrelated labels.
  // Try it only after a failed literal lookup. The caller still requires a
  // real matching offer and keeps every requested size, variant and store.
  const joined=q.tokens.some(t=>/^ferrerorocher?s$/.test(t));
  if (joined || (q.tokens.includes('ferrero') && q.tokens.some(t=>/^rocher?s$/.test(t)))) {
    return q.raw.replace(/\p{L}+/gu,t=>/^ferrerorocher?s$/.test(fold(t))?'ferrero rocher':
      /^rocher?s$/.test(fold(t))?'rocher':t);
  }
  // A known word such as “cerveja” mustn't become “cereja” if the
  // requested family is simply missing from today's public catalog.
  const possible=q.tokens.filter(t=>/^[a-z]{4,30}$/.test(t) && !protectedTerms.has(t) &&
    !FORMS.has(t) && !FORMS.has(t+'s') && !FRUIT.has(t) && !VEGETABLE.has(t) && !PASTA.has(t));
  if (!possible.length) return null;
  const lexicon=new Set(),known=new Set();
  for(const p of products) {
    if (!p?.id || !p.name)continue;
    const doc=documentFor(p);
    for(const word of doc.raw)lexicon.add(word);
    for(const word of doc.all)known.add(word);
  }
  const unknown=possible.filter(t=>!known.has(t));
  if(unknown.length!==1)return null;
  const [word]=unknown;
  let next;
  for (const candidate of lexicon) {
    if (candidate.startsWith(word))return null;
    if (!/^[a-z]{4,30}$/.test(candidate) || !oneEdit(word,candidate))continue;
    // Very short words are risky. Accept only a swap or a missed repeat.
    if(word.length===4 && [...word].sort().join('')!==[...candidate].sort().join('') &&
      candidate.replace(/([a-z])\1/,'$1')!==word) continue;
    if(protectedTerms.has(canonical(candidate)))return null;
    if(next && next!==candidate)return null;
    next=candidate;
  }
  if(!next)return null;
  const fixed=q.raw.replace(/\p{L}+/gu,t=>fold(t)===word?next:t);
  return fixed!==q.raw ? fixed : null;
}

// A brand can also appear on novelty shapes, mixed assortments or bars.
// Prefer its regular bonbons on a brand lookup; never relabel, group or
// suppress special editions, or override an explicit sort.
const specialPresentation = new Set(('arvore collection colecao moments grand sortido sortidos '+
  'tablete barra gelado estrela piramide cone ovo calendario coracao tubo origens origins').split(' '));
function regularBox(product,query) {
  if (!query?.tokens?.length) return false;
  const doc=documentFor(product);
  if (!doc.title.includes('bombom') || doc.all.some(t=>specialPresentation.has(t))) return false;
  return query.tokens.some(t=>doc.brand.includes(t)||t===doc.brandKey||t==='bombom');
}

export function searchCatalog(catalog, params = {}) {
  const opt = options(params);
  const products = Array.isArray(catalog) ? catalog : catalog?.products || [];
  const first=search(catalog,products,opt);
  if (!first.total) {
    const correction=correctionFor(opt.query,products);
    if (correction) {
      const result=search(catalog,products,{...opt,query:queryFor(correction)});
      if (result.total) return {...result,correction};
    }
  }
  return {...first,correction:null};
}
function search(catalog,products,opt) {
  const named=opt.query?.stores;
  let currentTotal=0;
  const stores = new Map(), categories = new Map(), categoryIds = new Map(), matches = [];
  for (const s of catalog?.stores || []) if (s?.id) addFacet(stores,s.id,s.name,0);
  for (const product of products) {
    if (!product || !product.id || !product.name) continue;
    const category = String(product.category || 'Outros').trim() || 'Outros';
    if (!categoryIds.has(category))categoryIds.set(category,slug(category));
    const categoryId=categoryIds.get(category);
    addFacet(categories,categoryId,category,0);
    if (opt.ids.size && !opt.ids.has(String(product.id))) continue;
    if (opt.brand && opt.brand !== key(product.brand)) continue;
    const score = match(product, opt.query);
    if (score < 0) continue;
    let all = offersOf(product);
    if (opt.unit) all = all.filter(o => key(o.unit) === opt.unit);
    if (!eligible(all,opt)) continue;
    if (named?.size && ![...named].every(id =>
        all.some(o=>!o.stale && key(o.store)===id))) continue;
    const categoryOK = !opt.categories.size || opt.categories.has(categoryId.replace(/-/g,''));
    if (categoryOK) for (const offer of all) {
      const count = ((opt.fresh || opt.comparable) && offer.stale) || (opt.promo && !isDrop(offer)) ? 0 : 1;
      addFacet(stores,offer.store,offer.storeName,count);
    }
    const selected = opt.stores.size ? all.filter(o => opt.stores.has(key(o.store))) : all;
    if (!eligible(selected,opt)) continue;
    addFacet(categories,categoryId,category,1);
    if (categoryOK) {
      const item = summarize(product,selected);
      if (!item.stale) currentTotal++;
      // A similarly named pack with two or more live stores is more useful
      // than a one-store result. Explicit price/name/date sorting still wins.
      const boost = opt.query && item.storeCount > 1 ? Math.min(24,12+2*item.storeCount) : 0;
      const ownBrand=named?.size && [...named].some(id=>documentFor(product).brandKey.startsWith(id));
      matches.push({score:score+boost+(ownBrand?36:0),regularBox:regularBox(product,opt.query),item});
    }
  }
  const total = matches.length, pages = Math.ceil(total/opt.limit);
  const page = Math.max(1,Math.min(pages,opt.page)), start = (page-1)*opt.limit;
  matches.sort(order(opt.sort));
  const byName = (a,b) => alpha.compare(a.name,b.name);
  return {items:matches.slice(start,start+opt.limit).map(m => m.item), total,currentTotal,page,limit:opt.limit,pages,
    facets:{stores:[...stores.values()].sort(byName), categories:[...categories.values()].sort(byName)},
    updatedAt:catalog?.updatedAt ?? null};
}
