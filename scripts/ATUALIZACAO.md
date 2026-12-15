# Atualização da manhã

O comparador usa apenas os preços devolvidos pelas fontes e aceites pelo catálogo. O histórico começa no primeiro dia com dados válidos. Uma nova consulta no mesmo dia não inventa um segundo dia de histórico. Os dias sem observações ficam sem preço novo.

## Consultar e atualizar

Abre um terminal na pasta que contém o ficheiro `package.json`. É necessário o Node.js 24 ou mais recente.

- `node scripts/refresh.mjs --status`: mostra o resultado da última tentativa, sem contactar as lojas.
- `node scripts/refresh.mjs`: faz uma recolha manual, mesmo antes das 07:00.
- `node scripts/refresh.mjs --if-due`: aplica as regras da recolha automática.
- `node --test scripts/refresh.test.mjs`: executa apenas testes locais e isolados. Os exemplos nunca entram no catálogo do site.

## Agenda local no Windows

No PowerShell, na mesma pasta:

1. `.\scripts\install-schedule.ps1 -ValidateOnly` verifica a configuração **sem instalar nada**. Confirma que não faltam ficheiros e que a pasta e a ação apontam para esta cópia.
2. `.\scripts\install-schedule.ps1` regista ou atualiza **ComparadorPT-Precos-Diarios**, apenas para a sessão do utilizador atual, com permissões normais. Não guarda palavras-passe nem altera políticas ou o relógio do Windows.
3. `Get-ScheduledTaskInfo -TaskPath '\' -TaskName 'ComparadorPT-Precos-Diarios'` mostra a hora da última execução, o respetivo código e a próxima execução.
4. Para remover só a agenda: `.\scripts\remove-schedule.ps1`. Não apaga preços nem histórico. Se quiseres mudar a pasta de sítio, remove primeiro a tarefa e instala-a depois na pasta nova.

A tarefa usa o Windows PowerShell, sem abrir uma consola de trabalho, para chamar o Node.js com `--if-due`. Não precisa do navegador aberto. O Windows tem de usar o fuso de Lisboa (GMT Standard Time). A agenda usa as **07:00 locais** também no horário de verão. Se a política do PC não permitir executar os scripts de configuração, não a alteres: podes continuar a recolher manualmente com o comando acima.

O PC deve estar ligado, com a sessão iniciada e acesso à internet. A tarefa não liga nem acorda o PC. Se à hora marcada não for possível executar, o Windows pode recuperar a execução em falta e há uma verificação adicional ao iniciar sessão. Antes das 07:00 ou após uma atualização já concluída nesse dia, essa verificação não volta a contactar as lojas. O sistema não reconstrói preços de dias em que o PC esteve desligado.

## Perceber o resultado

Abre `data/refresh-status.json` ou usa `--status`. A hora das observações e as horas técnicas são guardadas em UTC. A data da verificação diária corresponde a Lisboa.

- **ok**: há observações válidas e nenhuma fonte comunicou falhas.
- **partial**: foram aceites preços, mas parte da recolha falhou ou foi rejeitada. Verifica a lista por loja.
- **error**: não foi possível concluir uma recolha válida. Consulta `lastSuccessAt` e as datas dos preços anteriores.
- **running**: recolha em curso. Duas recolhas não são executadas em simultâneo.
- **never**: ainda não houve nenhuma tentativa.

A agenda pede até três novas tentativas com intervalos de 25 minutos em caso de falha ou resultado parcial. Há um intervalo mínimo de 20 minutos entre tentativas automáticas e um limite de quatro tentativas no dia. Se só algumas lojas falharem, as repetições automáticas consultam apenas essas lojas. Um preço rejeitado pela validação não provoca nova consulta se todas as lojas entregaram dados válidos. Uma consulta manual continua disponível e inclui todas as lojas. Uma execução automática que não precise de recolher dados devolve `skipped`; não substitui o resultado anterior.

No resultado, `stores` mostra os preços aceites por loja e a hora da recolha (`capturedAt`). Numa repetição parcial, `offers` inclui também os resultados válidos das outras lojas dessa manhã. `attemptOffers` conta apenas os preços aceites na tentativa mais recente. Uma falha não avança a data dos dados anteriores.

Códigos de saída: **0** para sucesso ou verificação dispensada, **1** para erro, **2** para recolha automática parcial. A recolha manual parcial imprime o estado `partial` com código **0**. O resumo das últimas tentativas fica em `data/refresh.log`; os produtos e o histórico ficam em `data/catalog.json`. A agenda local não publica nem envia estes ficheiros a terceiros.

## Cópia pública

O catálogo público é o mesmo tipo de ficheiro, guardado no repositório. A tarefa «Preços da manhã» corre no GitHub às 07:00 de Lisboa (06:00 UTC no horário de verão e 07:05 UTC no de inverno). Se ainda não forem 07:00, ou se a manhã já estiver concluída, a tarefa termina sem contactar as lojas. Uma manhã incompleta volta a tentar, com o mesmo intervalo de 20 minutos e o mesmo limite de quatro tentativas. O resultado fica em `data/catalog.json` e `data/refresh-status.json`. O site público lê esses ficheiros no GitHub, por isso mostra a recolha nova mesmo que o serviço não seja reconstruído. O PC pode estar desligado.

`npm run morning` faz essa sequência neste computador. Não substitui a tarefa do GitHub.
