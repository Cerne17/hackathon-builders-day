import { dadosDoBanco, dadosMonitorDoBanco } from "@repo/agent";
import type { Db } from "@repo/db";
import type { ContextoOperacao } from "@repo/shared";
import { leituraPosicoes } from "./posicoes";

/** Tools inherit the request's source and upper time bound; they cannot change it. */
export function dadosOperacao(db: Db, c: ContextoOperacao) {
  const escopo = { fonte: c.fonte, ate: c.instante };
  return { ...dadosDoBanco(db, escopo), ...dadosMonitorDoBanco(db, escopo, async (filtro, desde, ate) => {
    const instante = Math.min(c.instante, Date.parse(ate));
    const linhas = await leituraPosicoes(db).trilhas({ ...c, instante }, Math.max(instante - 30 * 60_000, Date.parse(desde)), "todos", filtro);
    return linhas.map(p => ({ ...p, instante: p.instante.toISOString(), registradoEm: p.registradoEm.toISOString() }));
  }) };
}
