import { describe, expect, it } from "vitest";
import { avisosAoVivoPublicos, type AvisoAoVivo } from "./avisos-ao-vivo";

const aviso: AvisoAoVivo = {
  id: "aviso", fonte: "ao_vivo", gtfsSha256: "a".repeat(64), modal: "onibus", routeId: "R1",
  stopId: "A", texto: "Desvio confirmado", operadorId: "op", decisao: "ajustou",
  decididoEm: 100, vigenteDesde: 110, vigenteAte: 200, retiradoEm: null,
};
const contexto = {
  fonte: "ao_vivo", gtfsSha256: aviso.gtfsSha256, instante: 150,
  linhas: [{ modal: "onibus", routeId: "R1" }], stopIds: ["A"],
} as const;

describe("avisos ao vivo", () => {
  it("publica a decisão aprovada apenas para modal, linha, ponto e catálogo correspondentes", () => {
    expect(avisosAoVivoPublicos([aviso], contexto)).toEqual([{
      id: "aviso", modal: "onibus", routeId: "R1", stopId: "A", texto: "Desvio confirmado",
      vigenteDesde: 110, vigenteAte: 200,
    }]);
    expect(avisosAoVivoPublicos([aviso], { ...contexto, linhas: [{ modal: "brt", routeId: "R1" }] })).toEqual([]);
    expect(avisosAoVivoPublicos([aviso], { ...contexto, stopIds: ["B"] })).toEqual([]);
    expect(avisosAoVivoPublicos([aviso], { ...contexto, gtfsSha256: "b".repeat(64) })).toEqual([]);
  });

  it("bloqueia rejeição, decisão sem operador, expirado e retirado", () => {
    expect(avisosAoVivoPublicos([
      { ...aviso, operadorId: "" },
      { ...aviso, decisao: "rejeitou" },
      { ...aviso, retiradoEm: contexto.instante },
      { ...aviso, vigenteAte: contexto.instante },
      { ...aviso, vigenteDesde: contexto.instante + 1 },
    ], contexto)).toEqual([]);
  });
});
