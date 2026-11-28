import assert from "node:assert/strict";
import { test } from "node:test";
import { descreverJanela, diaDaSemana } from "./janela-texto";

test("describes the event's Saturday window in Rio time", () => {
  assert.equal(descreverJanela(Date.parse("2026-01-03T13:00:00Z"), Date.parse("2026-01-03T14:10:00Z")), "sábado 03/01, 10h–11h10");
});

test("describes any other day and hours", () => {
  assert.equal(descreverJanela(Date.parse("2026-03-10T21:00:00Z"), Date.parse("2026-03-10T23:30:00Z")), "terça-feira 10/03, 18h–20h30");
  assert.equal(diaDaSemana(Date.parse("2026-03-15T12:00:00Z")), "domingo");
});
