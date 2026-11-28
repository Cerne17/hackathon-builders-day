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

Para desenvolvimento, resolva o contexto (fonte e T) uma vez por requisição com
`contextoDaConsulta` de `lib/relogio.ts` e passe-o às funções de domínio. O
parâmetro `t=<ISO>` das APIs serve para consultas históricas explícitas; os
clientes normais o omitem. Execute `pnpm --filter web test` para verificar a
resolução do tempo nos dois modos. Veja [ADR 0007](../../docs/adr/0007-relogio-compartilhado.md)
e [ADR 0010](../../docs/adr/0010-contexto-de-operacao.md).

## Bot do Telegram

O bot recebe pedidos de trajeto em conversas privadas e usa o mesmo planejador,
relógio de demonstração e avisos do app. Ele não assume a partida: com só o
destino (`Quero ir ao Maracanã`) pergunta de onde a pessoa vai sair; com a
localização compartilhada pergunta o destino. `Da Praça Tiradentes para o
Maracanã até 11:30` resolve tudo numa mensagem. As perguntas usam a resposta
do Telegram (`reply_to_message`), então o servidor não guarda estado da conversa.

1. Crie o bot no [BotFather](https://t.me/BotFather) e guarde o token como
   `TELEGRAM_BOT_TOKEN` no ambiente local usado para registrar o webhook.
2. Gere um segredo distinto com `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`.
   Configure `TELEGRAM_WEBHOOK_SECRET` no ambiente local e no deploy web do Vercel.
3. Após o deploy, registre o webhook a partir da raiz do repositório. Use uma
   URL HTTPS pública com acesso ao Neon e ao AI Gateway.

   ```sh
   node --env-file-if-exists=apps/web/.env.local apps/web/scripts/telegram-webhook.mjs https://1565.cerne.pro
   ```

4. Abra o bot no Telegram, envie `/start` e teste um pedido de trajeto.
   O `/start` mostra atalhos de exemplo; destino ambíguo vira botões, e a rota
   traz o botão "Abrir no app". Os toques nos botões chegam como
   `callback_query`: rode de novo o passo 3 sempre que o script mudar.
   Com `TELEGRAM_BOT_TOKEN` também no deploy, o botão tocado para de carregar na hora.
   Com o token no deploy, a rota encontrada também chega com um mapa (PNG com
   tiles do OpenStreetMap, partida A, chegada B, ônibus em linha cheia e
   caminhada pontilhada), enviado logo depois das etapas. Sem o token, só o texto.
   Cada bot tem um webhook ativo. Use bots separados para demo e testes.

O webhook pode ser validado localmente com `pnpm --filter web test`.
