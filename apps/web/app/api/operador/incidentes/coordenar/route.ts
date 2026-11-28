import { dadosDoBanco, dadosMonitorDoBanco, investigarETriar, rastroNoBanco } from "@repo/agent";
import { createDb, triagens } from "@repo/db";
import { coordenar, repositorioNoInstante } from "@repo/incidentes";
import { repositorioDoBanco } from "@repo/incidentes/db";
import { contextoDaConsulta } from "@/lib/relogio";
import { exigirOperador } from "@/lib/sessao";

// Each incident runs two agent loops (~20 s measured). The coordinator runs
// them concurrently, so the batch takes about one incident's time.
export const maxDuration = 60;
const TRIAGENS_POR_EXECUCAO = 3;

/**
 * POST /api/operador/incidentes/coordenar
 * Groups ungrouped events into incidents, then runs the Line Monitor and the
 * triage agent (Monitor → Triagem, two models) on the representative event of
 * each open incident (highest priority first, up to TRIAGENS_POR_EXECUCAO)
 * and stores the `triagens` row. Incidents left untriaged stay `aberto` and
 * are picked up by the next call. Only events detected up to the simulated
 * clock are grouped and triaged (availability rule, #56).
 */
export async function POST(req: Request) {
  const negado = await exigirOperador(req);
  if (negado) return negado;

  const db = createDb();
  const { fonte, instante } = await contextoDaConsulta(db);
  const dados = { ...dadosDoBanco(db, fonte), ...dadosMonitorDoBanco(db, fonte) };
  const rastro = rastroNoBanco(db);

  const resultado = await coordenar({
    repo: repositorioNoInstante(repositorioDoBanco(db, fonte), instante),
    limiteTriagens: TRIAGENS_POR_EXECUCAO,
    async triar(idEvento) {
      const { monitor, triagem: r } = await investigarETriar({ idEvento, dados, rastro });
      await db.insert(triagens).values({
        idEvento,
        modeloTriagem: r.model,
        confiancaTriagem: r.triagem.confianca,
        recomendacao: r.triagem.recomendacao,
        textoSugerido: r.triagem.textoSugerido,
        justificativa: r.triagem.justificativa,
        runId: r.runId,
        monitorRunId: monitor.runId,
      });
    },
  });

  return Response.json(resultado);
}
