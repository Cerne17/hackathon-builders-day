# Decisões de arquitetura (ADRs)

Cada decisão relevante de stack ou de design vira um arquivo curto aqui:
contexto, decisão, consequências. Agentes e pessoas leem isto antes de
propor mudança estrutural; mudar uma decisão = novo ADR que substitui o antigo.

| # | Decisão | Status |
| --- | --- | --- |
| [0001](0001-monorepo-vercel.md) | Monorepo pnpm, um projeto Vercel por app | Aceita |
| [0002](0002-neon-drizzle.md) | Neon Postgres + Drizzle, schema como código | Aceita |
| [0003](0003-agente-ia.md) | Agente com AI SDK, ferramentas tipadas e humano no laço | Aceita |
| [0004](0004-dados-e-computacao.md) | Código calcula, agente decide; dataset fora do git | Aceita |
| [0005](0005-desenvolvimento-agentico.md) | Práticas para desenvolvimento com agentes | Aceita |
| [0006](0006-escopo-da-poc.md) | Escopo da POC e evolução da solução (usuários A e B) | Aceita |
| [0007](0007-relogio-compartilhado.md) | Um relógio compartilhado para a demonstração | Aceita |
| [0008](0008-qualquer-dia-e-horario.md) | Qualquer dia da semana e qualquer horário | Aceita |
| [0009](0009-telegram.md) | Telegram como canal da demo de trajetos | Aceita |
| [0010](0010-contexto-de-operacao.md) | Contexto de operação: fonte e instante resolvidos juntos | Aceita |

| [0011](0011-coleta-smtr.md) | Coleta persistente e compartilhada da SMTR | Proposta |

Modelo para um ADR novo: copie qualquer um e troque o número.
