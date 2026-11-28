import type { StepResult, ToolSet } from "ai";

export type PassoRastro = {
  stepIndex: number;
  kind: "text" | "tool_call" | "tool_result";
  toolName: string | null;
  payload: unknown;
};

/** Where agent runs are recorded. `agent_runs`/`agent_steps` in prod, memory in tests. */
export interface Rastro {
  iniciar(agent: string, model: string, input: unknown): Promise<string>;
  concluir(
    runId: string,
    r: { output: unknown; passos: PassoRastro[]; inputTokens?: number; outputTokens?: number },
  ): Promise<void>;
  falhar(runId: string, erro: string, passos: PassoRastro[]): Promise<void>;
}

/** Flattens SDK steps into trace rows: every tool call and result, in order. */
export function passosDoRastro<T extends ToolSet>(steps: ReadonlyArray<StepResult<T>>): PassoRastro[] {
  const passos: PassoRastro[] = [];
  for (const step of steps) {
    for (const call of step.toolCalls) {
      passos.push({ stepIndex: passos.length, kind: "tool_call", toolName: call.toolName, payload: call.input });
    }
    for (const result of step.toolResults) {
      passos.push({ stepIndex: passos.length, kind: "tool_result", toolName: result.toolName, payload: result.output });
    }
    if (step.text) passos.push({ stepIndex: passos.length, kind: "text", toolName: null, payload: step.text });
  }
  return passos;
}

/** In-memory trace for tests and local scripts. */
export function rastroEmMemoria() {
  const runs = new Map<
    string,
    { agent: string; model: string; input: unknown; status: string; output?: unknown; erro?: string; passos: PassoRastro[] }
  >();
  const rastro: Rastro = {
    async iniciar(agent, model, input) {
      const id = `run-${runs.size + 1}`;
      runs.set(id, { agent, model, input, status: "running", passos: [] });
      return id;
    },
    async concluir(id, { output, passos }) {
      Object.assign(runs.get(id)!, { status: "succeeded", output, passos });
    },
    async falhar(id, erro, passos) {
      Object.assign(runs.get(id)!, { status: "failed", erro, passos });
    },
  };
  return { rastro, runs };
}
