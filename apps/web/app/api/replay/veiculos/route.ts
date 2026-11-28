import { createDb } from "@repo/db";
import { leituraPosicoes } from "@/lib/posicoes";
import { contextoDaConsulta, janelaDoReplay } from "@/lib/relogio";
import { tracadosDosVeiculos, vincular } from "@/lib/vinculo";

/**
 * GET /api/replay/veiculos?t=<ISO>&servico=<linha>
 *
 * Fleet positions known at instant `t` (default: the shared simulated clock),
 * from the per-minute replay of the loaded GPS data (any day and hours). `t` is floored to its minute: the
 * snapshot at minute T only holds records with `datetime` and `minuto_utc`
 * before T, so nothing from the future of `t` leaks in.
 *
 * `shapeId` is the validated link: kept only when the vehicle's service is the
 * shape's line and it is near the polyline (#142). Otherwise it is `null`,
 * `vinculo` is "recusado" and `motivoVinculo` says why. A stopped vehicle far
 * from its shape may be at a garage or terminal: the dataset does not say.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const db = createDb();

  const tParam = url.searchParams.get("t");
  const historico = tParam ? Date.parse(tParam) : undefined;
  if (historico !== undefined && !Number.isFinite(historico)) {
    return Response.json({ erro: "t deve ser ISO 8601" }, { status: 400 });
  }
  // Explicit historical requests retain their validation. At the shared
  // clock's start the snapshot is empty until the first GPS minute arrives.
  const contexto = await contextoDaConsulta(db, tParam || undefined);
  const janela = contexto.fonte === "demonstracao" ? await janelaDoReplay(db) : null;
  if (janela && historico !== undefined && (historico < janela.inicio + 60_000 || historico > janela.fim)) {
    return Response.json({
      erro: "Fora da janela do replay",
      janela: {
        inicio: new Date(janela.inicio + 60_000).toISOString(),
        fim: new Date(janela.fim).toISOString(),
      },
    }, { status: 400 });
  }
  const instante = new Date(contexto.instante);
  const servico = url.searchParams.get("servico");
  const rows = (await leituraPosicoes(db).frota(contexto)).filter(p => !servico || p.servico === servico)
    .map(p => ({ ...p, lat: p.latitude, lon: p.longitude }));

  const tracados = await tracadosDosVeiculos(db, rows.map((r) => r.shapeId));
  const veiculos = rows.map(({ lat, lon, ...r }) => {
    const v = vincular({ ...r, lat, lon }, tracados);
    return { ...r, shapeId: v.shapeId, vinculo: v.vinculo, motivoVinculo: v.motivoVinculo, latitude: lat, longitude: lon };
  });
  const vinculos = { ok: 0, sem_shape: 0, recusado: 0 };
  for (const v of veiculos) vinculos[v.vinculo]++;

  return Response.json({ fonte: contexto.fonte, instante: instante.toISOString(), total: veiculos.length, vinculos, veiculos });
}
