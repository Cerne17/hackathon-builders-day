import { dadosDoBanco, dadosMonitorDoBanco } from "@repo/agent";
import type { Db } from "@repo/db";
import type { ContextoOperacao } from "@repo/shared";
import { leituraPosicoes } from "./posicoes";
export function dadosOperacao(db: Db, c: ContextoOperacao, smtr?: { versao: string; modal: "onibus" | "brt"; routeId: string }) {
  return { ...dadosDoBanco(db, c.fonte, smtr), ...dadosMonitorDoBanco(db, c.fonte, async (filtro, desde, ate) => {
    const instante = Math.min(c.instante, Date.parse(ate));
    const ps = await leituraPosicoes(db).trilhas({ ...c, instante }, Math.max(instante - 1_800_000, Date.parse(desde)), "todos",
      { ...filtro, modal: smtr?.modal, routeId: smtr?.routeId });
    return ps.map(p => ({ ...p, instante: p.instante.toISOString(), registradoEm: p.registradoEm.toISOString() }));
  }, smtr) };
}
