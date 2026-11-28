# Linha 483 · Penha - General Osório

Sábado, 21/11/2026, das 10h às 11h30 (13:00 a 14:30 UTC).

## O que tem na pasta

| Arquivo | Conteúdo |
| --- | --- |
| [gps.jsonl.gz](gps.jsonl.gz) | 11.197 registros de GPS de 31 veículos, minuto a minuto |
| [pedidos-de-previsao.csv](pedidos-de-previsao.csv) | 1.569 pedidos de previsão, feitos às 10h20, 10h30, 10h40, 10h50, 11h00 e 11h10. 708 têm resposta conhecida. |
| [chegadas-observadas.csv](chegadas-observadas.csv) | 740 chegadas observadas em 91 pontos. É a saída conhecida. |

## Como ler

1. Abra `gps.jsonl.gz`. Cada linha é um minuto, com os registros que o servidor recebeu naquele minuto.
2. Abra `pedidos-de-previsao.csv`. Cada linha pergunta: no instante `feita_em`, quando o veículo `id_veiculo` chega ao ponto `stop_id`? Os pedidos são os próximos 15 pontos à frente de cada veículo ativo naquele instante.
3. Procure a resposta em `chegadas-observadas.csv`, pela dupla `id_veiculo` e `stop_id`, na primeira chegada depois de `feita_em`.
4. Se o veículo chegou em até 20 minutos, o pedido tem resposta conhecida e entra na nota. Se não chegou, fica fora da conta.
5. A diferença entre a sua previsão e a chegada é o erro. Pedido com resposta conhecida e sem previsão conta como erro.

## Cobertura das chegadas

As chegadas observadas cobrem 28 dos 31 veículos que aparecem no GPS. Os demais não informaram um traçado do GTFS, ficaram fora do trajeto ou não passaram por nenhum ponto na janela. Um pedido sem chegada observada não prova que o ônibus não passou.

## Intervalos observados

Medidos no ponto com mais passagens de cada sentido. Comboio é intervalo menor que 2 minutos. Buraco é intervalo maior que o dobro da mediana.

| Sentido | Ponto de medição | Passagens | Intervalo mediano | Comboios | Buracos | Maior intervalo |
| --- | --- | --- | --- | --- | --- | --- |
| General Osório | Visconde de Ouro Preto | 16 | 3,7 min | 6 | 5 | 18,7 min, às 10h59 |
| Penha | Botafogo de Futebol e Regatas | 8 | 7,3 min | 2 | 1 | 46,9 min, às 10h17 |

Use esses números para conferir o seu detector de eventos do Nível 2. São candidatos a evento, não ocorrências confirmadas pela SMTR.

## O que este caso ensina

- **Relógio errado.** 465 registros de 2 veículos chegam com horário muito diferente do minuto em que o servidor os recebeu. Há casos com cerca de 3 horas de diferença, sinal de horário de Brasília enviado como UTC, e casos de registros antigos reenviados. Esses registros estão no arquivo e ficaram fora das chegadas observadas.
- **`trip_id` não bate com o GTFS.** 44% dos registros trazem `trip_id`, mas nenhum existe em `trips.txt`. Use o `shape_id`, que bate em 90% dos registros.
- **Sem traçado.** 1.069 registros (10%) não têm `shape_id` do GTFS. Podem ser veículos em garagem, em deslocamento ou com cadastro incompleto. Os dados não dizem qual. Não geram chegada observada.

## Linha de base

O script `baseline_previsao.py` responde os pedidos com distância em linha reta e velocidade média. A nota é medida nos 708 pedidos com resposta conhecida.

| Medida | Linha de base | Meta da Prefeitura |
| --- | --- | --- |
| Dentro de 2 minutos | 26,1% | 90% |
| Erro mediano | 4,83 min | |
| Erro médio | 8,13 min | |
| Percentil 90 do erro | 19,05 min | |

A partir da pasta `mobilidade`:

```bash
python3 scripts/baseline_previsao.py --gps exemplos/linha-483/gps.jsonl.gz --gtfs referencias/gtfs_schedule.zip \
    --pedidos exemplos/linha-483/pedidos-de-previsao.csv --saida previsoes.csv
python3 scripts/avaliar_previsao.py --previsoes previsoes.csv --pedidos exemplos/linha-483/pedidos-de-previsao.csv \
    --chegadas exemplos/linha-483/chegadas-observadas.csv
```
