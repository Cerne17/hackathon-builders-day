import type { decisoes, eventos, triagens } from "@repo/db/schema";

/**
 * Delivery CSVs (docs/evento/mobilidade/modelos/): `eventos.csv` (level 2)
 * and `decisoes.csv` (level 3). Column order is exactly the templates'.
 */
export const COLUNAS_EVENTOS = [
  "id_evento",
  "detectado_em",
  "tipo",
  "servico",
  "id_veiculo",
  "stop_id",
  "descricao",
  "evidencia",
  "confianca",
  "modelo_detector",
] as const;

export const COLUNAS_DECISOES = [
  "id_evento",
  "avaliado_em",
  "modelo_triagem",
  "confianca_triagem",
  "recomendacao",
  "texto_sugerido",
  "justificativa",
  "decisao_humana",
  "operador",
  "decidido_em",
  "texto_final",
] as const;

type Evento = Omit<typeof eventos.$inferSelect, "fonte">;
type Triagem = typeof triagens.$inferSelect;
type Decisao = Omit<typeof decisoes.$inferSelect, "vigenciaInicio" | "vigenciaFim" | "retiradoEm">;
type Celula = string | number | Date | null | undefined;

/** ISO 8601 in UTC with `Z`, to the second (`2026-01-03T14:08:40Z`). */
export function isoUtc(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** Confidence as in the templates: two decimals (`0.80`). */
export function formatarConfianca(c: number): string {
  return c.toFixed(2);
}

/**
 * Free-text columns. The templates always quote them when non-empty, so we
 * do too and the files match the templates byte for byte.
 */
export const COLUNAS_TEXTO = new Set([
  "descricao",
  "evidencia",
  "texto_sugerido",
  "justificativa",
  "texto_final",
]);

/**
 * RFC 4180 cell: empty for null; quoted when `aspas` is set or the value has
 * a comma, quote or line break; inner quotes doubled.
 */
export function escaparCsv(v: Celula, aspas = false): string {
  if (v === null || v === undefined || v === "") return "";
  const s = v instanceof Date ? isoUtc(v) : String(v);
  return aspas || /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Whole CSV file: header plus rows, `\n` line endings, trailing newline. */
export function gerarCsv(colunas: readonly string[], linhas: Record<string, Celula>[]): string {
  const out = [colunas.join(",")];
  for (const l of linhas) {
    out.push(colunas.map((c) => escaparCsv(l[c], COLUNAS_TEXTO.has(c))).join(","));
  }
  return out.join("\n") + "\n";
}

export function linhaEvento(e: Evento): Record<(typeof COLUNAS_EVENTOS)[number], Celula> {
  return {
    id_evento: e.idEvento,
    detectado_em: isoUtc(e.detectadoEm),
    tipo: e.tipo,
    servico: e.servico,
    id_veiculo: e.idVeiculo,
    stop_id: e.stopId,
    descricao: e.descricao,
    evidencia: e.evidencia,
    confianca: formatarConfianca(e.confianca),
    modelo_detector: e.modeloDetector,
  };
}

export function linhaDecisao(
  t: Triagem,
  d: Decisao | null,
): Record<(typeof COLUNAS_DECISOES)[number], Celula> {
  return {
    id_evento: t.idEvento,
    avaliado_em: isoUtc(t.avaliadoEm),
    modelo_triagem: t.modeloTriagem,
    confianca_triagem: formatarConfianca(t.confiancaTriagem),
    recomendacao: t.recomendacao,
    texto_sugerido: t.textoSugerido,
    justificativa: t.justificativa,
    decisao_humana: d?.decisaoHumana,
    operador: d?.operador,
    decidido_em: d ? isoUtc(d.decididoEm) : null,
    texto_final: d?.textoFinal,
  };
}

/**
 * `decisoes.csv` rows: one per triaged event, in event order. When an event
 * was triaged more than once, the row uses its latest triage that got a human
 * decision (else its latest triage), with that triage's latest decision.
 * Events never triaged are left out (nothing to report at level 3).
 */
export function linhasDecisoes(evs: Evento[], tris: Triagem[], decs: Decisao[]) {
  const ultimaDecisao = new Map<string, Decisao>();
  for (const d of decs) {
    const atual = ultimaDecisao.get(d.triagemId);
    if (!atual || d.decididoEm > atual.decididoEm) ultimaDecisao.set(d.triagemId, d);
  }
  const escolhida = new Map<string, Triagem>();
  for (const t of tris) {
    const atual = escolhida.get(t.idEvento);
    const chave = (x: Triagem) => [ultimaDecisao.has(x.id) ? 1 : 0, x.avaliadoEm.getTime()] as const;
    if (!atual) {
      escolhida.set(t.idEvento, t);
      continue;
    }
    const [da, ta] = chave(atual);
    const [dn, tn] = chave(t);
    if (dn > da || (dn === da && tn > ta)) escolhida.set(t.idEvento, t);
  }
  return ordenarEventos(evs)
    .filter((e) => escolhida.has(e.idEvento))
    .map((e) => {
      const t = escolhida.get(e.idEvento)!;
      return linhaDecisao(t, ultimaDecisao.get(t.id) ?? null);
    });
}

/** Events by detection time, then id, so exports are stable. */
export function ordenarEventos(evs: Evento[]): Evento[] {
  return [...evs].sort(
    (a, b) => a.detectadoEm.getTime() - b.detectadoEm.getTime() || a.idEvento.localeCompare(b.idEvento),
  );
}

/** Not part of the event's templates: actions the operator took beyond the decision. */
export const COLUNAS_ACOES = ["id_evento", "decidido_em", "operador", "decisao_humana", "acao"] as const;

/**
 * `acoes-operador.csv`: one row per human decision that also notified the bus
 * company (simulated, ADR 0006 row 8). Kept out of `decisoes.csv`, which must
 * match `modelo-decisoes.csv` byte for byte.
 */
export function linhasAcoes(tris: Triagem[], decs: Decisao[], notificadas: ReadonlySet<string>) {
  const porId = new Map(tris.map((t) => [t.id, t]));
  return decs
    .filter((d) => notificadas.has(d.triagemId) && porId.has(d.triagemId))
    .sort((a, b) => a.decididoEm.getTime() - b.decididoEm.getTime())
    .map((d) => ({
      id_evento: porId.get(d.triagemId)!.idEvento,
      decidido_em: isoUtc(d.decididoEm),
      operador: d.operador,
      decisao_humana: d.decisaoHumana,
      acao: "notificou_operadora",
    }));
}

/** Both delivery files from the three tables, ready to write. */
export function gerarEntregas(evs: Evento[], tris: Triagem[], decs: Decisao[]) {
  return {
    eventosCsv: gerarCsv(COLUNAS_EVENTOS, ordenarEventos(evs).map(linhaEvento)),
    decisoesCsv: gerarCsv(COLUNAS_DECISOES, linhasDecisoes(evs, tris, decs)),
  };
}
