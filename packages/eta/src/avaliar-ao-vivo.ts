import type { FonteAoVivo } from "@repo/gps";
import type { EtaAoVivo } from "./ao-vivo";

type Linha = { fonte: FonteAoVivo; routeId: string };
type ChavePassagem = Linha & { idVeiculo: string; stopId: string; shapeId: string; gtfsSha256: string };
export type TentativaEtaAoVivo = ChavePassagem & { previstaEm: number; resultado: EtaAoVivo };
export type PassagemObservadaAoVivo = ChavePassagem & { observadaEm: number; recebidaEm: number };

const chave = (p: ChavePassagem) =>
  JSON.stringify([p.fonte, p.routeId, p.idVeiculo, p.stopId, p.shapeId, p.gtfsSha256]);

/** Evaluate already logged forecasts against later observations, without recomputing forecasts. */
export function avaliarEtaAoVivo(
  tentativas: readonly TentativaEtaAoVivo[],
  passagens: readonly PassagemObservadaAoVivo[],
  janela: { inicio: number; fim: number; horizonteMs: number },
) {
  const { inicio, fim, horizonteMs } = janela;
  if (![inicio, fim, horizonteMs].every(Number.isFinite) || fim <= inicio || horizonteMs <= 0) {
    throw new Error("A avaliação ao vivo exige período e horizonte válidos.");
  }
  const porPassagem = new Map<string, PassagemObservadaAoVivo[]>();
  for (const p of passagens) {
    if (p.observadaEm < inicio || p.recebidaEm < p.observadaEm || p.recebidaEm > fim) continue;
    const k = chave(p);
    const lista = porPassagem.get(k) ?? [];
    lista.push(p);
    porPassagem.set(k, lista);
  }
  for (const ps of porPassagem.values()) ps.sort((a, b) => a.observadaEm - b.observadaEm);

  const porLinha = new Map<string, Linha & {
    consultas: number; previsoes: number; semObservacao: number; censuradas: number;
    somaErroAbsolutoS: number; avaliadas: number; dentroDaFaixa: number;
  }>();
  for (const t of tentativas) {
    if (t.previstaEm < inicio || t.previstaEm >= fim) continue;
    const k = JSON.stringify([t.fonte, t.routeId]);
    const linha = porLinha.get(k) ?? {
      fonte: t.fonte, routeId: t.routeId, consultas: 0, previsoes: 0, semObservacao: 0,
      censuradas: 0, somaErroAbsolutoS: 0, avaliadas: 0, dentroDaFaixa: 0,
    };
    porLinha.set(k, linha);
    linha.consultas++;
    if (t.resultado.estado !== "previsto") continue;
    linha.previsoes++;
    if (t.previstaEm + horizonteMs > fim) {
      linha.censuradas++;
      continue;
    }
    const { chegada, min, max } = t.resultado.previsao;
    const p = porPassagem.get(chave(t))?.find((p) => p.observadaEm > t.previstaEm && p.observadaEm <= t.previstaEm + horizonteMs);
    if (!p) {
      linha.semObservacao++;
      continue;
    }
    linha.avaliadas++;
    linha.somaErroAbsolutoS += Math.abs(chegada - p.observadaEm) / 1000;
    if (p.observadaEm >= min && p.observadaEm <= max) linha.dentroDaFaixa++;
  }
  return {
    ...janela,
    linhas: [...porLinha.values()].map(({ somaErroAbsolutoS, ...l }) => ({
      ...l,
      cobertura: l.previsoes / l.consultas,
      erroAbsolutoMedioS: l.avaliadas ? somaErroAbsolutoS / l.avaliadas : null,
      coberturaDaFaixa: l.avaliadas ? l.dentroDaFaixa / l.avaliadas : null,
    })),
  };
}
