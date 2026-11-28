# 0005. Práticas para desenvolvimento com agentes

**Status:** aceita · 28/11/2026

## Decisão
- **Uma fonte de instruções:** `AGENTS.md` (todas as ferramentas); `CLAUDE.md` só aponta para ele.
- **Contexto no repo:** regras do evento, dicionário de dados, formatos de entrega
  (`docs/evento/`), design system (`packages/brand/README.md`) e ADRs (`docs/adr/`)
  ficam versionados, para qualquer agente ler sem depender de conversa.
- **Contratos tipados nas fronteiras:** TypeScript estrito, Zod em entradas de API e
  ferramentas de agente, schema do banco em código. Erro aparece no `tsc`, não em produção.
- **Mudanças pequenas e verificáveis:** branch por tarefa, Conventional Commits atômicos,
  PR com preview Vercel, `pnpm lint && pnpm build` antes de abrir PR.
- **Sem segredos no repo:** variáveis no Vercel, `vercel env pull` para o local,
  `.env.example` só com nomes.
- **Medição objetiva:** o script oficial de avaliação é o teste de regressão da previsão.

## Consequências
- Um agente novo (ou pessoa nova) chega produtivo lendo `AGENTS.md` → ADRs → docs do evento.
