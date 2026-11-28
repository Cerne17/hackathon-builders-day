type Modal = "onibus" | "brt";
export const VIGENCIA_AVISO_AO_VIVO_MS = 60 * 60_000;

/** Only an operator decision creates an eligible publication. All times are UTC milliseconds. */
export type AvisoAoVivo = {
  id: string;
  fonte: "ao_vivo";
  gtfsSha256: string;
  modal: Modal;
  routeId: string;
  stopId: string | null;
  texto: string;
  decisao: "aceitou" | "ajustou" | "rejeitou";
  operadorId: string;
  decididoEm: number;
  vigenteDesde: number;
  vigenteAte: number;
  retiradoEm: number | null;
};

export function avisosAoVivoPublicos(
  avisos: readonly AvisoAoVivo[],
  consulta: { fonte: "ao_vivo"; gtfsSha256: string; instante: number; linhas: readonly { modal: Modal; routeId: string }[]; stopIds: readonly string[] },
) {
  const { instante: T } = consulta;
  const pares = new Set(consulta.linhas.map(({ modal, routeId }) => JSON.stringify([modal, routeId])));
  const stops = new Set(consulta.stopIds);
  return avisos.filter((a) =>
    a.fonte === consulta.fonte && a.gtfsSha256 === consulta.gtfsSha256 &&
    (a.decisao === "aceitou" || a.decisao === "ajustou") &&
    a.operadorId.trim() && a.texto.trim() && a.decididoEm <= T &&
    a.decididoEm <= a.vigenteDesde && a.vigenteDesde <= T && T < a.vigenteAte && Number.isFinite(a.vigenteAte) &&
    (a.retiradoEm === null || T < a.retiradoEm) &&
    pares.has(JSON.stringify([a.modal, a.routeId])) && (a.stopId === null || stops.has(a.stopId)),
  ).map(({ id, routeId, modal, stopId, texto, vigenteDesde, vigenteAte }) =>
    ({ id, routeId, modal, stopId, texto, vigenteDesde, vigenteAte }),
  );
}
