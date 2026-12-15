# Verificar o Preço à Vista

Os testes são opcionais. O site não usa dependências da pasta `qa`.

## No PowerShell, na raiz do projeto

É necessário o Node.js 24 ou superior. Para os testes no navegador, usar o Chrome ou o Edge instalado no computador. Não são precisas extensões nem é utilizado o perfil pessoal do navegador.

```powershell
# Sem navegador nem pacotes adicionais
node qa/verify.cjs semantics endpoints exact basket rehearsal

# Se as dependências de teste ainda não estiverem instaladas
npm.cmd ci --prefix qa --ignore-scripts --no-audit --no-fund

# Doze grupos com dados artificiais isolados; não precisa do site aberto
node qa/verify.cjs

# Com o servidor real em funcionamento, apenas leitura
node qa/verify.cjs coverage live liveMobile

# Testes adicionais ao catálogo local e às caixas clássicas Ferrero Rocher
node qa/verify.cjs audit rocher liveRocher

# Repetir no Edge
$env:QA_BROWSER = 'msedge'
node qa/verify.cjs
node qa/verify.cjs live liveMobile
Remove-Item Env:QA_BROWSER
```

Por omissão, os testes reais usam http://127.0.0.1:3217. Para outra porta local, definir `$env:QA_ORIGIN` nessa sessão. As verificações reais esperam dois produtos na primeira página de comparáveis, com depósitos conhecidos e pelo menos uma loja em comum, que a recolha já tenha terminado e que não haja outra recolha em simultâneo. Podem ser pedidas imagens aos supermercados; os testes não compram nada nem iniciam a atualização.

## O que se verifica

- **semantics**: tamanhos diferentes, preço por kg/L, correção no mesmo dia, exclusão de ofertas antigas, histórico e reabertura do catálogo.
- **endpoints**: leitura das páginas de dados, pesquisa por marca, acentos e EAN, filtros, ordenação, paginação, invalidação da cache e próxima manhã de Lisboa.
- **exact**: 18 pesquisas com resultados esperados por código de barras. Distingue packs de unidades, com/sem sal e gás, acentos e palavras semelhantes, abreviaturas, dúzias, filtro pelo nome da loja e uma gralha.
- **basket**: comparação independente em cêntimos de todas as 63 combinações não vazias de uma lista de seis artigos fictícios, mais os casos de empate, depósito reembolsável conhecido ou por confirmar, preço antigo, artigo desaparecido, ausência de uma loja com tudo, limites de quantidades e alteração do vencedor após uma atualização. Não faz encomendas.
- **rehearsal**: recolhas simuladas com a verdadeira camada de armazenamento, mudanças de hora de verão, bloqueio de tarefas simultâneas, repetição seletiva e conservação do catálogo em caso de falha. Não altera o Agendador de Tarefas nem escreve em `data`.
- **desktop, mobile, stale, empty, outage**: provas em navegador sem janela, larguras de 320 a 1440 px, toque emulado, teclado, mínimo global e por loja, navegação no gráfico, posição dos pontos e intervalos em falta, 30/90/101 registos e comparação em barras no primeiro dia, tabela por data, guardados após recarregar, navegação e respostas fora de ordem, ausência de preços, e recuperação de erros HTTP 503 simulados na pesquisa e no carrinho.
- **cart, cartMobile**: zoom na imagem, quantidade na ficha, adicionar pelos resultados, mudar quantidades e loja mais barata, ver quanto se poupa dividindo por lojas, depósitos, artigos em falta, persistência, remoção, empate, preço de referência ao peso, navegação de teclado, resposta atrasada e confirmação de esvaziar. A foto QA é servida pelo próprio teste, sem pedidos reais às lojas.
- **coverage**: em modo de leitura percorre todas as páginas do catálogo com preços atuais e verifica, contra a base de dados já recolhida, que cada artigo chega à pesquisa uma única vez — e com as lojas e extremos de preço corretos. Não representa a cobertura integral das lojas.
- **audit**: lê o ficheiro local (por omissão, `data/catalog.json`; pode indicar outro com `PRICE_CATALOG_FILE`). Valida lojas, referências únicas por SKU, datas e última observação. Avança a hora apenas em memória para verificar que após 36 horas não há ofertas atuais nem vencedor no carrinho. Opcionalmente, `QA_PREVIOUS` aponta para o catálogo anterior para verificar a conservação dos identificadores e do histórico; `QA_RECEIPTS` contém os lotes de observações a conferir (caminhos separados por ponto e vírgula no Windows); `QA_SPOT` indica um lote de controlo independente das fichas. Não faz pedidos às lojas, não inicia a recolha nem altera dados.
- **rocher, liveRocher**: teste de aceitação da recolha em que as lojas publicam as referências verificadas em dezembro de 2026. Não há preços fixos. Exige caixas de 200 g agrupadas, separação das referências de 300 e 375 g com códigos de barras diferentes, pesquisa por EAN e por «ferrero roches», carrinho sem substituições e uma pesquisa de controlo «914g» sem inventar uma oferta. O segundo grupo repete a prova no navegador, incluindo foto, origem, hora de cada preço, mínimo histórico, carrinho após recarregar e atalhos para as quatro lojas quando falta uma embalagem. Se as lojas retirarem ou alterarem estas referências, voltar a confirmar a recolha antes de interpretar uma falha como erro do site.
- **live, liveMobile**: comparação do catálogo local com os cartões, ligações, mínimo histórico e preços recolhidos; seis pesquisas, duas larguras e um carrinho de produtos reais escolhidos na primeira página de comparáveis. Não substitui verificar periodicamente as páginas das lojas quando estas mudam de formato.

As verificações automáticas de acessibilidade usam axe-core e não equivalem a uma auditoria manual completa. O modo móvel é uma emulação do Chromium e não um teste em equipamento físico.

Os relatórios JSON, capturas e catálogos de ensaio ficam em `qa/output`, fora de `public` e do histórico real. Cada grupo apresenta PASS ou FAIL; uma falha devolve um código de saída não nulo. Não se devem distribuir a pasta `qa/output` nem `qa/node_modules` no pacote do site.
