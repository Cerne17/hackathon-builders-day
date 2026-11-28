import type { RotaApi } from "@repo/shared";
import { describe, expect, it } from "vitest";
import { rastroEmMemoria } from "../rastro";
import { modeloRoteirizado } from "../testes/modelo-roteirizado";
import { planejarTrajeto } from "./agente";
import { agruparPorRegiao } from "./ferramentas";
import type { TrajetoDados } from "./tipos";

// 10:30 in Rio (13:30 UTC) on a Saturday of the replay.
const AGORA = Date.parse("2026-01-03T13:30:00Z");
const MARACANA = { stopId: "MAR1", nome: "Maracanã", lat: -22.912, lon: -43.23 };

const rota = (totalMin: number, baldeacoes: number): RotaApi => ({
  totalS: totalMin * 60,
  embarques: baldeacoes + 1,
  baldeacoes,
  aPeM: 300,
  pernas: [
    {
      tipo: "onibus",
      shapeId: "s1",
      linha: "456",
      destino: "Maracanã",
      esperaS: 240,
      fonteEspera: "eta",
      viagemS: totalMin * 60 - 240,
      paradas: [
        { stopId: "ORI1", nome: "Praça Tiradentes", lat: -22.906, lon: -43.183 },
        { stopId: "MAR1", nome: "Maracanã", lat: -22.912, lon: -43.23 },
      ],
    },
  ],
});

function dadosFalsos(opts: { achaDestino?: boolean } = {}): TrajetoDados & { chamadas: string[] } {
  const chamadas: string[] = [];
  return {
    chamadas,
    instante: () => AGORA,
    async buscarLugar(texto) {
      chamadas.push(`buscarLugar:${texto}`);
      return opts.achaDestino === false ? [] : [MARACANA];
    },
    async planejarRotas({ de, para }) {
      chamadas.push(`planejarRotas:${de}->${para}`);
      return { maisRapida: rota(35, 1), menosBaldeacoes: rota(42, 0), alertas: [] };
    },
    async proximosOnibus(stopId) {
      chamadas.push(`proximosOnibus:${stopId}`);
      return { ponto: MARACANA, chegadas: [] };
    },
  };
}

const final = (o: object) => ({ texto: JSON.stringify(o) });

describe("planejarTrajeto", () => {
  it("acha o destino, planeja, confere o horário e devolve a rota da ferramenta", async () => {
    const dados = dadosFalsos();
    const { rastro, runs } = rastroEmMemoria();
    const model = modeloRoteirizado([
      { ferramenta: "buscarLugar", input: { texto: "Maracanã" } },
      { ferramenta: "planejarRotas", input: { de: "-22.906,-43.183", para: "MAR1" } },
      { ferramenta: "conferirChegada", input: { escolha: "mais_rapida", chegarAte: "11:30" } },
      final({
        resposta: "Pegue o 456 na Praça Tiradentes, com 1 baldeação. Chega em 35 min, antes das 11:30.",
        escolha: "mais_rapida",
        destino: { stopId: "MAR1", nome: "Maracanã" },
        precisaEsclarecer: null,
      }),
    ]);

    const r = await planejarTrajeto({
      pergunta: "Como chego no Maracanã antes das 11h30?",
      origem: "-22.906,-43.183",
      dados,
      rastro,
      model,
    });

    expect(dados.chamadas).toEqual(["buscarLugar:Maracanã", "planejarRotas:-22.906,-43.183->MAR1"]);
    expect(r.rota?.totalS).toBe(35 * 60);
    expect(r.conferencia).toEqual({
      rotaEncontrada: true,
      chegadaPrevista: "2026-01-03T14:05:00.000Z",
      cabeNoHorario: true,
      problemas: [],
    });
    expect(runs.get(r.runId)!.agent).toBe("trajeto");
    expect(r.passos.filter((p) => p.kind === "tool_call").map((p) => p.toolName)).toEqual([
      "buscarLugar",
      "planejarRotas",
      "conferirChegada",
    ]);
  });

  it("pergunta ao passageiro quando o destino não é encontrado, sem inventar rota", async () => {
    const { rastro } = rastroEmMemoria();
    const model = modeloRoteirizado([
      { ferramenta: "buscarLugar", input: { texto: "Shopping X" } },
      final({ resposta: "Não achei esse lugar.", escolha: "nenhuma", destino: null, precisaEsclarecer: "Qual bairro?" }),
    ]);

    const r = await planejarTrajeto({
      pergunta: "Quero ir ao Shopping X",
      origem: "-22.906,-43.183",
      dados: dadosFalsos({ achaDestino: false }),
      rastro,
      model,
    });

    expect(r.rota).toBeNull();
    expect(r.resposta.precisaEsclarecer).toBe("Qual bairro?");
    expect(r.conferencia.problemas).toEqual([]);
  });

  it("aponta quando o modelo recomenda rota sem ter planejado (alucinação)", async () => {
    const { rastro } = rastroEmMemoria();
    const model = modeloRoteirizado([
      final({
        resposta: "Pegue o 999, chega em 10 min.",
        escolha: "mais_rapida",
        destino: { stopId: "MAR1", nome: "Maracanã" },
        precisaEsclarecer: null,
      }),
    ]);

    const r = await planejarTrajeto({ pergunta: "Maracanã", origem: "-22.906,-43.183", dados: dadosFalsos(), rastro, model });

    expect(r.rota).toBeNull();
    expect(r.conferencia.rotaEncontrada).toBe(false);
    expect(r.conferencia.problemas).toContain("A rota escolhida não existe no planejamento retornado");
  });

  it("aponta quando a rota não cabe no horário e a resposta não avisa", async () => {
    const { rastro } = rastroEmMemoria();
    const model = modeloRoteirizado([
      { ferramenta: "planejarRotas", input: { de: "-22.906,-43.183", para: "MAR1" } },
      final({
        resposta: "Pegue o 456, chega em 35 min.",
        escolha: "mais_rapida",
        destino: { stopId: "MAR1", nome: "Maracanã" },
        precisaEsclarecer: null,
      }),
    ]);

    const r = await planejarTrajeto({
      pergunta: "Maracanã",
      origem: "-22.906,-43.183",
      chegarAte: "10:45",
      dados: dadosFalsos(),
      rastro,
      model,
    });

    expect(r.conferencia.cabeNoHorario).toBe(false);
    expect(r.conferencia.problemas).toEqual(["A rota chega depois de 10:45, e a resposta não avisa isso"]);
  });
});

describe("agruparPorRegiao", () => {
  it("junta acessos vizinhos e separa um homônimo a 2 km", () => {
    const g = agruparPorRegiao([
      { stopId: "R1", nome: "Maracanã", lat: -22.92908, lon: -43.23908 },
      { stopId: "S1", nome: "Maracanã - Acesso Sul", lat: -22.913877, lon: -43.23094 },
      { stopId: "L1", nome: "Maracanã - Acesso Leste", lat: -22.91351, lon: -43.22771 },
    ]);
    expect(g.map((x) => x.nomes.sort())).toEqual([["Maracanã"], ["Maracanã - Acesso Leste", "Maracanã - Acesso Sul"]]);
  });

  it("não pergunta quando um grupo só repete nomes de outro maior", () => {
    const g = agruparPorRegiao([
      { stopId: "R1", nome: "Maracanã", lat: -22.92908, lon: -43.23908 },
      { stopId: "M2", nome: "Maracanã", lat: -22.919985, lon: -43.233785 },
      { stopId: "S1", nome: "Maracanã - Acesso Sul", lat: -22.919, lon: -43.233 },
      { stopId: "L1", nome: "Maracanã - Acesso Leste", lat: -22.9195, lon: -43.2325 },
    ]);
    expect(g).toHaveLength(1);
    expect(g[0].nomes.sort()).toEqual(["Maracanã", "Maracanã - Acesso Leste", "Maracanã - Acesso Sul"]);
  });
});

describe("trava de destino ambíguo", () => {
  it("planejarRotas recusa enquanto houver lugares distantes com o mesmo nome", async () => {
    const dados = dadosFalsos();
    dados.buscarLugar = async () => [
      { stopId: "R1", nome: "Maracanã", lat: -22.92908, lon: -43.23908 },
      { stopId: "S1", nome: "Maracanã - Acesso Sul", lat: -22.913877, lon: -43.23094 },
    ];
    const { rastro, runs } = rastroEmMemoria();
    const model = modeloRoteirizado([
      { ferramenta: "buscarLugar", input: { texto: "Maracanã" } },
      { ferramenta: "planejarRotas", input: { de: "-22.906,-43.183", para: "R1" } },
      final({ resposta: "Qual Maracanã?", escolha: "nenhuma", destino: null, precisaEsclarecer: "Rua Maracanã ou o estádio?" }),
    ]);

    const r = await planejarTrajeto({ pergunta: "Maracanã", origem: "-22.906,-43.183", dados, rastro, model });

    expect(dados.chamadas.some((c) => c.startsWith("planejarRotas"))).toBe(false);
    expect(r.opcoes).toHaveLength(2);
    const recusa = runs.get(r.runId)!.passos.find((p) => p.kind === "tool_result" && p.toolName === "planejarRotas");
    expect(recusa?.payload).toMatchObject({ erro: expect.stringContaining("ambíguo") });
  });

  it("planeja quando o passageiro já escolheu o destino", async () => {
    const dados = dadosFalsos();
    const { rastro } = rastroEmMemoria();
    const model = modeloRoteirizado([
      { ferramenta: "planejarRotas", input: { de: "-22.906,-43.183", para: "S1" } },
      final({ resposta: "Pegue o 456.", escolha: "mais_rapida", destino: { stopId: "S1", nome: "Maracanã - Acesso Sul" }, precisaEsclarecer: null }),
    ]);

    const r = await planejarTrajeto({ pergunta: "Maracanã", origem: "-22.906,-43.183", destino: "S1", dados, rastro, model });

    expect(r.conferencia.rotaEncontrada).toBe(true);
  });
});
