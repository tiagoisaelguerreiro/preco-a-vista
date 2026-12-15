// O mapa de artigos não é uma lista de preços. As vitrinas públicas permitem
// encontrar novas referências/caminhos, mas prevalece sempre a ficha original.
const origin='https://www.lidl.pt';
const product=/^\/p\/[a-z0-9-]+\/p(\d{6,14})$/;
const group=/^\/(?:h\/[a-z0-9-]+\/h\d{6,14}|c\/(?:store\/)?[a-z0-9-]+\/a\d{6,14})$/;
const blocked=/\b(?:vinhos?|cervejas?|espirituosas?|liqueur|licores?|licor|sangria|ginja|lambrusco|amarguinha|sagres|macieira|whisky|vodka|rum|gin|espumante|aguardente)\b/i;
const fold=v=>String(v||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();

export function lidlLinks(home) {
  const links=new Set();
  for(const [,path] of home.matchAll(/href="(?:https:\/\/www\.lidl\.pt)?(\/[^"?# ]+)"/gi)){
    if(group.test(path)&&!path.includes('lidl-plus')&&!blocked.test(path))links.add(origin+path);
  }
  return [...links];
}
export function lidlGrid(html) {
  const found=[];
  for(const [,raw] of html.matchAll(/\bdata-grid-data="([^"]+)"/g)){
    try{
      const data=JSON.parse(raw.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&'));
      const id=product.exec(data.canonicalPath)?.[1];
      if(!id||id!==String(data.erpNumber)||data.canonicalUrl&&data.canonicalUrl!==data.canonicalPath)continue;
      found.push({url:origin+data.canonicalPath,from:data.storeStartDate,until:data.storeEndDate,
        parent:String(data.productId??'')});
    }catch{ /* uma categoria não substitui a ficha */ }
  }
  return found;
}
// Endereços individuais publicados em canonicalPath nas fichas originais
// (15/12/2026). Apenas sementes verificadas. Não gerar caminhos a partir
// de sabores, nomes ou números consecutivos; os preços são lidos de novo.
const variantPaths=[
  '/p/max-mila-s-world-pate-para-cao-sem-cereais/p11677959001',
  '/p/max-mila-s-world-pate-para-cao-sem-cereais/p11677959002',
  '/p/max-mila-s-world-pate-para-cao-sem-cereais/p11679189005',
  '/p/max-mila-s-world-pate-para-cao-sem-cereais/p11679189007',
  '/p/max-mila-s-world-pate-para-cao/p11679191001',
  '/p/max-mila-s-world-pate-para-cao/p11679191002',
  '/p/max-mila-s-world-pate-para-cao/p11679191003',
  '/p/max-mila-s-world-pate-para-gato-especializado/p11678701001',
  '/p/max-mila-s-world-pate-para-gato-especializado/p11678701002',
  '/p/max-mila-s-world-sticks-para-gato/p11679417001',
  '/p/max-mila-s-world-sticks-para-gato/p11679417004',
];

export function lidlPlan(xml,preferred=[],grids=[],at=new Date()) {
  const byId=new Map(),now=+at/1000;
  const preferredByURL=new Map(preferred.map(p=>[p.url,p]));
  for(const [,url,id] of xml.matchAll(/<loc>\s*(https:\/\/www\.lidl\.pt\/p\/[a-z0-9-]+\/p(\d{6,14}))\s*<\/loc>/g)) {
    const priority=preferredByURL.get(url);
    byId.set(id,{url,category:priority?.category||'Outros',priority:priority?.priority??5});
  }
  for(const card of grids){
    if(typeof card?.url!=='string'||!card.url.startsWith(origin+'/p/'))continue;
    const id=product.exec(card.url.slice(origin.length))?.[1];
    if(!id)continue;
    // Se a própria grelha identifica a referência de família, verificamos
    // a respetiva ficha; uma variante não vale um segundo preço do artigo.
    const parent=byId.get(card.parent);
    if(parent&&card.parent!==id&&id.startsWith(card.parent)&&card.url.startsWith(parent.url))continue;
    const old=byId.get(id);
    const current=Number.isFinite(card.from)&&Number.isFinite(card.until)&&card.from<=now&&now<=card.until;
    byId.set(id,{url:card.url,category:old?.category||'Outros',priority:current?-1:old?.priority??6});
  }
  for(const path of variantPaths){
    const id=product.exec(path)?.[1],parent=byId.get(id.slice(0,-3));
    if(parent?.url!==origin+path.slice(0,-3)||byId.has(id))continue;
    byId.set(id,{url:origin+path,category:parent.category,priority:parent.priority});
  }
  return [...byId.values()].sort((a,b)=>a.priority-b.priority);
}

function classify(path,category) {
  const s=fold(path);
  if(/produtos para animais|animais de estimacao/.test(s)) return 'Animais';
  if(/flores e plantas/.test(s))return 'Plantas e flores';
  if(/cosmetica|beleza e cuidados|higiene pessoal/.test(s))return 'Higiene pessoal';
  if(/limpeza domestica|produtos para a casa/.test(s))return 'Limpeza';
  if(/cozinha e casa|habitacao e mobiliario/.test(s))return 'Casa e cozinha';
  if(/desporto e lazer|bricolage/.test(s))return 'Jardim e lazer';
  if(/vestuario|moda e acessorios/.test(s))return 'Moda e acessórios';
  if(/brinquedos|escola e criatividade/.test(s))return 'Papelaria e brinquedos';
  if(/frutas e legumes/.test(s))return 'Fruta e legumes';
  if(/padaria/.test(s))return 'Padaria e pastelaria';
  if(/queijos, laticinios/.test(s))return 'Laticínios e ovos';
  if(/charcutaria/.test(s))return 'Charcutaria';
  if(/carne e aves|peixe e marisco/.test(s))return 'Carne e peixe';
  if(/bebidas/.test(s))return 'Bebidas';
  if(/alimentos congelados/.test(s))return 'Congelados';
  if(/cafe, cha/.test(s))return 'Pequeno-almoço';
  if(/alimentos e quase alimentos/.test(s)||category==='Food')return 'Mercearia';
  return undefined;
}

function readPackage(label,quantity){
  if(/^(?:cada )?unid\.?$/i.test(label))return '1 un';
  if(/^Cada emb\.(?: Vaso: [1-9]\d{0,2} cm)?$/i.test(label))return label;
  const s=label.replace(/^(?:cada )?unid\.\s+/i,'').replace(/(\d+) peças$/i,'$1 un');
  return quantity(s);
}
export function isLidlRetailPack(row) {
  // Cada embalagem é uma unidade de venda. Não inferir quantas peças
  // inclui, calcular um preço por peça nem associar uma embalagem por peso.
  return row.store==='lidl'&&!row.unit&&!row.pricePerUnit&&
    /^Cada emb\.(?: Vaso: [1-9]\d{0,2} cm)?$/i.test(row.quantity);
}

// A ficha portuguesa publica Product/Offer no JSON-LD e a embalagem,
// variantes, região e datas na hidratação pública. Não executamos código.
export function lidlDetail(html,at,{quantity,proper,asPrice,rate,clean,weightReference}) {
  let product,table;
  for(const [,attrs,body] of html.matchAll(/<script\b([^>]+)>([\s\S]*?)<\/script>/gi)){
    try{
      if(attrs.includes('application/ld+json')) {
        const d=JSON.parse(body);
        if(d?.['@type']==='Product'){if(product)return;product=d;}
      } else if(attrs.includes('data-nuxt-data="pdp-view"')){if(table)return;table=JSON.parse(body);}
    }catch{ /* sem ficha válida, sem observação */ }
  }
  if(!product||!Array.isArray(table)||!Array.isArray(product.offers)||product.offers.length!==1)return;
  const [offer]=product.offers;
  if(offer?.['@type']!=='Offer'||offer.priceCurrency!=='EUR'||! /^(?:https?:\/\/schema\.org\/)?InStoreOnly$/.test(offer.availability)||
    offer.url!==product.url||!product.url?.startsWith(origin+'/p/'))return;
  const path=product.url.slice(origin.length),sku=/^\/p\/[a-z0-9-]+\/p(\d{6,14})$/.exec(path)?.[1];
  const t=table,now=Date.parse(at)/1000,price=asPrice(offer.price);
  if(!sku||!price||!Number.isFinite(now))return;
  const heads=t.filter(x=>x?.erpNumber&&x.price&&String(t[x.erpNumber])===sku);
  if(heads.length!==1)return;
  const head=heads[0],title=t[head.keyfacts],dept=t[title?.wonCategoryPrimary];
  if(head.canonicalPath!==undefined&&t[head.canonicalPath]!==path||
    head.productId!==undefined&&String(t[head.productId])!==sku||
    blocked.test(fold([path,dept,product.name,product.brand?.name].join(' '))))return;
  const itemSku=String(product.sku);
  const variants=t[head.variants],family=Object.keys(variants||{}).length>1;
  let name=product.name,child,variantEAN;
  let image=Array.isArray(product.image)?product.image[0]:product.image;
  if(sku!==itemSku){
    // Algumas páginas ligam o SKU do JSON-LD à variante selecionada.
    // Só aceitar a relação declarada no mapa do próprio artigo.
    if(t[head.productType]!=='RETAIL_HEAD'||!variants||!Object.hasOwn(variants,itemSku)||
      !itemSku.startsWith(sku)||!/^\d{6,14}$/.test(itemSku))return;
    child=t[variants[itemSku]];
    if(!child||t[child.erpNumber]!==itemSku||t[child.canonicalPath]!==path.slice(0,-sku.length)+itemSku||
      t[title?.title]!==name||t[child.category]!==t[head.category])return;
    const specific=clean(t[child.titleForVariantGridbox]);
    if(t[head.category]==='Food'&&specific.startsWith(name+' (')&&specific.endsWith(')'))name=specific;
    if(family){
      // O JSON-LD mantém o URL da família mas muda o SKU e a imagem ao
      // selecionar um sabor. Só o caminho da variante serve como prova;
      // parsePage exige que coincida com o endereço realmente consultado.
      const ean=t[child.ean];
      if(name===product.name||!product.brand?.name||t[child.fullTitle]!==product.brand.name+' '+name||
        !/^[013-9]\d{12}$/.test(ean)||!Array.isArray(product.gtin13)||!product.gtin13.includes(ean)||
        !t[head.eans]?.some(i=>t[i]===ean)||Object.values(variants).filter(i=>t[t[i]?.ean]===ean).length!==1)return;
      variantEAN=ean;
      // Algumas variantes partilham a foto predefinida. Só trocar por
      // uma única imagem da família cuja legenda indique o sabor exato.
      const gallery=p=>Object.values(t[t[p?.media]?.imageMap]||{}).map(i=>t[i]);
      const shared=image&&Object.values(variants).filter(i=>gallery(t[i]).some(v=>t[v?.mediumUrl]===image));
      if(shared?.length>1){
        const words=s=>' '+fold(s).replace(/[^a-z0-9]+/g,' ').trim()+' ';
        const flavor=words(name.slice(product.name.length+2,-1));
        const matches=gallery(head).filter(v=>words(t[v?.accessibility]).includes(flavor));
        const match=t[matches[0]?.mediumUrl];
        if(matches.length===1&&match?.startsWith(origin+'/assets/'))image=match;
      }
    }
  }
  const discountCopy=t.filter(v=>v?.discountText!==undefined).map(v=>t[v.discountText]);
  let start=0,end=Infinity,packLabel,base,permanent;
  for(const p of (child?[head,child]:[head])){
    if(t[p.alcoholic]||t[p.ageRestriction]||t[p.preventSelling]||t[p.isLidlGiftCard]||
       t[p.lidlPlus]?.length||t[p.havingPrice]===false)return;
    const detail=t[p.price],discount=t[detail?.discount],stock=t[p.stockAvailability];
    if(!detail||price!==asPrice(t[detail.price])||t[detail.variantsHaveDifferentPrices]||
      t[detail.currencyCode]!=='EUR'||t[discount?.showFrom]||t[discount?.showUpTo]||
      t[stock?.minOrderableQuantity]>1||t[stock?.initialMinOrderableQuantity]>1)return;
    const label=clean(t[t[detail.packaging]?.text]),unitLabel=clean(t[t[detail.basePrice]?.text]);
    if(!label||packLabel!==undefined&&(packLabel!==label||base!==unitLabel))return;
    packLabel=label;base=unitLabel;discountCopy.push(t[discount?.bargainHintText]);
    const windows=t[stock?.badgeInfoV2]?.map(i=>t[i]);
    const window=windows?.find(x=>x&&Number.isFinite(t[x.validFrom])&&Number.isFinite(t[x.validUntil])&&t[x.validFrom]<=now&&t[x.validUntil]>=now);
    if(permanent!==undefined&&permanent!==(!window))return;
    permanent=!window;
    if(window){
      if(variantEAN)return;
      start=Math.max(start,t[window.validFrom]);end=Math.min(end,t[window.validUntil]);
    }else{
      // Um preço de sortido regular não tem datas de campanha. A etiqueta
      // IN_STORE explícita é obrigatória: nunca deduzir disponibilidade
      // de uma data em falta, uma futura campanha ou um artigo esgotado.
      const entry=windows?.[0],badges=t[entry?.badges],badge=t[badges?.[0]];
      if(windows?.length!==1||!entry||'validFrom' in entry||'validUntil' in entry||
        badges?.length!==1||t[badge?.type]!=='IN_STORE'||t[badge?.text]!=='Em loja'||discount||
        !child&&family||t[head.canonicalPath]!==path||t[title?.title]!==product.name||
        !['RETAIL','RETAIL_HEAD'].includes(t[head.productType]))return;
    }
    {
      const regions=t[p.regionsV2],slots=t[p.regionsPrices];
      if(!regions||!slots||!['91','92','93','94','901','902'].every(r=>Object.hasOwn(regions,r)))return;
      for(const entry of Object.values(regions)){
        const region=t[entry],plan=t[slots[t[region?.regionPriceId]]],current=t[plan?.currentPrice];
        if(!current||t[region.status]!=='ONLINE'||t[current.currencyCode]!=='EUR'||
          asPrice(t[current.price])!==price||clean(t[t[current.packaging]?.text])!==label||
          clean(t[t[current.basePrice]?.text])!==unitLabel||t[current.variantsHaveDifferentPrices]||t[plan.currentLidlPlusPrice])return;
        const a=Date.parse(t[current.startDate])/1000,b=Date.parse(t[current.endDate])/1000;
        if(!Number.isFinite(a)||!Number.isFinite(b)||a>now||b<now)return;
        start=Math.max(start,a);end=Math.min(end,b);
        const promo=t[current.discount];
        if(permanent&&promo||t[promo?.showFrom]||t[promo?.showUpTo])return;
        discountCopy.push(t[promo?.bargainHintText]);
      }
    }
  }
  const hint=fold(discountCopy.filter(Boolean).join(' '));
  if(/\b(?:leve|pague|compre|oferta|na compra|cupao|por cada|a partir|lidl plus)\b|\d+\s*(?:por|\+)/.test(hint))return;
  const eans=t[head.eans]?.map(i=>String(t[i])).filter(x=>/^\d{13}$/.test(x)&&!x.startsWith('2'))||[];
  if(child&&eans.length===1&&t[child.ean]!==eans[0])return;
  const loose=/^Vendido ao kg$/i.test(packLabel),pack=readPackage(packLabel,quantity);
  if(!loose&&!pack)return;
  const unit=base.match(/^1\s*(kg|L|unid\.?)\s*=\s*([\d.,]+)$/i);
  if(base&&!unit){
    const small=base.match(/^100\s*g\s*=\s*([\d.,]+)$/i);
    const grams=pack?.match(/^([\d,]+) g$/);
    if(!small||!grams||!asPrice(small[1])||Math.abs(price*100/Number(grams[1].replace(',','.'))-asPrice(small[1]))>.005001)return;
  }
  return {
    sku:variantEAN?itemSku:sku,name,brand:proper(product.brand?.name),quantity:pack,price,
    sourceCategory:classify(dept,t[head.category]),
    ...(variantEAN?{ean:variantEAN}:eans.length===1?{ean:eans[0]}:{}),
    ...(unit?rate(unit[2]+' €/'+unit[1]):{}),
    ...(loose?weightReference(name,price):{}),
    url:variantEAN?origin+t[child.canonicalPath]:product.url,image,
    // Os limites internos de 2030/2050 não são promoções. Conservamos uma
    // data de fim só se vencer antes do prazo normal de frescura (36 h).
    ...(!permanent?{validFrom:new Date(start*1000).toISOString()}:{}),
    ...(!permanent||end-now<=36*3600?{validUntil:new Date(end*1000).toISOString()}:{})
  };
}

