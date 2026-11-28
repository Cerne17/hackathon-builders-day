# 0008. Qualquer dia da semana e qualquer horário

**Status:** aceita · 28/11/2026

## Contexto
A POC nasceu com o caso principal do evento, um sábado das 10h às 11h10. Esse
recorte ficou fixo no código: a janela do relógio (`JANELA_SABADO_A`), os
rótulos da tela ("sábado, 10h–11h10"), os serviços do GTFS que o detector usa
(só os de sábado), a carga dos intervalos planejados (cada serviço classificado
num único tipo de dia, com prioridade para sábado) e os textos da recorrência.
Carregar o GPS de uma terça à noite exigiria mudar código.

## Decisão
- A janela do replay vem dos dados carregados: do primeiro ao último minuto de
  `posicoes_replay` (`janelaDoReplay` em `apps/web/lib/relogio.ts`, com cache de
  1 minuto). As funções do relógio em `@repo/gps` recebem a janela como
  parâmetro. A janela do evento (`JANELA_PADRAO`) só vale com a tabela vazia.
- `replay:carregar` aceita qualquer arquivo de GPS (argumento ou `GPS_ARQUIVO`)
  e coloca o relógio compartilhado, pausado, 30 minutos depois do início dos dados.
- O detector usa os serviços do GTFS do dia da semana do arquivo (`servicosDoDia`)
  e compara com o histórico do mesmo dia da semana quando houver
  (`arquivosDoMesmoDia`).
- A carga do GTFS grava intervalos planejados para cada tipo de dia em que o
  serviço roda (dia útil, sábado, domingo).
- As telas descrevem o dia e o horário a partir da janela, e a recorrência fala
  de "dias". Ela diz "aos sábados" ou "às terças" só quando todos os dias
  comparados são do mesmo dia da semana.

## Consequências
Trocar de dia é trocar o arquivo: `pnpm replay:carregar <caminho absoluto do arquivo>` e, para
eventos, `pnpm eventos:detectar --gps <arquivo>`. Depois de mudar a carga do
GTFS, rode `pnpm gtfs:load` uma vez para gravar os intervalos de todos os tipos de dia.

A ordem dos pontos e os tempos planejados entre eles continuam vindo de uma
viagem representativa por traçado, com preferência pela de sábado, para manter
as previsões validadas do evento. Tempos planejados por tipo de dia ficam para depois.
Os tempos típicos por trecho (`trechos:build`) vêm do histórico que existir;
para outro dia da semana, carregue o histórico desse dia.
