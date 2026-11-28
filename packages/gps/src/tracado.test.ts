import { describe, expect, it } from "vitest";
import { motivoVinculoInvalido, type TracadoGps } from "./tracado";

const tracado: TracadoGps = {
  linha: "007",
  pontos: [[-43.25, -22.9, 0], [-43.24, -22.9, 1_000]],
};
const posicao = { lat: -22.9, lon: -43.245, servico: "007" };

describe("motivoVinculoInvalido", () => {
  it("aceita um ônibus da linha próximo de um segmento entre dois vértices", () => {
    expect(motivoVinculoInvalido({ ...posicao, lat: -22.9009 }, tracado)).toBeNull();
  });

  it("remove o vínculo distante mesmo quando o serviço combina", () => {
    expect(motivoVinculoInvalido({ ...posicao, lat: -22.902 }, tracado)).toBe("longe_do_tracado");
  });

  it("exige um traçado existente e o código textual completo do serviço", () => {
    expect(motivoVinculoInvalido(posicao, undefined)).toBe("fora_do_gtfs");
    expect(motivoVinculoInvalido({ ...posicao, servico: "7" }, tracado)).toBe("servico_incompativel");
    expect(motivoVinculoInvalido({ ...posicao, servico: null }, tracado)).toBe("servico_incompativel");
  });
});
