# Como as chegadas observadas foram calculadas

A chegada observada é a resposta contra a qual as previsões são medidas. Ela não é um registro oficial de parada. É uma conta feita a partir do GPS e do traçado da linha. O código que a gerou está em [scripts/chegadas_observadas.py](scripts/chegadas_observadas.py).

## O algoritmo

1. Os registros de cada veículo são ordenados por `datetime`, sem repetidos, e separados em trechos seguidos com o mesmo `shape_id`.
2. Trecho cujo `shape_id` não existe no GTFS é descartado.
3. Cada ponto do traçado recebe uma distância ao longo do traçado, em metros, pela projeção da posição do ponto sobre a linha do `shapes.txt`.
4. Cada registro de GPS também é projetado sobre o traçado. Registro a mais de 60 metros do traçado é ignorado e interrompe a sequência.
5. Para cada par de registros seguidos, se o segundo vem até 90 segundos depois e até 1.500 metros adiante, todo ponto que fica entre as duas distâncias ganha uma chegada. O instante sai por interpolação linear entre os dois registros.
6. Cada ponto conta uma vez por volta. Quando o veículo recua mais de 400 metros no traçado, começa outra volta.

## Um exemplo de conta

Linha 629, veículo `B27231`, traçado `pttw`, ponto Largo de Vicente de Carvalho, em 21/11/2026.

| | Horário (UTC) | Distância no traçado |
| --- | --- | --- |
| Registro antes | 13:52:11 | 10.463,0 m |
| Ponto | ? | 10.476,9 m |
| Registro depois | 13:52:26 | 10.533,3 m |

O ponto está a 13,9 m do primeiro registro, em um trecho de 70,3 m percorrido em 15 segundos. A fração é 13,9 ÷ 70,3 = 0,198. A chegada é 13:52:11 mais 0,198 × 15 s, ou seja, **13:52:14**.

## Quão precisa é

Onde existe um registro de GPS a menos de 20 metros do ponto, comparamos a chegada calculada com o horário desse registro. A diferença mediana é de 2 segundos. Em 90% dos casos fica abaixo de 9 segundos, em 95% abaixo de 14, e 1,3% passam de 30 segundos.

## O que fica de fora

Em 21/11/2026, dos 4.102 veículos que aparecem na janela, 2.124 têm pelo menos uma chegada observada.

| Motivo | Registros |
| --- | --- |
| Sem `shape_id` ou com `shape_id` que não existe no GTFS | 270.389 |
| A mais de 60 m do traçado | 39.383 |
| No traçado, usados na conta | 545.412 |

Consequências para quem usa as chegadas.

- **Ausência não é prova.** Um ponto sem chegada observada pode ter sido atendido por um veículo sem traçado, ou em um intervalo longo entre registros. Não trate a falta de chegada como viagem que não aconteceu.
- **A cobertura varia por linha.** Na linha 863 as chegadas cobrem 7 dos 21 veículos. Cada guia de exemplo traz esse número.
- **O instante é de passagem.** Não distingue o ônibus que parou do que passou direto.
- **VLT não tem chegada**, porque não informa traçado.

## Como os pedidos foram montados

Para cada veículo com posição recente no traçado em `feita_em` (último registro até 5 minutos antes), o pedido lista os próximos 15 pontos à frente. A posição usa só registros disponíveis em `feita_em`, pela regra do README. Um mesmo ponto não aparece duas vezes para o mesmo veículo.

Na medição, o pedido entra na conta quando existe uma chegada observada do veículo naquele ponto depois de `feita_em` e até 20 minutos adiante. Vale a primeira.
