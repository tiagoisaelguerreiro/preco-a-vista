# Apoiar o projeto

O botão **Apoiar o projeto** abre `/support.html`. Sem um destino confirmado, a página informa que não aceita donativos e permite sugerir produtos. Não há checkout simulado.

## Ativar ou alterar a ligação

1. Confirma na tua conta que o link público pertence ao projeto, está ativo e permite um apoio pontual. Verifica o beneficiário, os dados públicos, o montante, a moeda e quaisquer comissões antes de o divulgar.
2. Na pasta do site, abre **CONFIGURAR DONATIVOS.cmd**. Cola apenas a ligação pública, sem parâmetros de seguimento. Não uses senhas, chaves API, credenciais, endereços de gestão nem dados bancários.
3. Confere o endereço apresentado. Escreve **SIM** para confirmar ou carrega em Enter para cancelar.
4. Recarrega **Apoiar o projeto** e verifica o destino do botão. Não é preciso reiniciar o servidor. Para retirar o botão, volta a abrir o mesmo ficheiro, escreve **DESLIGAR** e confirma. Desativa também o link no fornecedor se quiseres que deixe de poder ser usado fora do site.

O configurador valida apenas o formato e o domínio. Não verifica o beneficiário, o estado da conta nem os termos da página de pagamento. Aceita HTTPS num domínio previsto, com o caminho exato de perfil ou pagamento: PayPal.Me, `paypal.com/paypalme/`, PayPal Donate com o único parâmetro `hosted_button_id`, `buy.stripe.com` (link de produção), `ko-fi.com` ou `buymeacoffee.com`. Não aceita links encurtados, redirecionamentos configuráveis, parâmetros adicionais nem fragmentos.

A configuração é local e pública em `public/support-config.json` e só contém `{"url":""}` quando desligada. Conserva este ficheiro nas atualizações. O site não se liga aos serviços externos ao abrir a página. Só o clique no botão abre o fornecedor, num novo separador, sem enviar o endereço da página de origem. O comparador não recolhe dados de pagamento, não verifica transações e não altera as classificações nem os preços. Configurar o botão não publica o site na Internet.

Verificação local: `node --test test/support.test.mjs` e, com as dependências de teste de `qa/README.md`, `node qa/support.cjs`. Os cenários de ativação são isolados, sem mexer na configuração real e sem abrir qualquer processador.
