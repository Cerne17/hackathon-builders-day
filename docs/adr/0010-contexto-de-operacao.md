# 0010. Contexto de operação: fonte e instante resolvidos juntos

**Status:** aceita · 28/11/2026 · estende a [0007](0007-relogio-compartilhado.md)

## Contexto
A integração com os feeds GTFS-Realtime da SMTR (#127) traz uma segunda fonte
de dados: a frota de agora. Até aqui, toda requisição resolvia só o instante
(`instanteDaConsulta`), sempre preso à janela de janeiro do replay. Trocar a
URL do GPS misturaria datas e fontes: um aviso aprovado na demonstração
apareceria para passageiros reais, e a falha do feed ao vivo cairia no replay
sem ninguém perceber.

## Decisão
- **Contrato.** `ContextoOperacao` em `@repo/shared`: `fonte`
  (`demonstracao` | `ao_vivo`), `instante` (epoch ms) e `gtfsVersao` (hash do
  GTFS usado; `null` até a coleta registrá-lo, #130).
- **Resolução única.** A fronteira de cada requisição chama
  `contextoDaConsulta` em `apps/web/lib/relogio.ts` e passa o contexto, ou
  partes dele, ao domínio. Operador, passageiro, assistente, ETA e avisos leem
  a mesma linha do banco, então veem a mesma fonte e o mesmo instante. Nenhum
  `Date.now` escondido no domínio, e o tempo é injetável nos testes.
- **Demonstração.** Mantém o relógio compartilhado da 0007, limitado à janela
  do replay. `t` explícito continua valendo para consultas históricas e testes.
- **Ao vivo.** Usa o UTC corrente, sem a janela de janeiro. `t` pode olhar para
  trás, nunca para frente. O relógio não aceita comandos (409). O modo ao vivo
  nem lê a janela do replay.
- **Sem fallback.** Se a fonte ao vivo falhar ou estiver vazia, o modo continua
  ao vivo e mostra a ausência. Ele nunca passa a ler o replay sozinho.
- **Isolamento persistente.** Enum `fonte_dados` (migração 0010) nas tabelas
  `eventos`, `incidentes` e `relatos`, com padrão `demonstracao` para as linhas
  existentes. Triagens, decisões e avisos herdam a fonte do evento. Toda leitura e
  escrita dessas tabelas no app e nos agentes filtra pela fonte do contexto,
  inclusive a decisão do operador: um incidente da demonstração não pode ser
  aprovado no modo ao vivo. A exportação das entregas só lê a demonstração.
- **Troca de modo.** Só o operador troca, com `POST /api/replay/relogio
  { acao: "fonte", fonte }`. A troca fica numa única linha (`relogio_simulado.fonte`),
  e cada requisição a lê uma vez: uma requisição concorrente à troca usa a fonte
  inteira de antes ou a de depois, nunca uma mistura. Ao sair da demonstração, o
  relógio dela pausa onde estava. Ao voltar, retoma do mesmo ponto. Trocar de
  modo não apaga dados de nenhuma fonte, e reiniciar a demonstração não toca no ao vivo.

## Consequências
Hoje o modo ao vivo resolve contexto e isolamento, mas ainda não tem posições:
as consultas de posição leem `posicoes_replay` no instante atual e voltam vazias,
como manda a regra de não cair no replay. Os contratos de leitura de posições e
trilhas com implementação ao vivo chegam com a coleta (#130). As telas mostrando
a fonte e limpando o estado ao trocar de modo chegam em #131. Até lá, o
operador só deve ativar o modo ao vivo para testes.

Para uma tabela nova que guarde fatos de uma fonte, use a coluna `fonte()` do
schema e filtre por ela. Se a tabela só existir em função de outra, herde a fonte por FK.
