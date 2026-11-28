import assert from "node:assert/strict";
import { test } from "node:test";
import type { RotaApi } from "@repo/shared";
import { receberTelegram } from "./telegram";

const segredo = "segredo-de-teste";
const instante = "2025-04-12T13:00:00Z";
const pontoA = { stopId: "A", nome: "Praça Tiradentes", lat: -22.906, lon: -43.183 };
const pontoB = { stopId: "B", nome: "Maracanã", lat: -22.912, lon: -43.23 };
const rota: RotaApi = {
  totalS: 900,
  embarques: 1,
  baldeacoes: 0,
  aPeM: 150,
  pernas: [
    { tipo: "pe", de: pontoA, para: pontoA, distM: 150, duracaoS: 120 },
    {
      tipo: "onibus", shapeId: "linha-1", linha: "238", destino: "Maracanã",
      esperaS: 180, fonteEspera: "intervalo", viagemS: 600, paradas: [pontoA, pontoB],
    },
  ],
};
type Dependencias = Parameters<typeof receberTelegram>[2];
const deps: Dependencias = {
  buscarOrigem: async () => ({ id: pontoA.stopId, nome: pontoA.nome }),
  consultarTrajeto: async () => ({
    instante,
    resultado: {
      runId: "teste", model: "mock", rota, passos: [], opcoes: [],
      alertas: [{ id: "1", tipo: "atraso", servico: "238", stopId: null, texto: "Trânsito intenso", publicadoEm: instante }],
      resposta: {
        destino: pontoB, escolha: "mais_rapida", precisaEsclarecer: null, resposta: "Resposta do modelo.",
      },
      conferencia: {
        rotaEncontrada: true, chegadaPrevista: "2025-04-12T13:15:00Z", cabeNoHorario: false, problemas: [],
      },
    },
  }),
};

function pedido(texto: string, enviado = segredo, type = "private") {
  return new Request("http://localhost/api/telegram", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": enviado },
    body: JSON.stringify({ message: { chat: { id: 123, type }, text: texto } }),
  });
}

test("valida o segredo e aceita apenas conversas privadas", async () => {
  const isolado = {
    buscarOrigem: async () => assert.fail("consultou origem indevidamente"),
    consultarTrajeto: async () => assert.fail("consultou agente indevidamente"),
  };
  assert.equal((await receberTelegram(pedido("Maracanã"), undefined, isolado)).status, 503);
  assert.equal((await receberTelegram(pedido("Maracanã", "segredo-errado"), segredo, isolado)).status, 401);
  assert.equal((await receberTelegram(pedido("Maracanã", segredo, "group"), segredo, isolado)).status, 204);
  const inicio = await receberTelegram(pedido("/start"), segredo, isolado);
  assert.match((await inicio.json()).text, /Central do Brasil/);
});

test("responde com etapas, prazo, avisos e sugestão do trajeto consultado", async () => {
  const resp = await receberTelegram(pedido("Da Praça Tiradentes para o Maracanã até 10:10"), segredo, {
    ...deps,
    async buscarOrigem(nome) {
      assert.equal(nome, "Praça Tiradentes");
      return deps.buscarOrigem(nome);
    },
    async consultarTrajeto(input) {
      assert.equal(input.origem, "A");
      assert.equal(input.chegarAte, "10:10");
      assert.match(input.pergunta, /Maracanã/);
      return deps.consultarTrajeto(input);
    },
  });
  const resposta = await resp.json();
  assert.equal(resposta.method, "sendMessage");
  assert.equal(resposta.chat_id, 123);
  assert.match(resposta.text, /Saída de Praça Tiradentes/);
  assert.match(resposta.text, /15 min estimados.*10:15.*depois de 10:10/);
  assert.match(resposta.text, /1\. Caminhe[^\n]*\n2\. Pegue o ônibus 238.*Desça em Maracanã/);
  assert.match(resposta.text, /Trânsito intenso/);
  assert.match(resposta.text, /estimada pelo intervalo da linha/);
});

test("pede esclarecimento e reaplica origem e prazo na escolha", async () => {
  const ambigua = await receberTelegram(pedido("Da Praça Tiradentes para o Maracanã até 10:10"), segredo, {
    ...deps,
    async consultarTrajeto(input) {
      const { resultado } = await deps.consultarTrajeto(input);
      return { instante, resultado: { ...resultado, rota: null, opcoes: [{ ...pontoB, usar: "B", nomes: ["Maracanã"] }] } };
    },
  });
  const { text } = await ambigua.json();
  const comando = text.split("\n").find((linha: string) => linha.startsWith("/ponto"));
  assert.equal(comando, "/ponto B A 10:10");
  const escolha = await receberTelegram(pedido(comando), segredo, {
    ...deps,
    async consultarTrajeto(input) {
      assert.equal(input.destino, "B");
      assert.equal(input.origem, "A");
      assert.equal(input.chegarAte, "10:10");
      return deps.consultarTrajeto(input);
    },
  });
  assert.match((await escolha.json()).text, /Rota recomendada até Maracanã/);
});
