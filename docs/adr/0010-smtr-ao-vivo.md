# 0010. Contexto compartilhado e posições ao vivo da SMTR

**Status:** proposta · 28/11/2026 · issues #127–#133

## Contexto

Os feeds públicos de ônibus e BRT voltaram a fornecer VehiclePositions em
GTFS-Realtime 2.0. A API ITS respondeu com dependência indisponível e TripUpdates
não existe no endereço verificado. A POC usa dados históricos e um relógio de
demonstração compartilhado (ADR 0007). Apontar apenas o mapa para o feed novo
misturaria datas, incidentes e previsões de fontes diferentes.

## Decisão

- Evoluir o relógio para um contexto compartilhado: `fonte`, `instante`,
  `versaoGtfs` e `revisao`. Operador autenticado escolhe demonstração ou ao vivo;
  cada requisição captura o contexto uma vez. Ao vivo usa horário real e recusa
  consultas com `t`. O modo inicial continua demonstração.
- Guardar posições ao vivo em tabela própria. Eventos, incidentes e relatos têm
  fonte explícita; registros anteriores recebem `demonstracao`. Consultas de
  agentes, mapas, filas e avisos herdam a fonte. Ferramentas de IA não escolhem
  outra fonte nem consultam posições futuras. Exportação do hackathon fica
  restrita à demonstração.
- Revisão muda a cada troca de fonte. Telas reiniciam o estado transitório;
  escritas de telas com revisão antiga recebem 409. Decisões ao vivo têm vigência
  de 30 minutos; demonstração preserva seu comportamento histórico.
- Usar Protobuf oficial, namespace por modal e três horários distintos:
  observação, publicação e recebimento próprio. `trip_id` usa o catálogo completo;
  fallback exige linha/sentido com um único traçado e distância de até 150 m.
  Posição sem vínculo continua disponível no mapa geral, sem ETA ou instrução
  de descida. Coordenadas, timestamps, velocidades e saltos passam por validação.
- Importar o catálogo administrativamente, por ZIP com SHA-256. Conferir o hash
  das formas já carregadas no banco; não baixar nem substituir o GTFS em
  requisições das telas. Mudança do catálogo força download completo do feed.
- Coletar em processo supervisionado ou scheduler externo, independente dos
  usuários: no máximo um snapshot por modal a cada 30 s, HTTP condicional,
  timeout de 10 s, limite de 4 MB, backoff com jitter e `Retry-After`.
  Lease de 25 s no PostgreSQL protege todo o commit: observações, métricas,
  retenção de 30 min e checkpoint. Worker antigo não escreve após perder a lease.
- Feed vazio, inválido, regredido ou com falha preserva o último dado válido.
  304 e publicação repetida não renovam o horário da observação. Metadados
  distinguem atual (até 90 s), antigo e indisponível (mais de 5 min).
- Previsões ao vivo exigem liberação por linha (`SMTR_ETA_LINHAS`), inicialmente
  vazia. O histórico pode subsidiar o cálculo; métricas do replay não validam
  precisão fora de sua janela. Camadas de falta de serviço e lentidão ficam
  indisponíveis ao vivo até validar cobertura. Ausência no feed não é cancelamento.

## Consequências e próxima etapa

A fonte ao vivo depende da migração, catálogo verificado, processo de coleta e
configuração explícita. A aplicação continua utilizável em demonstração antes do
provisionamento. O worker não é criado automaticamente pelo deploy da Vercel.

Esta base permite mapas ao vivo e consultas isoladas. A liberação de ETA (#132)
precisa de passagens observadas e avaliação por linha/sentido/horário. Detectores
incrementais, aquecimento, deduplicação após reinício e gestão de retirada de
avisos (#133) são a próxima etapa; este ADR não declara esses itens entregues.
Uma amostragem pública de disponibilidade não substitui o teste do coletor com
banco e monitoramento no ambiente implantado (#130).
