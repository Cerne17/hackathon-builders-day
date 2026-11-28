import { describe, expect, it, vi } from "vitest";
import type { PontoTracado } from "../geo";
import { criarLimpador } from "../limpeza";
import { lerFeedAoVivo, normalizarFeed, paraRegistroGps, type PosicaoAoVivo } from "./feed";
import { decodificarFeed } from "./protobuf";
import { catalogoDeLinhasGtfs, criarIndiceGtfs, vincular, vincularTodos } from "./vinculo";

// --- Tiny Protobuf encoder, just enough to build GTFS-Realtime fixtures. ---
type Bytes = number[];
const varint = (n: number): Bytes => {
  const out: Bytes = [];
  while (n >= 128) {
    out.push((n % 128) | 128);
    n = Math.floor(n / 128);
  }
  out.push(n);
  return out;
};
const tag = (campo: number, tipo: number) => varint(campo * 8 + tipo);
const v = (campo: number, n: number) => [...tag(campo, 0), ...varint(n)];
const s = (campo: number, texto: string) => msg(campo, [...new TextEncoder().encode(texto)]);
const msg = (campo: number, corpo: Bytes) => [...tag(campo, 2), ...varint(corpo.length), ...corpo];
const f32 = (campo: number, x: number) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setFloat32(0, x, true);
  return [...tag(campo, 5), ...b];
};

type Veic = {
  id?: string;
  entidade?: string;
  trip?: string;
  route?: string;
  dir?: number;
  lat?: number;
  lon?: number;
  speed?: number;
  bearing?: number;
  ts?: number;
};
const entidade = (x: Veic): Bytes => {
  const trip = [
    ...(x.trip ? s(1, x.trip) : []),
    ...(x.route ? s(5, x.route) : []),
    ...(x.dir !== undefined ? v(6, x.dir) : []),
  ];
  const pos = [
    ...(x.lat !== undefined ? f32(1, x.lat) : []),
    ...(x.lon !== undefined ? f32(2, x.lon) : []),
    ...(x.bearing !== undefined ? f32(3, x.bearing) : []),
    ...(x.speed !== undefined ? f32(5, x.speed) : []),
  ];
  const veiculo = [
    ...msg(1, trip),
    ...(pos.length ? msg(2, pos) : []),
    ...(x.ts !== undefined ? v(5, x.ts) : []),
    ...(x.id ? msg(8, s(1, x.id)) : []),
  ];
  return msg(2, [...s(1, x.entidade ?? x.id ?? "e"), ...msg(4, veiculo)]);
};
const feed = (cab: { versao?: string; incr?: number; ts?: number }, veiculos: Veic[]) =>
  new Uint8Array([
    ...msg(1, [
      ...(cab.versao !== undefined ? s(1, cab.versao) : []),
      ...(cab.incr !== undefined ? v(2, cab.incr) : []),
      ...(cab.ts !== undefined ? v(3, cab.ts) : []),
    ]),
    ...veiculos.flatMap(entidade),
  ]);

// 2026-11-28T18:30:00Z
const T = 1_795_890_600;
const RECEBIDO = (T + 10) * 1000;
const CAB = { versao: "2.0", incr: 0, ts: T };
const base: Veic = { id: "A2-076", trip: "t1", route: "R007", dir: 0, lat: -22.9, lon: -43.245, speed: 5, ts: T - 20 };

const ler = (bytes: Uint8Array, fonte: "onibus" | "brt" = "onibus") => normalizarFeed(bytes, { fonte, recebidoEm: RECEBIDO });
const posicoes = (bytes: Uint8Array) => {
  const r = ler(bytes);
  if (!r.ok) throw new Error(`${r.erro}: ${r.detalhe}`);
  return r;
};

describe("decodificarFeed", () => {
  it("lê cabeçalho, viagem, posição e timestamps acima de 2^31", () => {
    const f = decodificarFeed(feed(CAB, [base]));
    expect(f.cabecalho).toEqual({ versao: "2.0", incrementalidade: 0, timestamp: T });
    const veic = f.entidades[0].veiculo!;
    expect(veic.viagem).toMatchObject({ tripId: "t1", routeId: "R007", directionId: 0 });
    expect(veic.timestamp).toBe(T - 20);
    expect(veic.posicao!.latitude).toBeCloseTo(-22.9, 5);
  });

  it("distingue direction_id ausente de direction_id = 0", () => {
    const f = decodificarFeed(feed(CAB, [base, { ...base, id: "B", dir: undefined }]));
    expect(f.entidades[0].veiculo!.viagem!.directionId).toBe(0);
    expect(f.entidades[1].veiculo!.viagem!.directionId).toBeUndefined();
  });
});

describe("normalizarFeed", () => {
  it("normaliza ônibus: m/s para km/h e três horários separados", () => {
    const [p] = posicoes(feed(CAB, [base])).posicoes;
    expect(p).toMatchObject({
      id: "onibus:A2-076",
      idVeiculo: "A2-076",
      routeId: "R007",
      tripId: "t1",
      directionId: 0,
      velocidadeKmh: 18,
      observadoEm: (T - 20) * 1000,
      publicadoEm: T * 1000,
      recebidoEm: RECEBIDO,
    });
  });

  it("separa ids iguais de ônibus e BRT pela fonte", () => {
    const onibus = posicoes(feed(CAB, [{ ...base, id: "901008" }])).posicoes[0];
    const brt = normalizarFeed(feed(CAB, [{ ...base, id: "901008" }]), { fonte: "brt", recebidoEm: RECEBIDO });
    expect(brt.ok && brt.posicoes[0].id).toBe("brt:901008");
    expect(onibus.id).toBe("onibus:901008");
  });

  it("mantém veículo sem timestamp, com observadoEm nulo em vez de inventar", () => {
    const [p] = posicoes(feed(CAB, [{ ...base, ts: undefined }])).posicoes;
    expect(p.observadoEm).toBeNull();
    expect(p.publicadoEm).toBe(T * 1000);
  });

  it("anula velocidade inválida sem descartar a posição", () => {
    const r = posicoes(
      feed(CAB, [
        { ...base, id: "neg", speed: -1 },
        { ...base, id: "alta", speed: 60 },
        { ...base, id: "nan", speed: Number.NaN },
        { ...base, id: "sem", speed: undefined },
      ]),
    );
    expect(r.posicoes.map((p) => p.velocidadeKmh)).toEqual([null, null, null, null]);
  });

  it("descarta posição ausente, fora do município, relógio errado e reenvio antigo, contando cada motivo", () => {
    const r = posicoes(
      feed(CAB, [
        base,
        { ...base, id: "sem-pos", lat: undefined, lon: undefined },
        { ...base, id: "zero", lat: 0, lon: 0 },
        { ...base, id: "sp", lat: -23.55, lon: -46.63 },
        { ...base, id: "futuro", ts: T + 600 },
        { ...base, id: "velho", ts: T - 1200 },
        { ...base, id: undefined, entidade: "" },
      ]),
    );
    expect(r.posicoes).toHaveLength(1);
    expect(r.contagem).toMatchObject({
      aceito: 1,
      sem_posicao: 2,
      fora_do_municipio: 1,
      relogio_errado: 1,
      reenvio_antigo: 1,
      sem_id: 1,
    });
  });

  it("guarda a leitura mais recente de um veículo listado duas vezes", () => {
    const r = posicoes(feed(CAB, [{ ...base, ts: T - 30 }, { ...base, ts: T - 5, lat: -22.901 }]));
    expect(r.posicoes).toHaveLength(1);
    expect(r.posicoes[0].observadoEm).toBe((T - 5) * 1000);
    expect(r.contagem).toMatchObject({ aceito: 1, duplicado: 1 });
  });

  it("recusa feed corrompido, versão inesperada, DIFFERENTIAL, antigo e vazio", () => {
    const erro = (bytes: Uint8Array) => {
      const r = ler(bytes);
      return r.ok ? "ok" : r.erro;
    };
    expect(erro(new Uint8Array([0x0a, 0x50, 0x01]))).toBe("corrompido");
    expect(erro(new Uint8Array([0x0f]))).toBe("corrompido");
    expect(erro(feed({ ...CAB, versao: "3.0" }, [base]))).toBe("versao");
    expect(erro(feed({ ...CAB, incr: 1 }, [base]))).toBe("incrementalidade");
    expect(erro(feed({ ...CAB, ts: T - 3600 }, [base]))).toBe("antigo");
    expect(erro(feed(CAB, []))).toBe("vazio");
    expect(erro(feed(CAB, [{ ...base, lat: undefined }]))).toBe("vazio");
  });
});

describe("lerFeedAoVivo", () => {
  it("usa HTTP e relógio injetados", async () => {
    const fetch = vi.fn(async () => new Response(feed(CAB, [base])));
    const r = await lerFeedAoVivo({ fonte: "brt", fetch, agora: () => RECEBIDO });
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/brt/"), expect.anything());
    expect(r.ok && r.posicoes[0].id).toBe("brt:A2-076");
  });

  it("devolve erro de HTTP e de rede sem lançar", async () => {
    const http = await lerFeedAoVivo({
      fonte: "onibus",
      fetch: async () => new Response("", { status: 503 }),
      agora: () => RECEBIDO,
    });
    expect(http).toMatchObject({ ok: false, erro: "http", detalhe: "HTTP 503" });
    const rede = await lerFeedAoVivo({
      fonte: "onibus",
      fetch: async () => {
        throw new TypeError("fetch failed");
      },
      agora: () => RECEBIDO,
    });
    expect(rede).toMatchObject({ ok: false, erro: "rede" });
  });
});

describe("paraRegistroGps", () => {
  it("reaproveita o limpador do replay entre consultas e barra salto impossível", () => {
    const limpador = criarLimpador();
    const poll = (lat: number, ts: number, recebido: number) => {
      const r = normalizarFeed(feed({ ...CAB, ts }, [{ ...base, lat, ts }]), { fonte: "onibus", recebidoEm: recebido });
      const ponte = paraRegistroGps(r.ok ? r.posicoes[0] : (null as never))!;
      return limpador.processar(ponte.registro, ponte.minutoUtc);
    };
    expect(poll(-22.9, T, (T + 5) * 1000)).toMatchObject({ idVeiculo: "onibus:A2-076", velocidade: 18 });
    // 11 km in 30 s.
    expect(poll(-23.0, T + 30, (T + 35) * 1000)).toBe("salto_impossivel");
  });

  it("não alimenta o limpador sem horário observado", () => {
    const [p] = posicoes(feed(CAB, [{ ...base, ts: undefined }])).posicoes;
    expect(paraRegistroGps(p)).toBeNull();
  });
});

describe("vincular", () => {
  // R007 sentido 0 tem um traçado único (ida); sentido 1 tem dois (volta e variante).
  const reta = (lat: number): PontoTracado[] => [
    [-43.25, lat, 0],
    [-43.24, lat, 1_000],
  ];
  const indice = criarIndiceGtfs({
    versao: "teste",
    linhas: new Map([
      ["R007", "007"],
      ["R999", "999"],
    ]),
    tracados: new Map([
      ["ida", reta(-22.9)],
      ["volta", reta(-22.95)],
      ["variante", reta(-22.96)],
    ]),
    viagens: [
      { tripId: "rep-ida", routeId: "R007", directionId: 0, shapeId: "ida" },
      // Not the representative trip of its shape: the full index must still find it.
      { tripId: "t1", routeId: "R007", directionId: 0, shapeId: "ida" },
      { tripId: "t-volta", routeId: "R007", directionId: 1, shapeId: "volta" },
      { tripId: "t-var", routeId: "R007", directionId: 1, shapeId: "variante" },
      { tripId: "t-sem-shape", routeId: "R999", directionId: 0, shapeId: null },
      { tripId: "t-sem-linha", routeId: "X", directionId: 0, shapeId: "ida" },
    ],
  });
  const p = (x: Partial<PosicaoAoVivo>) => ({ tripId: null, routeId: "R007", directionId: 0 as const, lat: -22.9, lon: -43.245, ...x });

  it("vincula direto pelo trip_id, mesmo fora da viagem representativa", () => {
    expect(vincular(p({ tripId: "t1" }), indice)).toMatchObject({ estado: "trip", shapeId: "ida", linha: "007" });
  });

  it("cai para linha + sentido quando o trip é desconhecido e o traçado é único, inclusive no sentido 0", () => {
    expect(vincular(p({ tripId: "outro-gtfs" }), indice)).toMatchObject({ estado: "linha_sentido", shapeId: "ida" });
  });

  it("recusa linha + sentido com mais de um traçado", () => {
    expect(vincular(p({ directionId: 1, lat: -22.95 }), indice)).toEqual({ estado: "recusado", motivo: "tracado_ambiguo" });
  });

  it("recusa posição a mais de 150 m do traçado", () => {
    expect(vincular(p({ tripId: "t1", lat: -22.91 }), indice)).toMatchObject({
      estado: "recusado",
      motivo: "longe_do_tracado",
      shapeId: "ida",
    });
  });

  it("recusa trip que contradiz a linha ou o sentido informados", () => {
    expect(vincular(p({ tripId: "t1", routeId: "R999" }), indice)).toMatchObject({ motivo: "linha_incompativel" });
    expect(vincular(p({ tripId: "t1", directionId: 1 }), indice)).toMatchObject({ motivo: "linha_incompativel" });
  });

  it("separa ausência de catálogo de ausência de sentido", () => {
    expect(vincular(p({ tripId: "t-sem-linha", routeId: "X" }), indice)).toMatchObject({ motivo: "sem_catalogo" });
    expect(vincular(p({ routeId: "X" }), indice)).toMatchObject({ motivo: "sem_catalogo" });
    expect(vincular(p({ routeId: null }), indice)).toMatchObject({ motivo: "sem_catalogo" });
    expect(vincular(p({ routeId: "R999" }), indice)).toMatchObject({ motivo: "sem_catalogo" });
    expect(vincular(p({ directionId: null }), indice)).toMatchObject({ motivo: "sem_sentido" });
  });

  it("conta vínculos diretos, por linha/sentido, rejeições geométricas e sem catálogo", () => {
    const lista = [p({ tripId: "t1" }), p({}), p({ lat: -22.91 }), p({ routeId: "X" })] as PosicaoAoVivo[];
    expect(vincularTodos(lista, indice).contagem).toMatchObject({
      trip: 1,
      linha_sentido: 1,
      longe_do_tracado: 1,
      sem_catalogo: 1,
    });
  });
});

describe("catalogoDeLinhasGtfs", () => {
  it("ordena pontos do traçado, ignora traçado de um ponto e preserva direction_id = 0", () => {
    const c = catalogoDeLinhasGtfs("v", {
      routes: [{ route_id: "R", route_short_name: "7" }],
      trips: [
        { trip_id: "a", route_id: "R", direction_id: "0", shape_id: "s" },
        { trip_id: "b", route_id: "R", direction_id: "", shape_id: "" },
      ],
      shapes: [
        { shape_id: "s", shape_pt_sequence: "2", shape_pt_lon: "-43.24", shape_pt_lat: "-22.9", shape_dist_traveled: "1000" },
        { shape_id: "s", shape_pt_sequence: "1", shape_pt_lon: "-43.25", shape_pt_lat: "-22.9", shape_dist_traveled: "0" },
        { shape_id: "solo", shape_pt_sequence: "1", shape_pt_lon: "-43", shape_pt_lat: "-22", shape_dist_traveled: "0" },
      ],
    });
    expect(c.tracados.get("s")!.map((x) => x[2])).toEqual([0, 1000]);
    expect(c.tracados.has("solo")).toBe(false);
    expect([...c.viagens]).toEqual([
      { tripId: "a", routeId: "R", directionId: 0, shapeId: "s" },
      { tripId: "b", routeId: "R", directionId: null, shapeId: null },
    ]);
  });
});
