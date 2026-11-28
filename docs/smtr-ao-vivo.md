# Operação ao vivo: ativação e verificação

Evolução das issues #128, #130 e #131 sobre os PRs #137 e #146. A demonstração permanece o padrão.
O deploy web aplica a migração em produção conforme o fluxo existente; previews
compartilham o banco e **não** aplicam migrações. Não ativar uma preview contra um
banco sem a migração correspondente.

## Preparação

1. Aplicar as migrações com o pipeline do projeto (`pnpm db:migrate` em ambiente
   de teste isolado). A migration 0010 adiciona tabelas SMTR, fonte dos registros,
   revisão compartilhada e vigência dos avisos; não apaga o replay.
2. Obter administrativamente o ZIP de `https://dados.mobilidade.rio/gtfs/schedule`.
   Verificar SHA-256 e revisar a versão antes de usá-la. Não versionar o ZIP.
3. Com o GTFS correspondente já carregado pelo fluxo do projeto:
   `pnpm --filter web smtr:catalogar /caminho/gtfs.zip`.
   O comando compara as formas do ZIP com o banco e aborta se divergirem. Não
   atualiza o GTFS existente. O JSON final informa o hash para configuração.
4. Definir `SMTR_GTFS_VERSION=<sha256>` no worker e no web. Definir
   `SMTR_AO_VIVO=1` no web. Manter `SMTR_ETA_LINHAS` vazio até concluir #132.
   Usar o mesmo banco e a mesma versão nos dois processos.

## Coleta

Executar `pnpm --filter web smtr:coletar` em processo supervisionado com reinício
automático e logs. `--uma-vez` executa uma rodada limitada, útil no smoke test.
O mapa público `/ao-vivo` preserva o cache em memória do PR #146 enquanto
`SMTR_GTFS_VERSION` não estiver configurado. Com a versão configurada, sua API
lê exclusivamente a persistência, inclusive em falha: não reativa o coletor
por requisição. O coletor legado e o persistente não ficam ativos na mesma
configuração do web.

O processo consulta ônibus e BRT sequencialmente e usa a lease compartilhada;
subir uma segunda instância não duplica coletas. Não iniciar esse loop dentro de
uma função Vercel nem num carregamento de tela.

Alternativa: scheduler externo chama `POST /api/smtr/coletar` com
`Authorization: Bearer <SMTR_COLLECTOR_SECRET>`. Configurar intervalo de 30 s,
timeout menor que 60 s e monitoramento de execução. A route não configura nem
contrata scheduler. Sem segredo configurado, retorna 401. Não expor o segredo
no navegador ou no repositório. A lease e o backoff valem para ambos os modos.

Logs mostram resultado por modal, publicação, falhas, próxima tentativa e novas
posições. `GET /api/smtr/status` lê somente o banco e informa qualidade e horário
de publicação, sem disparar aquisição. Monitorar também a execução do worker:
com coleta parada, a idade aumenta mesmo sem novos registros de erro.

## Smoke test no ambiente de implantação

- Deixar a coleta rodar 30 min, registrando falhas e idade de publicação por modal.
- Conferir que posições velhas são removidas após a janela de retenção e que o
  volume se estabiliza. Reiniciar o worker e iniciar dois workers simultâneos;
  conferir ausência de duplicatas e checkpoint único por modal.
- No operador, escolher **Ao vivo**; abrir passageiro em outra janela. Ambas
  exibem horário atual e estado dos feeds, sem `t` na navegação normal.
- Abrir uma linha: mapa recebe somente posições com vínculo validado. Mapa geral
  do operador também permite posições sem traçado. GPS antigo permanece marcado;
  a remoção após 30 min não é apresentada como cancelamento.
- Interromper o worker: estado muda para antigo e depois indisponível. A interface
  não volta silenciosamente ao replay. Retomar e verificar recuperação.
- Voltar à demonstração: fila, relatos, alertas e posições históricos reaparecem.
  Uma ação enviada de uma tela anterior à troca deve retornar 409.
- Avaliar qualidade de ETA com passagens reais antes de preencher a lista de
  linhas liberadas. O histórico de janeiro não prova precisão em novembro.

Testes automatizados: `pnpm test`, `pnpm lint`, `pnpm build`. O teste
`apps/web/lib/smtr-banco.test.ts` usa PostgreSQL embarcado (PGlite), aplica todas
as migrations e verifica SQL de lease, retenção, fonte, tempo e avisos.
O teste não conecta ao banco de produção. As fixtures de feed são sintéticas.

## Reversão

No painel do operador, selecionar **Demonstração**. Em seguida, desabilitar
`SMTR_AO_VIVO` e parar o scheduler/worker. A flag impede novas ativações; a troca
da fonte persistida é feita pelo operador. Não reverter a migração nem apagar
histórico para voltar ao replay.

## Evidência pública de disponibilidade — 28/11/2026

Amostragem somente de leitura, entre 16h02 e 16h32 (Brasília), aproximadamente
uma consulta por feed a cada 30 s. Cada modal teve 61 consultas. O horário de
publicação ficou no máximo 35,9 s atrás da consulta em ônibus e 52,2 s em BRT.

| Feed | HTTP 200 | Veículos por snapshot | Latência mediana | Corpos transferidos |
| --- | --- | --- | --- | --- |
| onibus | 61/61 | 1463–1630 | 1.206 s | 12.09 MB |
| brt | 61/61 | 148–165 | 0.722 s | 1.22 MB |

Os snapshots continham 105,576 posições somadas, antes de qualquer
deduplicação. Esse número não é contagem de veículos únicos nem de inserts.
A coleta não escreveu no Neon: custo de escrita, armazenamento, limpeza e
comportamento com duas instâncias no ambiente implantado ainda precisam da
medição operacional da issue #130. A amostra verifica disponibilidade naquele
período; não mede cobertura da frota nem precisão de ETA.
