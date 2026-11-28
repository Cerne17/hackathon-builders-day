/** Recurrence report data (#61): the detector's events on every available Saturday. */
import { type Db, gtfsStops, inArray, recorrenciaEventos } from "@repo/db";
import { recorrencias } from "@repo/incidentes";

export async function relatorioDeRecorrencia(db: Db) {
  const rows = await db
    .select({
      dia: recorrenciaEventos.dia,
      tipo: recorrenciaEventos.tipo,
      servico: recorrenciaEventos.servico,
      stopId: recorrenciaEventos.stopId,
      detectadoEm: recorrenciaEventos.detectadoEm,
    })
    .from(recorrenciaEventos);
  const dias = [...new Set(rows.map((r) => r.dia))].sort();
  const stopIds = [...new Set(rows.map((r) => r.stopId).filter((x): x is string => !!x))];
  const nomes = new Map<string, string>();
  // Stop names in chunks: the list can be a few thousand ids.
  for (let i = 0; i < stopIds.length; i += 1000) {
    const parte = await db
      .select({ stopId: gtfsStops.stopId, nome: gtfsStops.stopName })
      .from(gtfsStops)
      .where(inArray(gtfsStops.stopId, stopIds.slice(i, i + 1000)));
    for (const p of parte) nomes.set(p.stopId, p.nome);
  }
  const lista = recorrencias(
    rows.map((r) => {
      const local = new Date(r.detectadoEm.getTime() - 3 * 3_600_000);
      return { dia: r.dia, tipo: r.tipo, servico: r.servico, stopId: r.stopId, minutoLocal: local.getUTCHours() * 60 + local.getUTCMinutes() };
    }),
    dias,
    (id) => nomes.get(id) ?? id,
  );
  return { dias, eventos: rows.length, recorrencias: lista.map((r) => ({ ...r, nomePonto: r.stopId ? (nomes.get(r.stopId) ?? r.stopId) : null })) };
}
