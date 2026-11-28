import { createDb, smtrFeeds } from "@repo/db";
import { qualidade, type EstadoFeed } from "@repo/smtr";
import { connection } from "next/server";
import { contextoDaConsulta } from "@/lib/relogio";

export async function GET() {
  await connection();
  const db = createDb(), contexto = await contextoDaConsulta(db);
  const rows = contexto.fonte === "ao_vivo" ? await db.select().from(smtrFeeds) : [];
  return Response.json({ fonte: contexto.fonte, feeds: (["onibus", "brt"] as const).map(modal => {
    const estado = rows.find(r => r.modal === modal)?.estado as EstadoFeed | undefined;
    const valido = estado?.versaoGtfs === contexto.versaoGtfs ? estado : null;
    return { modal, qualidade: qualidade(valido ?? null, contexto.instante),
      publicadoEm: valido?.publicadoEm ? new Date(valido.publicadoEm).toISOString() : null,
      veiculos: valido?.veiculos ?? 0, falhas: valido?.falhas ?? 0,
      ultimaTentativa: valido?.ultimaTentativa ?? null, ultimoSucesso: valido?.ultimoSucesso ?? null,
      duracaoMs: valido?.duracaoMs ?? null, falhandoDesde: valido?.falhandoDesde ?? null,
      descartes: valido?.descartes ?? {}, vinculos: valido?.vinculos ?? {},
      idadeFeedS: valido?.publicadoEm ? Math.max(0, Math.floor((contexto.instante - valido.publicadoEm) / 1000)) : null };
  }) });
}
