# Linha 867 · Barra de Guaratiba - Terminal Campo Grande

Sábado, 21/11/2026, das 10h às 11h30 (13:00 a 14:30 UTC).

## O que tem na pasta

| Arquivo | Conteúdo |
| --- | --- |
| [gps.jsonl.gz](gps.jsonl.gz) | 9.799 registros de GPS de 32 veículos, minuto a minuto |
| [pedidos-de-previsao.csv](pedidos-de-previsao.csv) | 1.411 pedidos de previsão, feitos às 10h20, 10h30, 10h40, 10h50, 11h00 e 11h10. 806 têm resposta conhecida. |
| [chegadas-observadas.csv](chegadas-observadas.csv) | 1.018 chegadas observadas em 144 pontos. É a saída conhecida. |

## Como ler

1. Abra `gps.jsonl.gz`. Cada linha é um minuto, com os registros que o servidor recebeu naquele minuto.
2. Abra `pedidos-de-previsao.csv`. Cada linha pergunta: no instante `feita_em`, quando o veículo `id_veiculo` chega ao ponto `stop_id`? Os pedidos são os próximos 15 pontos à frente de cada veículo ativo naquele instante.
3. Procure a resposta em `chegadas-observadas.csv`, pela dupla `id_veiculo` e `stop_id`, na primeira chegada depois de `feita_em`.
4. Se o veículo chegou em até 20 minutos, o pedido tem resposta conhecida e entra na nota. Se não chegou, fica fora da conta.
5. A diferença entre a sua previsão e a chegada é o erro. Pedido com resposta conhecida e sem previsão conta como erro.

## Cobertura das chegadas

As chegadas observadas cobrem 23 dos 32 veículos que aparecem no GPS. Os demais não informaram um traçado do GTFS, ficaram fora do trajeto ou não passaram por nenhum ponto na janela. Um pedido sem chegada observada não prova que o ônibus não passou.

## Intervalos observados

Medidos no ponto com mais passagens de cada sentido. Comboio é intervalo menor que 2 minutos. Buraco é intervalo maior que o dobro da mediana.

| Sentido | Ponto de medição | Passagens | Intervalo mediano | Comboios | Buracos | Maior intervalo |
| --- | --- | --- | --- | --- | --- | --- |
| Barra de Guaratiba | Clínica da Família Agenor de Miranda Araújo Neto | 6 | 10,5 min | 0 | 0 | 17,3 min, às 10h23 |
| Terminal Campo Grande | Terminal Mato Alto: Norte :: Sentido Campo Grande | 14 | 1,3 min | 8 | 4 | 34,6 min, às 10h01 |

Use esses números para conferir o seu detector de eventos do Nível 2. São candidatos a evento, não ocorrências confirmadas pela SMTR.

## O que este caso ensina

- **Ligação com o GTFS.** `shape_id` válido em 90% dos registros. `trip_id` válido em 43%.
- **Sem traçado.** 938 registros (10%) não têm `shape_id` do GTFS. Podem ser veículos em garagem, em deslocamento ou com cadastro incompleto. Os dados não dizem qual. Não geram chegada observada.

## Linha de base

O script `baseline_previsao.py` responde os pedidos com distância em linha reta e velocidade média. A nota é medida nos 806 pedidos com resposta conhecida.

| Medida | Linha de base | Meta da Prefeitura |
| --- | --- | --- |
| Dentro de 2 minutos | 46,9% | 90% |
| Erro mediano | 2,20 min | |
| Erro médio | 4,73 min | |
| Percentil 90 do erro | 13,23 min | |

A partir da pasta `mobilidade`:

```bash
python3 scripts/baseline_previsao.py --gps exemplos/linha-867/gps.jsonl.gz --gtfs referencias/gtfs_schedule.zip \
    --pedidos exemplos/linha-867/pedidos-de-previsao.csv --saida previsoes.csv
python3 scripts/avaliar_previsao.py --previsoes previsoes.csv --pedidos exemplos/linha-867/pedidos-de-previsao.csv \
    --chegadas exemplos/linha-867/chegadas-observadas.csv
```
