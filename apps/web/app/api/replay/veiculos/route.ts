import { and, asc, createDb, eq, posicoesReplay } from "@repo/db";
import { minutoDoInstante } from "@repo/gps";
import { instanteDaConsulta, janelaDoReplay } from "@/lib/relogio";

/**
 * GET /api/replay/veiculos?t=<ISO>&servico=<linha>
 *
 * Fleet positions known at instant `t` (default: the shared simulated clock),
 * from the per-minute replay of the loaded GPS data (any day and hours). `t` is floored to its minute: the
 * snapshot at minute T only holds records with `datetime` and `minuto_utc`
 * before T, so nothing from the future of `t` leaks in.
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
  const janela = await janelaDoReplay(db);
  if (historico !== undefined && (historico < janela.inicio + 60_000 || historico > janela.fim)) {
    return Response.json({
      erro: "Fora da janela do replay",
      janela: {
        inicio: new Date(janela.inicio + 60_000).toISOString(),
        fim: new Date(janela.fim).toISOString(),
      },
    }, { status: 400 });
  }
  const t = await instanteDaConsulta(db, tParam || undefined);

  const instante = new Date(minutoDoInstante(t));
  const servico = url.searchParams.get("servico");
  const filtro = servico
    ? and(eq(posicoesReplay.instante, instante), eq(posicoesReplay.servico, servico))
    : eq(posicoesReplay.instante, instante);

  const rows = await db
    .select({
      idVeiculo: posicoesReplay.idVeiculo,
      servico: posicoesReplay.servico,
      sentido: posicoesReplay.sentido,
      shapeId: posicoesReplay.shapeId,
      latitude: posicoesReplay.latitude,
      longitude: posicoesReplay.longitude,
      velocidade: posicoesReplay.velocidade,
      registradoEm: posicoesReplay.registradoEm,
      idadeS: posicoesReplay.idadeS,
    })
    .from(posicoesReplay)
    .where(filtro)
    .orderBy(asc(posicoesReplay.idVeiculo));

  return Response.json({ instante: instante.toISOString(), total: rows.length, veiculos: rows });
}
