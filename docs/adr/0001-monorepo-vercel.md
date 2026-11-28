# 0001. Monorepo pnpm, um projeto Vercel por app

**Status:** aceita · 28/11/2026

## Contexto
Quatro pessoas e vários agentes de código trabalham em paralelo por 6h30.
Precisamos de deploy contínuo, preview por PR e fronteiras claras entre partes.

## Decisão
- Monorepo com pnpm workspaces: `apps/*` (o que é deployado) e `packages/*` (código compartilhado).
- Next.js (App Router, TypeScript) no frontend e no backend (Route Handlers).
- Um projeto Vercel por app, com Root Directory na pasta do app:
  `apps/web` → `1565.cerne.pro`, `apps/pitch` → `1565.pitch.cerne.pro`.
- `apps/*` nunca importam de outros `apps/*`; tudo que é compartilhado vive em `packages/*`
  (`@repo/brand`, `@repo/db`, …).

## Consequências
- Cada PR ganha URL de preview por projeto; `main` sempre deployável.
- Todo push reconstrói os dois projetos. Se o tempo de build pesar, configurar
  "Ignored Build Step" por pasta.
