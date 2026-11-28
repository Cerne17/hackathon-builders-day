import { describe, expect, it } from "vitest";
import { disponiveisEm, type RegistroGps } from "./gps";
import { preverChegada } from "./motor";
import { montarRede } from "./rede";
import { preverChegadaAoVivo, type ContextoEtaAoVivo, type LeituraEtaAoVivo } from "./ao-vivo";
import { avaliarEtaAoVivo } from "./avaliar-ao-vivo";

// A straight east-west street at the equator-ish latitude of Rio: 5 stops, 500 m apart.
const LAT = -22.9;
const M_LON = 111_320 * Math.cos((LAT * Math.PI) / 180);
const lonAt = (m: number) => -43.2 + m / M_LON;
const rede = montarRede({
  shapes: [{ shapeId: "s1", pontos: [0, 500, 1000, 1500, 2000].map((m) => [lonAt(m), LAT, m] as [number, number, number]) }],
  paradas: [0, 1, 2, 3, 4].map((i) => ({ shapeId: "s1", seq: i, stopId: `P${i}`, distM: i * 500 })),
  // Every segment takes 60 s at 10:30 local (13:30 UTC → slot 630).
  tempos: [0, 1, 2, 3].map((i) => ({ shapeId: "s1", seqDe: i, faixaMin: 630, medianaS: 60, p10S: 40, p90S: 90, n: 10 })),
  velocidades: [],
  velocidadeRedeMps: 5,
});
const T = Date.parse("2026-11-21T13:30:00Z");
const reg = (msAntes: number, m: number, extra: Partial<RegistroGps> = {}): RegistroGps => ({
  t: T - msAntes,
  minuto: T - msAntes - (T - msAntes) % 60_000,
  lat: LAT,
  lon: lonAt(m),
  shapeId: "s1",
  servico: "999",
  ...extra,
});

describe("preverChegada", () => {
  it("soma o tempo restante dos trechos, a partir da posição projetada", () => {
    // At 750 m (middle of segment 1) 30 s ago → 30 s to P2, then 60 + 60 s to P4.
    const p = preverChegada(rede, [reg(90_000, 500), reg(30_000, 750)], "P4", T);
    expect(p).not.toBeNull();
    expect((p!.chegada - T) / 1000).toBeCloseTo(150 - 30, 0);
    expect(p!.paradasRestantes).toBe(3);
    expect(p!.min).toBeLessThan(p!.chegada);
    expect(p!.max).toBeGreaterThan(p!.chegada);
  });

  it("exclui o fim da linha apenas nas consultas de embarque", () => {
    const gps = [reg(3000, 750)];
    expect(preverChegada(rede, gps, "P4", T, { somenteEmbarque: true })).toBeNull();
    expect(preverChegada(rede, gps, "P4", T)?.paradasRestantes).toBe(3);
    expect(preverChegada(rede, gps, "P3", T, { somenteEmbarque: true })).not.toBeNull();
  });

  it("não promete embarque na última ocorrência do ponto repetido de uma circular", () => {
    const circuito = montarRede({
      shapes: [{ shapeId: "c", pontos: [
        [lonAt(0), LAT, 0], [lonAt(500), LAT, 500],
        [lonAt(500), LAT + 500 / 110540, 1000],
        [lonAt(0), LAT + 500 / 110540, 1500], [lonAt(0), LAT, 2000],
      ] }],
      paradas: [0, 1, 2, 3, 4].map(i => ({ shapeId: "c", seq: i, stopId: i === 4 ? "P0" : `P${i}`, distM: i * 500 })),
      tempos: [], velocidades: [], velocidadeRedeMps: 5,
    });
    const voltando = [reg(1000, 0, { shapeId: "c", lat: LAT + 100 / 110540 })];
    expect(preverChegada(circuito, voltando, "P0", T)).not.toBeNull();
    expect(preverChegada(circuito, voltando, "P0", T, { somenteEmbarque: true })).toBeNull();
    expect(preverChegada(circuito, [reg(1000, 0, { shapeId: "c" })], "P0", T, { somenteEmbarque: true })).not.toBeNull();
  });

  it("devolve null para ponto que já ficou para trás", () => {
    expect(preverChegada(rede, [reg(30_000, 1600)], "P1", T)).toBeNull();
  });

  it("devolve null quando o GPS está velho demais", () => {
    expect(preverChegada(rede, [reg(400_000, 100)], "P4", T)).toBeNull();
  });

  it("devolve null para traçado desconhecido", () => {
    expect(preverChegada(rede, [reg(10_000, 100, { shapeId: "nao-existe" })], "P4", T)).toBeNull();
  });

  it("nunca prevê chegada no passado", () => {
    // Computed arrival ~29 s before T (GPS lag): still "arriving now".
    const p = preverChegada(rede, [reg(30_000, 1990)], "P4", T);
    expect(p!.chegada).toBeGreaterThan(T);
  });

  it("devolve null quando a chegada calculada ficou muito no passado: o ônibus passou do ponto", () => {
    expect(preverChegada(rede, [reg(200_000, 1990)], "P4", T)).toBeNull();
  });

  it("devolve null quando a leitura mais recente saiu do traçado (#62)", () => {
    const fora = LAT + 300 / 111_320;
    const trilha = [reg(240_000, 1000), reg(120_000, 1300), reg(15_000, 1400, { lat: fora })];
    expect(preverChegada(rede, trilha, "P4", T)).toBeNull();
  });
});

describe("disponiveisEm", () => {
  it("aplica a regra do evento: datetime e minuto de recebimento antes do instante", () => {
    const trilha: RegistroGps[] = [
      reg(120_000, 0),
      // Observed before T but received in T's own minute: not available yet.
      { ...reg(5_000, 100), minuto: T },
      // Observed after T.
      { ...reg(-5_000, 200), minuto: T },
    ];
    expect(disponiveisEm(trilha, T).map((r) => r.lon)).toEqual([lonAt(0)]);
  });
});

describe("ETA ao vivo", () => {
  const sha = "a".repeat(64);
  const contexto: ContextoEtaAoVivo = {
    instante: T, gtfsSha256: sha,
    habilitada: (fonte, rota) => fonte === "onibus" && rota === "r1",
    emServico: () => true,
    fonteAtual: () => true,
  };
  const leitura: LeituraEtaAoVivo = {
    posicao: {
      id: "onibus:1", fonte: "onibus", idVeiculo: "1", lat: LAT, lon: lonAt(750),
      routeId: "r1", tripId: "t1", directionId: 0, velocidadeKmh: null, rumo: null,
      observadoEm: T - 30_000, publicadoEm: T - 20_000, recebidoEm: T - 10_000,
    },
    vinculo: { estado: "trip", shapeId: "s1", routeId: "r1", linha: "999", directionId: 0, distM: 750, desvioM: 0 },
    gtfsSha256: sha,
  };
  const pedido = { idVeiculo: "onibus:1", stopId: "P3", uso: "embarque" } as const;
  const prever = (leituras: LeituraEtaAoVivo[], ctx = contexto) => preverChegadaAoVivo(ctx, rede, leituras, pedido);

  it("usa só as leituras observadas e recebidas até a hora da consulta", () => {
    const futuro = { ...leitura, posicao: { ...leitura.posicao, observadoEm: T - 5000, recebidoEm: T + 1000, lon: lonAt(1400) } };
    const resultado = prever([futuro, leitura]);
    expect(resultado.estado).toBe("previsto");
    expect(resultado).toEqual(prever([leitura]));
    expect(prever([futuro])).toMatchObject({ motivo: "sem_gps" });
  });

  it("interrompe a previsão com fonte ruim, catálogo diferente, GPS antigo ou vínculo recusado", () => {
    expect(prever([leitura], { ...contexto, fonteAtual: () => false })).toMatchObject({ motivo: "fonte_indisponivel" });
    expect(prever([leitura], { ...contexto, emServico: () => false })).toMatchObject({ motivo: "servico_incompativel" });
    expect(prever([leitura], { ...contexto, habilitada: () => false })).toMatchObject({ motivo: "linha_nao_habilitada" });
    expect(prever([{ ...leitura, gtfsSha256: "b".repeat(64) }])).toMatchObject({ motivo: "gtfs_incompativel" });
    expect(prever([{ ...leitura, posicao: { ...leitura.posicao, observadoEm: T - 130_000 } }])).toMatchObject({ motivo: "gps_antigo" });
    const recusada = {
      ...leitura,
      posicao: { ...leitura.posicao, observadoEm: T - 5000, recebidoEm: T },
      vinculo: { estado: "recusado", motivo: "longe_do_tracado" } as const,
    };
    expect(prever([leitura, recusada])).toMatchObject({ motivo: "vinculo_recusado" });
  });

  it("exclui terminal do embarque e exige veículo identificado no desembarque", () => {
    expect(preverChegadaAoVivo(contexto, rede, [leitura], { ...pedido, stopId: "P4" })).toMatchObject({ motivo: "ponto_sem_previsao" });
    expect(preverChegadaAoVivo(contexto, rede, [leitura], { ...pedido, uso: "desembarque", idVeiculo: null })).toMatchObject({
      motivo: "veiculo_nao_identificado",
    });
  });

  it("mede cobertura e erro somente com a passagem posterior do mesmo veículo e catálogo", () => {
    const chave = { fonte: "onibus", routeId: "r1", shapeId: "s1", gtfsSha256: sha, stopId: "P3", idVeiculo: "onibus:1" } as const;
    const resultado = prever([leitura]);
    if (resultado.estado !== "previsto") throw new Error("Previsão ausente");
    const chegada = resultado.previsao.chegada;
    const passado = { ...chave, observadaEm: T - 10, recebidaEm: T - 1 };
    const observada = { ...chave, observadaEm: chegada + 10_000, recebidaEm: chegada + 20_000 };
    const relatorio = avaliarEtaAoVivo([
      { ...chave, previstaEm: T, resultado },
      { ...chave, previstaEm: T, resultado: { estado: "indisponivel", motivo: "gps_antigo" } },
      { ...chave, previstaEm: T + 550_000, resultado },
    ], [passado, { ...observada, observadaEm: T + 10_000, gtfsSha256: "b".repeat(64) }, observada],
    { inicio: T, fim: T + 600_000, horizonteMs: 300_000 });
    expect(relatorio.linhas[0]).toMatchObject({
      consultas: 3, previsoes: 2, avaliadas: 1, censuradas: 1, cobertura: 2 / 3, erroAbsolutoMedioS: 10,
    });
  });
});
