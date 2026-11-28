import { FEEDS, type Modal } from "./tipos";

export class ErroHttpSmtr extends Error {
  constructor(status: number, readonly retryDepoisMs: number) { super(`SMTR HTTP ${status}`); }
}
/** Bounded fetch. It never follows a redirect to an unconfigured origin. */
export async function buscarFeed(modal: Modal, op: {
  fetch?: typeof fetch; etag?: string | null; modificadoEm?: string | null;
} = {}) {
  const headers = new Headers({ Accept: "application/x-protobuf" });
  if (op.etag) headers.set("If-None-Match", op.etag);
  if (op.modificadoEm) headers.set("If-Modified-Since", op.modificadoEm);
  const res = await (op.fetch ?? fetch)(FEEDS[modal], { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000) });
  if (res.status === 304) return { status: 304 as const };
  if (!res.ok) {
    const valor = res.headers.get("retry-after"), segundos = valor ? Number(valor) : NaN;
    const espera = Number.isFinite(segundos) ? segundos * 1000 : valor ? Date.parse(valor) - Date.now() : 0;
    throw new ErroHttpSmtr(res.status, Number.isFinite(espera) ? Math.min(86_400_000, Math.max(0, espera)) : 0);
  }
  if (Number(res.headers.get("content-length")) > 4_000_000) throw new Error("Feed acima de 4 MB");
  if (!res.body) throw new Error("Feed sem corpo");
  const reader = res.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4_000_000) throw new Error("Feed acima de 4 MB");
      chunks.push(value);
    }
  } catch (e) { await reader.cancel().catch(() => {}); throw e; }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const c of chunks) { bytes.set(c, offset); offset += c.length; }
  return { status: 200 as const, bytes, etag: res.headers.get("etag"), modificadoEm: res.headers.get("last-modified") };
}
