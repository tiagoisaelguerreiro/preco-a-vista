// Froiz Portugal: referências públicas sem autenticação nem código postal.
// §6.2: o preço da loja online só é referência no próprio dia (Portugal).
// https://loja.froiz.com/info/condicoes-gerais-compra
// https://loja.froiz.com/info/zonas-entrega
import {reader} from './http.mjs';
import {quantity} from './parsers.mjs';
import {lisbonDay,parsePack} from '../lib/catalog.mjs';

const origin='https://loja.froiz.com', limit=180, budget=210_000;
const departments=new Map(Object.entries({
  mercearia:'Mercearia','laticinios-produtos-vegetais-e-outros':'Laticínios e ovos',natal:'Mercearia',
  congelados:'Congelados','padaria-e-pastelaria':'Padaria e pastelaria',
  'charcutaria-queijos-e-fatiados-vegetais':'Charcutaria',infantil:'Bebé',animais:'Animais',
  bebidas:'Bebidas','higiene-e-limpeza':'Limpeza','frutas-e-legumes':'Fruta e legumes',
  peixaria:'Carne e peixe',talho:'Carne e peixe',
}));
function eligible(category,section) {
  if(!departments.has(category)||typeof section!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(section)||
    /a-peso|parafarmacia|casa-e-jardim|fitoterapia|^coffrets-/.test(section))return false;
  if(category==='bebidas')return section==='aguas-refrigerantes-e-sumos';
  if(category==='talho')return section.includes('embala');
  if(category==='peixaria')return /embalad|surimi|fumad/.test(section);
  if(category==='frutas-e-legumes')return /frutas|legumes/.test(section);
  return true;
}
function group(category,section) {
  if(section==='ovos'||section==='queijos-em-embalagem')return 'Laticínios e ovos';
  if(section==='higiene-pessoal')return 'Higiene pessoal';
  if(/^(?:bolachas-e-bolos|cafes-e-bebidas-quentes|cereais-e-barrinhas)$/.test(section))return 'Pequeno-almoço';
  return departments.get(category);
}
const invalid=()=>{throw new Error('Formato da página Froiz não reconhecido.');};
function json(value) {try{return JSON.parse(value);}catch{invalid();}}

// Só índices numéricos e dados JSON da própria página, nunca scripts executados.
// Cada cartão é cruzado com o ItemList e com os campos de venda renderizados.
function documentData(html,path) {
  if(!/<html\s+lang="pt-PT"/.test(html)||!html.includes('rel="canonical" href="'+origin+path+'"'))invalid();
  const data=json(html.match(/<script [^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1]);
  if(!Array.isArray(data))invalid();
  const ref=k=>Number.isSafeInteger(k)&&k>=0?data[k]:undefined;
  const root=data[0], wrapper=ref(root?.pinia), app=ref(wrapper?.[1]);
  if(ref(root?.serverRendered)!==true||ref(root?.path)!==path||wrapper?.[0]!=='Reactive'||!app)invalid();
  const obj=k=>Object.fromEntries(Object.entries(ref(k)??{}).map(([field,i])=>[field,ref(i)]));
  return {app,obj,ref};
}
function menu(html) {
  const {app,obj}=documentData(html,'/');
  const items=obj(app.categories).productCategories;
  if(!Array.isArray(items))invalid();
  const pages=new Set();
  for(const category of departments.keys()){
    if(!html.includes('href="/'+category+'"'))continue;
    const sections=items.map(obj).find(item=>item.slug===category)?.sections;
    if(!Array.isArray(sections))continue;
    for(const {slug} of sections.map(obj)){
      if(typeof slug==='string'&&eligible(category,slug))pages.add(origin+'/'+category+'/'+slug);
    }
  }
  if(!pages.size)invalid();
  return [...pages];
}

const tidy=s=>s.replace(/\s+/g,' ').trim();
const text=html=>tidy(html.replace(/<[^>]*>/g,' ').replace(/&(?:amp|nbsp|quot|apos|#39);/g,
  x=>({'&amp;':'&','&nbsp;':' ','&quot;':'"','&apos;':"'",'&#39;':"'"})[x]));
const day=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&
  Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const money=x=>Number.isFinite(x)&&x>0&&x<100000&&Math.abs(Math.round(x*100)-x*100)<1e-6;
const eur=x=>x.toFixed(2).replace('.',',')+' €';
function priceOK(p,today) {
  if(!money(p.price)||p.price!==p.order_price||p.price_by_unit!==null)return false;
  if(p.offer===null)return p.price_before===null&&Number(p.base_price)===p.price;
  const o=p.offer;
  // Só corte de preço imediato, não "leve N", cupões, clube ou combinação.
  return o&&['C','I'].includes(o.type)&&o.slug==='discount'&&o.description==='Poupe'&&
    o.code===null&&o.quantity===null&&o.order===null&&o.discount_percentage===null&&
    day(o.date_from)&&day(o.date_to)&&o.date_from<=today&&today<=o.date_to&&
    o.price===p.price&&money(p.price_before)&&p.price_before>p.price&&Number(p.base_price)===p.price_before;
}
function splitName(title) {
  const match=title.match(/\s((?:\d{1,3}\s*[x×]\s*)?\d+(?:[.,]\d+)?\s*(?:kg|grs?|g|ml|cl|l|unidades?|unids?|un|doses?|cápsulas?|rolos?)\.?|(?:meia |1 )?dúzia)$/i);
  if(!match)return {};
  const name=tidy(title.slice(0,match.index));
  if(!name)return {};
  if(/dúzia$/i.test(match[1])){
    if(/\d$/.test(name)&&match[1]==='dúzia')return {};
    return {name,label:/meia/i.test(match[1])?'6 un':'12 un'};
  }
  return {name,label:quantity(match[1])};
}
function row(item,p,article,path,capturedAt,today) {
  const sku=String(p.id),href='/product/'+p.slug;
  if(!/^[1-9]\d{0,10}$/.test(sku)||typeof p.slug!=='string'||!p.slug.startsWith(sku+'-')||
    !/^\d+-[a-z0-9-]+$/.test(p.slug)||item?.url!==origin+href||item?.name!==p.name||
    '/'+p.category_slug+'/'+p.section_slug!==path||typeof p.name!=='string'||p.name.length>250||
    /aprox|peso variável|[<>]/i.test(p.name)||!article.includes('href="'+href+'"'))return;
  if(p.enabled!==true||p.external_logistics!==false||p.age_control!==false||
    p.per_unit!==false||p.fractional!==false||!(p.max_items>0&&p.max_items_no_coverage>0)||
    p.is_returnable!==false||p.returnable_deposit!==0||!priceOK(p,today))return;
  const add=article.match(/<button\b([^>]*)>(?:<!--[^>]*-->\s*)*Adicionar ao carrinho/);
  if(!add||/(?:^|\s)disabled(?:\s|=|$)|aria-disabled="true"/i.test(add[1]))return;
  const {name,label}=splitName(p.name),pack=parsePack(label);
  if(!pack||!['kg','l','un','dose','dúzia','100 ml'].includes(p.measurement_unit))return;
  const ratio=Number(p.measurement_unit_ratio);
  const unit=p.measurement_unit==='kg'?'kg':['l','100 ml'].includes(p.measurement_unit)?'L':'un';
  const base=p.measurement_unit==='100 ml'?0.1:p.measurement_unit==='dúzia'?12:1;
  if(pack.unit!==unit||Math.abs(ratio*base-pack.total)>1e-7||!(ratio>0)||
    !Number.isFinite(p.unit_price)||Math.abs(p.price/ratio-p.unit_price)>.000051)return;

  // O texto visível tem de conter o PVP (não o preço riscado) e a mesma
  // unidade/quantidade. Rejeitar avisos ou termos que não reconhecemos.
  const body=text(article), prefix=(p.offer?'Poupe ':'')+tidy(p.name)+' '+eur(p.price)+
    (p.offer?' '+eur(p.price_before):'');
  if(!body.startsWith(prefix+' ')||!body.endsWith(' un Adicionar ao carrinho'))return;
  const shown=body.slice(prefix.length,-' un Adicionar ao carrinho'.length).trim();
  const m=shown.match(/^(\d+),(\d{2,3}) € \/(kg|l|un|dose|dúzia|100 ml)$/);
  const displayed=m?Number(m[1]+'.'+m[2]):p.price;
  if(!m?(shown||ratio!==1):m[3]!==p.measurement_unit||
    Math.abs(displayed-p.price/ratio)>0.5*10**(-m[2].length)+1e-7)return;
  return {store:'froiz',sku,url:item.url,name,
    brand:typeof p.brand_name==='string'?tidy(p.brand_name):'',quantity:label,price:p.price,
    ...(base===1?{unit,pricePerUnit:displayed}:{}),
    category:group(p.category_slug,p.section_slug),capturedAt,validUntil:today};
}

export function parseFroizPage(html,url,capturedAt) {
  const u=new URL(url),[empty,category,section,...rest]=u.pathname.split('/');
  if(url!==origin+u.pathname+u.search||empty||rest.length||!eligible(category,section)||
    (u.search&&!/^\?page=(?:[2-9]|[1-9]\d)$/.test(u.search)))invalid();
  const number=Number(u.searchParams.get('page')||1),today=lisbonDay(capturedAt);
  const {app,obj,ref}=documentData(html,u.pathname+u.search);
  const products=obj(app.productSearch).products, stats=obj(ref(app.productSearch)?.stats);
  if(!Array.isArray(products)||stats.pageNumber!==number||products.length!==stats.productsInPage||
    !Number.isSafeInteger(stats.productsPerPage)||stats.productsPerPage<1||stats.productsPerPage>100||
    !Number.isSafeInteger(stats.productTotal)||stats.productTotal<0||
    stats.totalPages!==Math.ceil(stats.productTotal/stats.productsPerPage))invalid();
  if(stats.productTotal===0&&number===1)return {rows:[],seen:0,next:null};
  const list=json(html.match(/<script [^>]*data-hid="ld-ItemList"[^>]*>([\s\S]*?)<\/script>/)?.[1]);
  if(list?.['@type']!=='ItemList'||list.numberOfItems!==products.length||!products.length||
    !Array.isArray(list.itemListElement)||list.itemListElement.length!==products.length)invalid();
  const cards=new Map();
  for(const [card,id] of html.matchAll(/<article\b[^>]*data-product-id="(\d+)"[^>]*>[\s\S]*?<\/article>/g)){
    if(cards.has(id))invalid();
    cards.set(id,card);
  }
  if(cards.size!==products.length)invalid();
  const rows=[];
  for(const [i,index] of products.entries()){
    const p=obj(index),item=list.itemListElement[i];
    if(item?.['@type']!=='ListItem'||item.position!==(number-1)*stats.productsPerPage+i+1)invalid();
    if(p.offer)p.offer=obj(ref(index).offer);
    const offer=row(item,p,cards.get(String(p.id))||'',u.pathname,capturedAt,today);
    if(offer)rows.push(offer);
  }
  const link=u.pathname+'?page='+(number+1);
  const next=number<stats.totalPages&&number<99&&html.includes('href="'+link+'"')?origin+link:null;
  return {rows,seen:products.length,next};
}

function reason(error) {
  if(error?.name==='TimeoutError')return 'Tempo de resposta Froiz excedido.';
  return error?.stopFeed||/^HTTP \d{3}$|^Formato da página/.test(error?.message||'')?
    error.message:'Não foi possível ler uma página pública Froiz.';
}
export async function collectFroiz(signal,open=reader) {
  const result={rows:[],seen:0,pages:0,failures:[],lastRead:null};
  const started=Date.now();
  signal?.throwIfAborted();
  try{
    const get=await open(origin,signal);
    const queue=menu(await get(origin+'/'));
    let consecutive=0;
    // Uma página por secção antes de visitar as seguintes. A amostra é
    // deliberadamente limitada, nunca evidência de ausência de um produto.
    for(let i=0;i<queue.length&&i<limit-1;i++){
      signal?.throwIfAborted();
      if(Date.now()-started>=budget){
        result.failures.push('Tempo para ler as categorias Froiz atingido.');break;
      }
      try{
        const html=await get(queue[i]),capturedAt=new Date().toISOString();
        const {rows,seen,next}=parseFroizPage(html,queue[i],capturedAt);
        result.rows.push(...rows);result.seen+=seen;result.pages++;
        result.lastRead=capturedAt;consecutive=0;
        if(next)queue.push(next);
      }catch(error){
        signal?.throwIfAborted();
        result.failures.push(reason(error));
        if(error.stopFeed||++consecutive>=3)break;
      }
    }
  }catch(error){
    signal?.throwIfAborted();
    result.failures.push(reason(error));
  }
  return result;
}
