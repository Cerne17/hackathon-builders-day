import { describe, expect, it } from "vitest";
import { rastroEmMemoria } from "../rastro";
import { dadosEmMemoria } from "../testes/fixtures";
import { modeloRoteirizado } from "../testes/modelo-roteirizado";
import { triarEvento } from "./agente";
import { textoPadrao } from "./texto";

const avisarSemTexto = {
  texto: JSON.stringify({
    recomendacao: "avisar",
    confianca: 0.9,
    textoSugerido: null,
    justificativa: "Intervalo de 31 min contra mediana de 9 min.",
  }),
};

describe("triagem que recomenda avisar sem texto", () => {
  it("completa o texto com uma chamada curta ao modelo", async () => {
    const model = modeloRoteirizado([
      { ferramenta: "buscarEvento", input: { idEvento: "ev-0001" } },
      avisarSemTexto,
      { texto: JSON.stringify({ textoSugerido: "Linha 371: intervalo maior que o normal no ponto Albano." }) },
    ]);
    const r = await triarEvento({ idEvento: "ev-0001", dados: dadosEmMemoria(), rastro: rastroEmMemoria().rastro, model });

    expect(r.origemTexto).toBe("complemento");
    expect(r.triagem.textoSugerido).toBe("Linha 371: intervalo maior que o normal no ponto Albano.");
  });

  it("usa o texto padrão do evento quando o complemento também falha", async () => {
    const model = modeloRoteirizado([
      { ferramenta: "buscarEvento", input: { idEvento: "ev-0001" } },
      avisarSemTexto,
      { texto: "sem json" },
    ]);
    const r = await triarEvento({ idEvento: "ev-0001", dados: dadosEmMemoria(), rastro: rastroEmMemoria().rastro, model });

    expect(r.origemTexto).toBe("padrao");
    expect(r.triagem.textoSugerido).toBe(textoPadrao({ tipo: "buraco", servico: "371" }));
  });

  it("não mexe quando a triagem já trouxe o texto", async () => {
    const model = modeloRoteirizado([
      { ferramenta: "buscarEvento", input: { idEvento: "ev-0001" } },
      { texto: JSON.stringify({ recomendacao: "avisar", confianca: 0.8, textoSugerido: "Linha 371 com intervalo maior.", justificativa: "x" }) },
    ]);
    const r = await triarEvento({ idEvento: "ev-0001", dados: dadosEmMemoria(), rastro: rastroEmMemoria().rastro, model });

    expect(r.origemTexto).toBe("triagem");
  });
});
