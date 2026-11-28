/**
 * Live smoke test against AI Gateway. Spends a fraction of a cent.
 * Skipped unless LIVE_AI=1:  pnpm --filter @repo/agent test:live
 * Needs credentials: `vercel env pull .env.local` in apps/web (VERCEL_OIDC_TOKEN).
 */
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rastroEmMemoria } from "./rastro";
import { dadosEmMemoria } from "./testes/fixtures";
import { triarEvento } from "./triagem/agente";
import { MODELS } from "./models";

const env = new URL("../../../apps/web/.env.local", import.meta.url);
if (process.env.LIVE_AI && existsSync(env)) process.loadEnvFile(env);

describe.runIf(process.env.LIVE_AI)("triagem com modelo real (AI Gateway)", () => {
  it(`roda ${MODELS.triagem}, chama ferramentas e devolve triagem válida`, async () => {
    const dados = dadosEmMemoria();
    const { rastro, runs } = rastroEmMemoria();

    const r = await triarEvento({ idEvento: "ev-0001", dados, rastro });

    console.log(JSON.stringify({ triagem: r.triagem, chamadas: dados.chamadas }, null, 2));
    expect(dados.chamadas).toContain("buscarEvento:ev-0001");
    expect(["avisar", "nao_avisar"]).toContain(r.triagem.recomendacao);
    expect(runs.get(r.runId)!.status).toBe("succeeded");
  }, 60_000);
});
