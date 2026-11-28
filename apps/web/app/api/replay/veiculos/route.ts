import { and, asc, createDb, eq, posicoesReplay } from "@repo/db";
import { JANELA_SABADO_A, instanteSimulado, minutoDoInstante } from "@repo/gps";
import { lerRelogio } from "@/lib/relogio";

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

  const tParam = url.searchParams.get("t");
  let t: number;
  if (tParam) {
    t = Date.parse(tParam);
    if (!Number.isFinite(t)) return Response.json({ erro: "t deve ser ISO 8601" }, { status: 400 });
  } else {
    t = instanteSimulado(await lerRelogio(db));
  }
  if (t < JANELA_SABADO_A.inicio + 60_000 || t > JANELA_SABADO_A.fim) {
    return Response.json(
      {
        erro: "Fora da janela do replay",
        janela: {
          inicio: new Date(JANELA_SABADO_A.inicio + 60_000).toISOString(),
          fim: new Date(JANELA_SABADO_A.fim).toISOString(),
        },
      },
      { status: 400 },
    );
  }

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
