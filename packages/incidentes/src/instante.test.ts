import { describe, expect, it } from "vitest";
import { type EventoAgrupavel, type Incidente, type RepositorioIncidentes, filaNoInstante, repositorioNoInstante } from "./index";

const t = (hhmm: string) => new Date(`2026-01-03T${hhmm}:00Z`);
const ev = (idEvento: string, hora: string, p: Partial<EventoAgrupavel> = {}): EventoAgrupavel => ({
  idEvento,
  detectadoEm: t(hora),
  tipo: "atraso",
  servico: "371",
  idVeiculo: null,
  stopId: "P1",
  confianca: 0.5,
  ...p,
});
const inc = (id: string, inicio: string, fim: string, p: Partial<Incidente> = {}): Incidente => ({
  id,
  trecho: "P1",
  janelaInicio: t(inicio),
  janelaFim: t(fim),
  tipoPrincipal: "atraso",
  servicos: ["371"],
  prioridade: 1,
  status: "aberto",
  ...p,
});

describe("filaNoInstante", () => {
  const fila = [
    { ...inc("a", "13:30", "13:50"), eventos: [ev("e1", "13:30"), ev("e2", "13:50", { tipo: "buraco", servico: "383", confianca: 0.9 })], triagem: { idEvento: "e2" } },
    { ...inc("b", "14:05", "14:05"), eventos: [ev("e3", "14:05")], triagem: null },
  ];

  it("hides future events and incidents, and recomputes the summary", () => {
    const r = filaNoInstante(fila, t("13:41").getTime());
    expect(r.map((i) => i.id)).toEqual(["a"]);
    expect(r[0].eventos.map((e) => e.idEvento)).toEqual(["e1"]);
    expect(r[0].janelaFim).toEqual(t("13:30"));
    expect(r[0].servicos).toEqual(["371"]);
    expect(r[0].tipoPrincipal).toBe("atraso");
    // The triage was of e2, which is not visible yet.
    expect(r[0].triagem).toBeNull();
  });

  it("shows everything once the clock passes the last event", () => {
    const r = filaNoInstante(fila, t("14:10").getTime());
    expect(r.map((i) => i.id).sort()).toEqual(["a", "b"]);
    expect(r.find((i) => i.id === "a")!.triagem).toEqual({ idEvento: "e2" });
    expect(r.find((i) => i.id === "a")!.tipoPrincipal).toBe("buraco");
  });
});

describe("repositorioNoInstante", () => {
  it("only hands visible events and incidents to the coordinator", async () => {
    const base: RepositorioIncidentes = {
      eventosSemIncidente: async () => [ev("e1", "13:30"), ev("e9", "14:00")],
      incidentesAtivos: async () => [inc("a", "13:00", "13:20"), inc("b", "13:50", "14:00")],
      eventosDosIncidentes: async () => [{ ...ev("e5", "13:10"), idIncidente: "a" }, { ...ev("e6", "13:55"), idIncidente: "b" }],
      criarIncidente: async () => "x",
      atualizarIncidente: async () => {},
      vincularEventos: async () => {},
    };
    const r = repositorioNoInstante(base, t("13:45").getTime());
    expect((await r.eventosSemIncidente()).map((e) => e.idEvento)).toEqual(["e1"]);
    expect((await r.incidentesAtivos()).map((i) => i.id)).toEqual(["a"]);
    expect((await r.eventosDosIncidentes(["a", "b"])).map((e) => e.idEvento)).toEqual(["e5"]);
  });
});
