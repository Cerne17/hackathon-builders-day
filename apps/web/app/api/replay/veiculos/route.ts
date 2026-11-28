import { createDb } from "@repo/db";
import { janelaDoReplay } from "@/lib/relogio";
import { tracadosDosVeiculos, vincular } from "@/lib/vinculo";
import { contextoHttp } from "@/lib/relogio";

/**
 * GET /api/replay/veiculos?t=<ISO>&servico=<linha>
 *
 * Fleet positions known at instant `t` (default: the shared simulated clock),
 * from the per-minute replay of Saturday A. `t` is floored to its minute: the
 * snapshot at minute T only holds records with `datetime` and `minuto_utc`
 * before T, so nothing from the future of `t` leaks in.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const db = createDb();

  const janela = await janelaDoReplay(db);
  const tParam = url.searchParams.get("t");
  const historico = tParam ? Date.parse(tParam) : undefined;
  if (historico !== undefined && !Number.isFinite(historico)) {
    return Response.json({ erro: "t deve ser ISO 8601" }, { status: 400 });
  }
  // Explicit historical requests retain their validation. At the shared
  // clock's start the snapshot is empty until the first GPS minute arrives.
  if (historico !== undefined && (historico < janela.inicio + 60_000 || historico > janela.fim)) {
    return Response.json({
      erro: "Fora da janela do replay",
      janela: {
        inicio: new Date(janela.inicio + 60_000).toISOString(),
        fim: new Date(janela.fim).toISOString(),
      },
    }, { status: 400 });
  }
  const contexto = await contextoHttp(db, tParam || undefined);
  if (contexto instanceof Response) return contexto;
  const servico = url.searchParams.get("servico");
  const { leituraPosicoes } = await import("@/lib/posicoes");
  const rows = (await leituraPosicoes(db).frota(contexto)).filter(p => !servico || p.servico === servico);
  const tracados = await tracadosDosVeiculos(db, rows.map(r => r.shapeId));
  const veiculos = rows.map(r => {
    const v = vincular({ ...r, lat: r.latitude, lon: r.longitude }, tracados);
    return { ...r, shapeId: v.shapeId, vinculo: v.vinculo, motivoVinculo: v.motivoVinculo };
  });
  const vinculos = { ok: 0, sem_shape: 0, recusado: 0 };
  for (const v of veiculos) vinculos[v.vinculo]++;
  return Response.json({ fonte: contexto.fonte, instante: new Date(contexto.instante).toISOString(), total: veiculos.length, vinculos, veiculos });
}
