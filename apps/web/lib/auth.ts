import { createHash } from "node:crypto";
import { authAccount, authSession, authUser, authVerification, createDb } from "@repo/db";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth/minimal";

/**
 * Session signing secret. `BETTER_AUTH_SECRET` wins when set. Otherwise it is
 * derived from `DATABASE_URL`, which every deploy already has (Neon
 * integration) and which is just as secret: whoever holds it can already read
 * and write the session table. Stable across deploys, so sessions survive a
 * redeploy. Without either, Better Auth refuses to run in production (#54).
 */
function segredo(): string | undefined {
  if (process.env.BETTER_AUTH_SECRET) return process.env.BETTER_AUTH_SECRET;
  const db = process.env.DATABASE_URL;
  return db ? createHash("sha256").update(`better-auth-secret:${db}`).digest("base64url") : undefined;
}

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
    secret: segredo(),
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
