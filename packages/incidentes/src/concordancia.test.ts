import { describe, expect, it } from "vitest";
import { concordancia, publicaAviso } from "./concordancia";

describe("concordancia", () => {
  it("counts accepted and adjusted as agreement", () => {
    const c = concordancia([
      { recomendacao: "avisar", decisao: "aceitou" },
      { recomendacao: "avisar", decisao: "ajustou" },
      { recomendacao: "nao_avisar", decisao: "rejeitou" },
      { recomendacao: "nao_avisar", decisao: "aceitou" },
    ]);
    expect(c).toEqual({ total: 4, aceitou: 2, ajustou: 1, rejeitou: 1, taxa: 0.75 });
  });

  it("is null without decisions", () => {
    expect(concordancia([]).taxa).toBeNull();
  });
});

describe("publicaAviso", () => {
  it("publishes accepted warnings and adjusted texts only", () => {
    expect(publicaAviso({ recomendacao: "avisar", decisao: "aceitou" })).toBe(true);
    expect(publicaAviso({ recomendacao: "nao_avisar", decisao: "aceitou" })).toBe(false);
    expect(publicaAviso({ recomendacao: "nao_avisar", decisao: "ajustou" })).toBe(true);
    expect(publicaAviso({ recomendacao: "avisar", decisao: "rejeitou" })).toBe(false);
  });
});
