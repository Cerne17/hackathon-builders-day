import { z } from "zod";
import { caminhada } from "@/lib/caminhada";
import { erroConsulta } from "@/lib/passageiro";

const coord = z.string().transform((s, ctx) => {
  const m = s.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  const lat = Number(m?.[1]);
  const lon = Number(m?.[2]);
  // Greater Rio only: the POC has no data elsewhere, and the router is a shared free service.
  if (!m || lat < -23.2 || lat > -22.6 || lon < -43.9 || lon > -42.9) {
    ctx.addIssue({ code: "custom", message: "use 'lat,lon' dentro do Rio" });
    return z.NEVER;
  }
  return { lat, lon };
});
const consulta = z.object({ de: coord, para: coord });

/**
 * GET /api/caminhada?de=lat,lon&para=lat,lon
 * Walking path along the streets (OpenStreetMap), its distance and time at
 * 1.2 m/s. `fonte: "reta"` when the street router was unavailable.
 */
export async function GET(req: Request) {
  const q = consulta.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return erroConsulta(z.treeifyError(q.error));
  const c = await caminhada(q.data.de, q.data.para);
  return Response.json(c, { headers: { "Cache-Control": c.fonte === "ruas" ? "public, max-age=86400" : "no-store" } });
}
