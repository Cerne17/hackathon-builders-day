import { createDb } from "@repo/db";
import { detectarIncidentesSmtr } from "../lib/incidentes-smtr";

const versao = process.env.SMTR_GTFS_VERSION;
if (!versao || !process.env.SMTR_INCIDENTES_LINHAS) {
  throw new Error("Configure o catálogo e as linhas de detecção ao vivo.");
}
await detectarIncidentesSmtr(createDb(), { fonte: "ao_vivo", gtfsVersao: versao, instante: Date.now() });
