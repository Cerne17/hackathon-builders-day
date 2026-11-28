import { createDb } from "@repo/db";
import { preverChegada } from "@repo/eta";
import { type Coordenada, type GrafoPronto, rotear } from "@repo/routing";
import { carregarGrafo } from "@repo/routing/carregar";
import { consultaRotas } from "@repo/shared";
import { after } from "next/server";
import { z } from "zod";
import { registrarTrajeto } from "@/lib/conta";
import { alertasPublicados, erroConsulta, horaLocal, instanteDaConsulta, redeEta, trilhasRecentes } from "@/lib/passageiro";
import { lerSessao } from "@/lib/sessao";

/** Walk radius from the origin / to the destination (m). */
const RAIO_ACESSO_M = 600;
/** First-boarding stops that get a real-ETA wait (nearest first); the rest use headway ÷ 2. */
const MAX_PONTOS_ETA = 8;

type Lugar = z.infer<typeof consultaRotas>["de"];

function coordenada(g: GrafoPronto, l: Lugar): Coordenada | null {
  if (l.tipo === "coordenada") return { lat: l.lat, lon: l.lon };
  const p = g.pontos.get(l.stopId);
  return p ? { lat: p.lat, lon: p.lon } : null;
}

/**
 * GET /api/rotas?de=<lat,lon|stop_id>&para=<lat,lon|stop_id>&t=<ISO>&k=<1..5>
 * Fastest route and fewest-transfers route (ADR 0007), with alerts on the
 * lines and stops they use. First boarding waits come from the real ETA.
 * Signed-in users also get the lookup saved in their history (/api/historico).
 */
export async function GET(req: Request) {
  const q = consultaRotas.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return erroConsulta(z.treeifyError(q.error));

  const db = createDb();
  // Signed-in users get the lookup in their history (#22). Runs after the
  // response, and a failure there never breaks the route itself.
  const params = new URL(req.url).searchParams;
  after(async () => {
    try {
      const sessao = await lerSessao(req.headers);
      if (sessao) await registrarTrajeto(db, sessao.user.id, params.get("de")!.trim(), params.get("para")!.trim());
    } catch (e) {
      console.error("historico: falha ao registrar trajeto", e);
    }
  });

  const T = await instanteDaConsulta(db, q.data.t);
  const g = await carregarGrafo(db, horaLocal(T));
  const origem = coordenada(g, q.data.de);
  const destino = coordenada(g, q.data.para);
  if (!origem || !destino) return Response.json({ erro: "Ponto de origem ou destino não encontrado" }, { status: 404 });

  // Real ETA of each line at the stops near the origin (level 1 engine).
  const acesso = g.grade.proximos(origem.lat, origem.lon, RAIO_ACESSO_M).slice(0, MAX_PONTOS_ETA);
  const shapes = new Set<string>();
  for (const a of acesso) for (const { t } of g.passagens.get(a.stopId) ?? []) shapes.add(g.tracados[t].shapeId);
  const [rede, trilhas] = await Promise.all([redeEta(db), trilhasRecentes(db, [...shapes], T)]);
  const etaS = new Map<string, number>();
  for (const trilha of trilhas.values()) {
    const shapeId = trilha.at(-1)?.shapeId;
    if (!shapeId) continue;
    for (const a of acesso) {
      const p = preverChegada(rede, trilha, a.stopId, T);
      if (!p) continue;
      const chave = `${shapeId}|${a.stopId}`;
      const s = (p.chegada - T) / 1000;
      if (s < (etaS.get(chave) ?? Infinity)) etaS.set(chave, s);
    }
  }

  const r = rotear(g, {
    origem,
    destino,
    k: q.data.k,
    raioAcessoM: RAIO_ACESSO_M,
    esperaInicial: (shapeId, stopId, chegadaS) => {
      const s = etaS.get(`${shapeId}|${stopId}`);
      // A bus that passes before the passenger gets there does not count.
      return s !== undefined && s >= chegadaS ? s - chegadaS : undefined;
    },
  });

  const servicos = new Set<string>();
  const stopIds = new Set<string>();
  for (const rota of [r.maisRapida, r.menosBaldeacoes])
    for (const p of rota?.pernas ?? [])
      if (p.tipo === "onibus") {
        servicos.add(p.linha);
        stopIds.add(p.paradas[0].stopId);
        stopIds.add(p.paradas.at(-1)!.stopId);
      }
  const alertas =
    servicos.size || stopIds.size ? await alertasPublicados(db, { servicos: [...servicos], stopIds: [...stopIds] }) : [];

  return Response.json({
    instante: new Date(T).toISOString(),
    maisRapida: r.maisRapida,
    menosBaldeacoes: r.menosBaldeacoes,
    alertas,
  });
}
