import { describe, expect, it } from "vitest";
import { detectarAoVivo, type ColetaDetectorAoVivo } from "./ao-vivo";
import { gtfsDeTeste, MIN, pos, T0 } from "./fixtures";

const gtfsSha256 = "a".repeat(64);
const contexto = {
  gtfs: gtfsDeTeste(), fonte: "onibus", gtfsSha256,
  ate: T0 + 16 * MIN + 1, processadoAte: null,
} as const;

function amostra(overrides: { vinculo?: "sem_vinculo"; erroNoMinuto?: number } = {}): ColetaDetectorAoVivo[] {
  return Array.from({ length: 16 }, (_, i) => {
    const minuto = i + 1;
    const recebidaEm = T0 + minuto * MIN;
    const fora = minuto >= 12;
    const movida = pos("onibus:A", recebidaEm - 10_000, fora ? 1_000 + (minuto - 12) * 160 : 1_000, { norteM: fora ? 420 : 0 });
    const base = { fonte: "onibus", gtfsSha256, recebidaEm } as const;
    if (minuto === overrides.erroNoMinuto) return { ...base, estado: "indisponivel" };
    return {
      ...base,
      estado: "atual",
      leituras: [{
        posicao: { ...movida, recebidoEm: recebidaEm },
        vinculo: overrides.vinculo ?? (fora ? "candidato_desvio" : "confirmado"),
      }],
    };
  });
}

describe("detecção ao vivo", () => {
  it("usa a coleta persistida para repetir o mesmo evento e não reemitir após reinício", () => {
    const coletas = amostra();
    const resultado = detectarAoVivo(contexto, coletas);
    expect(resultado.estado).toBe("atual");
    expect(resultado.eventos).toHaveLength(1);
    expect(resultado.eventos[0]).toMatchObject({ tipo: "desvio", idVeiculo: "onibus:A" });
    expect(resultado.eventos[0].evidencia).toContain(gtfsSha256);
    expect(detectarAoVivo(contexto, [...coletas].reverse()).eventos).toEqual(resultado.eventos);
    expect(detectarAoVivo({ ...contexto, processadoAte: resultado.processadoAte }, coletas).eventos).toEqual([]);
  });

  it("reinicia o aquecimento após falha e ignora posições sem vínculo", () => {
    expect(detectarAoVivo(contexto, amostra({ erroNoMinuto: 11 }))).toMatchObject({ estado: "aquecendo", eventos: [] });
    expect(detectarAoVivo(contexto, amostra({ vinculo: "sem_vinculo" })).eventos).toEqual([]);
    expect(detectarAoVivo({ ...contexto, fonte: "brt" }, amostra())).toMatchObject({ estado: "indisponivel", eventos: [] });
    expect(detectarAoVivo({ ...contexto, gtfsSha256: "b".repeat(64) }, amostra())).toMatchObject({ estado: "indisponivel", eventos: [] });
  });
});
