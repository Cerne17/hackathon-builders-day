import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

// Local dev: `vercel env pull` writes the Neon credentials to apps/web/.env.local.
const localEnv = new URL("../../apps/web/.env.local", import.meta.url);
if (!process.env.DATABASE_URL_UNPOOLED && existsSync(localEnv)) {
  process.loadEnvFile(localEnv);
}

export default defineConfig({
  schema: "./src/schema.ts",
  out: "./migrations",
  dialect: "postgresql",
  // Migrations use the direct (unpooled) connection; the app uses the pooled one.
  dbCredentials: { url: process.env.DATABASE_URL_UNPOOLED ?? "" },
  strict: true,
  verbose: true,
});
