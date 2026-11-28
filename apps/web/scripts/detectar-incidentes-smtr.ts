import { createDb } from "@repo/db";
import { detectarIncidentesSmtr } from "../lib/incidentes-smtr";

async function main() {
  const gtfsVersao = process.env.SMTR_GTFS_VERSION;
  if (!gtfsVersao || !process.env.SMTR_INCIDENTES_LINHAS) {
    throw new Error("Configure o catálogo e as linhas de detecção ao vivo.");
  }
  await detectarIncidentesSmtr(createDb(), { fonte: "ao_vivo", gtfsVersao, instante: Date.now(), revisao: 0 });
}

main().catch(() => {
  console.error("Não foi possível registrar incidentes da SMTR.");
  process.exitCode = 1;
});
