import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { calcularTrechos, resolverTempos } from "@repo/db";
import { montarRede } from "./rede";
import { preverChegada } from "./motor";

describe("histórico com velocidade impossível na 010 Circular", () => {
  it("não aprende uma volta inteira em segundos a partir do ponto repetido", async () => {
    const pasta = mkdtempSync(join(tmpdir(), "eta-circular-"));
    const caminho = join(pasta, "chegadas.csv.gz");
    writeFileSync(caminho, gzipSync(
      "shape_id,stop_id,stop_sequence,id_veiculo,chegada_observada\n" +
      "01o6,terminal,0,bus,2026-11-07T13:15:00Z\n" +
      "01o6,terminal,36,bus,2026-11-07T13:15:12Z\n",
    ));
    try {
      const r = await calcularTrechos({
        arquivos: [{ dia: "2026-11-07", caminho }],
        paradas: [
          { shape_id: "01o6", seq: 0, stop_id: "terminal", dist_m: 0 },
          { shape_id: "01o6", seq: 36, stop_id: "terminal", dist_m: 12732.19 },
        ],
      });
      expect(r.velocidades).toEqual([]);
      expect(r.trechos).toEqual([]);
      expect(r.pares.descartados).toBe(1);
    } finally { rmSync(pasta, { recursive: true }); }
  });

  it.each([1099.8896212121213, 0, -1, Infinity, NaN])("ignora velocidade já armazenada de %s m/s", (velocidadeTracadoMps) => {
    const [t] = resolverTempos({
      paradas: [{ seq: 0, distM: 0 }, { seq: 1, distM: 500 }], tempos: [], faixa: 630,
      velocidadeTracadoMps, velocidadeRedeMps: 5,
    });
    expect(t.fonte).toBe("velocidade_rede");
    expect(t.medianaS).toBe(100);
  });

  it("distância de dez pontos não vira Agora quando a velocidade da linha está corrompida", () => {
    const lat = -22.9, k = 111320 * Math.cos(lat * Math.PI / 180);
    const lon = (m: number) => -43.2 + m / k;
    const rede = montarRede({
      shapes: [{ shapeId: "01o6", pontos: [[lon(0), lat, 0], [lon(6000), lat, 6000]] }],
      paradas: Array.from({ length: 13 }, (_, i) => ({ shapeId: "01o6", seq: i, stopId: `P${i}`, distM: i * 500 })),
      tempos: [], velocidades: [{ shapeId: "01o6", faixaMin: -1, medianaMps: 1099.8896212121213, n: 2 }],
      velocidadeRedeMps: 5,
    });
    const T = Date.parse("2026-01-03T13:30:00Z");
    const r = preverChegada(rede, [{ t: T - 3000, minuto: T - 60000, lat, lon: lon(1100), shapeId: "01o6", servico: "010" }], "P12", T)!;
    expect(r.paradasRestantes).toBe(10);
    expect((r.chegada - T) / 60000).toBeGreaterThan(15);
  });
});
