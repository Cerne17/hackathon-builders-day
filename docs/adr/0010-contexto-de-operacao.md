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
As leituras de frota e trilhas passam pelo contrato `LeituraPosicoes`, com
implementações de replay e persistência SMTR, selecionadas pelo contexto.
A versão do catálogo é capturada na fronteira e limita posições ao vivo.
Telas seguem a fonte e reiniciam a jornada/seleção ao mudar seu identificador.

A revisão persistida em `relogio_simulado` muda a cada troca de fonte. O cabeçalho
`x-contexto-operacao` vincula mutações à revisão da tela; comandos concorrentes
usam compare-and-swap no banco. Uma tela antiga recebe 409, inclusive após voltar
à mesma fonte. Isso não apaga decisões, relatos ou posições.

O cron da Vercel Pro coleta a cada minuto; o leitor não dispara coleta.
Previsões ao vivo exigem liberação por linha (`SMTR_ETA_LINHAS`), vazia por padrão,
até a validação da #132. Camadas de falta de serviço/lentidão não são calculadas
ao vivo antes da validação de cobertura. O replay mantém a janela dos dados carregados.
