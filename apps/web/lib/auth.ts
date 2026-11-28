import { authAccount, authSession, authUser, authVerification, createDb } from "@repo/db";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth/minimal";

function configurarAuth() {
  return betterAuth({
    baseURL: process.env.BETTER_AUTH_URL || (process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`) || undefined,
    database: drizzleAdapter(createDb(), {
      provider: "pg",
      schema: { user: authUser, session: authSession, account: authAccount, verification: authVerification },
    }),
    emailAndPassword: { enabled: true },
    user: {
      additionalFields: {
        papel: { type: ["passageiro", "operador"], defaultValue: "passageiro", input: false },
      },
    },
  });
}

let auth: ReturnType<typeof configurarAuth> | undefined;

export function getAuth() {
  return (auth ??= configurarAuth());
}
