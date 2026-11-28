import { criarLimpador } from "@repo/gps";
import { lerArquivoGps } from "@repo/gps/ler";

/** A cleaned GPS position as the engine uses it. */
export type RegistroGps = {
  /** Position time reported by the vehicle (ms). */
  t: number;
  /** Minute the SMTR server received it (ms). Availability rule uses it. */
  minuto: number;
  lat: number;
  lon: number;
  shapeId: string | null;
  servico: string | null;
};

/**
 * Reads GPS files into per-vehicle tracks sorted by time, cleaned with the
 * same rules as the replay (`@repo/gps`: wrong clocks, stale resends,
 * duplicates, out of the city, impossible jumps).
 */
export async function lerGps(caminhos: string[]): Promise<Map<string, RegistroGps[]>> {
  const limpador = criarLimpador();
  const trilhas = new Map<string, RegistroGps[]>();
  for (const caminho of caminhos) {
    for await (const minuto of lerArquivoGps(caminho)) {
      for (const reg of minuto.registros) {
        if (reg.latitude == null || reg.longitude == null || !reg.datetime) continue;
        const p = limpador.processar(reg, minuto.minuto_utc);
        if (typeof p === "string") continue;
        const lista = trilhas.get(p.idVeiculo) ?? [];
        lista.push({ t: p.registradoEm, minuto: p.recebidoEm, lat: p.lat, lon: p.lon, shapeId: p.shapeId, servico: p.servico });
        trilhas.set(p.idVeiculo, lista);
      }
    }
  }
  for (const lista of trilhas.values()) lista.sort((a, b) => a.t - b.t);
  return trilhas;
}

/** Records available at instant T: observed before T and received in a minute before T. */
export function disponiveisEm(trilha: RegistroGps[], T: number): RegistroGps[] {
  let fim = trilha.length;
  while (fim > 0 && trilha[fim - 1].t >= T) fim--;
  return trilha.slice(0, fim).filter((r) => r.minuto < T);
}
