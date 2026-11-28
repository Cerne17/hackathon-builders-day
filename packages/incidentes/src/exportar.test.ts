import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { decisoes, eventos, triagens } from "@repo/db/schema";
import { describe, expect, it } from "vitest";
import { escaparCsv, gerarEntregas, isoUtc, linhasDecisoes } from "./exportar";

const modelo = (nome: string) =>
  readFileSync(
    fileURLToPath(new URL(`../../../docs/evento/mobilidade/modelos/${nome}`, import.meta.url)),
    "utf8",
  );

type Evento = typeof eventos.$inferSelect;
type Triagem = typeof triagens.$inferSelect;
type Decisao = typeof decisoes.$inferSelect;

const d = (s: string) => new Date(s);
const demonstracao = {
  fonte: "demonstracao" as const, modalSmtr: null, gtfsVersao: null, routeIdSmtr: null,
  avisoRetiradoEm: null, avisoRetiradoPor: null,
};

// The three example rows of the official templates, as they would sit in the DB.
const evs: Evento[] = [
  {
    idEvento: "ev-0003",
    detectadoEm: d("2026-01-03T14:02:00Z"),
    tipo: "desvio",
    servico: "371",
    idVeiculo: "SA-00087",
    stopId: null,
    descricao: "Veículo a mais de 300 m do traçado n2a4 por 4 minutos seguidos.",
    evidencia: "gps.jsonl.gz: 16 registros de SA-00087 entre 13:58:01Z e 14:02:00Z",
    confianca: 0.55,
    modeloDetector: "distancia-ao-shape-v2",
    idIncidente: null,
    ...demonstracao,
  },
  {
    idEvento: "ev-0001",
    detectadoEm: d("2026-01-03T14:08:40.123Z"),
    tipo: "buraco",
    servico: "371",
    idVeiculo: null,
    stopId: "4124O00003C0",
    descricao: "Intervalo de 31 min no ponto Albano, sentido Praça Seca. A mediana da última hora é 9 min.",
    evidencia: "gps.jsonl.gz: passagens de SA-00412 às 13:37:10Z e de SA-01877 às 14:08:22Z neste ponto",
    confianca: 0.72,
    modeloDetector: "regra-intervalo-v1",
    idIncidente: null,
    ...demonstracao,
  },
  {
    idEvento: "ev-0002",
    detectadoEm: d("2026-01-03T14:05:12Z"),
    tipo: "comboio",
    servico: "371",
    idVeiculo: "SA-00933",
    stopId: "4124O00003C0",
    descricao: "Dois veículos da mesma linha com 50 s de diferença no mesmo ponto.",
    evidencia: "gps.jsonl.gz: SA-00933 às 14:04:22Z e SA-01204 às 14:05:12Z",
    confianca: 0.81,
    modeloDetector: "regra-intervalo-v1",
    idIncidente: null,
    ...demonstracao,
  },
];

const tri = (p: Partial<Triagem> & Pick<Triagem, "id" | "idEvento" | "avaliadoEm">): Triagem => ({
  modeloTriagem: "modelo-b",
  confiancaTriagem: 0.5,
  recomendacao: "nao_avisar",
  textoSugerido: null,
  justificativa: "x",
  runId: null,
  monitorRunId: null,
  ...p,
});

const tris: Triagem[] = [
  tri({
    id: "t1",
    idEvento: "ev-0001",
    avaliadoEm: d("2026-01-03T14:08:55Z"),
    confiancaTriagem: 0.8,
    recomendacao: "avisar",
    textoSugerido:
      "Linha 371 sentido Praça Seca com intervalo acima do normal. Próximo ônibus previsto em 6 min no ponto Albano.",
    justificativa: "Intervalo é mais de 3 vezes a mediana e há veículo a caminho com posição recente.",
  }),
  tri({
    id: "t2",
    idEvento: "ev-0002",
    avaliadoEm: d("2026-01-03T14:05:30Z"),
    confiancaTriagem: 0.65,
    justificativa: "Comboio isolado, sem buraco atrás. Não muda a espera do passageiro.",
  }),
  tri({
    id: "t3",
    idEvento: "ev-0003",
    avaliadoEm: d("2026-01-03T14:02:20Z"),
    confiancaTriagem: 0.4,
    justificativa: "Pode ser desvio real ou erro de GPS. Um veículo só e sem confirmação de outro.",
  }),
  // A later re-triage of ev-0003 without a decision: the decided one wins.
  tri({ id: "t3b", idEvento: "ev-0003", avaliadoEm: d("2026-01-03T15:00:00Z") }),
];

const dec = (p: Omit<Decisao, "id" | "operador"> & { id: string }): Decisao => ({ operador: "Ana (time)", ...p });

const decs: Decisao[] = [
  dec({
    id: "d1",
    triagemId: "t1",
    decisaoHumana: "ajustou",
    decididoEm: d("2026-01-03T14:09:40Z"),
    textoFinal: "Linha 371 para Praça Seca com atraso. Próximo ônibus em cerca de 6 min no ponto Albano.",
  }),
  dec({ id: "d2", triagemId: "t2", decisaoHumana: "aceitou", decididoEm: d("2026-01-03T14:06:02Z"), textoFinal: null }),
  dec({
    id: "d3",
    triagemId: "t3",
    decisaoHumana: "rejeitou",
    decididoEm: d("2026-01-03T14:03:15Z"),
    textoFinal: "Linha 371 com desvio na região de São Cristóvão. Alguns pontos podem não ser atendidos.",
  }),
];

/** Template rows reordered by detection time, as the export sorts them. */
const porHora = (csv: string) => {
  const [cab, ...linhas] = csv.trimEnd().split("\n");
  const ordem = ["ev-0003", "ev-0002", "ev-0001"];
  linhas.sort((a, b) => ordem.indexOf(a.split(",")[0]) - ordem.indexOf(b.split(",")[0]));
  return [cab, ...linhas].join("\n") + "\n";
};

describe("gerarEntregas", () => {
  it("reproduces the official templates byte for byte", () => {
    const { eventosCsv, decisoesCsv } = gerarEntregas(evs, tris, decs);
    expect(eventosCsv).toBe(porHora(modelo("modelo-eventos.csv")));
    expect(decisoesCsv).toBe(porHora(modelo("modelo-decisoes.csv")));
  });

  it("leaves untriaged events out of decisoes and blanks undecided triages", () => {
    const linhas = linhasDecisoes(evs, [tri({ id: "x", idEvento: "ev-0002", avaliadoEm: d("2026-01-03T14:06:00Z") })], []);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ id_evento: "ev-0002", decisao_humana: undefined, decidido_em: null });
  });
});

describe("csv helpers", () => {
  it("formats UTC instants with Z and no millis", () => {
    expect(isoUtc(d("2026-01-03T11:08:40.999-03:00"))).toBe("2026-01-03T14:08:40Z");
  });

  it("escapes commas, quotes and line breaks", () => {
    expect(escaparCsv("simples")).toBe("simples");
    expect(escaparCsv('diz "oi", tchau')).toBe('"diz ""oi"", tchau"');
    expect(escaparCsv("a\nb")).toBe('"a\nb"');
    expect(escaparCsv(null)).toBe("");
    expect(escaparCsv("texto", true)).toBe('"texto"');
  });
});

describe("linhasAcoes", () => {
  it("lista só as decisões que também notificaram a operadora", async () => {
    const { linhasAcoes } = await import("./exportar");
    const t = (id: string, idEvento: string) => ({ id, idEvento }) as never;
    const d = (triagemId: string, min: number) =>
      ({ triagemId, decididoEm: new Date(Date.UTC(2026, 10, 28, 17, min)), operador: "Ana", decisaoHumana: "aceitou" }) as never;
    const linhas = linhasAcoes([t("t1", "ev-1"), t("t2", "ev-2")], [d("t1", 1), d("t2", 2)], new Set(["t2"]));
    expect(linhas).toEqual([
      { id_evento: "ev-2", decidido_em: "2026-11-28T17:02:00Z", operador: "Ana", decisao_humana: "aceitou", acao: "notificou_operadora" },
    ]);
  });
});
