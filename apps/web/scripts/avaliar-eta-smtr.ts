import { existsSync } from "node:fs";
import { and, createDb, eq, gtfsHeadways, gte, inArray, lte, posicoesAoVivo, sql } from "@repo/db";
import { avaliarEtaAoVivo, projetar, preverChegadaAoVivo, type LeituraEtaAoVivo, type PassagemObservadaAoVivo, type TentativaEtaAoVivo } from "@repo/eta";
import { catalogoSmtr } from "../lib/catalogo-smtr";
import { horaLocal, redeEta } from "../lib/passageiro";

async function main() {
  const env = new URL("../.env.local", import.meta.url);
  if (!process.env.DATABASE_URL && existsSync(env)) process.loadEnvFile(env);
  const versao = process.argv[2] ?? process.env.SMTR_GTFS_VERSION;
  if (!versao || !/^[0-9a-f]{64}$/.test(versao)) throw new Error("Informe o SHA-256 do catálogo como argumento ou SMTR_GTFS_VERSION.");

  const MIN = 60_000;
  const horizonteMs = 5 * MIN;
  const db = createDb();
  const [{ inicio, fim }] = (await db.execute<{ inicio: string | null; fim: string | null }>(sql`
    select min(instante) as inicio, max(instante) as fim
    from posicoes_ao_vivo where versao_gtfs = ${versao} and instante >= now() - interval '30 minutes'
  `)).rows;
  if (!inicio || !fim || Date.parse(fim) - Date.parse(inicio) <= horizonteMs) {
    throw new Error("O catálogo ainda não tem uma janela de observações suficiente.");
  }
  const janela = { inicio: Date.parse(inicio), fim: Date.parse(fim), horizonteMs };
  const amostra = (await db.execute<{ modal: "onibus" | "brt"; route_id: string }>(sql`
    select modal, route_id from (
      select modal, route_id, row_number() over (partition by modal order by count(*) desc, route_id) as ordem
      from posicoes_ao_vivo
      where versao_gtfs = ${versao} and instante between ${new Date(janela.inicio)} and ${new Date(janela.fim)}
        and route_id is not null and shape_id is not null and vinculo in ('trip_id', 'linha_sentido')
      group by modal, route_id having count(distinct instante) >= 3
    ) lin where ordem <= 3
  `)).rows;
  if (!amostra.length) throw new Error("Nenhuma linha tem três coletas vinculadas no período.");

  const linhas = new Set(amostra.map((x) => x.modal + ":" + x.route_id));
  const [catalogo, observacoes] = await Promise.all([
    catalogoSmtr(db, versao),
    db.select().from(posicoesAoVivo).where(and(
      eq(posicoesAoVivo.versaoGtfs, versao), inArray(posicoesAoVivo.routeId, [...new Set(amostra.map((x) => x.route_id))]),
      gte(posicoesAoVivo.instante, new Date(janela.inicio)), lte(posicoesAoVivo.instante, new Date(janela.fim)),
    )),
  ]);
  const formas = new Map(catalogo.formas.map((f) => [f.shapeId, f]));
  const shapeIds = [...new Set(observacoes.flatMap((p) => p.shapeId ? [p.shapeId] : []))];
  if (!shapeIds.length) throw new Error("Nenhum traçado disponível na amostra.");
  const [rede, frequencias] = await Promise.all([
    redeEta(db, shapeIds),
    db.select().from(gtfsHeadways).where(inArray(gtfsHeadways.shapeId, shapeIds)),
  ]);
  const veiculos = new Map<string, LeituraEtaAoVivo[]>();
  for (const p of observacoes) {
    if (!p.routeId || !linhas.has(p.modal + ":" + p.routeId)) continue;
    const forma = p.shapeId ? formas.get(p.shapeId) : undefined;
    const directionId = p.sentido === "0" ? 0 : p.sentido === "1" ? 1 : null;
    const vinculo: LeituraEtaAoVivo["vinculo"] = forma?.routeId === p.routeId &&
      (p.vinculo === "trip_id" || p.vinculo === "linha_sentido")
      ? { estado: p.vinculo === "trip_id" ? "trip" : "linha_sentido", shapeId: forma.shapeId, routeId: forma.routeId, linha: forma.linha, directionId }
      : { estado: "recusado", motivo: "sem_catalogo" };
    const leituras = veiculos.get(p.idVeiculo) ?? [];
    leituras.push({ gtfsSha256: versao, vinculo, posicao: {
      id: p.idVeiculo, idVeiculo: p.idVeiculo, fonte: p.modal, lat: p.latitude, lon: p.longitude, routeId: p.routeId,
      tripId: p.tripId, directionId, velocidadeKmh: p.velocidade, rumo: p.rumo,
      observadoEm: p.registradoEm.getTime(), recebidoEm: p.instante.getTime(), publicadoEm: p.publicadoEm.getTime(),
    } });
    veiculos.set(p.idVeiculo, leituras);
  }

  const tentativas: TentativaEtaAoVivo[] = [];
  const passagens: PassagemObservadaAoVivo[] = [];
  for (const [idVeiculo, leituras] of veiculos) {
    leituras.sort((a, b) => a.posicao.observadoEm! - b.posicao.observadoEm!);
    // Interpolate independent observed crossings only between two valid points.
    // Future observations never enter the forecasting input below.
    for (let i = 1; i < leituras.length; i++) {
      const a = leituras[i - 1], b = leituras[i];
      if (a.vinculo.estado === "recusado" || b.vinculo.estado === "recusado" || a.vinculo.shapeId !== b.vinculo.shapeId) continue;
      const tr = rede.tracado(b.vinculo.shapeId);
      if (!tr) continue;
      const x = projetar(tr.pontos, a.posicao.lat, a.posicao.lon);
      const y = projetar(tr.pontos, b.posicao.lat, b.posicao.lon);
      const dt = b.posicao.observadoEm! - a.posicao.observadoEm!;
      const dd = y.distM - x.distM;
      if (x.desvioM > 60 || y.desvioM > 60 || dt <= 0 || dt > 90_000 || dd <= 0 || dd > 1500) continue;
      for (const p of tr.paradas) {
        if (p.distM <= x.distM || p.distM > y.distM) continue;
        passagens.push({ idVeiculo, fonte: b.posicao.fonte, routeId: b.vinculo.routeId, gtfsSha256: versao,
          shapeId: tr.shapeId, stopId: p.stopId, observadaEm: a.posicao.observadoEm! + dt * (p.distM - x.distM) / dd,
          recebidaEm: Math.max(a.posicao.recebidoEm, b.posicao.recebidoEm) });
      }
    }

    for (let T = janela.inicio + MIN; T <= janela.fim - horizonteMs; T += 2 * MIN) {
      const conhecidas = leituras.filter(({ posicao }) => posicao.recebidoEm <= T && posicao.observadoEm! <= T);
      const ancora = conhecidas.findLast((l) => l.vinculo.estado !== "recusado");
      if (!ancora || ancora.vinculo.estado === "recusado" || T - ancora.posicao.recebidoEm > 3 * MIN) continue;
      const tr = rede.tracado(ancora.vinculo.shapeId);
      if (!tr) continue;
      const x = projetar(tr.pontos, ancora.posicao.lat, ancora.posicao.lon);
      const p = tr.paradas.slice(0, -1).find((p) => p.distM > x.distM + 80);
      if (!p) continue;
      const faixa = horaLocal(T);
      const resultado = preverChegadaAoVivo({
        instante: T, gtfsSha256: versao,
        habilitada: (modal, rota) => linhas.has(modal + ":" + rota),
        emServico: ({ shapeId, directionId }) => formas.get(shapeId)?.directionId === directionId && frequencias.some((f) =>
          f.shapeId === shapeId && f.dia === faixa.dia && f.inicioS <= faixa.minutosDoDia * 60 && f.fimS > faixa.minutosDoDia * 60),
        fonteAtual: (modal) => observacoes.some((r) => r.modal === modal && r.instante.getTime() <= T &&
          r.publicadoEm.getTime() <= T && T - r.publicadoEm.getTime() <= 90_000),
      }, rede, [conhecidas.at(-1)!], { idVeiculo, stopId: p.stopId, uso: "embarque" });
      tentativas.push({ idVeiculo, gtfsSha256: versao, fonte: ancora.posicao.fonte, routeId: ancora.vinculo.routeId,
        shapeId: tr.shapeId, stopId: p.stopId, previstaEm: T, resultado });
    }
  }
  const relatorio = avaliarEtaAoVivo(tentativas, passagens, janela);
  console.log(JSON.stringify({ ...relatorio, amostra, passagens: passagens.length }, null, 2));
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : "Falha ao avaliar ETA SMTR.");
  process.exitCode = 1;
});
