# @repo/eta — previsão de chegada (nível 1)

Para um veículo, um ponto e um instante *T*: quando o ônibus chega, com faixa de incerteza.

## Método
1. **Só o que existia em *T*.** `disponiveisEm` aplica a regra do evento: registro com
   `datetime` e `minuto_utc` anteriores a *T*. `lerGps` descarta relógio errado,
   reenvio antigo, duplicata e posição fora do município.
   A limpeza é a mesma do replay (`@repo/gps`), inclusive saltos impossíveis.
2. **Posição no traçado.** O último registro com `shape_id` conhecido é projetado no
   traçado completo (`gtfs_shapes`), seguindo os registros recentes para não confundir
   ida e volta em traçados que se cruzam. Desvio acima de 150 m não conta como posição.
3. **Tempo restante.** Soma dos tempos típicos dos trechos entre a posição e o ponto
   (`trecho_tempos`, faixa de 15 min, com fallback por trecho; ver `@repo/db`), contando
   a fração do trecho em que o ônibus está. Faixa = soma dos p10 e dos p90.
4. **Sem resposta do motor** (sem traçado, ponto fora do traçado, GPS velho): para o CSV de
   entrega, a ideia da linha de base oficial (1,3 × linha reta ÷ velocidade recente); sem
   posição, 6 min. Pedido em branco conta como erro na nota.

## Nota nos cinco exemplos (script oficial `avaliar_previsao.py`)
Tempos por trecho calculados **só com 07/11 e 14/11**: os exemplos são recortes do dia
21/11, que também está no histórico, e usar esse dia vazaria a resposta.

| Linha | Linha de base | Nossa nota (≤ 2 min) | Erro mediano |
| --- | --- | --- | --- |
| 483 | 26,1% | 66,9% | 1,25 min |
| 557 | 38,3% | 79,5% | 1,02 min |
| 629 | 45,2% | 78,2% | 0,86 min |
| 863 | 42,6% | 63,5% | 1,19 min |
| 867 | 46,9% | 90,7% | 0,52 min |

Meta da Prefeitura: 90%. Bate na linha 867; nas outras, 64–80%.

**Ritmo do próprio veículo.** Testamos corrigir a previsão pelo ritmo dos últimos
10 min (lento ou rápido em relação ao típico). Peso 0 → 0,5 → 1 piorou todas as linhas
(ex.: 483: 67% → 58% → 44%), então o padrão é 0. O ritmo continua calculado e
devolvido em `Previsao.ritmo`, útil como sinal de lentidão para o operador.

## Uso
```bash
pnpm --filter @repo/eta avaliar                     # nota nos 5 exemplos, sem vazamento
pnpm --filter @repo/eta prever --gps <gps…> --pedidos <csv> --saida <csv>
pnpm --filter @repo/eta test                        # testes do motor (rede sintética)
pnpm entregas:previsoes                             # gera e confere os 2 CSVs obrigatórios em entregas/
```

No app: `carregarRede(db)` uma vez por instância e `preverChegada(rede, registros, stopId, T)`.

## Entregas (`entregas/`)
| Arquivo | Pedidos | Motor | Linha reta | Último recurso |
| --- | --- | --- | --- | --- |
| `previsoes-caso-principal.csv` | 42.480 | 41.135 (96,8%) | 1.330 | 15 |
| `previsoes-caso-adicional.csv` | 226 | 201 (88,9%) | 25 | 0 |

Rede completa dos 3 sábados do histórico (as regras liberam o histórico de outros
dias). Todas as linhas preenchidas, com as chaves dos pedidos e nenhuma previsão antes
de `feita_em`.
## Validação de ETA ao vivo

`preverChegadaAoVivo` reutiliza o motor de ETA. A fonte precisa estar atual e o
último GPS deve ter até 120 s. A versão do catálogo, o vínculo geométrico, o
sentido e a vigência do serviço precisam conferir. A lista de liberação por
modal e linha começa vazia. Traçados com pontos repetidos ficam indisponíveis
sem confirmação de volta.

O planejador, a API de chegadas e o assistente resolvem um contexto por
requisição e compartilham essa política. Configure `SMTR_ETA_LINHAS` com
pares `modal:route_id` separados por vírgula e libere cada par após
avaliá-lo. A estimativa ao vivo exige o catálogo do coletor e a frequência
GTFS planejada no tipo de dia e faixa consultados. Fora dessas condições,
o planejador pode oferecer uma espera pelo intervalo, identificada como
tal. O motor usa uma observação validada e tempos dos trechos com os
fallbacks descritos acima. Isso ainda exige medição para BRT, feriados e
serviços com amostras escassas.

`avaliarEtaAoVivo` compara previsões registradas com a primeira passagem
posterior do mesmo veículo, traçado, ponto e versão de GTFS. O relatório inclui
período, horizonte, cobertura, erro absoluto médio e cobertura da faixa por
modal e linha. Previsões perto do fim da janela ficam censuradas. Ausência de
passagem ou amostra produz erro desconhecido. O relatório do replay do
evento continua separado.

### Primeira amostra com a frota real

Em 28/11/2026, das 17h10min33s às 17h30min13s (Rio), avaliamos os três
serviços com mais leituras vinculadas de cada modal. A cada dois minutos,
o avaliador estimou a chegada ao próximo ponto elegível, com horizonte de
cinco minutos. As passagens observadas foram interpoladas separadamente,
entre leituras GPS válidas. A previsão só teve acesso a posições já
recebidas no instante simulado da consulta.

| Modal | Route ID | Consultas | Com ETA | Comparadas | Erro absoluto médio | Dentro da faixa |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Ônibus | O0371AAA0A | 130 | 97 (74,6%) | 37 | 20,9 s | 62,2% |
| Ônibus | O0483AAA0A | 104 | 81 (77,9%) | 35 | 24,7 s | 65,7% |
| Ônibus | O0629AAA0A | 112 | 86 (76,8%) | 30 | 19,5 s | 73,3% |
| BRT | 20000601110 | 80 | 64 (80,0%) | 38 | 73,2 s | 47,4% |
| BRT | 20000101130 | 55 | 44 (80,0%) | 18 | 124,3 s | 61,1% |
| BRT | 20000171110 | 54 | 43 (79,6%) | 27 | 34,3 s | 66,7% |

Das 415 previsões, 230 ficaram sem uma passagem posterior verificável no
horizonte. O erro e a faixa se referem às 185 comparações válidas. A janela
curta, a seleção por volume e as passagens interpoladas limitam a
generalização para outras linhas, dias e horários.

Para repetir a avaliação em modo somente leitura, com o catálogo configurado,
execute `pnpm --filter web exec tsx scripts/avaliar-eta-smtr.ts`. O comando
também aceita o SHA-256 do catálogo como argumento.
