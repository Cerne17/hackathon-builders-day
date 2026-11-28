# Linha 629 · Irajá - Saens Peña

Sábado, 21/11/2026, das 10h às 11h30 (13:00 a 14:30 UTC).

## O que tem na pasta

| Arquivo | Conteúdo |
| --- | --- |
| [gps.jsonl.gz](gps.jsonl.gz) | 12.460 registros de GPS de 35 veículos, minuto a minuto |
| [pedidos-de-previsao.csv](pedidos-de-previsao.csv) | 1.893 pedidos de previsão, feitos às 10h20, 10h30, 10h40, 10h50, 11h00 e 11h10. 1.158 têm resposta conhecida. |
| [chegadas-observadas.csv](chegadas-observadas.csv) | 1.436 chegadas observadas em 161 pontos. É a saída conhecida. |

## Como ler

1. Abra `gps.jsonl.gz`. Cada linha é um minuto, com os registros que o servidor recebeu naquele minuto.
2. Abra `pedidos-de-previsao.csv`. Cada linha pergunta: no instante `feita_em`, quando o veículo `id_veiculo` chega ao ponto `stop_id`? Os pedidos são os próximos 15 pontos à frente de cada veículo ativo naquele instante.
3. Procure a resposta em `chegadas-observadas.csv`, pela dupla `id_veiculo` e `stop_id`, na primeira chegada depois de `feita_em`.
4. Se o veículo chegou em até 20 minutos, o pedido tem resposta conhecida e entra na nota. Se não chegou, fica fora da conta.
5. A diferença entre a sua previsão e a chegada é o erro. Pedido com resposta conhecida e sem previsão conta como erro.

## Cobertura das chegadas

As chegadas observadas cobrem 28 dos 35 veículos que aparecem no GPS. Os demais não informaram um traçado do GTFS, ficaram fora do trajeto ou não passaram por nenhum ponto na janela. Um pedido sem chegada observada não prova que o ônibus não passou.

## Intervalos observados

Medidos no ponto com mais passagens de cada sentido. Comboio é intervalo menor que 2 minutos. Buraco é intervalo maior que o dobro da mediana.

| Sentido | Ponto de medição | Passagens | Intervalo mediano | Comboios | Buracos | Maior intervalo |
| --- | --- | --- | --- | --- | --- | --- |
| Saens Peña | José Sombra | 15 | 5,4 min | 0 | 0 | 10,0 min, às 11h07 |
| Irajá | Brás de Andrade Melo | 9 | 12,5 min | 2 | 0 | 20,9 min, às 11h05 |

Use esses números para conferir o seu detector de eventos do Nível 2. São candidatos a evento, não ocorrências confirmadas pela SMTR.

## O que este caso ensina

- **Ligação com o GTFS.** `shape_id` válido em 91% dos registros. `trip_id` válido em 42%.
- **Sem traçado.** 1.082 registros (9%) não têm `shape_id` do GTFS. Podem ser veículos em garagem, em deslocamento ou com cadastro incompleto. Os dados não dizem qual. Não geram chegada observada.

## Linha de base

O script `baseline_previsao.py` responde os pedidos com distância em linha reta e velocidade média. A nota é medida nos 1.158 pedidos com resposta conhecida.

| Medida | Linha de base | Meta da Prefeitura |
| --- | --- | --- |
| Dentro de 2 minutos | 45,2% | 90% |
| Erro mediano | 2,37 min | |
| Erro médio | 3,73 min | |
| Percentil 90 do erro | 8,23 min | |

A partir da pasta `mobilidade`:

```bash
python3 scripts/baseline_previsao.py --gps exemplos/linha-629/gps.jsonl.gz --gtfs referencias/gtfs_schedule.zip \
    --pedidos exemplos/linha-629/pedidos-de-previsao.csv --saida previsoes.csv
python3 scripts/avaliar_previsao.py --previsoes previsoes.csv --pedidos exemplos/linha-629/pedidos-de-previsao.csv \
    --chegadas exemplos/linha-629/chegadas-observadas.csv
```
