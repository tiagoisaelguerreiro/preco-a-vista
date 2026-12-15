// Só as primeiras grelhas públicas de alimentação ligadas a partir de
// https://www.celeiro.pt/. Não seguir pesquisa, filtros ou paginação (?).
// O reader aplica Crawl-delay: 5. Preços sem portes ou condições de entrega:
// https://www.celeiro.pt/sobre-o-celeiro/encomendas/custos-de-envio
import {parsePack} from '../lib/catalog.mjs';
import {extraRetailers} from '../lib/retailers-extra.mjs';

const {origin,sourceUrl,productPath}=extraRetailers.celeiro;
const groups={
  'Mercearia':[
    'arroz','azeite','chocolates','massas','acucar-mel-e-adocantes','cereais-de-cozinha',
    'legumes-e-leguminosas','farinhas-e-fermentos','especiarias-e-ervas-aromaticas',
    'molhos-e-temperos','sementes-e-rebentos','alternativa-a-carne','oleos',
    'cremes-de-cozinha','sobremesas','sopas','oriental','macrobiotica',
  ],
  'Pequeno-almoço':[
    'cafe','cereais-de-pequeno-almoco','biscoitos-bolos-e-bolachas','chas-e-infusoes',
    'crackers-galetes-e-tostas','cremes-para-barrar','doces-compotas-e-pures',
    'alternativas-ao-cafe','barras-e-snacks',
  ],
  'Laticínios e ovos':['leite','margarinas-e-manteigas'],
  'Bebidas':['agua','bebidas-alternativas-ao-leite','sumos','refrigerantes'],
  'Padaria e pastelaria':['pao'],
  'Fruta e legumes':['frutos-secos-desidratados-e-liofilizados'],
  'Bebé':['alimentacao-infantil'],
};
const pages=new Map(Object.entries(groups).flatMap(([category,slugs])=>
  slugs.map(slug=>[sourceUrl+'/'+slug,category])));
export function celeiroPages() {
  return Array.from(pages,([url,category])=>({url,category}));
}

const labels={Gramas:'g',Kgs:'kg',ML:'ml',Litros:'L',Unidades:'un',Capsulas:'cápsulas'};
const measures={Kg:'kg','Ltr.':'L','Unid.':'un','Cps.':'un'};
const clean=s=>String(s??'').replace(/&(?:nbsp|#160);/gi,' ').replace(/&amp;/g,'&')
  .replace(/&#(?:39|x27);/gi,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
const first=(s,re)=>clean(s.match(re)?.[1]);
function unique(s,re) {
  const values=[...s.matchAll(re)];
  return values.length===1?clean(values[0][1]):'';
}
function parseLabel(s,price,name) {
  const m=s.match(/^(\d{1,5}(?:[.,]\d{1,3})?) (Gramas|Kgs|ML|Litros|Unidades|Capsulas) • (\d{1,5}\.\d{2})€ por (Kg|Ltr\.|Unid\.|Cps\.)$/);
  if(!m)return;
  const quantity=m[1].replace('.',',')+' '+labels[m[2]];
  const pack=parsePack(quantity),unit=measures[m[4]],pricePerUnit=Number(m[3]);
  if(!pack||pack.unit!==unit||!pricePerUnit||Math.abs(price/pack.total-pricePerUnit)>.005001)return;
  // Não transformar total da embalagem em várias unidades (ou vice-versa).
  if(/\d\s*[x×]\s*\d|\d\s*(?:g|gr|kg|ml|cl|l)\s*[x×]\s*\d/i.test(name))return;
  for(const [label] of name.matchAll(/\b\d+(?:[,.]\d+)?\s*(?:kg|g|gr|ml|cl|l|litros?|unidades?|un)\b/gi)){
    if(parsePack(label)?.key!==pack.key)return;
  }
  return {quantity,unit,pricePerUnit};
}

function photo(card,sku) {
  const prefix=origin+'/media/catalog/product/';
  for(const image of [
    first(card,/<span itemprop="image" content="([^"]+)"/),
    first(card,/<img class="product-image-photo"\s+src="([^"]+)"/),
  ]){
    if(!image.startsWith(prefix))continue;
    const match=image.slice(prefix.length).match(/^(?:cache\/[a-f0-9]{32}\/)?(?:\d\/\d\/)?(\d+)-[a-z0-9_-]+\.(?:jpe?g|png|webp)$/i);
    if(match?.[1]===sku)return image;
  }
  return null;
}

const required=['data-container="product-grid"','itemprop="offers" itemscope itemtype="http://schema.org/Offer"',
  'itemprop="sku"','itemprop="price"','itemprop="priceCurrency"','itemprop="availability"',
  'class="apresentacao"','class="product-item-link"','data-price-type="finalPrice"'];
function parseCard(card) {
  if(!/<form\b[^>]*data-role="tocart-form"[^>]*data-product-fresco="0"/.test(card)||
    !/<input\b[^>]*name="qty"[^>]*min="1"[^>]*step="1"[^>]*value="1"/.test(card))return;
  const sku=unique(card,/<span itemprop="sku" content="([^"]*)"/g);
  const url=unique(card,/<span itemprop="url" content="([^"]*)"/g);
  if(!/^\d{4,9}$/.test(sku)||unique(card,/<span itemprop="mpn" content="([^"]*)"/g)!==sku||
    !url.startsWith(origin+'/')||productPath.exec(url.slice(origin.length))?.[1]!==sku||
    first(card,/<a href="([^"]+)" class="product-item-photo"/)!==url)return;
  const link=card.match(/<strong itemprop="name" class="product-item-name">\s*<a title="([^"]+)" href="([^"]+)" class="product-item-link">\s*([^<>]+?)\s*<\/a>/);
  if(!link||link[2]!==url||clean(link[1])!==clean(link[3]))return;
  const name=clean(link[3]),brand=first(card,/class="brand">\s*<div>\s*<a [^>]+>([^<>]+)<\/a>/);
  if(!name||!brand||/&(?:#\w+|\w+);/.test(name+' '+brand))return;

  // O estado do catálogo provém de schema.org, não do botão de carrinho
  // que o Magento inicia desativado mesmo nos artigos disponíveis.
  if(unique(card,/<link itemprop="availability" href="([^"]*)"/g)!=='https://schema.org/InStock'||
    unique(card,/<meta itemprop="priceCurrency" content="([^"]*)"/g)!=='EUR')return;
  if(/special-price|old-price|oldPrice|discount|not-available|suplementos? alimentar(?:es)?/i.test(card))return;
  const visible=clean(card.replace(/<[^>]*>/g,' '));
  // Só dois montantes visíveis: embalagem e unidade de comparação.
  if((visible.match(/€/g)||[]).length!==2||/&(?:#\w+|\w+);/.test(visible))return;
  if(/packs? de \d|clube?|cart[aã]o|cup[aã]o|cashback|acumul|promo[cç]|desconto|pontos|condi[cç]|a partir de|apenas|exclusiv|esgotad|indispon[ií]vel|dep[oó]sito|\b(?:sdr|compre|leve|pague|oferta)\b|peso vari[aá]vel|aprox/i.test(visible))return;
  const schema=unique(card,/<meta itemprop="price" content="([^"]*)"/g);
  const boxAmount=unique(card,/data-price-amount="([^"]*)"\s+data-price-type="finalPrice"/g);
  const shown=unique(card,/<span class="price">([^<>]+)<\/span>/g);
  if(!/^\d{1,5}(?:\.\d{1,2})?$/.test(schema)||!/^\d{1,5}(?:\.\d{1,2})?$/.test(boxAmount)||
    !/^\d{1,5},\d{2} *€$/.test(shown))return;
  const price=Number(schema);
  if(price<=0||price!==Number(boxAmount)||price!==Number(shown.slice(0,-1).replace(',','.')))return;
  const pack=parseLabel(unique(card,/class="apresentacao">([^<>]+)<\/div>/g),price,name);
  if(!pack)return;
  return {store:'celeiro',sku,name,brand,price,...pack,url,image:photo(card,sku)};
}

export function parseCeleiro({url,capturedAt},html) {
  const category=pages.get(url),offers=[];
  if(!category||typeof capturedAt!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/i.test(capturedAt)||
    !Number.isFinite(Date.parse(capturedAt)))return {offers,total:0,invalid:0};
  // Isolar antes de procurar campos: um cartão truncado nunca pode herdar
  // preço, URL ou informação de stock do produto seguinte.
  const cards=html.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
    .split('<li class="item product product-item col-md-4">').slice(1);
  let invalid=0;
  for(const content of cards) {
    const end=content.indexOf('</li>');
    if(end<0){invalid++;continue;}
    const card=content.slice(0,end);
    if(!required.every(field=>card.includes(field))){invalid++;continue;}
    const offer=parseCard(card);
    if(offer)offers.push({...offer,sourceUrl:url,category,capturedAt});
  }
  return {offers,total:cards.length,invalid};
}
