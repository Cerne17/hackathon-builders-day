import { existsSync, readFileSync } from "node:fs";
import { createDb, smtrCatalogos } from "@repo/db";
import { hashFormas } from "@repo/smtr";
import { catalogoDoZip } from "@repo/smtr/catalogo";
import { formasDoBanco } from "../lib/catalogo-smtr";
async function main() {
const env = new URL("../.env.local", import.meta.url);
if (!process.env.DATABASE_URL && existsSync(env)) process.loadEnvFile(env);
const caminho = process.argv[2];
if (!caminho) throw new Error("Uso: pnpm --filter web smtr:catalogar /caminho/gtfs.zip");
const c = catalogoDoZip(readFileSync(caminho)), db = createDb();
const esperado = hashFormas(c.formas), atual = hashFormas(await formasDoBanco(db));
if (esperado !== atual) throw new Error("GTFS do banco não corresponde ao ZIP; importação abortada sem alterar o catálogo");
await db.insert(smtrCatalogos).values({ versao: c.versao, viagens: c.viagens, formasHash: esperado }).onConflictDoNothing();
console.log(JSON.stringify({ versao: c.versao, viagens: c.viagens.length, formas: c.formas.length }));

}
main().catch(e => { console.error(e instanceof Error ? e.message : String(e)); process.exitCode = 1; });
