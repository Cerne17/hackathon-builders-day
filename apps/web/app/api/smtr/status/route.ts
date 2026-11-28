import { createDb, smtrFeeds } from "@repo/db";
import { qualidade, type EstadoFeed } from "@repo/smtr";
import { connection } from "next/server";

/** Diagnostic metadata only. Does not acquire a feed or change operation source. */
export async function GET() {
  await connection();
  const db = createDb(), agora = Date.now(), versaoGtfs = process.env.SMTR_GTFS_VERSION ?? "";
  const rows = await db.select().from(smtrFeeds);
  return Response.json({ versaoGtfs, feeds: (["onibus", "brt"] as const).map(modal => {
    const salvo = rows.find(r => r.modal === modal)?.estado as EstadoFeed | undefined;
    const e = salvo?.versaoGtfs === versaoGtfs ? salvo : null;
    return { modal, qualidade: qualidade(e, agora), publicadoEm: e?.publicadoEm ?? null,
      ultimaTentativa: e?.ultimaTentativa ?? null, ultimoSucesso: e?.ultimoSucesso ?? null,
      duracaoMs: e?.duracaoMs ?? null, falhas: e?.falhas ?? 0, falhandoDesde: e?.falhandoDesde ?? null,
      veiculos: e?.veiculos ?? 0, descartes: e?.descartes ?? {}, vinculos: e?.vinculos ?? {},
      idadeFeedS: e?.publicadoEm ? Math.max(0, Math.floor((agora - e.publicadoEm) / 1000)) : null };
  }) }, { headers: { "Cache-Control": "no-store" } });
}
