This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Login e contas de demonstração

Configure `BETTER_AUTH_SECRET` com um segredo aleatório de pelo menos 32 caracteres e `BETTER_AUTH_URL` com a origem do app. No Vercel, a URL de preview pode vir de `VERCEL_URL` quando `BETTER_AUTH_URL` não estiver definida. Use a origem pública do produto em produção.

Depois de configurar o Neon em `apps/web/.env.local`, rode `pnpm db:migrate` na raiz. Preencha as quatro variáveis `DEMO_*` de `.env.example` em `apps/web/.env.local` ou no ambiente do comando e execute `pnpm --filter web auth:seed`. Envie as credenciais de demonstração aos jurados por canal privado.

Em `/criar-conta`, o cadastro público cria uma conta de passageiro. Em `/entrar`, as contas de operador seguem para `/operador`. Um passageiro que abre `/operador` recebe HTTP 403.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Demonstração sincronizada

Operador e passageiros usam o mesmo relógio, sem configuração na URL. Abra
`/operador`, ajuste o horário e clique em **Retomar**; abra `/passageiro` em outra
aba para acompanhar. O indicador do passageiro sincroniza a cada 15 segundos;
chegadas e veículos atualizam a cada 15 segundos, e avisos a cada 30 segundos.
Para conferir um aviso, consulte um ponto ou linha afetado no passageiro.

**Voltar às 10:00** muda apenas o horário: decisões e avisos são preservados.
Antes das 10:01 ainda não há snapshot GPS. No fim da janela, volte o horário
pelo painel do operador. A navegação do passageiro não reinicia a simulação.

Para desenvolvimento, resolva T uma vez por requisição com `instanteDaConsulta`
de `lib/relogio.ts` e passe-o às funções de domínio. O parâmetro `t=<ISO>` das
APIs serve para consultas históricas explícitas; os clientes normais o omitem.
Execute `pnpm --filter web test` para verificar a resolução do tempo.
Veja [ADR 0007](../../docs/adr/0007-relogio-compartilhado.md).
