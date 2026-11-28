import { authAccount, authSession, authUser, authVerification, createDb } from "@repo/db";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth/minimal";
import { segredoDoServidor } from "./segredo";

const https = (host: string | undefined) => (host ? `https://${host}` : undefined);

/**
 * Public URL. In production prefer the project's production domain
 * (1565.cerne.pro) over the per-deploy `*.vercel.app` URL.
 */
function urlBase(): string | undefined {
  if (process.env.BETTER_AUTH_URL) return process.env.BETTER_AUTH_URL;
  if (process.env.VERCEL_ENV === "production") {
    return https(process.env.VERCEL_PROJECT_PRODUCTION_URL) ?? https(process.env.VERCEL_URL);
  }
  return https(process.env.VERCEL_BRANCH_URL) ?? https(process.env.VERCEL_URL);
}

/** Every address this deploy answers on, so sign-in works from any of them. */
function origensConfiaveis(): string[] {
  return [
    process.env.BETTER_AUTH_URL,
    https(process.env.VERCEL_PROJECT_PRODUCTION_URL),
    https(process.env.VERCEL_BRANCH_URL),
    https(process.env.VERCEL_URL),
  ].filter((o): o is string => !!o);
}

function configurarAuth() {
  return betterAuth({
    secret: segredoDoServidor(),
    baseURL: urlBase(),
    trustedOrigins: origensConfiaveis(),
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
