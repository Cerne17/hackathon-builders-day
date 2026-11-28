/**
 * PNG of a route for the Telegram bot: light raster basemap, bus legs in the
 * accent purple, walks dashed, start (A) and end (B). Drawn on the server with
 * next/og, so the bot needs no browser and no map key.
 */
import { CORES_MAPA as C } from "@repo/brand/mapa";
import type { RotaApi } from "@repo/shared";
import { ImageResponse } from "next/og";
import { ALTURA, LARGURA, TILE, type Xy, enquadrarRota } from "./mapa-rota";

/**
 * OpenStreetMap standard tiles: no key. Its tile policy asks for attribution
 * (drawn in the image) and an identifying User-Agent; the bot sends a few
 * tiles per route, far from bulk use. The 256 px tiles are drawn at 512 px so
 * street names stay readable on a phone.
 */
const URL_TILE = (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
const AGENTE = "route-map-renderer/1.0";
const ATRIBUICAO = "© OpenStreetMap";

/** A tile that fails or is slow is left blank: the route still reads on the plain background. */
async function baixarTile(z: number, x: number, y: number) {
  try {
    const r = await fetch(URL_TILE(z, x, y), { headers: { "user-agent": AGENTE }, signal: AbortSignal.timeout(4_000) });
    if (!r.ok) return null;
    return `data:image/png;base64,${Buffer.from(await r.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

const caminho = (pontos: Xy[]) => pontos.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");

function Marcador({ em, letra }: { em: Xy; letra: string }) {
  const r = 26;
  return (
    <div
      style={{
        position: "absolute",
        left: em[0] - r,
        top: em[1] - r,
        width: 2 * r,
        height: 2 * r,
        borderRadius: r,
        background: C["--profundo"],
        border: `5px solid ${C["--surface"]}`,
        color: C["--on-profundo"],
        fontSize: 26,
        fontWeight: 700,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {letra}
    </div>
  );
}

/** PNG bytes of the route map; null when the route has nothing to draw. */
export async function desenharMapaRota(rota: RotaApi): Promise<Uint8Array | null> {
  const quadro = enquadrarRota(rota);
  if (!quadro) return null;
  const imagens = await Promise.all(quadro.tiles.map((t) => baixarTile(t.z, t.x, t.y)));
  const rotulos = quadro.trechos
    .filter((t) => t.tipo === "onibus" && t.linha && t.pontos.length > 1)
    .map((t) => ({ linha: t.linha!, em: t.pontos[Math.floor(t.pontos.length / 2)] }));

  const imagem = new ImageResponse(
    (
      <div style={{ width: LARGURA, height: ALTURA, display: "flex", position: "relative", background: C["--surface-2"] }}>
        {quadro.tiles.map((t, i) =>
          imagens[i] ? (
            // eslint-disable-next-line @next/next/no-img-element -- next/og renders plain <img> only
            <img key={`${t.x}-${t.y}`} src={imagens[i]!} width={TILE} height={TILE} style={{ position: "absolute", left: t.esquerda, top: t.topo }} alt="" />
          ) : null,
        )}
        <svg width={LARGURA} height={ALTURA} viewBox={`0 0 ${LARGURA} ${ALTURA}`} style={{ position: "absolute", left: 0, top: 0 }}>
          {quadro.trechos.map((t, i) =>
            t.tipo === "onibus" ? (
              <g key={i}>
                <path d={caminho(t.pontos)} fill="none" stroke={C["--surface"]} strokeWidth={18} strokeLinecap="round" strokeLinejoin="round" />
                <path d={caminho(t.pontos)} fill="none" stroke={C["--mapa-trajeto"]} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
              </g>
            ) : (
              <path key={i} d={caminho(t.pontos)} fill="none" stroke={C["--profundo"]} strokeWidth={10} strokeLinecap="round" strokeDasharray="0.1 18" />
            ),
          )}
        </svg>
        {rotulos.map(({ linha, em }, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              left: em[0] + 16,
              top: em[1] - 20,
              padding: "4px 12px",
              borderRadius: 8,
              background: C["--mapa-trajeto"],
              color: C["--surface"],
              fontSize: 24,
              fontWeight: 700,
              display: "flex",
            }}
          >
            {linha}
          </div>
        ))}
        <Marcador em={quadro.partida} letra="A" />
        <Marcador em={quadro.chegada} letra="B" />
        <div
          style={{
            position: "absolute",
            right: 0,
            bottom: 0,
            padding: "4px 10px",
            background: C["--surface"],
            color: C["--text-muted"],
            fontSize: 16,
            display: "flex",
          }}
        >
          {ATRIBUICAO}
        </div>
      </div>
    ),
    { width: LARGURA, height: ALTURA },
  );
  return new Uint8Array(await imagem.arrayBuffer());
}
