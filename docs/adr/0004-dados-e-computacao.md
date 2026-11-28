# 0004. Código calcula, agente decide; dataset fora do git

**Status:** aceita · 28/11/2026

## Contexto
O caso principal tem 1,8 milhão de registros de GPS; o histórico, 3,6 milhões.
Não cabe numa chamada de modelo, e previsão de chegada é um problema numérico
(meta: erro ≤ 2 min em 90% dos casos). O GPS é ruidoso (trip_id quebrado,
relógio errado, duplicatas).

## Decisão
- **Previsão (nível 1) e detecção (nível 2) são código determinístico**, testado
  contra os exemplos com saída conhecida e o script oficial `avaliar_previsao.py`.
- **O agente atua sobre resultados agregados:** lê eventos candidatos com evidência,
  consulta ferramentas, decide se vale avisar e com que texto (nível 3).
- **Dataset fora do git:** `pnpm data:fetch` clona os ~104 MB em `data/` (gitignored)
  e confere o SHA-256 de cada arquivo. Docs e formatos de entrega ficam versionados
  em `docs/evento/`.
- Toda simulação respeita a regra de disponibilidade do GPS (`datetime` e
  `minuto_utc` anteriores a `feita_em`), com o horário simulado visível na UI.

## Consequências
- Resultados reproduzíveis e auditáveis; o modelo não alucina números.
- A nota de previsão melhora por iteração no código, medida pelo script oficial.
