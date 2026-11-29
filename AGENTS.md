# AGENTS.md

Shared guide for humans and AI coding agents (Claude Code, Codex, Cursor, Copilot, etc.).
This file is the single source of truth. Tool-specific files (e.g. `CLAUDE.md`) only point here.

## Project

1565 X TAICOR — Builder's Day Hackathon. Team of 4 developers.

> **Status: archived.** Built in one day at Builders Day Rio (28/11/2026); the team
> finished among the 5 finalists, without a prize. There is no active development.
> The rules below describe how the project was built; keep following them for any
> future change (branch + PR, never push to `main`).

Track: **Prefeitura do Rio — Monitor Inteligente da Mobilidade** (bus arrival
prediction, event detection, AI triage with a human operator).

- Event rules, judging rubric and challenge docs: `docs/evento/` (read
  `regras-e-criterios.md` and `mobilidade/README.md` first).
- Product scope: two end users, passenger (mobile-first web) and SMTR operator
  (desktop). Flows in `docs/fluxos/`; what the POC builds vs. future work in
  ADR 0006. Never build a feature on data we do not have.
- Architecture decisions: `docs/adr/`. Read them before structural changes; a
  new decision gets a new ADR.
- **The product must include an AI agent** that uses tools, decides its steps,
  asks a human when the action is risky, and logs every step (ADR 0003).

## Stack

- **Monorepo** with pnpm workspaces
- **Next.js** (App Router, TypeScript) for frontend and backend
- **Vercel** for deploys (one Vercel project per app, root directory set to the app folder)

## Structure

```
apps/
  web/        # Next.js frontend (UI) → 1565.cerne.pro
  pitch/      # Next.js pitch site → 1565.pitch.cerne.pro
  api/        # Next.js backend (Route Handlers under app/api/*)
packages/
  camadas/    # Operator map layers: bus slowdown, lack of service (#25)
  brand/      # Design system "Ascensão": tokens.css, logos, guidelines
  agent/      # AI agents (AI SDK + AI Gateway): tools, models, trace (ADR 0003)
  db/         # Drizzle schema, migrations and Neon client (ADR 0002)
  eta/        # Arrival forecast engine, level 1 (see packages/eta/README.md)
  incidentes/ # Incident coordinator (code, ADR 0006) + delivery CSV export
  routing/    # Transfer routing: bounded Bellman-Ford over the GTFS (ADR 0007)
  smtr/       # Persistent SMTR collection, bounded HTTP and quality (#130)
  gps/        # GPS cleaning, replay snapshots, simulated clock, GTFS-Realtime adapter
  detector/   # Rule-based event detector (level 2) over the replay
  shared/     # Shared types, schemas, utils used by web + api
data/         # Event dataset, gitignored; `pnpm data:fetch` (ADR 0004)
docs/
  evento/     # Rules, rubric, challenge docs, delivery CSV templates
  adr/        # Architecture decision records
  fluxos/     # Mermaid flows: passenger, operator, combined, agentic system
  video/      # 60 s demo video shown in the README, and its recording script
```

Rules:
- `apps/*` never import from other `apps/*`. Share code through `packages/*`.
- Source and time are shared by operator and passenger. Resolve them once per request with
  `apps/web/lib/relogio.ts::contextoDaConsulta` and pass the context (source + T) to domain
  functions. Reads and writes of events, incidents, reports and alerts filter by its `fonte`.
  Passenger clients never generate their own `t`. See ADR 0007 and ADR 0010.
- Environment variables live in Vercel. Commit only `.env.example`, never `.env*` with real values.
- Never commit the dataset. Large computation runs in code; the agent reads results through tools (ADR 0004).

## Design

All UI (site and pitch) follows the "Ascensão" identity (purple palette) in
`packages/brand/README.md`. Read it before touching UI.

- Import tokens with `@import "@repo/brand/tokens.css";` after Tailwind. Use the
  token utilities (`bg-ink`, `text-text`, `text-verde`, `bg-esmeralda`,
  `rounded-md`…) and the `.display`, `.kicker`, `.eyebrow`, `.btn-cta` classes.
  No raw hex in apps.
- Fonts: Montserrat + IBM Plex Mono via `next/font/google` (`--font-montserrat`,
  `--font-plex-mono`). No team logo: the product shows its name.
- Key rules: the accent (`--esmeralda`, purple) is shape, never text on light; flat (no shadow,
  gradient, glow); one emerald highlight per screen; PT-BR copy, no emoji.
- The pitch deck follows the interactive-deck template (`/do-fundo-do-poco-interactive-deck` skill).

## Commands

Run from repo root:

```bash
pnpm install                 # install all workspaces
pnpm dev                     # run all apps
pnpm --filter web dev        # run one app (web :3000, pitch :3001)
pnpm lint && pnpm build      # must pass before opening a PR
pnpm test                    # unit tests; agents run on a scripted mock model, free
pnpm test:live               # one real triage through AI Gateway (costs ~US$ 0.005)
pnpm data:fetch              # download + verify the event dataset into data/
pnpm replay:carregar [gps]   # GPS file, absolute path, any day (default: main case) → posicoes_replay (ADR 0008)
pnpm eventos:detectar        # run the detector, write entregas/eventos.csv (+ Neon if set)
pnpm entregas:exportar       # write entregas/eventos.csv + decisoes.csv from Neon
pnpm db:generate             # after editing packages/db/src/schema.ts
pnpm db:migrate              # apply migrations to Neon (production deploys do it automatically)
pnpm gtfs:load               # load the event GTFS into Neon (needs data:fetch)
pnpm gtfs:check              # row counts, sample queries, latency, GPS→GTFS link
pnpm rotas:check             # real route Central → Maracanã and its latency (< 1 s)
pnpm recorrencia:carregar     # detector over every GPS day in data/ → recurrence report (needs data:fetch)
pnpm trechos:build           # typical segment times from history arrivals (after gtfs:load)
pnpm trechos:check           # coverage and sample segments
pnpm eta:avaliar             # ETA score on the 5 solved examples (official script, no leakage)
pnpm entregas:previsoes      # write + check entregas/previsoes-caso-{principal,adicional}.csv
pnpm realtime:amostra        # opt-in: read the live SMTR bus/BRT feeds once, link to GTFS (internet)
```

Local env: `cd apps/web && vercel env pull .env.local` (Neon credentials).
Never edit the database by hand; change `schema.ts` and commit the migration.
Production deploys of `apps/web` apply pending migrations before `next build`
(`apps/web/vercel.json` → `scripts/build-vercel.sh`); a failed migration fails the
deploy. Preview deploys never migrate, because they share the production credentials.

Agents: every agent lives in `packages/agent`, takes its data source and trace
as parameters (no hidden globals), and gets a mock-model unit test. Tools are
read-only; writes happen in app code after the output is validated. Model IDs
come from `MODELS` in `packages/agent/src/models.ts`, never inline strings.

## Branches

- `main` is protected and always deployable. Vercel deploys it to production.
- Never commit directly to `main`. Every change goes through a Pull Request.
- Branch from latest `main`, named `<type>/<short-description>` in kebab-case:
  - `feat/login-page`
  - `fix/api-cors-headers`
  - `chore/setup-eslint`
- Keep branches short-lived (hours, not days). Rebase on `main` often: `git pull --rebase origin main`.
- Every PR gets a Vercel preview URL. Check it before merging.
- Merge with **squash** or **rebase**, then delete the branch.

## Commits

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <description>

[optional body: why, not what]
```

- **type**: `feat`, `fix`, `refactor`, `perf`, `style`, `test`, `docs`, `build`, `ci`, `chore`, `revert`
- **scope** (optional): `web`, `pitch`, `brand`, `db`, `agent`, `eta`, `api`, `shared`, `deps`, `config`
- **description**: imperative, lowercase, no period, ≤ 72 chars
- Breaking change: add `!` after type/scope (`feat(api)!: ...`) and a `BREAKING CHANGE:` footer

Examples:

```
feat(web): add sign-in form
fix(api): return 404 when project is missing
refactor(shared): extract date helpers
chore(deps): bump next to 15.1
```

### Atomic commits

- One logical change per commit. If the message needs "and", split it.
- Each commit should build and pass lint on its own.
- Don't mix refactors, formatting, and features in the same commit.
- Stage selectively (`git add -p`) instead of `git add .`.

## Pull Requests

- Title follows the same Conventional Commits format (it becomes the squash commit).
- Description: what changed, why, how to test, preview URL / screenshots for UI.
- Small PRs. At least 1 teammate review before merge.

## Notes for AI agents

- Follow the branch and commit rules above exactly. Never push to `main`.
- Make atomic commits as you go; don't bundle unrelated changes.
- Don't commit secrets, `.env` files, or build output.
- Run `pnpm lint && pnpm build` before declaring work done.
- Keep this file updated when structure or commands change.
