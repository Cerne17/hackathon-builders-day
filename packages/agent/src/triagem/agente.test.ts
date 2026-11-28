import { describe, expect, it } from "vitest";
import { rastroEmMemoria } from "../rastro";
import { dadosEmMemoria } from "../testes/fixtures";
import { modeloRoteirizado } from "../testes/modelo-roteirizado";
import { triarEvento } from "./agente";

const respostaFinal = (o: object) => ({ texto: JSON.stringify(o) });

describe("triarEvento", () => {
  it("consulta as ferramentas, devolve a triagem validada e grava o rastro", async () => {
    const dados = dadosEmMemoria();
    const { rastro, runs } = rastroEmMemoria();
    const model = modeloRoteirizado([
      { ferramenta: "buscarEvento", input: { idEvento: "ev-0001" } },
      { ferramenta: "eventosRecentesDaLinha", input: { servico: "371", antesDe: "2026-01-03T14:08:40Z", limite: 5 } },
      { ferramenta: "decisoesPassadas", input: { tipo: "buraco", limite: 5 } },
      respostaFinal({
        recomendacao: "avisar",
        confianca: 0.8,
        textoSugerido: "Linha 371 sentido Praça Seca com intervalo acima do normal no ponto Albano.",
        justificativa: "Intervalo de 31 min contra mediana de 9 min.",
      }),
    ]);

    const r = await triarEvento({ idEvento: "ev-0001", dados, rastro, model });

    expect(r.triagem.recomendacao).toBe("avisar");
    expect(r.model).toBe("mock/roteiro");
    expect(dados.chamadas).toEqual([
      "buscarEvento:ev-0001",
      "eventosRecentesDaLinha:371",
      "decisoesPassadas:buraco",
    ]);
    const run = runs.get(r.runId)!;
    expect(run.status).toBe("succeeded");
    expect(run.passos.filter((p) => p.kind === "tool_call").map((p) => p.toolName)).toEqual([
      "buscarEvento",
      "eventosRecentesDaLinha",
      "decisoesPassadas",
    ]);
    // The tool result the agent saw is the real event from the data source.
    expect(run.passos.find((p) => p.kind === "tool_result")?.payload).toMatchObject({ idEvento: "ev-0001" });
  });

  it("responde com erro na ferramenta quando o evento não existe, sem quebrar o laço", async () => {
    const { rastro, runs } = rastroEmMemoria();
    const model = modeloRoteirizado([
      { ferramenta: "buscarEvento", input: { idEvento: "nao-existe" } },
      respostaFinal({
        recomendacao: "nao_avisar",
        confianca: 0.1,
        textoSugerido: null,
        justificativa: "Evento não encontrado.",
      }),
    ]);

    const r = await triarEvento({ idEvento: "nao-existe", dados: dadosEmMemoria(), rastro, model });

    expect(r.triagem.recomendacao).toBe("nao_avisar");
    expect(runs.get(r.runId)!.passos.find((p) => p.kind === "tool_result")?.payload).toEqual({
      erro: "Evento nao-existe não encontrado",
    });
  });

  it("acrescenta o contexto extra ao pedido e ao input do rastro", async () => {
    const { rastro, runs } = rastroEmMemoria();
    const model = modeloRoteirizado([
      { ferramenta: "buscarEvento", input: { idEvento: "ev-0003" } },
      respostaFinal({ recomendacao: "nao_avisar", confianca: 0.3, textoSugerido: null, justificativa: "GPS mudo." }),
    ]);

    const r = await triarEvento({
      idEvento: "ev-0003",
      dados: dadosEmMemoria(),
      rastro,
      model,
      contexto: "Parecer do Monitor: GPS mudo.",
    });

    expect(JSON.stringify(model.doGenerateCalls[0].prompt)).toContain("Parecer do Monitor: GPS mudo.");
    expect(runs.get(r.runId)!.input).toEqual({ idEvento: "ev-0003", contexto: "Parecer do Monitor: GPS mudo." });
  });

  it("marca o run como falho quando o modelo devolve saída fora do schema", async () => {
    const { rastro, runs } = rastroEmMemoria();
    const model = modeloRoteirizado([respostaFinal({ recomendacao: "talvez", confianca: 2 })]);

    await expect(triarEvento({ idEvento: "ev-0001", dados: dadosEmMemoria(), rastro, model })).rejects.toThrow();

    const [run] = [...runs.values()];
    expect(run.status).toBe("failed");
  });
});

describe("triarEvento com relatos de passageiros", () => {
  it("lê os relatos da linha, conta por tipo e usa como evidência", async () => {
    const dados = dadosEmMemoria();
    const { rastro, runs } = rastroEmMemoria();
    const model = modeloRoteirizado([
      { ferramenta: "buscarEvento", input: { idEvento: "ev-0001" } },
      { ferramenta: "relatosDePassageiros", input: { servico: "371", antesDe: "2026-01-03T14:08:40Z", limite: 20 } },
      respostaFinal({
        recomendacao: "avisar",
        confianca: 0.85,
        textoSugerido: "Linha 371 sentido Praça Seca com intervalo acima do normal no ponto Albano.",
        justificativa: "Intervalo alto e 2 relatos de 'não passou' no mesmo ponto.",
      }),
    ]);

    const r = await triarEvento({ idEvento: "ev-0001", dados, rastro, model });

    expect(dados.chamadas).toEqual(["buscarEvento:ev-0001", "relatosDePassageiros:371"]);
    const resultado = runs.get(r.runId)!.passos.filter((p) => p.kind === "tool_result")[1]?.payload;
    // Only line 371, only before the event, with the count per kind.
    expect(resultado).toMatchObject({ total: 2, porTipo: { nao_passou: 2 } });
  });
});
