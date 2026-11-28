# ADR 0009 — Telegram como canal da demo de trajetos

## Contexto

O passageiro pode pedir um trajeto por mensagem. A demo usa o Telegram. Para
uma fase posterior, queremos oferecer o WhatsApp, incluído em alguns planos
móveis, e avaliar os custos de mensagens comerciais da API oficial.

## Decisão

- Receber as mensagens privadas no webhook `/api/telegram` do app web.
- Validar o segredo enviado pelo Telegram antes de consultar o agente.
- Compartilhar o planejador, o relógio e o rastro de execução com o site do
  passageiro. Formatar as instruções e os alertas a partir dos dados do trajeto.
- Responder à mensagem na própria requisição do webhook. Usar o token do
  BotFather no registro do webhook.

## Consequências

- O bot funciona com o mesmo conjunto de dados da demo. Quando a mensagem
  omite a origem, a resposta identifica a Central do Brasil como partida.
- O canal opera sem guardar o ID do chat. Pedidos de trajeto seguem o rastro
  do agente existente. A escolha de um destino ambíguo leva a origem no comando.
- O bot precisa de uma URL HTTPS pública e dos mesmos serviços que o agente
  do app. A integração com WhatsApp fica para uma etapa posterior.
