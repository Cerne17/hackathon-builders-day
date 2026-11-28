# 0011. Coleta persistente e compartilhada da SMTR

**Status:** proposta · 28/11/2026 · issue #130

## Contexto
O adaptador GTFS-Realtime já foi entregue em #137/#147 e o mapa ao vivo em #146.
Seu cache em memória é por instância da função. Aumentar usuários/instâncias
multiplica chamadas ao fornecedor e perde o estado quando a função reinicia.
O contexto de fonte/horário já está definido no ADR 0010 e não é substituído.

## Decisão
- Reutilizar normalização e vínculo de `@repo/gps`. Acrescentar contratos do
  coletor em `@repo/smtr`, sem outro decodificador Protobuf em produção.
- Importar administrativamente o índice completo de viagens de um ZIP com
  SHA-256; conferir linhas/sentidos/geometrias com o GTFS do banco. Não baixar
  nem substituir GTFS em requisições do usuário.
- Persistir observações, catálogo e checkpoints em tabelas próprias. IDs têm
  namespace por modal; três horários distinguem observação, publicação e coleta.
  Posição sem vínculo confiável pode ir ao mapa, sem previsão.
- Worker supervisionado ou scheduler externo coleta por modal a cada 30 s.
  Lease de 25 s no PostgreSQL protege o commit inteiro: posições, retenção e
  checkpoint. HTTP condicional e backoff com jitter/Retry-After limitam carga.
- Reter 30 min e deduplicar por veículo/observação/versão. Posição atrasada ou
  salto impossível não substitui o estado mais novo. Feed inválido, vazio ou
  com falha conserva o cache e sua antiguidade; 304 não renova a observação.
- Configuração explícita escolhe a transição: sem SMTR_GTFS_VERSION, preservar
  #146; com versão configurada, ler somente a persistência, mesmo em falha.
  Nunca fallback automático para replay nem aquisição por tela na nova opção.

## Consequências
O deploy web não cria um processo recorrente. Ativação exige migration,
catálogo verificado, supervisão e medição de volume/custo antes da operação
contínua. A validação HTTP de 30 min não comprova capacidade/custo do banco.
Roteiro de ativação e rollback: `docs/smtr-ao-vivo.md`.
