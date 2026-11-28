# 0002. Neon Postgres + Drizzle, schema como código

**Status:** aceita · 28/11/2026

## Contexto
O desafio exige registrar eventos com evidência, triagens da IA e decisões do
operador de forma auditável (níveis 2 e 3). Precisamos de um banco relacional
que funcione bem com funções serverless e com agentes de código.

## Decisão
- **Neon** (Postgres serverless) via Vercel Marketplace, plano free, região `iad1`
  (mesma das Vercel Functions). Credenciais injetadas pelo Vercel (`DATABASE_URL`
  pooled para o app, `DATABASE_URL_UNPOOLED` para migrations). Nada de segredo no repo.
- **Drizzle ORM** em `packages/db`: o schema TypeScript (`src/schema.ts`) é a fonte
  da verdade; `drizzle-kit generate` gera migrations SQL versionadas em
  `packages/db/migrations/`.
- Driver HTTP do Neon (`drizzle-orm/neon-http`): sem pool para administrar nas funções.
- Colunas de `eventos`, `triagens` e `decisoes` seguem os modelos de entrega
  (`docs/evento/mobilidade/modelos/`): exportar para CSV é um `SELECT`.
- `agent_runs` + `agent_steps` guardam o rastro de cada execução de agente
  (modelo, entradas, cada chamada de ferramenta, resultado, tokens).

## Por que é bom para desenvolvimento agêntico
- Schema tipado: o agente de código vê tabelas e tipos no editor; erro de coluna
  é erro de compilação, não de runtime.
- Migrations são arquivos revisáveis no PR, não cliques num painel.
- Neon cria branches de banco baratas (copy-on-write): dá para testar uma migration
  ou deixar um agente experimentar sem tocar no banco principal.

## Consequências
- Mudança de schema = editar `schema.ts` → `pnpm db:generate` → commitar a migration
  → `pnpm db:migrate`. Nunca editar o banco à mão.
