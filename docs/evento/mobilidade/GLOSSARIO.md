# Glossário da Trilha Mobilidade

| Termo | O que é |
| --- | --- |
| **SMTR** | Secretaria Municipal de Transportes do Rio. Dona do problema. |
| **SPPO** | Serviço Público de Transporte de Passageiros por Ônibus. São os ônibus comuns da cidade. |
| **BRT** | Corredores de ônibus articulados, com estações e via própria. Aparece na API ao vivo, não nos arquivos desta trilha. |
| **CCO** | Centro de Controle Operacional. Onde os operadores acompanham a frota. |
| **`id_veiculo`** | Identificador do veículo na API, como `A29007`. É a chave para seguir um ônibus ao longo do tempo. |
| **VLT** | Veículo Leve sobre Trilhos, o bonde moderno do Centro. Também aparece na API. |
| **Serviço (`servico`)** | O número que o passageiro vê no letreiro, como `474`. É o que se chama de linha no dia a dia. |
| **`minuto_utc`** | A API entrega os dados em blocos de um minuto, sempre em horário UTC. O Rio está 3 horas atrás. |
| **GTFS** | Formato aberto que descreve o transporte planejado. É um zip com arquivos de texto. |
| **`routes.txt`** | As linhas. |
| **`trips.txt`** | As viagens de cada linha. Uma viagem é uma ida de ponta a ponta em um horário. |
| **`stops.txt`** | Os pontos, com latitude e longitude. |
| **`stop_times.txt`** | A ordem dos pontos em cada viagem e o horário programado em cada um. |
| **`shapes.txt`** | O traçado da linha na rua, como sequência de coordenadas. |
| **`frequencies.txt`** | Intervalo programado entre ônibus, para linhas sem horário fixo. |
| **`trip_id`** | Identificador de uma viagem planejada. Ligar um GPS ao `trip_id` certo é metade do problema. |
| **GTFS-realtime** | Extensão do GTFS para dados ao vivo, em protobuf. Tem três tipos de mensagem. |
| **Vehicle Positions** | Onde cada veículo está agora. |
| **Trip Updates** | Previsão de chegada e partida em cada ponto de uma viagem. |
| **Service Alerts** | Avisos ao passageiro, como desvio ou linha interrompida. |
| **Previsão de chegada (ETA)** | Quando o veículo deve chegar a um ponto. |
| **Intervalo (headway)** | Tempo entre dois ônibus seguidos da mesma linha no mesmo ponto. |
| **Comboio (bunching)** | Dois ou mais ônibus da mesma linha andando juntos, deixando um buraco atrás. |
| **Desvio de itinerário** | Veículo fora do traçado do `shapes.txt`. |
| **Realocação de frota** | Veículo operando em uma linha diferente da programada. |
| **Viagem cancelada** | Viagem programada que nenhum veículo fez. |
| **Triagem** | Decidir, para cada evento detectado, se vale avisar o público e como. |
| **Buraco** | Intervalo muito maior que o normal entre dois ônibus da mesma linha. Nos guias, maior que o dobro da mediana. |
| **Chegada observada** | O instante em que o veículo passou pelo ponto, calculado a partir do GPS. É a saída conhecida dos exemplos. |
| **Pedido de previsão** | Uma pergunta do arquivo `pedidos-de-previsao.csv`: no instante `feita_em`, quando o veículo chega ao ponto? |
| **Linha de base** | A previsão mais simples possível, usada como referência. Quem não bate a linha de base não está prevendo. |
