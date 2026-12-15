// Só endereços de categorias públicas confirmados na navegação ou nos
// índices oficiais. Não construir consultas a partir do texto do utilizador.
function branches(prefix,names,tail='/'){
  return names.split(' ').map(leaf=>prefix+'/'+leaf+tail);
}
// Vários segmentos do Pingo Doce terminam em U+200B no índice.
const pd=(prefix,names)=>branches(prefix,names,'');
const pdZ=(prefix,names)=>branches(prefix,names,'%E2%80%8B');

export const additionalCategories={
  continente:{
    'Fruta e legumes':[
      ...branches('frutas-e-legumes/frutas','banana maca pera laranja-e-clementina frutas-tropicais morango-e-frutos-vermelhos'),
      ...branches('frutas-e-legumes/legumes','batata cebola-e-alho cenoura-e-abobora tomate-e-alface couve-e-brocolo cogumelos saladas-e-salteados'),
      'frutas-e-legumes/frutos-secos/',
    ],
    'Laticínios e ovos':[
      ...branches('laticinios-e-ovos/iogurtes-e-outros-lacteos','aromas-e-naturais gregos liquidos magros bifidus proteina infantis'),
      ...branches('laticinios-e-ovos/leites','inteiro achocolatado-e-aromatizado'),
      ...branches('laticinios-e-ovos/natas-e-bechamel','natas-culinarias natas-e-chantilly'),
      ...branches('charcutaria-e-queijos','queijo-flamengo queijo-ralado queijo-para-barrar queijos-frescos'),
    ],
    'Bebidas':[
      ...branches('laticinios-e-ovos/bebidas-vegetais-e-vegegurtes','bebida-aveia bebida-soja bebida-amendoa'),
      ...branches('bebidas-e-garrafeira/sumos-e-refrigerantes','ice-tea-tisanas-e-kombuchas refrigerantes-sem-gas sumos-de-fruta'),
      'bebidas-e-garrafeira/energeticas-e-isotonicas/',
    ],
    'Congelados':[
      ...branches('congelados','pizzas batata-frita-e-pure douradinhos-e-filetes nuggets-e-crocantes'),
      ...branches('congelados/frutas-e-legumes','legumes frutas misturas-de-legumes'),
      'congelados/gelados-e-sobremesas/gelados/',
      ...branches('peixaria','peixe-congelado/pescada marisco-congelado/camarao-e-gambao bacalhau-congelado/lombos-postas-e-caldeirada'),
    ],
    'Padaria e pastelaria':[
      ...branches('padaria-e-pastelaria','pao-de-forma-e-embalado pao-do-dia-e-broa pao-de-hamburguer-e-cachorro croissants-e-paes-de-leite'),
    ],
    'Carne e peixe':[
      ...branches('talho','frango peru porco novilho-vitela-e-vitelao'),
      'peixaria/peixe-fresco/',
    ],
    'Charcutaria':[
      ...branches('charcutaria-e-queijos','fiambre-e-mortadela/fiambre-de-peru fiambre-e-mortadela/fiambre-de-porco presunto enchidos/chourico'),
    ],
    'Limpeza':[
      ...branches('limpeza','cozinha/detergente-manual-loica cozinha/detergente-maquina-loica roupa/detergente-maquina roupa/amaciador-e-intensificador-perfume chao-e-superficies/lava-tudo papel-higienico guardanapos-e-rolos/rolos-de-cozinha'),
    ],
    'Higiene pessoal':[
      ...branches('higiene-e-cuidado-pessoal','corpo/gel-de-banho cabelo/champos higiene-oral/pastas-de-dentes corpo/desodorizantes'),
    ],
    'Mercearia':[
      ...branches('mercearia','conservas/tomate-polpa-pelado-e-seco conservas/cogumelos-milho-ervilhas conservas/salsichas molhos-temperos-e-sal/maionese-ketchup-e-mostarda batatas-fritas-e-aperitivos/batatas-fritas chocolate-gomas-e-rebucados/snacks-de-chocolate chocolate-gomas-e-rebucados/bombons acucar-e-sobremesas/leite-condensado-e-leite-de-coco'),
    ],
    'Pequeno-almoço':[
      ...branches('mercearia','compotas-cremes-e-mel/nutella-e-cremes-de-barrar compotas-cremes-e-mel/mel cereais-e-barras/flocos-e-papas-de-aveia cereais-e-barras/muesli-e-granola bolachas-e-biscoitos/bolachas-com-cobertura-e-recheio cafe-cha-e-soluveis/chocolate-soluvel cafe-cha-e-soluveis/cafe-soluvel'),
    ],
  },
  'pingo-doce':{
    'Fruta e legumes':[
      ...pd('frutas-e-vegetais/frutas','bananas-peras-e-macas laranjas-tangerinas-e-limoes morangos-e-frutos-vermelhos uvas-kiwi-e-frutos-tropicais'),
      ...pd('frutas-e-vegetais/vegetais','batatas-cebolas-e-alhos cenouras-couves-e-brocolos tomates-pepinos-e-pimentos cogumelos alfaces saladas-e-legumes-preparados outros-vegetais'),
      'frutas-e-vegetais/biologicos','mercearia/batatas-fritas-snacks-e-frutos-secos/frutos-secos-e-desidratados',
    ],
    'Laticínios e ovos':[
      ...pdZ('iogurtes-e-sobremesas/iogurtes','iogurtes-naturais iogurtes-de-aromas iogurtes-gregos iogurtes-liquidos iogurtes-magros iogurtes-bifidus-e-funcionais iogurtes-infantis'),
      ...pd('iogurtes-e-sobremesas/iogurtes','iogurtes-proteicos'),
      ...pdZ('leite-e-bebidas-vegetais/leite','leite-achocolatado-e-aromatizado'),
      'manteiga-margarina-e-natas/natas-bechamel-e-chantilly',
      ...pdZ('charcutaria-e-queijos/queijos','queijo-fatiado-e-bola queijo-fresco-e-requeijao queijo-para-barrar queijo-ralado'),
    ],
    'Bebidas':[
      ...pdZ('leite-e-bebidas-vegetais/bebidas-vegetais','bebida-de-aveia bebida-de-soja bebida-de-amendoa'),
      ...pd('aguas-sumos-e-refrigerantes/sumos-e-refrigerantes','iced-tea-tisanas-e-kombuchas refrigerantes-sem-gas smoothies-e-sumos-refrigerados energeticas-e-isotonicas'),
    ],
    'Congelados':[
      ...pd('congelados/refeicoes-e-salgados','pizzas-congeladas batatas-e-pure douradinhos-e-panados-de-peixe nuggets-e-panados-de-carne salgados-e-aperitivos-congelados'),
      ...pd('congelados/frutas-e-vegetais','vegetais-congelados frutas-congeladas'),
      ...pd('congelados/gelados-e-sobremesas','gelados-familiares gelados-estilo-americano gelados-de-pauzinho'),
      ...pd('congelados/peixe-marisco-e-carne','peixe-congelado marisco-congelado bacalhau-congelado'),
    ],
    'Padaria e pastelaria':[
      ...pd('padaria-e-pastelaria','pao-embalado/pao-de-forma-e-embalado pao-da-nossa-padaria/pao-familiar pao-da-nossa-padaria/pao-pequeno pao-embalado/pao-de-hamburguer-hot-dog-e-wraps'),
      'mercearia/pao-e-bolos-embalados/bolos-e-tortas',
    ],
    'Carne e peixe':[
      ...pd('talho','aves/frango aves/peru porco vitela-vitelao-e-bovino/novilho-e-bovino especialidades-picados-e-salsichas'),
      'peixaria/peixe',
    ],
    'Charcutaria':[
      ...pdZ('charcutaria-e-queijos/charcutaria','fiambre-mortadela-e-chouricao chourico-alheira-e-farinheira presunto-e-bacon'),
    ],
    'Limpeza':[
      ...pd('limpeza','loica/detergentes-manuais loica/detergentes-maquina roupa/detergentes roupa/amaciadores-e-perfumadores casa/lava-tudo wc/papel-higienico'),
    ],
    'Higiene pessoal':[
      ...pd('higiene-pessoal-e-beleza','corpo/gel-de-banho cabelo/champo higiene-oral/pastas-de-dentes corpo/desodorizantes'),
    ],
    'Mercearia':[
      ...pd('mercearia','temperos-e-molhos/polpas-e-concentrados conservas/cogumelos-e-outros-vegetais conservas/feijao-grao-e-outros conservas/salsichas temperos-e-molhos/maionese-mostarda-e-ketchup batatas-fritas-snacks-e-frutos-secos/batatas-fritas sobremesas/leite-condensado-e-de-coco'),
      ...pd('bolachas-cereais-e-guloseimas/chocolates-e-guloseimas','tabletes-de-chocolate snacks-de-chocolate bombons'),
    ],
    'Pequeno-almoço':[
      ...pd('mercearia/compotas-mel-e-cremes-de-barrar','cremes-de-barrar mel'),
      ...pd('bolachas-cereais-e-guloseimas','cereais-barras-e-bolsas-de-fruta/muesli-e-granola bolachas-e-biscoitos/pepitas-recheadas-e-cobertas'),
      ...pd('cafe-cha-e-achocolatados','achocolatados cafe-soluvel-e-descafeinado'),
    ],
  },
  auchan:{
    'Fruta e legumes':[
      ...branches('produtos-frescos/fruta','banana-e-frutos-tropicais macas-peras-e-uvas laranjas-clementinas-e-limoes morangos-e-frutos-silvestres frutos-secos-e-sementes'),
      ...branches('produtos-frescos/legumes','batatas-alho-e-cebola abobora-cenoura-e-alho-frances tomate-pepino-e-pimentos couves-brocolos-e-espinafres cogumelos alface-e-agriao saladas-embaladas-e-preparados-para-sopas'),
    ],
    'Laticínios e ovos':[
      ...branches('alimentacao/produtos-lacteos/iogurtes','magros-e-naturais aroma-e-pedacos cremosos-gregos liquidos bifidus infantis-e-crianca'),
      ...branches('alimentacao/produtos-lacteos','proteina/iogurtes-proteicos natas-bechamel-e-chantilly/natas sem-lactose/leite-sem-lactose'),
      ...branches('produtos-frescos/queijaria','queijo-fatiado-e-barra queijo-fresco-requeijao-e-mozzarella queijo-para-barrar queijo-ralado-e-para-culinaria'),
    ],
    'Bebidas':[
      ...branches('alimentacao/produtos-lacteos/bebidas-vegetais','aveia soja amendoa'),
      ...branches('bebidas-e-garrafeira','refrigerantes/ice-tea-e-tisanas refrigerantes/refrigerantes-sem-gas sumos-e-nectares/100-fruta'),
    ],
    'Congelados':[
      ...branches('congelados','refeicoes-rapidas/pizzas legumes-e-fruta/batatas carne/frango-e-aves refeicoes-rapidas/salgados-e-petiscos legumes-e-fruta/legumes legumes-e-fruta/fruta legumes-e-fruta/misturas-de-legumes gelados/gelados-familiares gelados/gelados-individuais'),
      ...branches('congelados','peixe/filetes-de-peixe peixe/lombos-de-peixe peixe/bacalhau-e-paloco marisco-e-moluscos/camarao-e-miolo-de-camarao'),
      'produtos-frescos/peixaria/peixe-e-mariscos-congelados/barritas-e-panados/',
    ],
    'Padaria e pastelaria':[
      ...branches('produtos-frescos','padaria/pao-de-forma-e-embalados padaria/pao-fresco-e-broa pastelaria/bolos-embalados'),
      'alimentacao/mercearia/bolachas-e-bolos/croissants-e-paes-de-leite/',
    ],
    'Carne e peixe':[
      ...branches('produtos-frescos/talho','frango-e-galinha peru porco vitela-e-novilho hamburgueres-e-carne-picada'),
      'produtos-frescos/peixaria/peixe-fresco/',
    ],
    'Charcutaria':[
      ...branches('produtos-frescos/charcutaria','fiambre-de-peru-e-frango fiambre-de-porco chourico-bacon-e-outros presunto'),
    ],
    'Limpeza':[
      ...branches('limpeza-e-cuidados-do-lar','limpeza-cozinha/detergente-manual-loica limpeza-cozinha/detergente-maquina-loica limpeza-e-tratamento-de-roupa/detergente-maquina-roupa/detergente-liquido limpeza-e-tratamento-de-roupa/amaciadores-e-intensificadores-perfume/amaciador-concentrado-roupa limpeza-casa/multisuperficies limpeza-cozinha/rolos-de-cozinha-e-guardanapos'),
      'beleza-e-higiene/papel-higienico-e-lencos-papel/papel-higienico/',
    ],
    'Higiene pessoal':[
      ...branches('beleza-e-higiene','gel-de-banho-e-sabonete/gel-formato-grande champo-e-coloracao/cabelos-normais higiene-oral/pastas-dentifricas desodorizantes/roll-on-stick-e-creme'),
    ],
    'Mercearia':[
      ...branches('alimentacao/mercearia','polpas-caldos-e-temperos/polpa-tomate conservas/salsichas-porco maionese-ketchup-mostarda-e-especialidades/maionese-ketchup-e-mostarda batatas-fritas-e-aperitivos-snacks/batatas-lisas-light-e-onduladas chocolates-e-achocolatados/tablete-de-chocolate chocolates-e-achocolatados/bombons-e-snacks leite-condensado-e-preparado-para-bolos/leite-condensado-e-evaporado'),
    ],
    'Pequeno-almoço':[
      ...branches('alimentacao/mercearia','cremes-compotas-e-mel/cremes-de-barrar cremes-compotas-e-mel/mel-marmelada-e-goiabada cereais-e-barras/flocos-cereais cereais-e-barras/granolas-e-papas bolachas-e-bolos/bolachas-recheadas-e-waffers chocolates-e-achocolatados/achocolatados-instantaneos cafe-cha-e-infusao/cafe-saco-soluvel-e-cevadas'),
    ],
  },
};

// Outros departamentos e folhas do menu que a primeira página de
// «Mercearia» nunca mostra. Um caminho iniciado por / parte da origem,
// necessário no Continente para os departamentos Bebé e Animais.
export const moreCategories={
  continente:{
    'Mercearia':[
      ...branches('mercearia/chocolate-gomas-e-rebucados/bombons','ferrero-rocher lindt-2 nestle-3'),
      ...branches('mercearia/chocolate-gomas-e-rebucados/snacks-de-chocolate','kinder snacks-chocolate-negro'),
      '/mercearia/chocolate-gomas-e-rebucados/chocolates/',
      ...branches('/mercearia/chocolate-gomas-e-rebucados/chocolates','chocolate-branco chocolate-negro milka-2 lindt-2 nestle-3 continente-2'),
      ...branches('mercearia/chocolate-gomas-e-rebucados','gomas-e-rebucados pastilhas-elasticas'),
      ...branches('mercearia/batatas-fritas-e-aperitivos','snacks-salgados pipocas'),
      ...branches('mercearia/acucar-e-sobremesas','gelatinas-e-pudins preparados-para-mousses-e-bolos fermento'),
      ...branches('mercearia/arroz-massa-e-farinha','pure noodles couscous-quinoa-bulgur-e-outros leguminosas'),
      ...branches('mercearia/conservas','sardinha-cavala-lulas pates azeitonas-e-tremocos refeicoes'),
      ...branches('mercearia/molhos-temperos-e-sal','molhos especiarias-e-ervas-aromaticas preparados-de-sopas caldos'),
      'mercearia/azeite-oleo-e-vinagre/vinagre/',
    ],
    'Bebé':[
      ...branches('/bebe/fraldas-e-toalhitas','fraldas-t0-t1-e-t2 fraldas-t3-e-t4 fraldas-t5-e-t6 fraldas-t7-e-superior fraldas-cueca toalhitas'),
      ...branches('mercearia/alimentacao-infantil','boioes-e-saquetas papas-infantis snacks-e-bolachinhas alimentos-lacteos refeicoes'),
      ...branches('/bebe/banho-e-higiene','gel-de-banho protecao-e-hidratacao'),
    ],
    'Animais':[
      ...branches('/animais/gato','racao-seca comida-humida snacks-leites-e-biscoitos areias-e-absorventes'),
      ...branches('/animais/cao','racao-seca comida-humida snacks-e-biscoitos'),
    ],
    'Pequeno-almoço':[
      ...branches('mercearia/cafe-cha-e-soluveis','chas-e-infusoes bebidas-de-cereais'),
      ...branches('mercearia/cereais-e-barras','cereais-linha-e-fibra corn-flakes barras-de-cereais'),
      ...branches('mercearia/bolachas-e-biscoitos','bolachas-de-chocolate bolachas-infantis bolachas-de-manteiga bolachas-fibra-e-sem-acucar bolachas-e-biscoitos-salgados tortitas-de-arroz-e-milho tostas-gressinos-e-croutons-2'),
      'mercearia/compotas-cremes-e-mel/doces-e-compotas/',
    ],
    'Laticínios e ovos':[
      ...branches('laticinios-e-ovos/iogurtes-e-outros-lacteos','pedacos kefir sem-lactose vegegurtes'),
      ...branches('laticinios-e-ovos/gelatina-mousse-e-pudins','gelatina mousse-e-pudins'),
    ],
    'Bebidas':[
      ...branches('bebidas-e-garrafeira/agua','agua-tonica-e-ginger-ale agua-com-sabor'),
    ],
    'Refeições prontas':[
      ...branches('refeicoes-praticas','sopas massas pizzas carne peixe'),
    ],
    'Limpeza':[
      ...branches('limpeza','chao-e-superficies/lixivias chao-e-superficies/limpa-vidros chao-e-superficies/desinfetantes casa-de-banho/blocos-sanitarios cozinha/multisuperficies cozinha/aditivos-maquina-loica guardanapos-e-rolos/guardanapos sacos-e-baldes-do-lixo/sacos-do-lixo'),
    ],
    'Higiene pessoal':[
      ...branches('higiene-e-cuidado-pessoal','higiene-oral/escovas-manuais higiene-oral/elixires-bucais higiene-oral/fio-dentario corpo/sabonetes cabelo/condicionadores higiene-intima/pensos-menstruais higiene-intima/tampoes papel-higienico-e-lencos/lencos-de-papel homem/desodorizantes'),
    ],
  },
  'pingo-doce':{
    'Mercearia':[
      ...pd('bolachas-cereais-e-guloseimas/chocolates-e-guloseimas','gomas rebucados-pastilhas-e-chupas'),
      'bolachas-cereais-e-guloseimas/chocolates-e-guloseimas',
      ...pd('mercearia/batatas-fritas-snacks-e-frutos-secos','snacks-salgados pipocas'),
      ...pd('mercearia/sobremesas','fruta-em-calda cacau-e-chocolate-de-culinaria gelatina preparados-para-bolos-e-sobremesas aromas-e-toppings'),
      ...pd('mercearia/conservas','pates-e-pastas refeicoes-enlatadas sardinhas-e-outros-peixes azeitonas-pickles-e-tremocos'),
      ...pd('mercearia/sopas-e-refeicoes-pre-preparadas','noodles pure sopas-instantaneas'),
      ...pd('mercearia/temperos-e-molhos','especiarias-e-ervas-aromaticas caldos-e-preparados outros-molhos-e-temperos'),
      ...pd('mercearia','azeite-oleo-e-vinagre/vinagre arroz-massa-e-leguminosas/alternativas'),
      ...pd('alternativas-alimentares','sem-gluten vegetariano-e-vegan produtos-biologicos'),
    ],
    'Bebé':[
      ...pd('bebe-e-crianca/fraldas-e-toalhitas','fraldas-t0-t2 fraldas-t3-t4 fraldas-t5-t7 fraldas-cueca toalhitas-e-resguardos'),
      ...pd('bebe-e-crianca/banho-e-higiene','champo-e-gel-banho-infantil protecao-e-hidratacao-infantil higiene-oral-infantil'),
      ...pd('bebe-e-crianca/alimentacao','snacks-e-bolachas-infantis iogurtes-infantis pures-de-fruta-e-sobremesas papas-e-refeicoes'),
    ],
    'Animais':[
      ...pd('animais/gato','comida-seca-gato comida-humida-gato snacks-gato areias-e-absorventes'),
      ...pd('animais/cao','comida-seca-cao comida-humida-cao snacks-cao'),
      'animais/outros-animais',
    ],
    'Pequeno-almoço':[
      ...pd('cafe-cha-e-achocolatados','cha-e-infusoes bebidas-de-cereais'),
      ...pd('bolachas-cereais-e-guloseimas/cereais-barras-e-bolsas-de-fruta','barras-de-cereais cereais-linha-e-fibra bolsas-de-fruta'),
      ...pd('bolachas-cereais-e-guloseimas/bolachas-e-biscoitos','fibra-tortitas-e-marinheiras bolachas-agua-e-sal-e-salgadas bolachas-infantis bolachas-wafers biscoitos-e-sortidos tostas-gressinos-e-croutons'),
      'mercearia/compotas-mel-e-cremes-de-barrar/compotas-e-doces',
    ],
    'Laticínios e ovos':[
      ...pdZ('iogurtes-e-sobremesas/iogurtes','iogurtes-de-base-vegetal iogurtes-sem-lactose iogurtes-com-pedacos'),
      'iogurtes-e-sobremesas/iogurtes/kefir',
      ...pdZ('iogurtes-e-sobremesas/sobremesas','mousses-e-pudins gelatinas'),
      'iogurtes-e-sobremesas/sobremesas/sobremesas-proteicas',
    ],
    'Bebidas':['aguas-sumos-e-refrigerantes/sumos-e-refrigerantes/aguas-tonicas'],
    'Refeições prontas':[
      ...pd('take-away','massas-lasanhas-e-outros-pratos frango-assado-e-churrasco sobremesas-take-away saladas-sandes-e-wraps prato-principal-e-acompanhamento pizzas sopas'),
    ],
    'Limpeza':[
      ...pd('limpeza','casa/limpa-vidros-e-madeiras casa/multisuperficies-e-desengordurantes casa/lixivias casa/abrasivos-casa sacos-do-lixo wc/blocos-sanitarios wc/multisuperficies roupa/aditivos-e--acessorios-para-roupa loica/esfregoes loica/aditivos-sal-e-abrilhantadores'),
    ],
    'Higiene pessoal':[
      ...pd('higiene-pessoal-e-beleza','higiene-oral/escovas-de-dentes higiene-oral/elixir higiene-oral/fio-dentario corpo/sabonetes cabelo/condicionador higiene-intima/pensos-higienicos higiene-intima/tampoes papel-higienico-lencos-e-toalhitas/lencos-de-papel homem/desodorizantes-para-homem homem/gel-de-banho-para-homem corpo/cremes-de-corpo rosto/limpeza-da-pele'),
    ],
  },
  auchan:{
    'Mercearia':[
      'alimentacao/mercearia/chocolates-e-achocolatados/chocolate-culinaria/',
      ...branches('alimentacao/mercearia/pastilhas-rebucados-e-chupas','gomas-algodao-doce-e-especialidades rebucados-caramelos-e-chupa-chupas pastilhas'),
      ...branches('alimentacao/mercearia/batatas-fritas-e-aperitivos-snacks','aperitivos-snacks-e-pipocas batatas-com-sabores batatas-palha-e-caseiras'),
      ...branches('alimentacao/mercearia/leite-condensado-e-preparado-para-bolos','aromas-fermento-e-corantes doces-pre-preparados-e-especialidades gelatina-pudim-e-mousse'),
      ...branches('alimentacao/mercearia/conservas','salsichas-aves sardinha azeitona-pickles-e-tremoco pates-e-pastas vegetais-secos'),
      ...branches('alimentacao/mercearia/refeicoes-sopas-e-pure','pure-e-fecula refeicoes-pre-preparadas sopas-em-po-e-pre-preparadas'),
      ...branches('alimentacao/mercearia','azeite-oleo-e-vinagre/vinagre arroz-e-massa/lasanha-e-canelones arroz-e-massa/tagliatelli-e-macarrao polpas-caldos-e-temperos/caldo-carne-peixe-e-legumes sal-ervas-e-temperos/ervas-e-misturas maionese-ketchup-mostarda-e-especialidades/molhos-para-salada-e-massa'),
      ...branches('biologicos-e-alternativas','vegan/alimentacao-vegan/bombons-e-chocolates sem-gluten/mercearia-sem-gluten/bombons-e-chocolates-sem-gluten biologicos/biologicos-mercearia/chocolate-bombons-e-gomas'),
    ],
    'Bebé':[
      ...branches('o-mundo-do-bebe/fraldas-e-toalhitas-de-bebe','fraldas-t0-t2 fraldas-t3-t4 fraldas-t5-t7-ou-t7 fraldas-cueca toalhitas-bebe-e-compressas fraldas-ecologicas'),
      ...branches('o-mundo-do-bebe/preparacao-e-alimentacao-infantil','pacotinhos-fruta-bebe papas-e-farinhas boioes-refeicao-bebe iogurtes-sobremesas-bebe-e-crianca bolacha-e-snacks-bebe-e-crianca'),
    ],
    'Animais':[
      ...branches('animais/gatos/comida-para-gatos','racao-seca comida-humida snacks-e-leite'),
      ...branches('animais/caes/comida-para-caes','racao-seca comida-humida snacks-e-ossos'),
      'animais/gatos/saude-e-higiene/areias-para-gatos/',
      ...branches('animais/marcas-mais-procuradas','friskies felix whiskas purina-gourmet purina-one pedigree'),
    ],
    'Pequeno-almoço':[
      ...branches('alimentacao/mercearia/cafe-cha-e-infusao','infusoes capsula-dolce-gusto-e-compativeis capsulas-compativeis-nespresso cha-ervas-e-frutos descafeinado-cappuccino-e-especialidades'),
      ...branches('alimentacao/mercearia/cereais-e-barras','barras-cereais corn-flakes-e-muesli linha-e-fibra'),
      ...branches('alimentacao/mercearia/bolachas-e-bolos','tortitas bolachas-integrais-e-digestivas bolachas-agua-sal-e-cream-crackers bolachas-cobertas-e-cookies bolachas-crianca bolos-tortas-madalenas-e-queques'),
      'alimentacao/mercearia/cremes-compotas-e-mel/compotas/',
    ],
    'Bebidas':[
      ...branches('bebidas-e-garrafeira','energeticas aguas/aguas-com-gas-com-sabores aguas/aguas-sem-gas-com-sabores aguas-tonicas-e-ginger-ale/aguas-tonicas refrigerantes/refrigerantes-lima-limao sumos-e-nectares/refrigerados'),
    ],
    'Refeições prontas':[
      ...branches('produtos-frescos/gastronomia','sopas-e-preparados-para-sopa massas-frescas pizzas-refrigeradas refeicoes-prontas sobremesas-prontas'),
    ],
    'Limpeza':[
      ...branches('limpeza-e-cuidados-do-lar','limpeza-casa/lixivia limpeza-casa/limpa-vidros limpeza-casa-de-banho/blocos-sanitarios limpeza-cozinha/multisuperficies-e-desengordurante limpeza-cozinha/aditivos-maquina-loica sacos-e-baldes-de-lixo/sacos-do-lixo limpeza-e-tratamento-de-roupa/detergente-maquina-roupa/detergente-capsulas limpeza-e-tratamento-de-roupa/detergente-maquina-roupa/detergente-po'),
    ],
    'Higiene pessoal':[
      ...branches('beleza-e-higiene','higiene-oral/escovas higiene-oral/elixir-e-fio-dentario gel-de-banho-e-sabonete/sabonetes gel-de-banho-e-sabonete/gel-formato-medio higiene-feminina/pensos-higienicos higiene-feminina/tampoes desodorizantes/aerossol-e-vaporizadores'),
    ],
  },
};

// Índices sazonais: não insistir nestes endereços durante o resto do ano.
export const holidayCategories={
  continente:branches('mercearia/chocolates-de-natal','figuras-de-natal calendarios-do-advento'),
  'pingo-doce':['natal-e-ano-novo/chocolates'],
  auchan:branches('natal/chocolates-e-doces','bombons-trufas-e-torroes fantasias-e-figuras-de-chocolate panettones-e-bolachas-tematicas ofertas-especiais'),
};
