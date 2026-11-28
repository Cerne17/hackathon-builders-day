import { describe, expect, it } from "vitest";
import { chaveContexto, comoContexto, contextoCompativel } from "./operacao";

describe("operation context", () => {
  it("consultas numéricas de scripts antigos permanecem demonstração", () => {
    expect(comoContexto(42)).toEqual({ fonte: "demonstracao", instante: 42, versaoGtfs: "evento", revisao: 0 });
  });
  it("revisão invalida uma tela antiga, mesmo ao voltar à mesma fonte", () => {
    const c = { fonte: "demonstracao" as const, instante: 42, versaoGtfs: "evento", revisao: 3 };
    expect(contextoCompativel("demonstracao:evento:1", c)).toBe(false);
    expect(contextoCompativel(chaveContexto(c), c)).toBe(true);
    expect(contextoCompativel(null, c)).toBe(false);
  });
});
