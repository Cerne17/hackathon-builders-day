/**
 * Best-effort rate limit per client, in memory of one function instance (#103).
 * Nothing is stored in the database: the key is the caller's IP, kept only
 * here and only for the window. Several instances each count on their own,
 * which is enough to stop one script from flooding the operator's queue.
 */
export function criarLimite({ maximo, janelaMs }: { maximo: number; janelaMs: number }) {
  const vistos = new Map<string, number[]>();
  return {
    /** True when this call is allowed; records it. */
    permitir(chave: string, agora = Date.now()) {
      const recentes = (vistos.get(chave) ?? []).filter((t) => agora - t < janelaMs);
      if (recentes.length >= maximo) {
        vistos.set(chave, recentes);
        return false;
      }
      recentes.push(agora);
      vistos.set(chave, recentes);
      // Keep memory bounded on a long-lived instance.
      if (vistos.size > 5000) for (const [k, ts] of vistos) if (!ts.some((t) => agora - t < janelaMs)) vistos.delete(k);
      return true;
    },
  };
}

/** Caller IP as Vercel forwards it; "anonimo" when unknown. */
export const ipDe = (req: Request) =>
  req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "anonimo";
