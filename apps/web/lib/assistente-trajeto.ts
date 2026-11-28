import { type TrajetoDados, planejarTrajeto, rastroNoBanco } from "@repo/agent";
import { createDb } from "@repo/db";
import { lugar } from "@repo/shared";
import { buscarPontosPorNome, chegadasDoPonto, planejarRotas } from "./consultas-passageiro";
import { contextoDaConsulta } from "./relogio";

type PedidoTrajeto = {
  pergunta: string;
  origem: string;
  chegarAte?: string;
  destino?: string;
  t?: string;
};

export async function consultarTrajeto({ t, ...pedido }: PedidoTrajeto) {
  const db = createDb();
  const { instante: T, fonte, gtfsVersao } = await contextoDaConsulta(db, t);
  const dados: TrajetoDados = {
    instante: () => T,
    buscarLugar: (texto) => buscarPontosPorNome(db, texto),
    async planejarRotas({ de, para, k }) {
      const a = lugar.safeParse(de);
      const b = lugar.safeParse(para);
      if (!a.success || !b.success) return null;
      return planejarRotas(db, { de: a.data, para: b.data, T, fonte, gtfsVersao, k });
    },
    async proximosOnibus(stopId) {
      const r = await chegadasDoPonto(db, stopId, T);
      return r && { ponto: r.ponto, chegadas: r.chegadas };
    },
  };
  const resultado = await planejarTrajeto({ ...pedido, dados, rastro: rastroNoBanco(db) });
  return { instante: new Date(T).toISOString(), resultado };
}
