# 0006. Escopo da POC e evolução da solução

**Status:** aceita · 28/11/2026

## Contexto
A solução proposta atende dois usuários finais:

- **Usuário A — passageiro no ponto** (mobile-first, web agora, app nativo depois):
  abre num mapa, vê os próximos ônibus com ETA, linhas do ponto, trajetos
  recomendados e alertas na região, nos trajetos que costuma fazer e no destino.
- **Usuário B — operador da SMTR / CCO** (desktop): fila de incidentes tratada
  com agentes e um mapa com camadas (ônibus em tempo real, trânsito, linhas,
  demanda de passageiros).

Os fluxos completos estão em [`docs/fluxos/`](../fluxos/README.md).

A POC é construída em **6h30 no Builders Day**, com o **orçamento de uma POC**
(Neon e AI Gateway no plano gratuito, US$ 5 de crédito de IA) e **apenas com os
dados fornecidos pelo evento**: GPS e GTFS da SMTR, cinco sábados na janela de
10h às 11h30, sem dados de passageiros, de trânsito geral ou de contas de usuário.

Conferimos cada funcionalidade contra esses dados. O GTFS cabe com folga no
banco: 961 traçados, 54 mil linhas de sequência de pontos e 361 mil pontos de
traçado. O histórico traz cerca de 220 mil chegadas observadas.

## Decisão
**No pitch apresentamos a solução proposta completa.** A POC entrega o núcleo,
que já resolve a dor dos dois usuários. As simplificações abaixo foram feitas
por **prazo curto e limite de gastos da POC**, e algumas também por **depender
de fontes de dados que não fazem parte do dataset do evento**. Todas ficam
registradas como desenvolvimento futuro, com o caminho para construí-las.

Nos diagramas, o que está fora da POC aparece com **contorno cinza tracejado**.

### O que a POC entrega
| Usuário | Funcionalidade | Base |
| --- | --- | --- |
| A | Mapa com pontos próximos | `stops` do GTFS + geolocalização |
| A | Próximos ônibus no ponto, com ETA e faixa de incerteza | Motor de ETA (nível 1) |
| A | Ônibus da linha no mapa + ETA por ponto; linhas de um ponto | `shapes`, sequência de pontos, GPS |
| A | Aviso de GPS mudo ("última posição há X min") | `datetime` do GPS × relógio simulado |
| A | Alertas aprovados pelo operador no ponto, na linha e nos favoritos | Tabela `decisoes` |
| A | Linhas diretas da origem ao destino, por ETA | GTFS + motor de ETA |
| B | Fila de incidentes com cartão, evidência, confiança e texto sugerido | Detector (nível 2) + agentes (nível 3) |
| B | Agente Monitor da Linha (modelo A) + Agente de Triagem (modelo B) | ADR 0003 |
| B | Decisão do operador (aceitar, ajustar, rejeitar) registrada | `decisoes` + concordância IA × humano |
| B | Mapa: ônibus, linhas e pontos, lentidão dos ônibus por trecho, falta de serviço por ponto | GPS × mediana do histórico; intervalo planejado (`frequencies`) |
| B | Relógio simulado e seletor de horário | Replay dos sábados do evento |
| Ambos | CSVs de previsão, eventos e decisões no formato do evento | Entregáveis obrigatórios |

### Simplificações e evolução prevista
| # | Na solução proposta | Na POC | Por quê | Caminho para a solução completa |
| --- | --- | --- | --- | --- |
| 1 | Trajetos recomendados com baldeação (ônibus, BRT, metrô, VLT) | Só linhas diretas da origem ao destino | Prazo: roteamento multimodal (algoritmo RAPTOR) não cabe em 6h30 | Motor de roteamento sobre o GTFS completo + GTFS de outros modos |
| 2 | Alertas nos trajetos que a pessoa costuma fazer, aprendidos pelo uso | Favoritos explícitos, salvos no navegador | Prazo e custo: exige contas e histórico de uso; não há usuários reais | Contas de usuário + histórico de trajetos (com consentimento, LGPD) |
| 3 | App nativo com notificação push | Web responsiva, mobile-first | Prazo: a web roda no deploy obrigatório e escala sem loja de apps | PWA com push e, depois, app nativo sobre a mesma API |
| 4 | Trânsito geral em tempo real | Lentidão **dos ônibus** por trecho (GPS × histórico) | Custo e dados: tráfego geral exige fonte paga ou parceria; o dataset só tem ônibus | Integração com fonte de tráfego (ex.: CET-Rio, provedores comerciais) |
| 5 | Heat map de onde estão as pessoas e para onde querem ir | Mapa de **falta de serviço** por ponto (espera estimada, buracos de intervalo) | Dados: o dataset não tem passageiros, bilhetagem nem origem-destino | Bilhetagem eletrônica + matriz origem-destino da SMTR; demanda declarada pelo app |
| 6 | Mapa em qualquer dia e horário | Sábados de 10h às 11h30 (janela do evento) | Prazo e custo: baixar e processar mais dias leva cerca de 1 min por minuto de dado | Histórico completo no BigQuery da Prefeitura (`rj-smtr.monitoramento`) |
| 7 | Tempo real direto da frota | Replay com relógio simulado; API ao vivo opcional na demo | Avaliação reproduzível e regra de disponibilidade do GPS | Ingestão contínua da API de frota da SMTR |
| 8 | Notificação à operadora e à fiscalização | Ação registrada; envio simulado | Prazo: não há integração disponível no evento | Integração com os canais da SMTR e das operadoras |
| 9 | Relatório de recorrência e previsão de demanda para reforço de frota | Recorrência sobre os 5 sábados disponíveis | Dados: só 5 dias, todos na mesma janela | Histórico completo + modelo de demanda |
| 10 | Publicação em feed GTFS-realtime | Avisos publicados no próprio app | Prazo: é o bônus do desafio | Exportar Trip Updates, Vehicle Positions e Service Alerts |
| 11 | Coordenador de incidentes como agente | Coordenador em código (agrupa por trecho e janela) | Custo e confiabilidade: agrupar é regra determinística, não decisão | Agente coordenador quando houver múltiplas fontes conflitantes |
| 12 | Destino por endereço (rua e número) | Busca por nome de ponto, bairro ou lugar; número e palavras como "rua" são ignorados, e o agente pede um lugar conhecido quando não acha | Prazo e custo: geocodificação exige serviço externo, com limite de uso, e casar endereço com pontos do GTFS | Geocodificação (ex.: Nominatim/OpenStreetMap, respeitando a política de uso, ou provedor comercial) e busca dos pontos mais próximos do endereço |

## Consequências
- O pitch mostra a solução proposta; a demo ao vivo mostra a POC, e cada item
  acima é apresentado como próximo passo, com o caminho para construí-lo. A
  rubrica de Apresentação premia ser honesto sobre o que está pronto e o que vem depois.
- O README do repositório usa esta tabela na seção de próximos passos, e o
  "O que veio pronto" continua listando o que não foi escrito no dia.
- Nenhuma camada da POC mostra dado que não temos: sem heat map de passageiros
  inventado e sem trânsito geral inventado, porque os jurados leem o código.
- Quando uma simplificação for removida, um novo ADR substitui a linha correspondente.
