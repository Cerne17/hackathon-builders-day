import { describe, expect, it } from "vitest";
import { novoFavorito, removerFavorito } from "./conta";

describe("account schemas", () => {
  it("accepts a stop or a line favorite and trims the label", () => {
    expect(novoFavorito.parse({ tipo: "linha", ref: "371", rotulo: "  371 · Leblon " })).toEqual({
      tipo: "linha",
      ref: "371",
      rotulo: "371 · Leblon",
    });
    expect(novoFavorito.safeParse({ tipo: "ponto", ref: "4128O00171C0", rotulo: "Praça XV" }).success).toBe(true);
  });

  it("rejects unknown types, empty labels and refs outside the id charset", () => {
    expect(novoFavorito.safeParse({ tipo: "rota", ref: "371", rotulo: "x" }).success).toBe(false);
    expect(novoFavorito.safeParse({ tipo: "linha", ref: "371", rotulo: "   " }).success).toBe(false);
    expect(novoFavorito.safeParse({ tipo: "ponto", ref: "a,b", rotulo: "x" }).success).toBe(false);
    expect(removerFavorito.safeParse({ tipo: "ponto", ref: "x; drop" }).success).toBe(false);
  });
});
