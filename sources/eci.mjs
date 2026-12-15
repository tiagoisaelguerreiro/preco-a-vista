// Supermercado El Corte Inglés Portugal: apenas as grelhas públicas (HTML
// e dados da mesma página). Centro predefinido de Lisboa, sem sessão nem CP.
import {extraRetailers} from '../lib/retailers-extra.mjs';
import {parsePack} from '../lib/catalog.mjs';
import {quantity} from './parsers.mjs';
import {reader} from './http.mjs';
import verified from './verified-gtin.json' with {type:'json'};

const store='el-corte-ingles';
const {origin,sourceUrl,productPath}=extraRetailers[store];
const sections=[
  ['Mercearia','mercearia','chocolates-rebucados-gomas-e-pastilhas/bombons massas-arroz-farinhas-e-legumes-secos azeites-oleos-e-vinagres conservas acucar-e-mel chocolates-rebucados-gomas-e-pastilhas aperitivos azeitonas-e-pickles batatas-fritas-e-snacks comida-do-mundo doces-marmeladas-e-compotas especiarias-e-sal gaspacho-caldos-e-sopas molhos-ketchup-e-mostardas sobremesas-para-preparar tostas-croutons-e-gressinos'],
  ['Laticínios e ovos','lacticinios-e-ovos','leite manteiga-e-cremes-vegetais ovos iogurtes queijos bebidas-vegetais-e-de-soja natas-bechamel-e-chantilly produtos-refrigerados-diversos sobremesas'],
  ['Pequeno-almoço','mercearia','bolachas cafes-chas-e-achocolatados cereais-e-barras'],
  ['Bebidas','bebidas','aguas-sumos-e-refrigerantes'],
  ['Congelados','congelados','legumes-e-frutas peixe refeicoes-prontas gelados marisco pao-e-massas carne'],
  ['Limpeza','limpeza-e-menage','limpeza-da-loica limpeza-da-roupa limpeza-da-casa guardanapos-e-rolos-de-cozinha'],
  ['Higiene pessoal','cuidado-pessoal','higiene cabelo corpo papel-higienico-e-lencos homem'],
  ['Charcutaria','frescos','charcutaria-e-queijos'],
  ['Padaria e pastelaria','frescos','padaria-e-pastelaria'],
  ['Fruta e legumes','frescos','frutas-e-legumes'],
  ['Bebé','bebe','fraldas higiene-infantil alimentacao-infantil'],
  ['Animais','animais','cao gato'],
  ['Refeições prontas','pratos-preparados','refeicoes-prontas'],
  ['Mercearia','nutricao-e-bem-estar','bolachas-pao-e-bolos doces-e-chocolates mercearia-especializada'],
];
export function eciPages() {
  return sections.flatMap(([category,section,list])=>list.split(' ').map(slug=>({
    category,url:sourceUrl+section+'/'+slug+'/',
  })));
}
function branches({url,category},html) {
  const links=new Set();
  for(const [,path] of html.matchAll(/href="(\/supermercado\/(?:[a-z][a-z0-9-]+\/){3})"/g)){
    if((origin+path).startsWith(url)&&origin+path!==url)links.add(origin+path);
  }
  return [...links].map(url=>({category,url}));
}
const clean=s=>typeof s==='string'?s.replace(/\s+/g,' ').trim():'';
function visible(s) {
  return clean(s.replace(/<[^<>]*>/g,' ').replace(/&(?:nbsp|#160);/g,' ')
    .replace(/&(?:apos|#39);/g,"'").replace(/&quot;/g,'"').replace(/&amp;/g,'&'));
}
function price(s){
  if(typeof s!=='string'||!/^\d{1,5}(?:,\d{1,2})?$/.test(s))return null;
  return Number(s.replace(',','.'))||null;
}
const metrics=new Map([['Litro',['L','Litro']],['Kilo',['kg','Kg']],['Unidade',['un','Unidade']],['Dose',['un','Dose']]]);
function label(p,card){
  const title=clean(p.additional_product_descriptions),description=clean(p.description);
  const split=description.lastIndexOf(' - ');
  if(split<=0||!title||/[<>\u0000-\u001f]/.test(title+description))return;
  const mark=description.slice(split+3);
  if(!mark||mark.length>100||mark.toLowerCase()!==clean(p.brand?.name).toLowerCase()||!title.toLowerCase().endsWith(' '+mark.toLowerCase()))return;
  const brand=title.slice(-mark.length);
  const name=title.slice(0,-brand.length-1);
  if(!name||name.length>200||!description.startsWith(name+' '))return;
  const listed=card.match(/<a class="food-product-preview-responsive__description" href="([^"]+)">([^<>]+)<\/a>/);
  if(!listed||listed[1]!==p.url||visible(listed[2])!==title)return;
  // A embalagem tem de figurar na descrição completa e no cartão.
  const alt=card.match(/<img [^<>]*\balt="([^"]*)"/)?.[1];
  if(!alt||visible(alt)!==description)return;
  const suffix=description.slice(name.length+1,split);
  let raw=clean(p.presentation_detail_quantity);
  if(raw) {
    const kind=clean(p.presentation_detail_description);
    if(suffix!==clean(kind+' '+raw)||!visible(card).includes(clean(kind+' | '+raw)))return;
  }else raw=suffix;
  const pack=quantity(raw);
  if(!pack||!parsePack(pack))return;
  return {name,brand,pack,kind:clean(p.presentation_detail_description)};
}
function packLabel({name,pack,kind},unit,amount,per){
  // «Pack 4 embalagem 200 ml» pode indicar o volume de CADA unidade;
  // «Pack 16 embalagem 200 g» pode ser o peso da CAIXA. Só decidir com
  // uma contagem expressa e um único resultado compatível com o PUM.
  const options=[pack];
  const count=(name+' '+kind).match(/\bpack\s+(\d{1,3})\b/i)?.[1]??name.match(/\b(\d{1,3})\s+unidades\b/i)?.[1];
  if(Number(count)>1&&unit!=='un'&&parsePack(pack).count===1)options.push(count+' x '+pack);
  // Numa bebida indicada como pack, a unidade isolada não é o volume de venda.
  if(options.length===2&&unit==='L')options.shift();
  const valid=options.filter(value=>{
    const format=parsePack(value);
    return format?.unit===unit&&Math.abs(amount/format.total-per)<=.005001;
  });
  return valid.length===1?valid[0]:null;
}
function parseItem(p,card,page) {
  if(!card||p.catalog!=='supermercado'||p.seller_id!=='001'||p.origin_id!=='SUPER'||p.page_type!=='PLP'||
    !/^B\d{15}$/.test(p.id)||productPath.exec(p.url)?.[1]!==p.id||
    p.show_sell_data?.button_add_to_cart!==true||p.show_sell_data?.price!==true||
    p.available===false||p.inStock===false||p.requiresCard||p.requiresCoupon||p.requiresMembership||p.conditional||
    !Array.isArray(p.promotional_actions)||p.promotional_actions.length||p.temporalDescription)return;
  const prep=p.preparation;
  if(p.sale_type?.identifier!=='U'||prep?.saleType!=='SALE_TYPE_UNIT'||prep.measureType!=='MEASURE_UNIT'||
    prep.minQuantity!==1||prep.incrementQuantity!==1||!(prep.maxQuantity>=1))return;
  const text=visible(card);
  if(!card.includes('data-fs-identifier="btn-food-a2c-plp-'+p.id+'"')||!text.includes('Adicionar')||
    /indispon[ií]vel|esgotad[oa]|aproximad[oa]|ao peso|cup[aã]o|cart[aã]o|exclusivo|ao comprar|na compra|desconto|oferta|gr[áa]tis|cashback|promoç[aã]o|leve \d|pague \d/i.test(text)||
    /<button [^>]*\bdisabled\b/i.test(card))return;
  const spec=p.priceSpecification,amount=price(spec?.salePrice),per=price(spec?.measurementUnitPrice);
  const [unit,shownUnit]=metrics.get(spec?.pum_description)||[];
  if(!amount||!per||!unit||p.pum!==spec.pum_description||spec.price!==spec.salePrice||spec.has_discount||
    card.match(/<div class="food-prices__price">([^<>]+)<\/div>/)?.[1]!==spec.salePrice+' €'||
    !text.includes('( '+spec.measurementUnitPrice+' € / '+shownUnit+' )')&&!text.includes('('+spec.measurementUnitPrice+' € / '+shownUnit+')'))return;
  const data=label(p,card);
  if(!data)return;
  const pack=packLabel(data,unit,amount,per);
  if(!pack)return;
  const {name,brand}=data;
  const url=origin+p.url;
  const image=/^https:\/\/cdn\.grupoelcorteingles\.es\/SGFM\/dctm\/[a-zA-Z0-9_/-]+\.(?:jpg|jpeg|png|webp)$/.test(p.image)?p.image:null;
  const offer={store,sku:p.id,name,brand,quantity:pack,price:amount,pricePerUnit:per,unit,
    url,sourceUrl:page.url,category:page.category,capturedAt:page.capturedAt,image};
  const deposit=spec.sddr;
  if(deposit) {
    const d=price(deposit.packaging_price),total=price(deposit.total_price);
    if(!d||!total||Math.round((d+amount)*100)!==Math.round(total*100)||
      !text.replace(/\s+:/g,':').includes('+ '+deposit.packaging_price+' € depósito | Total: '+deposit.total_price+' €'))return;
    offer.deposit=d;offer.depositRequired=true;
  }else if(/dep[oó]sito|sdd?r\b|\+\s*\d+,\d+\s*€/i.test(text))return;
  const proof=verified[store+':'+p.id];
  if(proof?.url===url&&proof.name===name&&proof.brand===brand&&proof.quantity===pack)offer.ean=proof.ean;
  return offer;
}
export function parseEci(page,html){
  const malformed=()=>new Error('Formato da página do El Corte Inglés não reconhecido.');
  if(!page.url?.startsWith(sourceUrl)||!Number.isFinite(Date.parse(page.capturedAt)))throw malformed();
  // Nunca executar scripts. O HTML usa também o escape JS \x3C em banners.
  const json=html.match(/<script id="moonshine"[^>]*>[^<]*?window\.__MOONSHINE_STATE__\s*=\s*(\{[^\n]*\});\s*\n/)?.[1];
  if(!json)throw malformed();
  let view;
  try {
    view=JSON.parse(json.replace(/\\(\\|x[0-9a-f]{2})/gi,(s,x)=>x[0]==='x'?'\\u00'+x.slice(1):s)).viewData;
  }catch{throw malformed();}
  const center=view?.delivery?.center,plp=view?.plp;
  if(view?.host!==origin||view.locale!=='pt_PT'||view.shop!=='52'||view.delivery?.isDefault!==true||
    center?.identifier!=='520140'||!Array.isArray(center.center_names)||
    !center.center_names.some(c=>c?.scope==='supermarket'&&c.name_super==='El Corte Inglés Lisboa')||
    plp?.catalogType!=='PLP'||page.url!==origin+plp.category_path||plp.pagination?.page!==1||
    plp.pagination.path!==plp.category_path+'1/'||!Array.isArray(plp.products))throw malformed();
  // O último produto real da grelha é também o marcador da paginação.
  const items=plp.products.filter(x=>x?.type==='item'||x?.type==='next');
  const cards=new Map();
  for(const [,id,,htmlCard] of html.matchAll(/<li id="((item|next)-\d+)"[^>]*data-type="\2"[^>]*>([\s\S]*?)<\/li>/g)) {
    if(cards.has(id))throw malformed();
    cards.set(id,htmlCard);
  }
  if(!items.length||!cards.size)throw malformed();
  const offers=[];
  for(const item of items) {
    const row=parseItem(item,cards.get(item.observer_id),page);
    if(row)offers.push(row);
  }
  return {offers,total:items.length,invalid:items.length-offers.length};
}
export async function collectEci({signal,get,budgetMs=225_000}={}){
  signal?.throwIfAborted();
  const started=Date.now(),rows=[],failures=[];
  let pages=0,seen=0,lastRead=null,consecutive=0;
  const plan=eciPages(),urls=new Set(plan.map(p=>p.url)),menus=[];
  const baseCount=plan.length;
  try{
    get??=await reader(origin,signal);
    for(let i=0;i<plan.length;i++){
      signal?.throwIfAborted();
      if(Date.now()-started>=budgetMs){failures.push('Tempo de recolha do El Corte Inglés atingido.');break;}
      try{
        const page=plan[i],html=await get(page.url);
        const capturedAt=new Date().toISOString();
        const {offers,total}=parseEci({...page,capturedAt},html);
        rows.push(...offers);seen+=total;pages++;lastRead=capturedAt;consecutive=0;
        if(i<baseCount)menus.push(branches(page,html));
      }catch(error){
        signal?.throwIfAborted();
        if(error.stopFeed)throw error;
        failures.push(/^HTTP \d{3}$|^Formato da página/.test(error.message)?error.message:'Erro de leitura do El Corte Inglés.');
        if(++consecutive>=3)break;
      }
      // Alternar subcategorias ligadas pelo próprio site. Sem filtros,
      // pedidos de pesquisa nem acesso às APIs internas da loja.
      if(i+1===baseCount) {
        while(plan.length<132&&menus.some(m=>m.length)){
          for(const menu of menus){
            const next=menu.shift();
            if(!next||urls.has(next.url))continue;
            urls.add(next.url);plan.push(next);
            if(plan.length>=132)break;
          }
        }
      }
    }
  }catch(error){
    signal?.throwIfAborted();
    failures.push(error.stopFeed?error.message:'Não foi possível ler o El Corte Inglés.');
  }
  return {rows,pages,seen,failures,lastRead,plannedPages:plan.length};
}
