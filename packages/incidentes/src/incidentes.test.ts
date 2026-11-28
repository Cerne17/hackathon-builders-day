import { describe, expect, it } from "vitest";
import {
  type EventoAgrupavel,
  type Incidente,
  type RepositorioIncidentes,
  agruparEventos,
  coordenar,
  eventoRepresentativo,
  prioridade,
  trechoDoEvento,
} from "./index";

const t = (hhmm: string) => new Date(`2026-01-03T${hhmm}:00Z`);

let seq = 0;
function ev(p: Partial<EventoAgrupavel> & { hora: string }): EventoAgrupavel {
  const { hora, ...resto } = p;
  return {
    idEvento: `ev-${String(++seq).padStart(4, "0")}`,
    detectadoEm: t(hora),
    tipo: "atraso",
    servico: "371",
    idVeiculo: null,
    stopId: "P1",
    confianca: 0.5,
    ...resto,
  };
}

describe("trechoDoEvento", () => {
  it("uses the stop, else the line", () => {
    expect(trechoDoEvento({ stopId: "P1", servico: "371" })).toBe("P1");
    expect(trechoDoEvento({ stopId: null, servico: "371" })).toBe("servico:371");
  });
});

describe("eventoRepresentativo", () => {
  it("picks the main type even when a less severe event is more confident", () => {
    const comboio = ev({ hora: "14:00", tipo: "comboio", confianca: 0.9 });
    const buraco = ev({ hora: "14:02", tipo: "buraco", confianca: 0.6 });
    expect(eventoRepresentativo([comboio, buraco]).idEvento).toBe(buraco.idEvento);
  });
});

describe("agruparEventos", () => {
  it("joins events of several lines on one stop within 10 min", () => {
    const evs = [
      ev({ hora: "14:00", servico: "371" }),
      ev({ hora: "14:06", servico: "383", tipo: "buraco" }),
      ev({ hora: "14:12", servico: "371" }), // 6 min after the previous: sliding window
    ];
    const [r, ...resto] = agruparEventos(evs);
    expect(resto).toHaveLength(0);
    expect(r.trecho).toBe("P1");
    expect(r.servicos).toEqual(["371", "383"]);
    expect(r.tipoPrincipal).toBe("buraco");
    expect(r.janelaInicio).toEqual(t("14:00"));
    expect(r.janelaFim).toEqual(t("14:12"));
    expect(r.idsEventos).toEqual(evs.map((e) => e.idEvento));
  });

  it("splits by stop and by gaps larger than the window", () => {
    const rs = agruparEventos([
      ev({ hora: "14:00", stopId: "P1" }),
      ev({ hora: "14:11", stopId: "P1" }),
      ev({ hora: "14:01", stopId: "P2" }),
      ev({ hora: "14:02", stopId: null, servico: "100" }),
    ]);
    expect(rs.map((r) => [r.trecho, r.idsEventos.length])).toEqual([
      ["P1", 1],
      ["P2", 1],
      ["servico:100", 1],
      ["P1", 1],
    ]);
  });

  it("is order independent", () => {
    const evs = [ev({ hora: "14:05" }), ev({ hora: "14:00" }), ev({ hora: "14:30" })];
    expect(agruparEventos(evs)).toEqual(agruparEventos([...evs].reverse()));
  });
});

describe("prioridade", () => {
  it("ranks by type, then lines, then confidence", () => {
    const naoSaiu = prioridade({ servicos: ["1"] }, [{ tipo: "viagem_nao_saiu", confianca: 0.6 }]);
    const desvio = prioridade({ servicos: ["1"] }, [{ tipo: "desvio", confianca: 0.6 }]);
    const atraso = prioridade({ servicos: ["1"] }, [{ tipo: "atraso", confianca: 0.6 }]);
    const gps = prioridade({ servicos: ["1"] }, [{ tipo: "gps_mudo", confianca: 0.6 }]);
    expect(naoSaiu).toBeGreaterThan(desvio);
    expect(desvio).toBeGreaterThan(atraso);
    expect(atraso).toBeGreaterThan(gps);

    const umaLinha = prioridade({ servicos: ["1"] }, [{ tipo: "atraso", confianca: 0.6 }]);
    const tresLinhas = prioridade({ servicos: ["1", "2", "3"] }, [{ tipo: "atraso", confianca: 0.6 }]);
    expect(tresLinhas).toBeGreaterThan(umaLinha);

    const forte = prioridade({ servicos: ["1"] }, [{ tipo: "atraso", confianca: 0.9 }]);
    expect(forte).toBeGreaterThan(umaLinha);
  });

  it("is zero without events", () => {
    expect(prioridade({ servicos: [] }, [])).toBe(0);
  });
});

/** In-memory repository mirroring what the Drizzle one does. */
function repoEmMemoria(eventos: EventoAgrupavel[], incidentes: Incidente[] = [], vinculos = new Map<string, string>()) {
  const incs = new Map(incidentes.map((i) => [i.id, { ...i }]));
  let n = 0;
  const repo: RepositorioIncidentes = {
    async eventosSemIncidente() {
      return eventos.filter((e) => !vinculos.has(e.idEvento));
    },
    async incidentesAtivos() {
      return [...incs.values()].filter((i) => i.status === "aberto" || i.status === "triado");
    },
    async eventosDosIncidentes(ids) {
      return eventos
        .filter((e) => ids.includes(vinculos.get(e.idEvento) ?? ""))
        .map((e) => ({ ...e, idIncidente: vinculos.get(e.idEvento)! }));
    },
    async criarIncidente(dados) {
      const id = `inc-${++n}`;
      incs.set(id, { id, ...dados });
      return id;
    },
    async atualizarIncidente(id, dados) {
      incs.set(id, { ...incs.get(id)!, ...dados });
    },
    async vincularEventos(id, ids) {
      for (const e of ids) vinculos.set(e, id);
    },
  };
  return { repo, incs, vinculos };
}

describe("coordenar", () => {
  it("creates incidents, links events and triages the most confident event", async () => {
    const a = ev({ hora: "14:00", servico: "371", confianca: 0.4 });
    const b = ev({ hora: "14:03", servico: "383", confianca: 0.9, tipo: "buraco" });
    const c = ev({ hora: "14:01", stopId: "P2", tipo: "gps_mudo", confianca: 0.7 });
    const { repo, incs, vinculos } = repoEmMemoria([a, b, c]);
    const triados: string[] = [];

    const r = await coordenar({ repo, triar: async (id) => void triados.push(id) });

    expect(r.criados).toHaveLength(2);
    expect(r.atualizados).toEqual([]);
    // Highest priority incident (buraco on 2 lines) is triaged first.
    expect(triados).toEqual([b.idEvento, c.idEvento]);
    expect(vinculos.get(a.idEvento)).toBe(vinculos.get(b.idEvento));
    expect([...incs.values()].every((i) => i.status === "triado")).toBe(true);
    const p1 = [...incs.values()].find((i) => i.trecho === "P1")!;
    expect(p1.servicos).toEqual(["371", "383"]);
    expect(p1.tipoPrincipal).toBe("buraco");
  });

  it("merges new events into an open incident on the same stretch without re-triaging", async () => {
    const velho = ev({ hora: "14:00", tipo: "atraso", confianca: 0.5 });
    const novo = ev({ hora: "14:08", servico: "383", tipo: "viagem_nao_saiu", confianca: 0.8 });
    const existente: Incidente = {
      id: "inc-velho",
      trecho: "P1",
      janelaInicio: t("14:00"),
      janelaFim: t("14:00"),
      tipoPrincipal: "atraso",
      servicos: ["371"],
      prioridade: prioridade({ servicos: ["371"] }, [velho]),
      status: "triado",
    };
    const { repo, incs, vinculos } = repoEmMemoria(
      [velho, novo],
      [existente],
      new Map([[velho.idEvento, "inc-velho"]]),
    );
    const triados: string[] = [];

    const r = await coordenar({ repo, triar: async (id) => void triados.push(id) });

    expect(r.criados).toEqual([]);
    expect(r.atualizados).toEqual(["inc-velho"]);
    expect(triados).toEqual([]);
    expect(vinculos.get(novo.idEvento)).toBe("inc-velho");
    const inc = incs.get("inc-velho")!;
    expect(inc.janelaFim).toEqual(t("14:08"));
    expect(inc.servicos).toEqual(["371", "383"]);
    expect(inc.tipoPrincipal).toBe("viagem_nao_saiu");
    expect(inc.prioridade).toBeGreaterThan(existente.prioridade);
    expect(inc.status).toBe("triado");
  });

  it("ignores decided incidents and keeps failed triages open", async () => {
    const e = ev({ hora: "14:05" });
    const decidido: Incidente = {
      id: "inc-d",
      trecho: "P1",
      janelaInicio: t("14:00"),
      janelaFim: t("14:00"),
      tipoPrincipal: "atraso",
      servicos: ["371"],
      prioridade: 1,
      status: "decidido",
    };
    const { repo, incs } = repoEmMemoria([e], [decidido]);

    const r = await coordenar({
      repo,
      triar: async () => {
        throw new Error("gateway fora");
      },
    });

    expect(r.criados).toHaveLength(1);
    expect(r.falhasTriagem).toEqual([{ idIncidente: r.criados[0], idEvento: e.idEvento, erro: "gateway fora" }]);
    expect(incs.get(r.criados[0])!.status).toBe("aberto");
    expect(incs.get("inc-d")!.status).toBe("decidido");
  });

  it("respects the triage limit and picks up the leftover incident on the next run", async () => {
    const { repo } = repoEmMemoria([ev({ hora: "14:00", stopId: "A" }), ev({ hora: "14:00", stopId: "B" })]);
    const triados: string[] = [];
    const r = await coordenar({ repo, triar: async (id) => void triados.push(id), limiteTriagens: 1 });
    expect(r.criados).toHaveLength(2);
    expect(triados).toHaveLength(1);

    const again = await coordenar({ repo, triar: async (id) => void triados.push(id), limiteTriagens: 1 });
    expect(again.criados).toEqual([]);
    expect(again.triados).toHaveLength(1);
    expect(new Set(triados).size).toBe(2);

    const idle = await coordenar({ repo, triar: async (id) => void triados.push(id) });
    expect(idle).toEqual({ criados: [], atualizados: [], triados: [], falhasTriagem: [] });
  });
});
