import { describe, expect, it } from "vitest";
import bindings from "gtfs-realtime-bindings";
import { decodificar } from "./adaptador";
import { buscarFeed } from "./http";
import type { Catalogo } from "./tipos";
const T = Date.parse("2026-11-28T18:52:00Z");
const catalogo: Catalogo = {
  versao: "fixture-v1", formas: [{ shapeId: "s", routeId: "r", directionId: 0, linha: "010", pontos: [[-43.2, -22.9, 0], [-43.19, -22.9, 1000]] }],
  viagens: [{ tripId: "t", routeId: "r", shapeId: "s", directionId: 0 }],
};
function bytes(op: { vehicle?: object; header?: object; entity?: object[] } = {}) {
  return bindings.transit_realtime.FeedMessage.encode(bindings.transit_realtime.FeedMessage.fromObject({
    header: { gtfsRealtimeVersion: "2.0", timestamp: T / 1000, ...op.header },
    entity: op.entity ?? [{ id: "e", vehicle: {
      vehicle: { id: "A" }, trip: { tripId: "t", routeId: "r", directionId: 0 },
      timestamp: T / 1000 - 5, position: { latitude: -22.9, longitude: -43.195, speed: 10 }, ...op.vehicle,
    } }],
  })).finish();
}
describe("SMTR", () => {
  it("decodifica Protobuf e conserva horários, sentido zero, velocidade e namespace", () => {
    const b = bytes(), a = decodificar(b, "onibus", T, catalogo), brt = decodificar(b, "brt", T, catalogo);
    expect(a.posicoes[0]).toMatchObject({ idVeiculo: "smtr:onibus:A", registradoEm: T - 5000, recebidoEm: T, publicadoEm: T, velocidade: 36, directionId: 0, shapeId: "s", vinculo: "trip_id" });
    expect(brt.posicoes[0].idVeiculo).toBe("smtr:brt:A");
  });
  it("resolve trip desconhecido somente com linha/sentido unívocos", () => {
    const b = bytes({ vehicle: { trip: { tripId: "desconhecido", routeId: "r", directionId: 0 } } });
    expect(decodificar(b, "onibus", T, catalogo).posicoes[0].vinculo).toBe("linha_sentido");
    const c = { ...catalogo, viagens: [...catalogo.viagens, { ...catalogo.viagens[0], tripId: "t2", shapeId: "s2" }], formas: [...catalogo.formas, { ...catalogo.formas[0], shapeId: "s2" }] };
    expect(decodificar(b, "onibus", T, c).posicoes[0]).toMatchObject({ vinculo: "ambiguo", shapeId: null });
  });
  it("mantém no mapa mas recusa traçado incompatível ou distante", () => {
    expect(decodificar(bytes({ vehicle: { trip: { tripId: "t", routeId: "outra", directionId: 0 } } }), "onibus", T, catalogo).posicoes[0]).toMatchObject({ shapeId: null, vinculo: "incompativel" });
    expect(decodificar(bytes({ vehicle: { position: { latitude: -22.91, longitude: -43.195 } } }), "onibus", T, catalogo).posicoes[0]).toMatchObject({ shapeId: null, vinculo: "fora_tracado", velocidade: null });
  });
  it("campo ausente não vira zero e snapshot vazio não apaga a frota", () => {
    expect(() => decodificar(bytes({ vehicle: { timestamp: undefined } }), "onibus", T, catalogo)).toThrow("sem posições");
    expect(() => decodificar(bytes({ entity: [] }), "onibus", T, catalogo)).toThrow("sem posições");
    expect(decodificar(bytes({ vehicle: { position: { latitude: -22.9, longitude: -43.195, speed: 1000 } } }), "onibus", T, catalogo).posicoes[0].velocidade).toBeNull();
  });
  it("recusa corrupção, feed incremental e feed antigo", () => {
    expect(() => decodificar(new Uint8Array([255]), "onibus", T, catalogo)).toThrow();
    expect(() => decodificar(bytes({ header: { incrementality: 1 } }), "onibus", T, catalogo)).toThrow("Cabeçalho");
    expect(() => decodificar(bytes(), "onibus", T + 600_000, catalogo)).toThrow("janela");
  });
  it("HTTP condicional não fabrica uma posição nova em 304", async () => {
    const result = await buscarFeed("brt", { etag: '"a"', fetch: async (url, init) => {
      expect(String(url)).toContain("/brt/vehicle-positions");
      expect(new Headers(init?.headers).get("If-None-Match")).toBe('"a"');
      return new Response(null, { status: 304 });
    } });
    expect(result).toEqual({ status: 304 });
  });
  it("limita o tamanho e propaga falhas HTTP", async () => {
    await expect(buscarFeed("onibus", { fetch: async () => new Response("large", { headers: { "content-length": "4000001" } }) })).rejects.toThrow("4 MB");
    await expect(buscarFeed("onibus", { fetch: async () => new Response(null, { status: 429 }) })).rejects.toThrow("429");
  });
});

it("valida saltos e ordem entre coletas sem perder observações repetidas", () => {
  const anterior = decodificar(bytes(), "onibus", T, catalogo).posicoes;
  expect(decodificar(bytes(), "onibus", T + 1000, catalogo, anterior).posicoes).toHaveLength(1);
  expect(() => decodificar(bytes({ vehicle: { timestamp: T / 1000 - 10 } }), "onibus", T, catalogo, anterior)).toThrow("sem posições");
  expect(() => decodificar(bytes({ vehicle: { timestamp: T / 1000 - 4, position: { latitude: -22.9, longitude: -43.4 } } }), "onibus", T, catalogo, anterior)).toThrow("sem posições");
});
