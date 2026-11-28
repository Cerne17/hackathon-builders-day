# 0007. Roteamento com baldeação: Bellman-Ford limitado por embarques

**Status:** aceita · 28/11/2026 · substitui a linha 1 do ADR 0006

## Contexto
O passageiro quer saber como ir de A até B, inclusive trocando de ônibus.
Roteamento multimodal completo não cabe na POC, mas linhas diretas resolvem pouco no Rio.

## Decisão
Grafo sobre o GTFS, com caminho mínimo por **Bellman-Ford limitado a *k* rodadas**.

- **Nós:** pontos de ônibus (`stops`, 7.695), mais origem e destino como nós virtuais.
- **Aresta de viagem:** embarcar numa linha (traçado) no ponto *i* e descer no ponto *j*
  adiante, no mesmo traçado. Custo = **espera esperada** (intervalo planejado ÷ 2,
  de `frequencies`) + **tempo de viagem** (soma das medianas por trecho do histórico,
  na faixa horária).
- **Aresta a pé:** entre pontos a até 400 m (1,2 m/s), mais origem e destino → pontos
  próximos. Não conta no limite de *k*.
- **Limite:** cada rodada permite um embarque a mais. **k = 4 por padrão (até 3
  baldeações), máximo 5.** Cada rodada usa as distâncias da rodada anterior, então
  *k* limita de fato o número de ônibus.
- **Implementação:** não materializamos os ~1,5 milhão de pares (*i*, *j*). Em cada
  rodada, varremos cada traçado em ordem, carregando o melhor ponto de embarque:
  mesmo resultado do Bellman-Ford sobre todas as arestas de viagem, em tempo linear
  (~54 mil passos por rodada). É o núcleo do algoritmo RAPTOR.
- **Alternativas:** a rodada *r* já dá a melhor rota com até *r* ônibus. Mostramos a mais
  rápida e a com menos baldeações quando forem diferentes.
- **Tempo real:** no primeiro embarque, a espera vem do ETA do ônibus real (nível 1)
  quando houver; nas baldeações, da espera planejada.

## Consequências
- Código determinístico e testável em `packages/routing`, com casos pequenos à mão e
  um caso real conferido no mapa.
- O grafo (sequências de pontos por traçado, tempos, intervalos, vizinhos a pé) é
  pré-calculado e carregado uma vez por instância da função.
- Fora da POC: horários exatos (`stop_times` absolutos) e outros modos (BRT, metrô,
  VLT), que exigem GTFS desses modos.
