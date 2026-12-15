# Preço à Vista

Comparador local de preços publicados por supermercados em Portugal.

## Abrir

No Windows, abre **ABRIR SITE.cmd**, ou corre `npm start` e abre
<http://127.0.0.1:3217/>. Requer Node.js 24 ou posterior.

A cópia pública não depende deste computador. Os preços e o histórico estão
em `data/catalog.json`, que é a base de dados. Às 07:00 de Lisboa o GitHub
recolhe os preços e grava esse ficheiro, mesmo com o PC desligado. O site
público lê essa cópia. O endereço fica no serviço da Render.

Pesquisa pelo nome, marca ou código de barras (quando a fonte o publica).
Usa os filtros de loja e categoria, ou abre um produto para consultar a
embalagem, os preços, a fonte e o histórico de cada loja.

## Cabaz e ficha de produto

Clica no produto para abrir uma fotografia maior, os preços por loja e o
histórico. O mínimo histórico é o menor preço já observado para este produto,
não uma estimativa de preços de dias anteriores à primeira recolha.

Usa **Adicionar ao cabaz** e escolhe a quantidade. O cabaz fica guardado neste
navegador e pode ser alterado ou apagado. Compara o total numa só loja e mostra
os artigos em falta nas lojas incompletas. Se houver todos os artigos no
conjunto das lojas, mostra também o plano mais barato repartido, sem estimar
transporte ou entrega. Não faz compras nem reservas. Os depósitos
reembolsáveis são separados e identificados quando a fonte os publica.

## Como ler os dados

- A recolha aceita apenas páginas oficiais identificadas, com referência, embalagem quantificada,
  preço publicado e hora de observação. Não usa valores de cupões ou ofertas inválidas.
- O catálogo é uma seleção das fontes públicas, não o inventário inteiro
  de cada cadeia. Os preços e o stock podem variar de loja para loja.
- O Auchan Online apresenta, sem código postal indicado, a referência de
  Amadora (2650-435), segundo os seus termos. Para o Lidl, a recolha cobre
  uma seleção de ofertas em loja dentro da validade.
- A comparação de preço é entre referências correspondentes. Embalagens
  diferentes ficam separadas. O preço por kg ou litro complementa a
  comparação quando a embalagem é conhecida.
- O histórico começa no primeiro dia de recolha. O preço anterior é uma
  observação datada, não o preço riscado de uma campanha.
- Se uma fonte deixar de responder, os valores anteriores não desaparecem.
  O site indica a data da observação e evita usá-la como preço atual quando
  caduca ou perde frescura.

## Atualizar

**ATUALIZAR AGORA.cmd** (ou `npm run refresh`) faz uma recolha real nesta cópia.
`node scripts/refresh.mjs --status` mostra o resultado da última tentativa.
O site pode estar fechado durante a atualização local. A agenda do Windows
só corre com o PC ligado, a sessão iniciada e Internet; se a hora for
perdida, o Agendador pode recuperar quando o computador voltar. Essa agenda
não atualiza a cópia pública.

A cópia pública é atualizada pela tarefa «Preços da manhã» no GitHub, às
07:00 de Lisboa, no horário de inverno e no de verão. Se a recolha ficar
incompleta, há novas tentativas no próprio serviço. Um dia em que a recolha
não chega a correr fica sem preço novo; o histórico anterior mantém-se.

O catálogo e o histórico ficam em `data/catalog.json`. Mantém esse ficheiro
ao mover ou fazer uma cópia do projeto. Vê a documentação em `scripts/` para
consultar ou desativar a tarefa do Windows. Os testes usam dados separados.

`npm test` corre os testes de lógica; a pasta `qa/` é para validação no
navegador e não é necessária para usar o site.







## Sugestões de produtos

O botão **Sugerir produto** fica sempre no cabeçalho, mesmo quando há resultados parecidos ou nenhum resultado. O nome pesquisado e, quando escolhida, a loja podem ficar pré-preenchidos. A sugestão não altera o catálogo e não é enviada por email. Neste computador fica em `data/suggestions/` e lê-se com `VER SUGESTOES.cmd`. Na cópia pública o formulário só aceita um pedido feito no próprio site; nesse alojamento o disco não é permanente, por isso uma sugestão pode desaparecer quando o site adormece. Confirma a referência, a embalagem e o preço na fonte oficial antes de acrescentar uma oferta.

## Apoiar o projeto

O botão **Apoiar o projeto** abre uma página própria. Sem um link de pagamento validado pelo dono, a página não aceita dinheiro. Os donativos, quando ativados, são tratados pelo prestador do link, nunca por este site.


Para ativar ou desativar a ligação, usa `CONFIGURAR DONATIVOS.cmd` e consulta [DONATIVOS.md](DONATIVOS.md).
