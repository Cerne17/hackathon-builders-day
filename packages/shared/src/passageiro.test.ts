import { describe, expect, it } from "vitest";
import { consultaAlertas, consultaChegadasPonto, consultaPontos, consultaRotas } from "./passageiro";

describe("passenger query schemas", () => {
  it("coerces lat/lon and defaults the radius", () => {
    expect(consultaPontos.parse({ lat: "-22.9", lon: "-43.2" })).toEqual({ lat: -22.9, lon: -43.2, raio: 500 });
    expect(consultaPontos.safeParse({ lat: "abc", lon: "-43.2" }).success).toBe(false);
  });

  it("reads a place as coordinates or stop id", () => {
    const q = consultaRotas.parse({ de: "-22.9035,-43.1909", para: "4128O00171C0" });
    expect(q.de).toEqual({ tipo: "coordenada", lat: -22.9035, lon: -43.1909 });
    expect(q.para).toEqual({ tipo: "ponto", stopId: "4128O00171C0" });
    expect(consultaRotas.safeParse({ de: "rua x; drop", para: "a" }).success).toBe(false);
  });

  it("accepts the passenger's clock instant on alerts", () => {
    expect(consultaAlertas.parse({ ponto: "a", t: "2026-01-03T13:15:00.000Z" }).t).toBe("2026-01-03T13:15:00.000Z");
    expect(consultaAlertas.safeParse({ ponto: "a", t: "ontem" }).success).toBe(false);
  });

  it("separa as consultas de embarque e desembarque no ponto", () => {
    expect(consultaChegadasPonto.parse({}).uso).toBe("embarque");
    expect(consultaChegadasPonto.parse({ uso: "desembarque" }).uso).toBe("desembarque");
    expect(consultaChegadasPonto.safeParse({ uso: "qualquer" }).success).toBe(false);
  });

  it("requires ponto or linha for alerts", () => {
    expect(consultaAlertas.safeParse({}).success).toBe(false);
    expect(consultaAlertas.parse({ linha: "371" })).toEqual({ linha: ["371"] });
    expect(consultaAlertas.parse({ ponto: "a, b", linha: "371,SP759" })).toEqual({ ponto: ["a", "b"], linha: ["371", "SP759"] });
  });
});
