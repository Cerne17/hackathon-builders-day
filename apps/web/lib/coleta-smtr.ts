import { randomUUID } from "node:crypto";
import { type Db, and, desc, eq, gte, lte, or, posicoesAoVivo, smtrFeeds, sql } from "@repo/db";
import { type EstadoFeed, type Modal, type RepositorioColeta, coletar } from "@repo/smtr";
import { catalogoSmtr } from "./catalogo-smtr";

export const estadoInicial = (modal: Modal): EstadoFeed => ({ modal, ultimaTentativa: null, ultimoSucesso: null,
  publicadoEm: null, proximaTentativa: 0, falhas: 0, erro: null, etag: null, modificadoEm: null, veiculos: 0 });
export function repositorioColeta(db: Db, versaoGtfs: string): RepositorioColeta {
  return {
    async reivindicar(modal, agora, leaseAte) {
      await db.insert(smtrFeeds).values({ modal, proximaTentativa: new Date(0) }).onConflictDoNothing();
      const token = randomUUID();
      const [r] = await db.update(smtrFeeds).set({ token, leaseAte: new Date(leaseAte) }).where(and(
        eq(smtrFeeds.modal, modal), lte(smtrFeeds.proximaTentativa, new Date(agora)),
        or(sql`${smtrFeeds.leaseAte} is null`, lte(smtrFeeds.leaseAte, new Date(agora))),
      )).returning({ estado: smtrFeeds.estado });
      if (!r) return null;
      const rows = await db.selectDistinctOn([posicoesAoVivo.idVeiculo]).from(posicoesAoVivo)
        .where(and(eq(posicoesAoVivo.modal, modal), eq(posicoesAoVivo.versaoGtfs, versaoGtfs), gte(posicoesAoVivo.registradoEm, new Date(agora - 10 * 60_000))))
        .orderBy(posicoesAoVivo.idVeiculo, desc(posicoesAoVivo.registradoEm));
      return { token, estado: { ...estadoInicial(modal), ...r.estado } as EstadoFeed, ultimas: rows.map(p => ({
        idVeiculo: p.idVeiculo, servico: p.servico, sentido: p.sentido, shapeId: p.shapeId, lat: p.latitude, lon: p.longitude,
        velocidade: p.velocidade, registradoEm: p.registradoEm.getTime(), recebidoEm: p.instante.getTime(),
      })) };
    },
    async concluir(modal, token, estado, snapshot, reterDesde) {
      const pos = snapshot?.posicoes ?? [];
      // One statement/transaction. A stale lease cannot write observations,
      // update metrics or clean retention after a replacement worker claimed it.
      const r = await db.execute(sql`
        with concessao as materialized (
          select modal from smtr_feeds where modal = ${modal} and token = ${token}::uuid and lease_ate > now() for update
        ), gravadas as (
          insert into posicoes_ao_vivo (route_id, trip_id, rumo, instante, id_veiculo, servico, sentido, shape_id, shape_candidato_id, latitude, longitude, velocidade, registrado_em, publicado_em, versao_gtfs, modal, vinculo)
          select x."routeId", x."tripId", x.rumo, to_timestamp(x."recebidoEm"/1000), x."idVeiculo", x.servico, x.sentido, x."shapeId", x."shapeCandidatoId", x.lat, x.lon, x.velocidade,
            to_timestamp(x."registradoEm"/1000), to_timestamp(x."publicadoEm"/1000), x."versaoGtfs", x.modal, x.vinculo
          from jsonb_to_recordset(${JSON.stringify(pos)}::jsonb) as x("routeId" text, "tripId" text, rumo real, "recebidoEm" double precision, "idVeiculo" text,
            servico text, sentido text, "shapeId" text, "shapeCandidatoId" text, lat double precision, lon double precision, velocidade real,
            "registradoEm" double precision, "publicadoEm" double precision, "versaoGtfs" text, modal text, vinculo text)
          where exists(select 1 from concessao)
          on conflict (id_veiculo, registrado_em, versao_gtfs) do nothing returning 1
        ), limpas as (
          delete from posicoes_ao_vivo where instante < ${new Date(reterDesde)} and exists(select 1 from concessao) returning 1
        )
        update smtr_feeds set estado = ${JSON.stringify(estado)}::jsonb, token = null, lease_ate = null,
          proxima_tentativa = ${new Date(estado.proximaTentativa)}
        where modal = ${modal} and exists(select 1 from concessao) returning modal
      `);
      return r.rows.length === 1;
    },
  };
}
export async function coletarSmtr(db: Db, modal: Modal) {
  const versao = process.env.SMTR_GTFS_VERSION ?? "";
  return coletar({ modal, catalogo: await catalogoSmtr(db, versao), repo: repositorioColeta(db, versao), agora: Date.now });
}
