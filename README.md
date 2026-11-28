# Monitor Inteligente da Mobilidade

**1565 X TAICOR · Builder's Day Rio · 28/11/2026**

| | |
| --- | --- |
| **Time** | Rato de Ônibus |
| **Integrantes** | Miguel Badany Cerne · Bernardo Pozzato · Fernando Bruzzi · Enzo Sampaio<!-- TODO(entrega): completar com os outros dois integrantes --> |
| **Trilha** | Prefeitura do Rio — Monitor Inteligente da Mobilidade (Desafio 10 do Desafio Rio, SMTR) |
| **Produto** | https://1565.cerne.pro |
| **Pitch** | https://1565.pitch.cerne.pro |

## Problema

Cerca de 3 milhões de pessoas por dia usam o ônibus municipal do Rio. No ponto,
ninguém sabe quando o próximo chega. A SMTR tem as duas metades da resposta: o
planejado (linhas, pontos e intervalos no GTFS) e o realizado (o GPS de cada
veículo a cada poucos segundos). Hoje as duas não se cruzam em tempo real.

Isso pesa em dois lugares:

- **Passageiro no ponto.** Vê o horário de tabela mesmo quando ele já não vale.
  Espera sem saber se o ônibus atrasou, se a viagem saiu ou se mudou de trajeto.
- **Operador da SMTR (CCO).** Atrasos, viagens que não saíram e desvios só são
  apurados horas depois ou no dia seguinte, quando já não dá para avisar ninguém.
  O GPS tem ruído, relógio errado e veículos sem viagem informada, então separar
  problema real de dado ruim é trabalho manual.

## Resumo

Um monitor que cruza GTFS e GPS e responde três perguntas: **quando o próximo
ônibus chega, o que saiu do planejado e o que vale avisar ao passageiro**.

- **Passageiro (web, mobile-first):** mapa com os pontos próximos, próximos
  ônibus com ETA e faixa de incerteza, ônibus da linha no mapa, aviso de GPS mudo
  e alertas aprovados pelo operador.
- **Operador (desktop):** fila de incidentes priorizada. Cada cartão traz a
  evidência, a investigação de um agente, a recomendação de outro e um texto
  sugerido. O operador aceita, ajusta ou rejeita, e só então o aviso chega ao
  passageiro.

## Arquitetura e abordagem

```
GPS bruto ──► limpeza ──► replay por minuto ──► motor de ETA (nível 1) ──► passageiro
                                  │
GTFS ──► traçados, pontos, intervalos, tempos por trecho
                                  │
                                  ▼
                 detector por regras (nível 2) ──► eventos candidatos
                                  │
                 coordenador (código) ──► incidentes por trecho e janela, priorizados
                                  │
                 Agente Monitor da Linha (modelo A) ──► parecer com evidência
                                  │
                 Agente de Triagem (modelo B, outro fornecedor) ──► recomendação + texto
                                  │
                 OPERADOR decide (aceitar / ajustar / rejeitar) ──► decisoes ──► aviso ao passageiro
```

Os diagramas completos estão em [`docs/fluxos/`](docs/fluxos/README.md), e as
decisões de arquitetura em [`docs/adr/`](docs/adr/README.md).

### Onde a computação pesada roda

Limpeza do GPS, replay, tempos por trecho e detecção de eventos são código
determinístico em TypeScript, testado e medido. O agente nunca recebe o dataset
cru: ele consulta resultados já calculados por ferramentas tipadas
([ADR 0004](docs/adr/0004-dados-e-computacao.md)).

- **Limpeza do GPS** ([`packages/gps`](packages/gps/src/limpeza.ts)): descarta
  relógio errado (~3 h de diferença), reenvio antigo, salto acima de 120 km/h,
  velocidade impossível e posição fora do município. Cada limite corresponde a um
  problema descrito no dicionário de dados do evento.
- **Replay com relógio simulado:** a posição de cada veículo em cada minuto do
  sábado, montada só com o que já se sabia naquele minuto. Assim a demo nunca
  usa dado do futuro.
- **Tempos por trecho** ([`packages/db`](packages/db/src/trechos.ts)): mediana,
  p10 e p90 do tempo entre pontos consecutivos, por faixa de 15 min, a partir das
  ~220 mil chegadas do histórico. Quando falta dado, cai para a velocidade
  mediana do traçado.

### Os agentes

Construídos com o Vercel AI SDK, passando pelo Vercel AI Gateway
([ADR 0003](docs/adr/0003-agente-ia.md)), em [`packages/agent`](packages/agent/src).

| Agente | Modelo | Ferramentas (somente leitura) | Entrega |
| --- | --- | --- | --- |
| **Monitor da Linha** | `openai/gpt-oss-120b` | `trajetoDoVeiculo`, `veiculosVizinhos`, `historicoDoTrecho`, `qualidadeDoGps`, `memoriaDaLinha` | Parecer: o evento é real ou é ruído do GPS? Com evidência |
| **Triagem** | `google/gemini-2.5-flash` | `buscarEvento`, `eventosRecentesDaLinha`, `decisoesPassadas` | Confiança, recomendação (avisar ou não) e texto sugerido ao passageiro |

- **O agente decide os passos.** Cada um roda num laço de ferramentas: escolhe o
  que consultar e quando parar. A saída é validada por schema (Zod) antes de
  chegar ao app.
- **Dois modelos de fornecedores diferentes,** como o nível 3 pede: quem
  investiga não é quem faz a triagem. O modelo usado fica gravado em cada linha.
  Um terceiro modelo (`meta/llama-4-scout`) é a reserva automática do Gateway.
- **Humano no laço.** Nenhum aviso público sai sem o operador. A decisão
  (aceitar, ajustar o texto ou rejeitar) é gravada em `decisoes`, com a
  concordância entre IA e humano.
- **Rastro completo.** Cada execução e cada passo (chamada de modelo, ferramenta
  chamada, resultado, decisão humana) vão para `agent_runs` e `agent_steps`.
- **Agrupar não é decisão.** O coordenador de incidentes é código: junta eventos
  do mesmo trecho em janelas de 10 min e ordena por gravidade × linhas afetadas
  × confiança ([`prioridade.ts`](packages/incidentes/src/prioridade.ts)).
- **Escrita só no app.** As ferramentas só leem. O que o agente devolve é
  validado e gravado pelo código da aplicação.

### Como a IA foi usada para construir

O time trabalhou com Claude Code e outros agentes de código desde o primeiro
commit ([ADR 0005](docs/adr/0005-desenvolvimento-agentico.md)):

- Uma fonte única de instruções ([`AGENTS.md`](AGENTS.md)) com regras do evento,
  dicionário de dados, design system e ADRs versionados, para qualquer agente
  chegar produtivo sem depender de conversa.
- Uma issue por fatia vertical, uma branch por issue, commits atômicos em
  Conventional Commits e PR com preview no Vercel. Vários agentes trabalharam em
  paralelo em worktrees separados.
- Contratos tipados nas fronteiras (TypeScript estrito, Zod, schema do banco em
  código) para o erro aparecer no `tsc`, não em produção.
- Os agentes do produto têm teste unitário com modelo roteirizado (grátis, sem
  rede) e um teste opt-in com modelo real (`pnpm test:live`, ~US$ 0,005).

### Stack

Monorepo pnpm · Next.js (App Router, TypeScript) · Vercel · Neon Postgres +
Drizzle · Vercel AI SDK + AI Gateway · Zod · Vitest.

```
apps/web        produto (passageiro + operador + APIs)  → 1565.cerne.pro
apps/pitch      deck do pitch                           → 1565.pitch.cerne.pro
packages/gps    limpeza do GPS, replay, relógio simulado
packages/db     schema, migrações, GTFS e tempos por trecho
packages/agent  agentes, ferramentas, modelos e rastro
packages/incidentes  coordenador, prioridade e exportação dos CSVs
packages/brand  design system "Ascensão"
```

## Previsão de chegada (nível 1)

Medida com o script oficial do evento (`avaliar_previsao.py`) nos cinco
exemplos resolvidos. A nota é a parcela dos pedidos com erro de até 2 minutos.
Meta da Prefeitura: 90%.

| Linha | Pedidos com resposta | Linha de base do evento | Nosso motor |
| --- | ---: | ---: | ---: |
| 483 | 708 | 26,1% | 66,9% |
| 557 | 1.061 | 38,3% | 79,5% |
| 629 | 1.158 | 45,2% | 78,2% |
| 863 | 460 | 42,6% | 63,5% |
| 867 | 806 | 46,9% | 90,7% |
| **Total** | **4.193** | **40,3%** | — |

A linha de base é o `baseline_previsao.py` do evento (distância em linha reta e
velocidade média). O [README do motor de ETA](packages/eta/README.md) descreve a
avaliação e os dias de histórico usados. Os jurados avaliam as previsões dos casos
principal e adicional com as chegadas observadas que ficam com eles.

Para reproduzir (precisa do dataset, `pnpm data:fetch`):

```bash
cd data/builders-day-rio/mobilidade
python3 scripts/avaliar_previsao.py --previsoes <previsoes.csv> \
  --pedidos exemplos/linha-629/pedidos-de-previsao.csv \
  --chegadas exemplos/linha-629/chegadas-observadas.csv
```

## Deploy e exemplo para o jurado

**Produto:** https://1565.cerne.pro

A demo roda sobre o **replay do sábado A** (dados reais da SMTR, 10h às 11h10)
com um relógio simulado. Assim o resultado é reproduzível e nada vem do futuro.

**1. Como passageiro (celular ou janela estreita)**

1. Abra a [tela do passageiro](https://1565.cerne.pro/passageiro). A origem é a sua localização quando você está no Rio; fora do Rio, ou sem GPS, a partida é a **Central do Brasil**.
2. Toque em **Maracanã**. A tela de opções mostra a linha sugerida, o tempo previsto e o horário de chegada.
3. Abra a opção **Mais rápida** para ver no mapa o ponto de embarque. O horário simulado aparece no topo.

**2. Como operador da SMTR (desktop)**

1. Abra o [modo de demonstração do operador](https://1565.cerne.pro/modo-dev) e use a senha **`1234`**.
   Ele abre o painel sem precisar de conta. A [conta de operador](https://1565.cerne.pro/entrar)
   também funciona, com o acesso enviado ao júri por canal privado.
2. Abra a fila de incidentes. Ela vem ordenada por prioridade.
3. Abra o primeiro incidente e clique em **Investigar com agentes**. O Agente Monitor da
   Linha consulta trajeto, vizinhos, histórico do trecho e qualidade do GPS. Em
   seguida o Agente de Triagem dá confiança, recomendação e texto sugerido. Cada
   passo aparece no rastro.
4. Decida: aceite, ajuste o texto ou rejeite.
5. Se aceitou ou ajustou, clique em **Ver o aviso como passageiro** no cartão. A
   tela do passageiro abre no ponto afetado, no mesmo horário simulado do
   operador, com o aviso aprovado.

> Operador e passageiros usam o mesmo horário de demonstração, sem configuração
> na URL. Use os controles de simulação no operador para retomar, pausar ou mudar
> o horário. O relógio do passageiro sincroniza a cada 15 segundos; os avisos, a
> cada 30 segundos. Voltar às 10:00 preserva as decisões e os avisos registrados.
> Um aviso só aparece depois do horário em que o problema foi detectado.

**Onde conferir o resultado:** o rastro de cada agente fica no próprio cartão do
incidente. As decisões ficam na tabela `decisoes` e no `decisoes.csv`.

**Entregáveis do desafio**

- [Previsões do caso principal](entregas/previsoes-caso-principal.csv) e [previsões do caso adicional](entregas/previsoes-caso-adicional.csv). Para gerar os CSVs, execute `pnpm entregas:previsoes`.
- Para exportar `eventos.csv` e `decisoes.csv` com os registros da aplicação, execute `pnpm entregas:exportar`.
- `entregas/acoes-operador.csv` (fora dos modelos do evento) lista as decisões em que o operador também notificou a operadora da linha (envio simulado). Fica separado para o `decisoes.csv` seguir o modelo oficial byte a byte.

## O que veio pronto

Nada do código deste repositório existia antes das 10h de 28/11. Veio pronto:

- **Dados e scripts do evento:** GPS e GTFS da SMTR, exemplos resolvidos, modelos
  dos CSVs e os scripts Python de leitura, linha de base e avaliação, do
  repositório público do Builders Day. Baixados por `pnpm data:fetch` e fora do
  histórico deste repo.
- **Identidade visual** ("Ascensão"): tipografia e regras de layout de um kit
  anterior do time, em [`packages/brand`](packages/brand/README.md). Os tokens CSS
  e a paleta roxa foram feitos no dia.
- **Template de deck interativo** do time (motor de slides com cronômetro,
  usado em `apps/pitch`).
- **Bibliotecas abertas:** Next.js, React, Tailwind CSS, Vercel AI SDK, Drizzle
  ORM e drizzle-kit, cliente serverless do Neon, Zod, Vitest, tsx, csv-parse,
  fflate.
- **Serviços:** Vercel (deploy e AI Gateway), Neon (Postgres), e os modelos
  `openai/gpt-oss-120b`, `google/gemini-2.5-flash` e `meta/llama-4-scout`.
- **Ferramentas de desenvolvimento com IA:** Claude Code e afins.

## Próximos passos

No pitch apresentamos a solução completa. A POC entrega o núcleo dos dois
usuários. Os cortes foram feitos por prazo, pelo orçamento de uma POC (US$ 5 de
IA, planos gratuitos) e porque alguns dependem de dados que o evento não forneceu.
Detalhes em [ADR 0006](docs/adr/0006-escopo-da-poc.md).

| Na solução proposta | Na POC | Caminho |
| --- | --- | --- |
| Trajetos multimodais (ônibus, BRT, metrô, VLT) com horários exatos | Baldeação entre ônibus (até 3 trocas), espera pelo intervalo planejado | Roteamento multimodal (RAPTOR) sobre o GTFS de todos os modos |
| Rotina aprendida e alerta antes de sair de casa | Login, histórico de trajetos e favoritos; alertas ao abrir o app | Modelo de rotina sobre o histórico, com consentimento (LGPD), e push |
| App nativo com push | Web responsiva | PWA com push, depois app nativo sobre a mesma API |
| Trânsito geral em tempo real | Lentidão dos ônibus por trecho (GPS × histórico) | Fonte de tráfego (CET-Rio ou provedor comercial) |
| Mapa de onde estão as pessoas | Falta de serviço por ponto | Bilhetagem eletrônica e matriz origem-destino da SMTR |
| Qualquer dia e horário | Sábados das 10h às 11h30 | Histórico completo no BigQuery (`rj-smtr.monitoramento`) |
| Tempo real direto da frota | Replay com relógio simulado | Ingestão contínua da API de frota da SMTR |
| Notificar operadora e fiscalização | Ação registrada, envio simulado | Integração com os canais da SMTR e das operadoras |
| Previsão de demanda para reforço de frota | Recorrência nos 5 sábados | Histórico completo + modelo de demanda |
| Feed GTFS-realtime | Avisos no próprio app | Exportar Trip Updates, Vehicle Positions e Service Alerts |
| Coordenador de incidentes como agente | Coordenador em código | Agente quando houver várias fontes conflitantes |
| Destino por endereço (rua e número) | Busca por nome de ponto, bairro ou lugar; número e "rua" ignorados | Geocodificação (ex.: Nominatim/OpenStreetMap, dentro da política de uso) ligando o endereço aos pontos próximos |

## Rodar localmente

```bash
pnpm install
cd apps/web && vercel env pull .env.local && cd ../..   # credenciais do Neon e do AI Gateway
pnpm data:fetch          # dataset do evento em data/ (~104 MB, conferido por SHA-256)
pnpm dev                 # web :3000, pitch :3001
pnpm test                # testes unitários; agentes com modelo roteirizado, grátis
```

Comandos de carga de dados e migrações em [`AGENTS.md`](AGENTS.md#commands).
