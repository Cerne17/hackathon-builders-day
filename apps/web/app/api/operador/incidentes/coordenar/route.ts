import { dadosDoBanco, rastroNoBanco, triarEvento } from "@repo/agent";
import { createDb, triagens } from "@repo/db";
import { coordenar } from "@repo/incidentes";
import { repositorioDoBanco } from "@repo/incidentes/db";
import { exigirOperador } from "@/lib/sessao";

// Each triage is several model calls; keep the batch inside the time limit.
export const maxDuration = 60;
const TRIAGENS_POR_EXECUCAO = 3;

/**
 * POST /api/operador/incidentes/coordenar
 * Groups ungrouped events into incidents, then triages the most confident
 * event of each new incident (highest priority first, up to
 * TRIAGENS_POR_EXECUCAO) and stores the `triagens` row like /api/triagem.
 * Incidents left untriaged stay `aberto`.
 */
export async function POST(req: Request) {
  const negado = await exigirOperador(req);
  if (negado) return negado;

  const db = createDb();
  const dados = dadosDoBanco(db);
  const rastro = rastroNoBanco(db);

  const resultado = await coordenar({
    repo: repositorioDoBanco(db),
    limiteTriagens: TRIAGENS_POR_EXECUCAO,
    async triar(idEvento) {
      const r = await triarEvento({ idEvento, dados, rastro });
      await db.insert(triagens).values({
        idEvento,
        modeloTriagem: r.model,
        confiancaTriagem: r.triagem.confianca,
        recomendacao: r.triagem.recomendacao,
        textoSugerido: r.triagem.textoSugerido,
        justificativa: r.triagem.justificativa,
        runId: r.runId,
      });
    },
  });

  return Response.json(resultado);
}
