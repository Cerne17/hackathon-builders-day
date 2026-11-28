import { investigarETriar, rastroNoBanco } from "@repo/agent";
import { createDb, triagens } from "@repo/db";
import { coordenar, repositorioNoInstante } from "@repo/incidentes";
import { repositorioDoBanco } from "@repo/incidentes/db";
import { contextoDaConsulta, validarContexto } from "@/lib/relogio";
import { dadosDoIncidente } from "@/lib/dados-incidentes-smtr";
import { detectarIncidentesSmtr } from "@/lib/incidentes-smtr";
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
  const contexto = await contextoDaConsulta(db);
  const conflito = validarContexto(req, contexto);
  if (conflito) return conflito;
  const { fonte, instante } = contexto;
  if (fonte === "ao_vivo" && !contexto.gtfsVersao) {
    return Response.json({ erro: "Catálogo ao vivo indisponível." }, { status: 409 });
  }
  await detectarIncidentesSmtr(db, contexto);
  const rastro = rastroNoBanco(db, contexto);

  const resultado = await coordenar({
    repo: repositorioNoInstante(repositorioDoBanco(db, fonte, contexto.gtfsVersao), instante),
    limiteTriagens: fonte === "ao_vivo" ? 1 : TRIAGENS_POR_EXECUCAO,
    async triar(idEvento) {
      const dados = await dadosDoIncidente(db, contexto, idEvento);
      if (!dados) throw new Error("Dados do incidente não correspondem ao catálogo em operação.");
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
