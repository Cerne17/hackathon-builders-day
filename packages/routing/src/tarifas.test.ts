import { describe, expect, it } from "vitest";
import { precoDaRota, tarifaDaLinha } from "./tarifas";

describe("precoDaRota", () => {
  it("cobra R$ 5,00 numa linha comum", () => {
    expect(precoDaRota([{ linha: "629", embarqueS: 0 }])).toMatchObject({ reais: 5, soBilheteUnico: true });
  });

  it("dá a segunda passagem do Bilhete Único de graça, e cobra a terceira", () => {
    const r = precoDaRota([
      { linha: "474", embarqueS: 0 },
      { linha: "455", embarqueS: 1800 },
      { linha: "629", embarqueS: 3600 },
    ]);
    expect(r.pernas.map((p) => p.reais)).toEqual([5, 0, 5]);
    expect(r.reais).toBe(10);
  });

  it("cobra a executiva cheia, sem integração e sem a nota do Bilhete Único (#64)", () => {
    expect(tarifaDaLinha("2336")).toBe("EXEC_C_SC");
    const r = precoDaRota([{ linha: "2336", embarqueS: 0 }]);
    expect(r).toMatchObject({ reais: 24.85, soBilheteUnico: false });
  });

  it("executiva seguida de linha comum: paga as duas", () => {
    const r = precoDaRota([
      { linha: "2336", embarqueS: 0 },
      { linha: "759", embarqueS: 2400 },
    ]);
    expect(r.reais).toBe(29.85);
  });

  it("integração vale só dentro da janela de 3 h", () => {
    const r = precoDaRota([
      { linha: "474", embarqueS: 0 },
      { linha: "455", embarqueS: 3 * 3600 + 60 },
    ]);
    expect(r.reais).toBe(10);
  });
});
