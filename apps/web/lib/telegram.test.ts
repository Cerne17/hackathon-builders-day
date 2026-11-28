import assert from "node:assert/strict";
import { test } from "node:test";
import type { RotaApi } from "@repo/shared";
import { type Conversas, type EstadoConversa, receberTelegram } from "./telegram";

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
  assert.match((await inicio.json()).text, /De onde você vai sair/);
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

test("pede esclarecimento com botões e reaplica origem e prazo no toque", async () => {
  const ambigua = await receberTelegram(pedido("Da Praça Tiradentes para o Maracanã até 10:10"), segredo, {
    ...deps,
    async consultarTrajeto(input) {
      const { resultado } = await deps.consultarTrajeto(input);
      return { instante, resultado: { ...resultado, rota: null, opcoes: [{ ...pontoB, usar: "B", nomes: ["Maracanã"] }] } };
    },
  });
  const corpo = await ambigua.json();
  assert.match(corpo.text, /Toque no destino/);
  const botao = corpo.reply_markup.inline_keyboard[0][0];
  assert.equal(botao.text, "Maracanã");
  assert.equal(botao.callback_data, "p|B|A|10:10");

  const confirmados: string[] = [];
  const toque = new Request("http://localhost/api/telegram", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": segredo },
    body: JSON.stringify({ callback_query: { id: "cb1", data: botao.callback_data, message: { chat: { id: 123, type: "private" } } } }),
  });
  const escolha = await receberTelegram(toque, segredo, {
    ...deps,
    async confirmarBotao(id) {
      confirmados.push(id);
    },
    async consultarTrajeto(input) {
      assert.equal(input.destino, "B");
      assert.equal(input.origem, "A");
      assert.equal(input.chegarAte, "10:10");
      return deps.consultarTrajeto(input);
    },
  });
  const resposta = await escolha.json();
  assert.equal(resposta.chat_id, 123);
  assert.match(resposta.text, /Rota recomendada até Maracanã/);
  assert.equal(resposta.reply_markup.inline_keyboard[0][0].text, "Abrir no app");
  assert.deepEqual(confirmados, ["cb1"]);
});

test("no /start pergunta a partida e oferece enviar a localização", async () => {
  const inicio = await receberTelegram(pedido("/start"), segredo, deps);
  const corpo = await inicio.json();
  assert.ok(corpo.reply_markup.keyboard.flat().some((b: { request_location?: boolean }) => b.request_location));
});

function resposta(texto: string, respondendoA: string) {
  return new Request("http://localhost/api/telegram", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": segredo },
    body: JSON.stringify({ message: { chat: { id: 123, type: "private" }, text: texto, reply_to_message: { text: respondendoA } } }),
  });
}

test("só com o destino, pergunta de onde vai sair em vez de assumir", async () => {
  const pergunta = await receberTelegram(pedido("Quero ir ao Maracanã até 10:10"), segredo, {
    buscarOrigem: async () => assert.fail("não deve buscar origem ainda"),
    consultarTrajeto: async () => assert.fail("não deve planejar sem partida"),
  });
  const corpo = await pergunta.json();
  assert.match(corpo.text, /^Destino: Maracanã até 10:10\nDe onde você vai sair\?/);
  assert.ok(corpo.reply_markup.keyboard.flat().some((b: { request_location?: boolean }) => b.request_location));

  const rota = await receberTelegram(resposta("Praça Tiradentes", corpo.text), segredo, {
    ...deps,
    async buscarOrigem(nome) {
      assert.equal(nome, "Praça Tiradentes");
      return deps.buscarOrigem(nome);
    },
    async consultarTrajeto(input) {
      assert.equal(input.origem, "A");
      assert.match(input.pergunta, /Maracanã/);
      assert.equal(input.chegarAte, "10:10");
      return deps.consultarTrajeto(input);
    },
  });
  const final = await rota.json();
  assert.match(final.text, /Rota recomendada até Maracanã\nSaída de Praça Tiradentes/);
});

test("com a localização, pergunta o destino e usa as coordenadas como partida", async () => {
  const local = new Request("http://localhost/api/telegram", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": segredo },
    body: JSON.stringify({ message: { chat: { id: 123, type: "private" }, location: { latitude: -22.9035, longitude: -43.1909 } } }),
  });
  const pergunta = await (await receberTelegram(local, segredo, deps)).json();
  assert.match(pergunta.text, /Para onde você vai\?/);
  assert.equal(pergunta.reply_markup.force_reply, true);

  const rota = await receberTelegram(resposta("Maracanã", pergunta.text), segredo, {
    ...deps,
    async consultarTrajeto(input) {
      assert.equal(input.origem, "-22.90350,-43.19090");
      assert.equal(input.pergunta, "Maracanã");
      return deps.consultarTrajeto(input);
    },
  });
  assert.match((await rota.json()).text, /Saída de sua localização/);
});

test("o comando /ponto digitado continua funcionando", async () => {
  const resp = await receberTelegram(pedido("/ponto B A"), segredo, {
    ...deps,
    async consultarTrajeto(input) {
      assert.equal(input.destino, "B");
      return deps.consultarTrajeto(input);
    },
  });
  assert.match((await resp.json()).text, /Rota recomendada/);
});

/** In-memory chat state, like telegram_conversas. */
function memoria(): Conversas {
  const m = new Map<string, EstadoConversa>();
  return {
    async ler(id) {
      return m.get(id) ?? null;
    },
    async gravar(id, e) {
      if (e) m.set(id, { ...e, atualizadoEm: Date.now() });
      else m.delete(id);
    },
  };
}
function localizacao() {
  return new Request("http://localhost/api/telegram", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": segredo },
    body: JSON.stringify({ message: { chat: { id: 123, type: "private" }, location: { latitude: -22.9035, longitude: -43.1909 } } }),
  });
}

test("localização e depois o destino digitado sem responder: planeja, não pergunta a partida de novo", async () => {
  const conversas = memoria();
  const pergunta = await (await receberTelegram(localizacao(), segredo, { ...deps, conversas })).json();
  assert.match(pergunta.text, /Para onde você vai\?/);

  const rota = await receberTelegram(pedido("Maracanã"), segredo, {
    ...deps,
    conversas,
    async consultarTrajeto(input) {
      assert.equal(input.origem, "-22.90350,-43.19090");
      assert.equal(input.pergunta, "Maracanã");
      return deps.consultarTrajeto(input);
    },
  });
  const corpo = await rota.json();
  assert.doesNotMatch(corpo.text, /De onde você vai sair/);
  assert.match(corpo.text, /Rota recomendada até Maracanã\nSaída de sua localização/);
});

test("destino e depois a partida digitada sem responder: planeja com as duas", async () => {
  const conversas = memoria();
  await receberTelegram(pedido("Quero ir ao Maracanã"), segredo, { ...deps, conversas });
  const rota = await receberTelegram(pedido("Praça Tiradentes"), segredo, {
    ...deps,
    conversas,
    async consultarTrajeto(input) {
      assert.equal(input.origem, "A");
      assert.equal(input.pergunta, "Maracanã");
      return deps.consultarTrajeto(input);
    },
  });
  assert.match((await rota.json()).text, /Saída de Praça Tiradentes/);
});

test("destino e depois a localização: planeja na hora", async () => {
  const conversas = memoria();
  await receberTelegram(pedido("Quero ir ao Maracanã"), segredo, { ...deps, conversas });
  const rota = await receberTelegram(localizacao(), segredo, {
    ...deps,
    conversas,
    async consultarTrajeto(input) {
      assert.equal(input.origem, "-22.90350,-43.19090");
      assert.equal(input.pergunta, "Maracanã");
      return deps.consultarTrajeto(input);
    },
  });
  assert.match((await rota.json()).text, /Rota recomendada/);
});

test("/start recomeça a conversa", async () => {
  const conversas = memoria();
  await receberTelegram(localizacao(), segredo, { ...deps, conversas });
  await receberTelegram(pedido("/start"), segredo, { ...deps, conversas });
  const corpo = await (await receberTelegram(pedido("Maracanã"), segredo, { ...deps, conversas })).json();
  assert.match(corpo.text, /De onde você vai sair/);
});

function botao(dados: string) {
  return new Request("http://localhost/api/telegram", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": segredo },
    body: JSON.stringify({ callback_query: { id: "cb", data: dados, message: { chat: { id: 123, type: "private" } } } }),
  });
}

test("a rota traz os botões Nova rota e Reportar problema com a linha", async () => {
  const corpo = await (await receberTelegram(pedido("Da Praça Tiradentes para o Maracanã"), segredo, deps)).json();
  const botoes = corpo.reply_markup.inline_keyboard.flat();
  assert.ok(botoes.some((b: { text: string; callback_data?: string }) => b.text === "Nova rota" && b.callback_data === "n"));
  assert.ok(botoes.some((b: { text: string; callback_data?: string }) => b.text === "Reportar problema" && b.callback_data === "r|238"));
});

test("Reportar problema mostra os números de emergência e os tipos; um toque grava o relato da linha", async () => {
  const menu = await (await receberTelegram(botao("r|238"), segredo, deps)).json();
  assert.match(menu.text, /190 Polícia · 193 Bombeiros · 192 SAMU/);
  const tiro = menu.reply_markup.inline_keyboard.flat().find((b: { text: string }) => b.text === "Tiroteio ou violência");
  assert.equal(tiro.callback_data, "c|tiroteio|238");

  const gravados: unknown[] = [];
  const ok = await (
    await receberTelegram(botao(tiro.callback_data), segredo, {
      ...deps,
      async registrarRelato(r) {
        gravados.push(r);
      },
    })
  ).json();
  assert.deepEqual(gravados, [{ tipo: "tiroteio", servico: "238", texto: undefined }]);
  assert.match(ok.text, /Relato registrado: Tiroteio ou violência na linha 238/);
  assert.match(ok.text, /Abaixe-se/);
});

test("Outro pede a descrição e grava o texto digitado depois, mesmo sem responder", async () => {
  const conversas = memoria();
  const gravados: { tipo: string; servico?: string; texto?: string }[] = [];
  const comRelato = { ...deps, conversas, async registrarRelato(r: { tipo: string; servico?: string; texto?: string }) { gravados.push(r); } };
  const pergunta = await (await receberTelegram(botao("c|outro|238"), segredo, comRelato)).json();
  assert.match(pergunta.text, /Conte em poucas palavras/);
  const ok = await (await receberTelegram(pedido("Motorista não abriu a porta de trás"), segredo, comRelato)).json();
  assert.deepEqual(gravados, [{ tipo: "outro", servico: "238", texto: "Motorista não abriu a porta de trás" }]);
  assert.match(ok.text, /Relato registrado: Outro na linha 238/);
});

test("Nova rota limpa a conversa e pergunta de onde vai sair", async () => {
  const conversas = memoria();
  await receberTelegram(localizacao(), segredo, { ...deps, conversas });
  const nova = await (await receberTelegram(botao("n"), segredo, { ...deps, conversas })).json();
  assert.match(nova.text, /^Nova rota\.\nDe onde você vai sair/);
  const depois = await (await receberTelegram(pedido("Maracanã"), segredo, { ...deps, conversas })).json();
  assert.match(depois.text, /De onde você vai sair/);
});

function comId(updateId: number, corpo: Record<string, unknown>) {
  return new Request("http://localhost/api/telegram", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": segredo },
    body: JSON.stringify({ update_id: updateId, ...corpo }),
  });
}

test("reenvio do mesmo update pelo Telegram é respondido uma vez só", async () => {
  let consultas = 0;
  const contando: Dependencias = { ...deps, consultarTrajeto: async (i) => (consultas++, deps.consultarTrajeto(i)) };
  const corpo = { message: { chat: { id: 701, type: "private" }, text: "Da Praça Tiradentes para o Maracanã" } };
  const primeira = await receberTelegram(comId(9001, corpo), segredo, contando);
  assert.equal((await primeira.json()).method, "sendMessage");
  const reenvio = await receberTelegram(comId(9001, corpo), segredo, contando);
  assert.equal(reenvio.status, 200);
  assert.equal(await reenvio.text(), "");
  assert.equal(consultas, 1);
});

test("toque duplo no mesmo botão não repete a rota", async () => {
  let consultas = 0;
  const contando: Dependencias = { ...deps, consultarTrajeto: async (i) => (consultas++, deps.consultarTrajeto(i)) };
  const toque = (id: string) => ({
    callback_query: { id, data: "p|A|B|10:00", message: { chat: { id: 702, type: "private" } } },
  });
  assert.equal((await (await receberTelegram(comId(9101, toque("t1")), segredo, contando)).json()).method, "sendMessage");
  assert.equal((await receberTelegram(comId(9102, toque("t2")), segredo, contando)).status, 204);
  assert.equal(consultas, 1);
});

test("com o token, responde 'digitando' na hora e manda a rota depois", async () => {
  const enviadas: Record<string, unknown>[] = [];
  let pendente: (() => Promise<void>) | undefined;
  const resp = await receberTelegram(
    comId(9201, { message: { chat: { id: 703, type: "private" }, text: "Da Praça Tiradentes para o Maracanã" } }),
    segredo,
    { ...deps, enviarMensagem: async (c) => void enviadas.push(c), emSegundoPlano: (t) => void (pendente = t) },
  );
  assert.deepEqual(await resp.json(), { method: "sendChatAction", chat_id: 703, action: "typing" });
  assert.equal(enviadas.length, 0);
  await pendente?.();
  assert.equal(enviadas.length, 1);
  assert.equal(enviadas[0]?.method, "sendMessage");
  assert.match(String(enviadas[0]?.text), /Saída de Praça Tiradentes/);
});

/** Runs one message with the token path (background task) and the given map deps. */
async function comMapa(texto: string, chatId: number, mapa: Dependencias["mapa"], enviarMensagem?: Dependencias["enviarMensagem"]) {
  const ordem: string[] = [];
  let pendente: (() => Promise<void>) | undefined;
  await receberTelegram(comId(9300 + chatId, { message: { chat: { id: chatId, type: "private" }, text: texto } }), segredo, {
    ...deps,
    mapa,
    enviarMensagem: enviarMensagem ?? (async (c) => void ordem.push(`texto:${String(c.text).includes("Pegue o ônibus 238")}`)),
    emSegundoPlano: (t) => void (pendente = t),
  });
  await pendente?.().catch(() => ordem.push("erro"));
  return ordem;
}

test("com o token, manda as etapas e depois o mapa da rota", async () => {
  const fotos: { chatId: number; png: number[]; legenda: string }[] = [];
  const ordem = await comMapa("Da Praça Tiradentes para o Maracanã", 801, {
    async desenhar(r) {
      assert.equal(r.pernas.length, 2);
      return new Uint8Array([1, 2, 3]);
    },
    async enviarFoto(chatId, png, legenda) {
      fotos.push({ chatId, png: [...png], legenda });
    },
  });
  assert.deepEqual(ordem, ["texto:true"]);
  assert.equal(fotos.length, 1);
  assert.equal(fotos[0].chatId, 801);
  assert.deepEqual(fotos[0].png, [1, 2, 3]);
  assert.match(fotos[0].legenda, /A é a partida e B a chegada/);
});

test("sem rota não desenha mapa; mapa que falha não repete as etapas", async () => {
  const nunca = { desenhar: async () => assert.fail("desenhou sem rota"), enviarFoto: async () => assert.fail("enviou foto sem rota") };
  assert.deepEqual(await comMapa("Maracanã", 802, nunca), ["texto:false"]);
  const falha = { desenhar: async () => { throw new Error("tiles fora do ar"); }, enviarFoto: async () => assert.fail("enviou foto sem imagem") };
  assert.deepEqual(await comMapa("Da Praça Tiradentes para o Maracanã", 803, falha), ["texto:true"]);
});

test("se as etapas não saem, o mapa também não sai", async () => {
  let fotos = 0;
  const ordem = await comMapa(
    "Da Praça Tiradentes para o Maracanã",
    804,
    { desenhar: async () => new Uint8Array([1]), enviarFoto: async () => void fotos++ },
    async () => { throw new Error("rede"); },
  );
  assert.deepEqual(ordem, ["erro"]);
  assert.equal(fotos, 0);
});
