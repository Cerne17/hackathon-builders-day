import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChegadaApi, RespostaLinha } from "@repo/shared";
import { localizarOnibusEmbarcado } from "./onibus-embarcado";

const chegada = (idVeiculo: string, minutos: number): ChegadaApi => ({
  idVeiculo, minutos, shapeId: "483-ida", linha: "483", destino: "Copacabana",
  chegada: "2026-01-03T13:40:00Z", min: null, max: null, idadeGpsS: 10,
  paradasRestantes: minutos === 1 ? 1 : 15, gpsMudo: false,
});
const linha: RespostaLinha = {
  instante: "2026-01-03T13:30:00Z", shapeId: "483-ida", linha: "483", nome: null, destino: "Copacabana", cor: null,
  tracado: [], pontos: [], intervaloMin: 10,
  veiculos: ["embarcado", "perto-do-destino"].map(idVeiculo => ({ idVeiculo, lat: -22.95, lon: -43.19, idadeS: 10, gpsMudo: false })),
};
const chegadas = [chegada("perto-do-destino", 1), chegada("embarcado", 20)];

test("embarque manual sem identificação não escolhe o ônibus a 1 min de Copacabana", () => {
  assert.equal(localizarOnibusEmbarcado(null, linha.shapeId, chegadas, linha), null);
});
test("segue apenas o ônibus identificado, mesmo havendo outro a um ponto do destino", () => {
  const r = localizarOnibusEmbarcado("embarcado", linha.shapeId, chegadas, linha)!;
  assert.equal(r.veiculo.idVeiculo, "embarcado");
  assert.equal(r.chegada.minutos, 20);
  assert.equal(r.chegada.paradasRestantes, 15);
});
test("não troca de veículo se a chegada do embarcado desaparece", () => {
  assert.equal(localizarOnibusEmbarcado("embarcado", linha.shapeId, chegadas.slice(0, 1), linha), null);
});
test("GPS perdido ou traçado diferente suspende as instruções de descida", () => {
  assert.equal(localizarOnibusEmbarcado("embarcado", linha.shapeId, chegadas, { ...linha, veiculos: linha.veiculos.map(v => ({ ...v, gpsMudo: true })) }), null);
  assert.equal(localizarOnibusEmbarcado("embarcado", linha.shapeId, chegadas, { ...linha, veiculos: [] }), null);
  assert.equal(localizarOnibusEmbarcado("embarcado", "483-volta", chegadas, linha), null);
});
test("não usa uma previsão antiga enquanto o GPS do mapa já foi atualizado", () => {
  assert.equal(localizarOnibusEmbarcado("embarcado", linha.shapeId, chegadas.map(c => ({ ...c, idadeGpsS: 301 })), linha), null);
});
