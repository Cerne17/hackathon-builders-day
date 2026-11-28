# @repo/eta — previsão de chegada (nível 1)

Para um veículo, um ponto e um instante *T*: quando o ônibus chega, com faixa de incerteza.

## Método
1. **Só o que existia em *T*.** `disponiveisEm` aplica a regra do evento: registro com
   `datetime` e `minuto_utc` anteriores a *T*. `lerGps` descarta relógio errado,
   reenvio antigo, duplicata e posição fora do município.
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
| 483 | 26,1% | 67,2% | 1,25 min |
| 557 | 38,3% | 79,5% | 1,02 min |
| 629 | 45,2% | 78,2% | 0,86 min |
| 863 | 42,6% | 63,5% | 1,19 min |
| 867 | 46,9% | 90,7% | 0,52 min |

Meta da Prefeitura: 90%. Bate na linha 867; nas outras, 64–80%.

**Ritmo do próprio veículo.** Testamos corrigir a previsão pelo ritmo dos últimos
10 min (lento ou rápido em relação ao típico). Peso 0 → 0,5 → 1 piorou todas as linhas
(ex.: 483: 67,2% → 58,1% → 44,5%), então o padrão é 0. O ritmo continua calculado e
devolvido em `Previsao.ritmo`, útil como sinal de lentidão para o operador.

## Uso
```bash
pnpm --filter @repo/eta avaliar                     # nota nos 5 exemplos, sem vazamento
pnpm --filter @repo/eta prever --gps <gps…> --pedidos <csv> --saida <csv>
pnpm --filter @repo/eta test                        # testes do motor (rede sintética)
```

No app: `carregarRede(db)` uma vez por instância e `preverChegada(rede, registros, stopId, T)`.
