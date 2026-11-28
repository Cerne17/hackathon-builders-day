import { createHash } from "node:crypto";

/**
 * Server secret. `BETTER_AUTH_SECRET` wins when set. Otherwise it is derived
 * from `DATABASE_URL`, which every deploy already has (Neon integration) and
 * which is just as secret: whoever holds it can already read and write the
 * session table. Stable across deploys, so sessions survive a redeploy (#54).
 */
export function segredoDoServidor(): string | undefined {
  if (process.env.BETTER_AUTH_SECRET) return process.env.BETTER_AUTH_SECRET;
  const db = process.env.DATABASE_URL;
  return db ? createHash("sha256").update(`better-auth-secret:${db}`).digest("base64url") : undefined;
}
