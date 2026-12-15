import {additionalCategories,moreCategories,holidayCategories} from './categories.mjs';
// Primeira página das categorias públicas, sem pesquisa, paginação ou endpoints internos.
export const sources = {
  continente: {
    origin: 'https://www.continente.pt', prefix: '/supermercado/',
    categories: {
      'Laticínios e ovos': [
        'laticinios-e-ovos/leites/meio-gordo/', 'laticinios-e-ovos/leites/magro/',
        'laticinios-e-ovos/leites/sem-lactose/', 'laticinios-e-ovos/ovos/',
        'laticinios-e-ovos/manteigas-e-cremes/manteigas/'
      ],
      'Mercearia': [
        'mercearia/azeite-oleo-e-vinagre/azeite/', 'mercearia/azeite-oleo-e-vinagre/oleo/',
        'mercearia/arroz-massa-e-farinha/arroz/', 'mercearia/arroz-massa-e-farinha/massa/',
        'mercearia/arroz-massa-e-farinha/farinhas/', 'mercearia/conservas/atum/',
        'mercearia/acucar-e-sobremesas/acucar-e-adocante/',
        'mercearia/conservas/feijao-e-grao-de-bico/', 'mercearia/molhos-temperos-e-sal/sal/',
      ],
      'Pequeno-almoço': [
        'mercearia/cafe-cha-e-soluveis/cafe-torrado/', 'mercearia/cafe-cha-e-soluveis/cafe-em-capsulas/',
        'mercearia/bolachas-e-biscoitos/maria-torrada-e-biscoitos/', 'mercearia/cereais-e-barras/cereais-infantis/',
      ],
      'Bebidas': [
        'bebidas-e-garrafeira/agua/agua-sem-gas/', 'bebidas-e-garrafeira/agua/agua-com-gas/',
        'bebidas-e-garrafeira/sumos-e-refrigerantes/refrigerantes-com-gas/',
        'bebidas-e-garrafeira/sumos-e-refrigerantes/nectares/',
        'bebidas-e-garrafeira/sumos-e-refrigerantes/refrigerantes-com-gas/coca-cola/',
      ]
    }
  },
  'pingo-doce': {
    origin: 'https://www.pingodoce.pt', prefix: '/home/produtos/',
    categories: {
      'Laticínios e ovos': [
        // Os caracteres codificados no fim fazem parte do endereço oficial.
        'leite-e-bebidas-vegetais/leite/leite-meio-gordo-e-gordo%E2%80%8B',
        'leite-e-bebidas-vegetais/leite/leite-magro%E2%80%8B',
        'leite-e-bebidas-vegetais/leite/leite-sem-lactose%E2%80%8B',
        'ovos', 'manteiga-margarina-e-natas/manteiga-e-margarina',
      ],
      'Mercearia': [
        'mercearia/azeite-oleo-e-vinagre/azeite', 'mercearia/azeite-oleo-e-vinagre/oleo',
        'mercearia/arroz-massa-e-leguminosas/arroz', 'mercearia/arroz-massa-e-leguminosas/massa',
        'mercearia/farinha-fermento-e-acucar/farinha-fermento-e-pao-ralado', 'mercearia/conservas/atum',
        'mercearia/farinha-fermento-e-acucar/acucar-e-adocante',
        'mercearia/arroz-massa-e-leguminosas/leguminosas', 'mercearia/temperos-e-molhos/sal',
      ],
      'Pequeno-almoço': [
        'cafe-cha-e-achocolatados/cafe-moido-e-grao', 'cafe-cha-e-achocolatados/capsulas-de-cafe',
        'bolachas-cereais-e-guloseimas/bolachas-e-biscoitos/maria-manteiga-e-classicas',
        'bolachas-cereais-e-guloseimas/cereais-barras-e-bolsas-de-fruta/cereais-infantis-e-juvenis',
      ],
      'Bebidas': [
        'aguas-sumos-e-refrigerantes/aguas/aguas-sem-gas', 'aguas-sumos-e-refrigerantes/aguas/aguas-com-gas',
        'aguas-sumos-e-refrigerantes/sumos-e-refrigerantes/refrigerantes-com-gas',
        'aguas-sumos-e-refrigerantes/sumos-e-refrigerantes/nectares',
      ]
    }
  },
  auchan: {
    origin: 'https://www.auchan.pt', prefix: '/pt/',
    categories: {
      'Laticínios e ovos': [
        'alimentacao/produtos-lacteos/leites/', 'alimentacao/produtos-lacteos/leites/leite-uht/',
        'alimentacao/produtos-lacteos/ovos/', 'alimentacao/produtos-lacteos/manteiga-cremes-e-margarina/manteiga/',
      ],
      'Mercearia': [
        'alimentacao/mercearia/azeite-oleo-e-vinagre/azeite/',
        'alimentacao/mercearia/azeite-oleo-e-vinagre/azeite-virgem-e-extra-virgem/',
        'alimentacao/mercearia/azeite-oleo-e-vinagre/oleo-girassol-amendoim-e-vegetal/',
        'alimentacao/mercearia/arroz-e-massa/arroz/', 'alimentacao/mercearia/arroz-e-massa/esparguete-aletria-e-meadas/',
        'alimentacao/mercearia/arroz-e-massa/cotovelos-espiral-e-massinhas/',
        'alimentacao/mercearia/farinha/farinha-trigo/', 'alimentacao/mercearia/conservas/atum/',
        'alimentacao/mercearia/acucar-e-adocante/acucar/',
        'alimentacao/mercearia/conservas/cogumelo-milho-ervilha-feijao-e-outros/',
        'alimentacao/mercearia/sal-ervas-e-temperos/sal/',
      ],
      'Pequeno-almoço': [
        'alimentacao/mercearia/cafe-cha-e-infusao/cafe-de-maquina-grao-e-pastilhas/',
        'alimentacao/mercearia/cafe-cha-e-infusao/capsula-delta-q-e-compativeis/',
        'alimentacao/mercearia/bolachas-e-bolos/bolacha-maria-manteiga-e-sortidos/',
        'alimentacao/mercearia/cereais-e-barras/cereais-crianca/',
      ],
      'Bebidas': [
        'bebidas-e-garrafeira/aguas/aguas-sem-gas/', 'bebidas-e-garrafeira/aguas/aguas-com-gas/',
        'bebidas-e-garrafeira/refrigerantes/refrigerantes-com-gas/', 'bebidas-e-garrafeira/sumos-e-nectares/nectares/',
        'bebidas-e-garrafeira/refrigerantes/refrigerantes-colas/',
      ]
    }
  },
  lidl: {
    origin: 'https://www.lidl.pt', prefix: '/p/export/PT/pt/product_sitemap.xml.gz',
    categories: {},
  }
};
for (const selection of [additionalCategories,moreCategories]) {
  for (const [store,groups] of Object.entries(selection)) {
    const {categories}=sources[store];
    for (const [category,paths] of Object.entries(groups)) {
      (categories[category]??=[]).push(...paths);
    }
  }
}
const lisbonMonth=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Lisbon',month:'numeric'});
export const listingPages = (store,at=new Date()) => {
  const {origin,prefix,categories} = sources[store];
  const pages=Object.entries(categories).flatMap(([category,paths]) => paths.map(path =>
    ({category,url:origin+(path.startsWith('/')?'':prefix)+path})));
  if(Number(lisbonMonth.format(at))>=11){
    for(const path of holidayCategories[store]??[])pages.push({category:'Mercearia',url:origin+prefix+path});
  }
  return pages;
};


// Esta lista apenas atribui prioridade e categoria aos artigos familiares.
// O plano completo (lidlPlan) inclui TODAS as fichas válidas no índice português.
const groceries = [
  /(?:^|-)(?:azeite|arroz|atum|milaneza|esparguete|espirais|massa|oleo-alimentar|farinha|acucar|feijao|grao-de-bico|sal-marinho)(?:-|$)/,
  /(?:^|-)(?:leite|manteiga|ovos|mimosa|gresso|vigor|nova-acores|nata|creme-vegetal|iogurte|queijo)(?:-|$)/,
  /(?:^|-)(?:delta-q|capsulas-de-cafe|bolacha|bolachas|cafe-moido|aveia|corn-flakes|cereais|muesli|nestle|granola)(?:-|$)/,
  /(?:^|-)(?:agua|refrigerante|compal|nectar|sumol|guarana|coca-cola|pepsi|ice-tea|sumo)(?:-|$)/,
  /^(?:cogumelo|cenoura|tomate-|abacaxi|uvas?-|alface|cebola|alho-|meloa|melao|banana|couve|batata|framboesa|morango)/,
  /(?:^|-)(?:salmao|bacalhau|frango|peru|camarao|novilho|pescada|porco|almondegas|atum-congelado|borrego|gambao|lagosta|sapateira|santola|polvo|cabrito|pato|escamudo|perca)(?:-|$)/,
  /(?:^|-)(?:bolo|pao|broa|croissants?|panettone|caracol-de-canela|bola-de-mistura|sonhos)(?:-|$)/,
  /(?:^|-)(?:fiambre|bacon|presunto|chourico|enchidos|pates?|salame|paleta-reserva)(?:-|$)/,
  /(?:^|-)(?:detergente|lava-tudo|lixivia|guardanapos|rolo-cozinha|fairy|ajax|cif)(?:-|$)/,
  /(?:^|-)(?:amido-de-milho|chocolate|tablete-de-culinaria|miolo-de-noz|miolo-de-pinhao|creme-de-barrar|mel|bombons|gomas|caramelos|ferrero-rocher|pipocas|mousse)(?:-|$)/,
  /(?:^|-)(?:fraldas|toalhitas-de-bebe|papas-infantis)(?:-|$)/,
  /(?:^|-)(?:desodorizante|gel-de-banho|champo|sabonete|pasta-de-dentes)(?:-|$)/,
  /(?:^|-)(?:bebida-de-avela|bebida-de-aveia|bebida-de-soja|bebida-de-amendoa)(?:-|$)/,
];
const labels = ['Mercearia','Laticínios e ovos','Pequeno-almoço','Bebidas','Fruta e legumes','Carne e peixe','Padaria e pastelaria','Charcutaria','Limpeza','Mercearia','Bebé','Higiene pessoal','Bebidas'];
export function lidlPages(xml) {
  const links=new Map();
  for (const [,url,slug] of xml.matchAll(/<loc>\s*(https:\/\/www\.lidl\.pt\/p\/([a-z0-9-]+)\/p\d{6,14})\s*<\/loc>/g)) {
    if (/(?:livarno|tronic-|esmara-|crelando-|air-w5-|vinho|cerveja|aparelho|silvercrest|ambientador|fervedor|brinquedo|higiene)/.test(slug)) continue;
    // O nome de um sabor (p.ex. «frango») não transforma ração em carne.
    if (/(?:^|-)(?:gatos?|cao|caes|animais|mila-s-world|friskies|purina)(?:-|$)/.test(slug)) {
      if (/(?:^|-)(?:alimento|racao|comida|areia|mousse|pate|leite|filetes|biscoitos|croquetes|saquetas|snacks|sopa|guisado|sticks|pasta-de-malte)(?:-|$)/.test(slug))
        links.set(url,{url,category:'Animais',priority:4});
      continue;
    }
    const type=groceries.findIndex(r=>r.test(slug));
    const meat=/^(?:deluxe-)?(?:rolo-de-carne|hamburguer-de-frango|maminha-de-bovino)/.test(slug);
    if (type>=0) links.set(url,{url,category:labels[meat?5:type],priority:/^(?:ferrero-rocher|lindt|milka|kinder|milaneza|gallo|gresso|delta-q|bicafe|mimosa|matinal|nova-acores|nacional|pedras-salgadas|serra-da-estrela|compal|coca-cola|pepsi|sumol|fula|branca-de-neve|oliveira-da-serra|esporao|guarana|vigor)-/.test(slug)?0:type<4?1:type===4?2:3});
  }
  return [...links.values()].sort((a,b)=>a.priority-b.priority);
}
