# Linha 863 · Rio das Pedras - Barra da Tijuca

Sábado, 21/11/2026, das 10h às 11h30 (13:00 a 14:30 UTC).

## O que tem na pasta

| Arquivo | Conteúdo |
| --- | --- |
| [gps.jsonl.gz](gps.jsonl.gz) | 3.647 registros de GPS de 21 veículos, minuto a minuto |
| [pedidos-de-previsao.csv](pedidos-de-previsao.csv) | 486 pedidos de previsão, feitos às 10h20, 10h30, 10h40, 10h50, 11h00 e 11h10. 460 têm resposta conhecida. |
| [chegadas-observadas.csv](chegadas-observadas.csv) | 513 chegadas observadas em 72 pontos. É a saída conhecida. |

## Como ler

1. Abra `gps.jsonl.gz`. Cada linha é um minuto, com os registros que o servidor recebeu naquele minuto.
2. Abra `pedidos-de-previsao.csv`. Cada linha pergunta: no instante `feita_em`, quando o veículo `id_veiculo` chega ao ponto `stop_id`? Os pedidos são os próximos 15 pontos à frente de cada veículo ativo naquele instante.
3. Procure a resposta em `chegadas-observadas.csv`, pela dupla `id_veiculo` e `stop_id`, na primeira chegada depois de `feita_em`.
4. Se o veículo chegou em até 20 minutos, o pedido tem resposta conhecida e entra na nota. Se não chegou, fica fora da conta.
5. A diferença entre a sua previsão e a chegada é o erro. Pedido com resposta conhecida e sem previsão conta como erro.

## Cobertura das chegadas

As chegadas observadas cobrem 7 dos 21 veículos que aparecem no GPS. Os demais não informaram um traçado do GTFS, ficaram fora do trajeto ou não passaram por nenhum ponto na janela. Um pedido sem chegada observada não prova que o ônibus não passou.

## Intervalos observados

Medidos no ponto com mais passagens de cada sentido. Comboio é intervalo menor que 2 minutos. Buraco é intervalo maior que o dobro da mediana.

| Sentido | Ponto de medição | Passagens | Intervalo mediano | Comboios | Buracos | Maior intervalo |
| --- | --- | --- | --- | --- | --- | --- |
| Circular | Terminal Alvorada :: Plataforma D42 | 14 | 1,8 min | 8 | 4 | 18,0 min, às 10h34 |

Use esses números para conferir o seu detector de eventos do Nível 2. São candidatos a evento, não ocorrências confirmadas pela SMTR.

## O que este caso ensina

- **Ligação com o GTFS.** `shape_id` válido em 97% dos registros. `trip_id` válido em 53%.
- **Linha circular.** Há um único traçado. O veículo passa pelo mesmo ponto a cada volta, então a mesma dupla veículo e ponto aparece mais de uma vez nas chegadas.
- **Sem traçado.** 121 registros (3%) não têm `shape_id` do GTFS. Podem ser veículos em garagem, em deslocamento ou com cadastro incompleto. Os dados não dizem qual. Não geram chegada observada.

## Linha de base

O script `baseline_previsao.py` responde os pedidos com distância em linha reta e velocidade média. A nota é medida nos 460 pedidos com resposta conhecida.

| Medida | Linha de base | Meta da Prefeitura |
| --- | --- | --- |
| Dentro de 2 minutos | 42,6% | 90% |
| Erro mediano | 2,68 min | |
| Erro médio | 5,63 min | |
| Percentil 90 do erro | 14,53 min | |

A partir da pasta `mobilidade`:

```bash
python3 scripts/baseline_previsao.py --gps exemplos/linha-863/gps.jsonl.gz --gtfs referencias/gtfs_schedule.zip \
    --pedidos exemplos/linha-863/pedidos-de-previsao.csv --saida previsoes.csv
python3 scripts/avaliar_previsao.py --previsoes previsoes.csv --pedidos exemplos/linha-863/pedidos-de-previsao.csv \
    --chegadas exemplos/linha-863/chegadas-observadas.csv
```
