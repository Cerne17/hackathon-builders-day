import { describe, expect, it } from "vitest";
import { dividirLinhaCsv, escaparCsv, lerCsv } from "./csv";
import { COLUNAS_EVENTOS, eventosParaCsv, type Evento } from "./evento";
import { gtfsDeTeste, MIN, ponto, T0 } from "./fixtures";
import { projetar } from "./geo";
import { intervaloPlanejadoS } from "./gtfs";
import { montarReferencia } from "./referencia";
import { diaSemanaNoRio, servicosDoDia } from "./gtfs";
import { arquivosDoMesmoDia } from "./ler";

describe("csv", () => {
  it("splits quoted fields and escapes on the way out", () => {
    expect(dividirLinhaCsv('a,"b, c","d ""e"""')).toEqual(["a", "b, c", 'd "e"']);
    expect(escaparCsv('Intervalo de 31 min, "X"')).toBe('"Intervalo de 31 min, ""X"""');
    expect(escaparCsv(null)).toBe("");
    expect(lerCsv("﻿a,b\n1,2\n")).toEqual([{ a: "1", b: "2" }]);
  });

  it("writes the columns of modelo-eventos.csv in order and round-trips", () => {
    const e: Evento = {
      idEvento: "ev-1",
      detectadoEm: "2026-01-03T13:10:00Z",
      tipo: "buraco",
      servico: "006",
      idVeiculo: null,
      stopId: "P1",
      descricao: 'Intervalo de 31 min no ponto "A, B".',
      evidencia: "x",
      confianca: 0.7,
      modeloDetector: "regra-intervalo-v1",
    };
    const csv = eventosParaCsv([e]);
    expect(csv.split("\n")[0]).toBe(
      "id_evento,detectado_em,tipo,servico,id_veiculo,stop_id,descricao,evidencia,confianca,modelo_detector",
    );
    const [linha] = lerCsv(csv);
    expect(Object.keys(linha!)).toEqual([...COLUNAS_EVENTOS]);
    expect(linha!.servico).toBe("006");
    expect(linha!.descricao).toBe(e.descricao);
    expect(linha!.confianca).toBe("0.70");
  });
});

describe("gtfs e geometria", () => {
  const gtfs = gtfsDeTeste();
  const leste = gtfs.tracados.get("s-leste")!;

  it("places stops along the shape and reads the planned trip", () => {
    expect(leste.servico).toBe("100");
    expect(leste.pontos.map((p) => p.stopId)).toEqual(["P0", "P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9", "P10"]);
    expect(leste.pontos[4]!.dist).toBeCloseTo(2000, -1);
    expect(leste.duracaoViagemS).toBe(30 * 60);
    expect(gtfs.tracadosPorServico.get("100")!.map((t) => t.shapeId).sort()).toEqual(["s-leste", "s-oeste"]);
  });

  it("projects a point onto the shape", () => {
    const p = ponto(1234, 100);
    const pr = projetar(leste.linha, p.lat, p.lon);
    expect(pr.dist).toBeCloseTo(1234, 0);
    expect(pr.afastamento).toBeCloseTo(100, 0);
  });

  it("combines overlapping frequency bands in Rio local time", () => {
    const t = { frequencias: [{ inicioS: 9 * 3600, fimS: 12 * 3600, intervaloS: 600 }, { inicioS: 10 * 3600, fimS: 11 * 3600, intervaloS: 600 }] };
    expect(intervaloPlanejadoS(t, T0 + 30 * MIN)).toBe(300); // 10:30 Rio
    expect(intervaloPlanejadoS(t, T0 - 30 * MIN)).toBe(600); // 09:30 Rio
    expect(intervaloPlanejadoS(t, T0 + 3 * 60 * MIN)).toBeNull(); // 13:00 Rio
  });

  it("learns median headways per stop from observed arrivals", () => {
    const linhas = [0, 8, 18, 27, 36, 46].map((m) => ({
      shape_id: "s-leste",
      stop_id: "P3",
      chegada_observada: new Date(T0 + m * MIN).toISOString(),
    }));
    const ref = montarReferencia(linhas);
    expect(ref.porPonto.get("s-leste|P3")).toBe(9 * 60);
    expect(ref.dias).toBe(1);
  });
});

describe("qualquer dia da semana", () => {
  const calendar = [
    { service_id: "UTIL", monday: "1", tuesday: "1", wednesday: "1", thursday: "1", friday: "1", saturday: "0", sunday: "0" },
    { service_id: "SAB", monday: "0", tuesday: "0", wednesday: "0", thursday: "0", friday: "0", saturday: "1", sunday: "0" },
    { service_id: "TODOS", monday: "1", tuesday: "1", wednesday: "1", thursday: "1", friday: "1", saturday: "1", sunday: "1" },
  ];

  it("picks the services of the data's weekday", () => {
    expect([...servicosDoDia(calendar, 2)].sort()).toEqual(["TODOS", "UTIL"]);
    expect([...servicosDoDia(calendar, 6)].sort()).toEqual(["SAB", "TODOS"]);
    expect([...servicosDoDia(calendar, 0)]).toEqual(["TODOS"]);
  });

  it("reads the weekday in Rio time", () => {
    // Tuesday 22:30 in Rio is already Wednesday in UTC.
    expect(diaSemanaNoRio(Date.parse("2026-03-11T01:30:00Z"))).toBe(2);
  });

  it("compares a day with history of the same weekday, else with all of it", () => {
    const hist = ["h/chegadas-observadas-2026-11-07.csv.gz", "h/chegadas-observadas-2026-11-10.csv.gz"];
    expect(arquivosDoMesmoDia(hist, 2)).toEqual(["h/chegadas-observadas-2026-11-10.csv.gz"]);
    expect(arquivosDoMesmoDia(hist, 4)).toEqual(hist);
  });
});
