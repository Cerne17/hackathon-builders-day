/**
 * "Agentes de linha ativos agora" (#61, fluxo 2): one row per line with an
 * open or triaged incident, with the state of the agents working on it.
 */
export type EstadoAgente = "aguardando_investigacao" | "investigando" | "falhou" | "aguardando_humano" | "concluido";

export type IncidenteDeLinha = {
  servicos: string[];
  status: "aberto" | "triado" | "decidido" | "descartado";
  prioridade: number;
  /** Status of the latest agent run on the incident (Monitor or Triagem), if any. */
  ultimoRun: "running" | "waiting_human" | "succeeded" | "failed" | null;
  temTriagem: boolean;
  decidido: boolean;
};

export function estadoDoAgente(i: IncidenteDeLinha): EstadoAgente {
  if (i.decidido || i.status === "decidido" || i.status === "descartado") return "concluido";
  if (i.ultimoRun === "running") return "investigando";
  if (i.temTriagem || i.ultimoRun === "waiting_human") return "aguardando_humano";
  if (i.ultimoRun === "failed") return "falhou";
  return "aguardando_investigacao";
}

const ORDEM: Record<EstadoAgente, number> = {
  investigando: 0,
  aguardando_humano: 1,
  falhou: 2,
  aguardando_investigacao: 3,
  concluido: 4,
};

export type AgenteDeLinha = { servico: string; estado: EstadoAgente; incidentes: number; prioridade: number };

/** Lines with an active incident, each with its most urgent agent state. */
export function agentesPorLinha(incidentes: IncidenteDeLinha[]): AgenteDeLinha[] {
  const porLinha = new Map<string, AgenteDeLinha>();
  for (const i of incidentes) {
    if (i.status !== "aberto" && i.status !== "triado") continue;
    const estado = estadoDoAgente(i);
    for (const servico of i.servicos) {
      const a = porLinha.get(servico);
      if (!a) porLinha.set(servico, { servico, estado, incidentes: 1, prioridade: i.prioridade });
      else {
        a.incidentes += 1;
        a.prioridade = Math.max(a.prioridade, i.prioridade);
        if (ORDEM[estado] < ORDEM[a.estado]) a.estado = estado;
      }
    }
  }
  return [...porLinha.values()].sort((a, b) => ORDEM[a.estado] - ORDEM[b.estado] || b.prioridade - a.prioridade);
}
