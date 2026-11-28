import type { Posicao } from "@repo/gps";
import { decodificar } from "./adaptador";
import { buscarFeed, ErroHttpSmtr } from "./http";
import type { Catalogo, EstadoFeed, Modal, Snapshot } from "./tipos";

export const INTERVALO_COLETA_MS = 30_000;
export const LEASE_MS = 25_000;
export const RETENCAO_MS = 30 * 60_000;
export type Concessao = { token: string; estado: EstadoFeed; ultimas?: Posicao[] };
/** Implementations must fence *all* writes by token, atomically with checkpoint. */
export interface RepositorioColeta {
  reivindicar(modal: Modal, agora: number, leaseAte: number): Promise<Concessao | null>;
  concluir(modal: Modal, token: string, estado: EstadoFeed, snapshot: Snapshot | null, reterDesde: number): Promise<boolean>;
}

/** One bounded acquisition. A supervisor/scheduler owns cadence, never a page request. */
export async function coletar(op: {
  modal: Modal; catalogo: Catalogo; repo: RepositorioColeta; fetch?: typeof fetch;
  agora: () => number; aleatorio?: () => number;
}) {
  const inicio = op.agora();
  const lease = await op.repo.reivindicar(op.modal, inicio, inicio + LEASE_MS);
  if (!lease) return { status: "ocupado" as const };
  const anterior = lease.estado.versaoGtfs === op.catalogo.versao ? lease.estado
    : { ...lease.estado, versaoGtfs: op.catalogo.versao, publicadoEm: null, etag: null, modificadoEm: null, veiculos: 0 };
  let snapshot: Snapshot | null = null;
  let novo: EstadoFeed;
  try {
    const r = await buscarFeed(op.modal, { fetch: op.fetch, etag: anterior.etag, modificadoEm: anterior.modificadoEm });
    const agora = op.agora();
    if (r.status === 304 && anterior.publicadoEm === null) throw new Error("304 sem snapshot anterior");
    if (r.status === 200) {
      const s = decodificar(r.bytes, op.modal, agora, op.catalogo, lease.ultimas);
      if (anterior.publicadoEm !== null && s.publicadoEm < anterior.publicadoEm) throw new Error("Feed retrocedeu no tempo");
      if (s.publicadoEm !== anterior.publicadoEm) snapshot = s;
      const vinculos: Record<string, number> = {};
      for (const p of s.posicoes) vinculos[p.vinculo] = (vinculos[p.vinculo] ?? 0) + 1;
      novo = { ...anterior, duracaoMs: agora - inicio, falhandoDesde: null, descartes: s.descartes, vinculos, etag: r.etag, modificadoEm: r.modificadoEm, publicadoEm: s.publicadoEm, veiculos: s.posicoes.length,
        ultimoSucesso: agora, ultimaTentativa: inicio, falhas: 0, erro: null, proximaTentativa: agora + INTERVALO_COLETA_MS };
    } else {
      novo = { ...anterior, duracaoMs: agora - inicio, falhandoDesde: null, ultimaTentativa: inicio, ultimoSucesso: agora, falhas: 0, erro: null, proximaTentativa: agora + INTERVALO_COLETA_MS };
    }
  } catch (e) {
    const agora = op.agora(), falhas = anterior.falhas + 1;
    // Shared budget: retries are subsequent acquisitions, no inner retry storm.
    const espera = Math.min(15 * 60_000, INTERVALO_COLETA_MS * 2 ** Math.min(falhas - 1, 5));
    novo = { ...anterior, duracaoMs: agora - inicio, falhandoDesde: anterior.falhandoDesde ?? inicio, ultimaTentativa: inicio, falhas, erro: e instanceof Error ? e.message : String(e),
      proximaTentativa: agora + Math.max(espera, e instanceof ErroHttpSmtr ? e.retryDepoisMs : 0) + Math.floor((op.aleatorio ?? Math.random)() * 5000) };
  }
  const salvo = await op.repo.concluir(op.modal, lease.token, novo, snapshot, op.agora() - RETENCAO_MS);
  return { status: salvo ? novo.erro ? "falhou" as const : "ok" as const : "lease_expirada" as const, estado: novo, novasPosicoes: snapshot?.posicoes.length ?? 0 };
}
