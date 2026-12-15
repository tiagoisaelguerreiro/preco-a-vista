import {parsePingoDetail} from './parsers.mjs';

// Fichas públicas listadas no sitemap oficial do Pingo Doce de 15/12/2026.
// As assinaturas servem apenas para rejeitar desvios. Preço, peso, nome,
// imagem e promoção de cada observação vêm exclusivamente da ficha do dia.
const directory='https://www.pingodoce.pt/home/produtos/bolachas-cereais-e-guloseimas/chocolates-e-guloseimas/bombons/';
const rocher='Bombons de Chocolate Ferrero Rocher';
const refs=[
  ['32350','bombons-de-chocolate-ferrero-rocher-ferrero-rocher-32350.html',rocher,'300 g'],
  ['41469','bombons-de-chocolate-ferrero-rocher-ferrero-rocher-41469.html',rocher,'200 g'],
  ['41472','bombons-de-chocolate-ferrero-rocher-ferrero-rocher-41472.html',rocher,'375 g'],
  ['263114','bombons-de-chocolate-ferrero-rocher-ferrero-rocher-263114.html',rocher,'37 g'],
  ['761500','bombons-de-chocolate-com-recheio-de-creme-e-avela-ferrero-rocher-761500.html',
   'Bombons de Chocolate com Recheio de Creme e Avelã','100 g'],
];
export function verifiedProductPages(store) {
  return store==='pingo-doce'?refs.map(([sku,path])=>({category:'Mercearia',sku,url:directory+path})):[];
}
export function parseVerifiedProduct(store,page,html) {
  const ref=store==='pingo-doce'&&refs.find(([sku,path])=>page?.sku===sku&&page?.url===directory+path);
  const rejected={offers:[],total:1,invalid:1};
  if(!ref||typeof html!=='string')return rejected;
  const row=parsePingoDetail(page,html);
  if(!row||row.brand!=='Ferrero Rocher'||row.name!==ref[2]||row.quantity!==ref[3])return rejected;
  return {offers:[row],total:1,invalid:0};
}
