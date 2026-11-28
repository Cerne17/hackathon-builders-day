# Fluxos e arquitetura

Diagramas Mermaid da solução proposta (renderizam direto no GitHub).
**Contorno cinza tracejado = evolução prevista**, fora da POC do Builders Day.
O porquê de cada corte e o caminho para construí-lo estão no
[ADR 0006](../adr/0006-escopo-da-poc.md).

| Arquivo | O que mostra |
| --- | --- |
| [1-passageiro.mmd](1-passageiro.mmd) | Usuário A: mapa, ponto, linha, destino, favoritos, alertas |
| [2-operador.mmd](2-operador.mmd) | Usuário B: fila de incidentes, mapa com camadas, decisão e pedidos a superiores |
| [3-combinado.mmd](3-combinado.mmd) | Os dois usuários e onde se conectam (ETA e avisos publicados) |
| [4-sistema-agentico.mmd](4-sistema-agentico.mmd) | Detector, agentes, coordenador, memória e fontes de dados |

Cores: azul = motor em código · laranja = agente de IA · verde = ação imediata ·
roxo = pedido a superiores · vermelho = rejeição · cinza tracejado = futuro.
