import { describe, expect, it } from "vitest";
import { criarLimpador } from "./limpeza";
import { comandar, instanteSimulado, type Janela, JANELA_PADRAO, relogioPadrao } from "./relogio";
import { criarReplay } from "./replay";
import type { Posicao, RegistroGps } from "./tipos";

const reg = (o: Partial<RegistroGps> = {}): RegistroGps => ({
  id_veiculo: "SA-00001",
  modo: "onibus",
  servico: "371",
  sentido: "ida",
  latitude: -22.9,
  longitude: -43.3,
  velocidade: 20,
  route_id: null,
  trip_id: null,
  shape_id: "n2a4",
  direction_id: null,
  datetime: "2026-01-03T13:00:30Z",
  ...o,
});

describe("criarLimpador", () => {
  it("aceita um registro bom e normaliza vazios e velocidade absurda", () => {
    const l = criarLimpador();
    const p = l.processar(reg({ sentido: "", velocidade: 999 }), "2026-01-03T13:00:00Z") as Posicao;
    expect(p.sentido).toBeNull();
    expect(p.velocidade).toBeNull();
    expect(l.contagem.aceito).toBe(1);
  });

  it("descarta duplicado, relógio errado, reenvio antigo e fora do município", () => {
    const l = criarLimpador();
    const m = "2026-01-03T13:00:00Z";
    l.processar(reg(), m);
    expect(l.processar(reg({ latitude: -22.91 }), m)).toBe("duplicado");
    expect(l.processar(reg({ datetime: "2026-01-03T10:00:30Z" }), m)).toBe("relogio_errado");
    expect(l.processar(reg({ datetime: "2026-01-03T13:05:00Z" }), m)).toBe("relogio_errado");
    expect(l.processar(reg({ datetime: "2026-01-03T12:40:00Z" }), m)).toBe("reenvio_antigo");
    expect(l.processar(reg({ datetime: "2026-01-03T13:00:40Z", latitude: -21 }), m)).toBe("fora_do_municipio");
  });

  it("descarta salto impossível e reancora depois de saltos seguidos", () => {
    const l = criarLimpador();
    const m = "2026-01-03T13:01:00Z";
    l.processar(reg({ datetime: "2026-01-03T13:00:50Z" }), m);
    // ~11 km in 10 s
    const longe = (s: number) => reg({ datetime: `2026-01-03T13:01:${String(s).padStart(2, "0")}Z`, latitude: -23.0 });
    expect(l.processar(longe(0), m)).toBe("salto_impossivel");
    expect(l.processar(longe(10), m)).toBe("salto_impossivel");
    expect(typeof l.processar(longe(20), m)).toBe("object");
  });
});

describe("criarReplay", () => {
  const pos = (o: Partial<Posicao>): Posicao => ({
    idVeiculo: "SA-1",
    servico: "371",
    sentido: null,
    shapeId: null,
    lat: 0,
    lon: 0,
    velocidade: null,
    registradoEm: Date.parse("2026-01-03T13:00:10Z"),
    recebidoEm: Date.parse("2026-01-03T13:00:00Z"),
    ...o,
  });

  it("respeita a regra de disponibilidade e fica com a última posição", () => {
    const r = criarReplay();
    r.adicionar(pos({}));
    r.adicionar(pos({ lat: 1, registradoEm: Date.parse("2026-01-03T13:00:50Z") }));
    // Received in 13:01, so not known at 13:01.
    r.adicionar(pos({ lat: 2, registradoEm: Date.parse("2026-01-03T13:00:55Z"), recebidoEm: Date.parse("2026-01-03T13:01:00Z") }));

    const s1 = r.snapshot(Date.parse("2026-01-03T13:01:00Z"));
    expect(s1.posicoes).toHaveLength(1);
    expect(s1.posicoes[0]).toMatchObject({ lat: 1, idadeS: 10 });

    const s2 = r.snapshot(Date.parse("2026-01-03T13:02:00Z"));
    expect(s2.posicoes[0]).toMatchObject({ lat: 2, idadeS: 65 });
  });

  it("tira do mapa veículo mudo há mais de 30 min", () => {
    const r = criarReplay();
    r.adicionar(pos({}));
    expect(r.snapshot(Date.parse("2026-01-03T13:40:00Z")).posicoes).toHaveLength(0);
  });
});

describe("relógio simulado", () => {
  it("anda na velocidade, pausa, retoma e fica dentro da janela", () => {
    const J = JANELA_PADRAO;
    const t0 = 1_000_000;
    let e = comandar(relogioPadrao(J, t0), { acao: "iniciar", velocidade: 10 }, J, t0);
    expect(instanteSimulado(e, J, t0 + 6_000)).toBe(J.inicio + 60_000);

    e = comandar(e, { acao: "pausar" }, J, t0 + 6_000);
    expect(instanteSimulado(e, J, t0 + 60_000)).toBe(J.inicio + 60_000);

    e = comandar(e, { acao: "retomar" }, J, t0 + 60_000);
    expect(instanteSimulado(e, J, t0 + 66_000)).toBe(J.inicio + 120_000);

    expect(instanteSimulado(e, J, t0 + 10 ** 9)).toBe(J.fim);
  });

  it("funciona em qualquer dia e horário: uma terça às 18h", () => {
    const terca: Janela = { inicio: Date.parse("2026-03-10T21:00:00Z"), fim: Date.parse("2026-03-10T23:00:00Z") };
    const e = relogioPadrao(terca, 0);
    expect(instanteSimulado(e, terca, 0)).toBe(terca.inicio + 30 * 60_000);
    const fim = comandar(e, { acao: "ajustar", instante: Date.parse("2026-03-11T05:00:00Z") }, terca, 0);
    expect(instanteSimulado(fim, terca, 0)).toBe(terca.fim);
  });
});
