import { describe, expect, it } from "vitest";
import bindings from "gtfs-realtime-bindings";
import { coletar, LEASE_MS, RETENCAO_MS, type RepositorioColeta } from "./coletor";
import { qualidade, type Catalogo, type EstadoFeed, type Snapshot } from "./tipos";
const T = Date.parse("2026-11-28T19:00:00Z");
const catalogo: Catalogo = { versao: "v1", viagens: [], formas: [] };
const inicial = (): EstadoFeed => ({ modal: "onibus", versaoGtfs: "v1", publicadoEm: null, ultimoSucesso: null,
  ultimaTentativa: null, proximaTentativa: 0, falhas: 0, erro: null, etag: null, modificadoEm: null, veiculos: 0 });
function resposta(t = T, entity = true) {
  return new Response(new Uint8Array(bindings.transit_realtime.FeedMessage.encode(bindings.transit_realtime.FeedMessage.fromObject({
    header: { gtfsRealtimeVersion: "2.0", timestamp: t / 1000 }, entity: entity ? [{ id: "a", vehicle: {
      vehicle: { id: "a" }, timestamp: t / 1000, position: { latitude: -22.9, longitude: -43.2 },
    } }] : [],
  })).finish()).buffer, { headers: { etag: '"v1"' } });
}
function banco() {
  let agora = T, token = 0, ate = 0, estado = inicial(), snapshots: Snapshot[] = [], corte = 0;
  const repo: RepositorioColeta = {
    async reivindicar(_modal, t, vence) {
      if (t < ate || t < estado.proximaTentativa) return null;
      ate = vence;
      return { token: String(++token), estado: { ...estado } };
    },
    async concluir(_modal, atual, novo, snapshot, desde) {
      if (String(token) !== atual || agora >= ate) return false;
      estado = novo; ate = 0; corte = desde;
      if (snapshot) snapshots.push(snapshot);
      snapshots = snapshots.filter(s => s.recebidoEm >= desde);
      return true;
    },
  };
  return { repo, agora: () => agora, avancar: (ms: number) => { agora += ms; }, get estado() { return estado; },
    get snapshots() { return snapshots; }, get corte() { return corte; } };
}
describe("collector", () => {
  it("duas execuções concorrentes fazem uma única aquisição e respeitam cadência", async () => {
    const b = banco(); let chamadas = 0;
    const op = { ...b, modal: "onibus" as const, catalogo, fetch: async () => { chamadas++; return resposta(); } };
    const r = await Promise.all([coletar(op), coletar(op)]);
    expect(r.map(x => x.status).sort()).toEqual(["ocupado", "ok"]);
    expect(chamadas).toBe(1); expect(b.snapshots).toHaveLength(1);
    expect((await coletar(op)).status).toBe("ocupado");
    expect(b.corte).toBe(T - RETENCAO_MS);
  });
  it("304 e snapshot repetido preservam observação e idade original", async () => {
    const b = banco(); const op = { ...b, modal: "onibus" as const, catalogo };
    await coletar({ ...op, fetch: async () => resposta() });
    b.avancar(30_000);
    await coletar({ ...op, fetch: async () => resposta() });
    b.avancar(90_000);
    await coletar({ ...op, fetch: async (_url, init) => {
      expect(new Headers(init?.headers).get("If-None-Match")).toBe('"v1"');
      return new Response(null, { status: 304 });
    } });
    expect(b.snapshots).toHaveLength(1);
    expect(b.estado.publicadoEm).toBe(T);
    expect(qualidade(b.estado, b.agora())).toBe("antigo");
    expect(qualidade(b.estado, T + 301_000)).toBe("indisponivel");
  });
  it("vazio e 429 mantêm cache, registram falha e ampliam backoff", async () => {
    const b = banco(); const op = { ...b, modal: "onibus" as const, catalogo, aleatorio: () => 0 };
    await coletar({ ...op, fetch: async () => resposta() }); b.avancar(30_000);
    expect((await coletar({ ...op, fetch: async () => resposta(b.agora(), false) })).status).toBe("falhou");
    expect(b.snapshots).toHaveLength(1); expect(b.estado.falhas).toBe(1);
    b.avancar(30_000);
    await coletar({ ...op, fetch: async () => new Response(null, { status: 429 }) });
    expect(b.estado.proximaTentativa).toBe(b.agora() + 60_000);
    expect(b.estado.publicadoEm).toBe(T);
  });
  it("worker que perdeu a concessão não grava nada", async () => {
    const b = banco();
    const r = await coletar({ ...b, modal: "onibus", catalogo, fetch: async () => { b.avancar(LEASE_MS + 1); return resposta(); } });
    expect(r.status).toBe("lease_expirada"); expect(b.snapshots).toHaveLength(0); expect(b.estado.publicadoEm).toBeNull();
  });
  it("catálogo diferente força download completo, mesmo sem mudança no cabeçalho", async () => {
    const b = banco(); const op = { ...b, modal: "onibus" as const };
    await coletar({ ...op, catalogo, fetch: async () => resposta() }); b.avancar(30_000);
    await coletar({ ...op, catalogo: { ...catalogo, versao: "v2" }, fetch: async (_url, init) => {
      expect(new Headers(init?.headers).get("If-None-Match")).toBeNull(); return resposta();
    } });
    expect(b.snapshots).toHaveLength(2); expect(b.estado.versaoGtfs).toBe("v2");
  });
});

it("respeita Retry-After sem tentativas extras", async () => {
  const b = banco(); let chamadas = 0;
  await coletar({ ...b, catalogo, modal: "onibus", aleatorio: () => 0, fetch: async () => {
    chamadas++; return new Response(null, { status: 429, headers: { "Retry-After": "120" } });
  } });
  expect(chamadas).toBe(1);
  expect(b.estado.proximaTentativa).toBe(T + 120_000);
});
