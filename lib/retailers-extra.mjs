// Lojas adicionais com preço público, verificadas uma a uma.
export const extraRetailers=Object.freeze({
  'el-corte-ingles':{name:'El Corte Inglés',origin:'https://www.elcorteingles.pt',sourceUrl:'https://www.elcorteingles.pt/supermercado/',scope:'Preços online de Lisboa. Entrega depende do código postal.',regionalOnly:true,productPath:/^\/supermercado\/(B\d{15})-[a-z0-9-]+\/$/},
  froiz:{name:'Froiz',origin:'https://loja.froiz.com',sourceUrl:'https://loja.froiz.com/',scope:'Preços online de referência do dia. Cobertura regional; confirma a disponibilidade por morada.',regionalOnly:true,productPath:/^\/product\/([1-9]\d*)-[a-z0-9-]+$/},
  celeiro:{name:'Celeiro',origin:'https://www.celeiro.pt',sourceUrl:'https://www.celeiro.pt/produtos/alimentacao',scope:'Seleção de alimentação online, sem portes. Os preços podem diferir dos das lojas físicas.',regionalOnly:false,productPath:/^\/(\d{4,9})-[a-z0-9-]+$/},
  aldi:{name:'ALDI',origin:'https://www.aldi.pt',sourceUrl:'https://www.aldi.pt/oportunidades-da-semana.html',scope:'Campanhas em loja. A disponibilidade varia por loja e stock.',regionalOnly:false,productPath:/^\/produto-detalhe\/[a-z0-9-]+-(\d+)\.html$/},
});
