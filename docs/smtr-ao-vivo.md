# Coletor persistente da SMTR — ativação e verificação

Evolução da issue #130 sobre o adaptador #137/#147, mapa #146 e contexto #150.
A migração adiciona tabelas próprias para catálogo, observações e checkpoints;
não modifica a carga de replay nem os registros de eventos/decisões existentes.

## Preparação

1. Aplicar migrations pelo pipeline do projeto. Previews não migram o banco
   compartilhado; validar primeiro num banco isolado com a migration desta branch.
2. Obter administrativamente `https://dados.mobilidade.rio/gtfs/schedule`, conferir
   SHA-256 e revisar a versão. Não versionar o ZIP.
3. Com o GTFS correspondente carregado pelo fluxo existente, executar
   `pnpm --filter web smtr:catalogar /caminho/gtfs.zip`.
   O comando confere as formas, linhas e sentidos no banco e aborta em divergência.
   Não substitui o GTFS existente; seu JSON final informa o hash para configuração.
4. Iniciar o worker com `DATABASE_URL` e `SMTR_GTFS_VERSION=<sha256>`.
5. Após conferir a coleta, definir a mesma `SMTR_GTFS_VERSION` no web para que
   `/api/ao-vivo/veiculos` leia o cache persistente.

## Execução na Vercel Pro

O projeto usa `vercel.json` para chamar `GET /api/smtr/coletar` a cada minuto.
O cabeçalho Bearer é preenchido pela Vercel a partir de `CRON_SECRET`.
O plano Pro foi confirmado pela CLI; Hobby não suporta esse cron. As variáveis
`CRON_SECRET` e `SMTR_GTFS_VERSION` foram configuradas em Production; o catálogo
aprovado foi importado e uma rodada real gravou 1.590 ônibus e 182 BRTs em
28/11/2026, 17h10 (Brasília). O cron começa com o deploy do PR correspondente.

A medição de 30 minutos com escrita/custo/retensão permanece pendente, por limite
de tempo da entrega. A amostragem HTTP abaixo não substitui essa medição.

## Execução alternativa

`pnpm --filter web smtr:coletar` precisa de processo supervisionado com reinício
automático e logs. `--uma-vez` faz uma rodada limitada para smoke test.
Não iniciar esse loop numa função Vercel nem no carregamento das telas.

Alternativa: scheduler externo chama `POST /api/smtr/coletar` com
`Authorization: Bearer <SMTR_COLLECTOR_SECRET>`, a cada 30 s. A route não
provisiona scheduler nem pressupõe que esse intervalo exista no plano atual.
Sem segredo configurado, retorna 401. Não expor o segredo no navegador.

A lease de 25 s, o intervalo mínimo de 30 s e o backoff valem para os dois modos.
Coletas de ônibus/BRT são sequenciais com espaçamento. HTTP tem timeout de 10 s,
limite de 4 MB, ETag/Last-Modified e Retry-After. Retenção: 30 min, no mesmo
commit protegido por token das observações e checkpoint. Uma instância que
perdeu a lease não consegue gravar nem limpar dados.

Sem `SMTR_GTFS_VERSION` no web, o mapa público preserva o cache em memória do
PR #146. Configurada a versão, sua API lê somente o banco, inclusive durante
falha, sem reativar coleta por requisição. Não há fallback para replay.

Logs e `GET /api/smtr/status` expõem horários de tentativa/sucesso/publicação,
latência, falhas, descartes e vínculo ao GTFS. O status não coleta dados.
Idade da observação nunca é renovada por HTTP 304 ou publicação repetida.
Publicação até 90 s é atual; depois é antiga, e após 5 min, indisponível.
O mapa mantém os limiares de GPS do PR #146: atual até 120 s, retirada após 600 s.

## Verificação no ambiente implantado

- Rodar 30 min e medir rows, armazenamento, tráfego e custo de escrita; conferir
  estabilização após retenção. A amostragem abaixo mede HTTP, não escrita no Neon.
- Iniciar dois workers e reiniciar um: conferir checkpoint único, ausência de
  duplicatas e recuperação da lease após falha.
- Interromper a coleta: idade deve crescer e estado passar para antigo/indisponível.
  Retomar e conferir recuperação, sem renovação fictícia da posição.
- Conferir `/ao-vivo` no desktop e celular com filtros de ônibus/BRT.
- Voltar à coleta legada removendo `SMTR_GTFS_VERSION` do web e parando o worker;
  esse rollback é explícito e não requer apagar dados ou reverter a migration.

`pnpm test`, `pnpm lint` e `pnpm build` são os checks. O teste
`apps/web/lib/smtr-banco.test.ts` aplica todas as migrations em PostgreSQL
embarcado (PGlite) e verifica lease, deduplicação, retenção e leitura isolada.
Não conecta ao banco de produção. Fixtures são sintéticas.

ETA (#132), detector incremental/avisos (#133) e a integração final do mapa do
operador/passageiro com o contexto (#131) permanecem como etapas seguintes.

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

## Verificação da ativação — 28/11/2026, 17h20 (Brasília)

O endpoint de status em produção confirmou coleta automática após o deploy:
ônibus com 1.492 veículos, publicação 31 s atrás e latência 644 ms;
BRT com 172 veículos, publicação 15 s atrás e latência 109 ms. Ambos sem falhas.
Consulta somente de leitura ao Neon encontrou 5.109 observações, 1.959 veículos
únicos e 2.539.520 bytes de tabela + índices, sem observações fora da retenção.
Havia somente três minutos distintos de coleta (incluindo a rodada inicial
manual às 17h10); portanto isso ainda não comprova carga contínua por 30 minutos
nem custo real de escrita. Essa pendência mantém a #130 aberta.

Os mapas do operador e da linha do passageiro seguem o contexto compartilhado,
identificam ônibus/BRT e exibem horário observado e idade ao tocar no veículo.
No modo ao vivo, GPS acima de 120 s aparece antigo, e acima de 600 s sai do mapa.
As posições ficam na última coordenada medida, sem interpolação entre leituras.
Veículos sem vínculo validado ficam apenas no mapa geral, com aviso sem previsão.
Lentidão e falta de serviço permanecem ocultas no modo ao vivo até sua validação.
