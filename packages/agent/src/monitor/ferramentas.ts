import { tool } from "ai";
import { z } from "zod";
import type { Evento } from "../triagem/tipos";
import type { HistoricoTrecho, MonitorDados, PosicaoReplay } from "./tipos";

/** A reading this old (seconds) means the vehicle's GPS has gone quiet. */
export const GPS_MUDO_S = 300;

const MIN = 60_000;
const iso = (ms: number) => new Date(ms).toISOString();

export function mediana(valores: number[]): number | null {
  if (!valores.length) return null;
  const v = [...valores].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

const arred = (n: number | null, casas = 1) => (n == null ? null : Number(n.toFixed(casas)));

/** Great-circle distance in metres. */
export function distanciaM(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/** Distance this far from the shape counts as off-route (same order as the detector's desvio rule). */
export const FORA_DO_TRACADO_M = 300;

/**
 * Distance in metres from a point to a polyline of [lon, lat] points, using a
 * local equirectangular projection (accurate to a few metres at city scale).
 */
export function distanciaAoTracadoM(lat: number, lon: number, tracado: [number, number][]): number {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180);
  const ky = 110_540;
  let melhor = Infinity;
  for (let i = 0; i < tracado.length - 1; i++) {
    const ax = (tracado[i][0] - lon) * kx;
    const ay = (tracado[i][1] - lat) * ky;
    const bx = (tracado[i + 1][0] - lon) * kx;
    const by = (tracado[i + 1][1] - lat) * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    melhor = Math.min(melhor, Math.hypot(ax + t * dx, ay + t * dy));
  }
  if (tracado.length === 1) melhor = Math.hypot((tracado[0][0] - lon) * kx, (tracado[0][1] - lat) * ky);
  return melhor;
}

/** Availability rule: nothing the system could not have known at `ate`. */
const conhecidoAte = (ate: number) => (p: PosicaoReplay) =>
  Date.parse(p.instante) <= ate && Date.parse(p.registradoEm) <= ate;

/** Latest row per vehicle. */
function ultimaPorVeiculo(posicoes: PosicaoReplay[]) {
  const m = new Map<string, PosicaoReplay>();
  for (const p of posicoes) {
    const atual = m.get(p.idVeiculo);
    if (!atual || Date.parse(p.instante) > Date.parse(atual.instante)) m.set(p.idVeiculo, p);
  }
  return [...m.values()];
}

/**
 * Summarises replay rows into the line's typical behaviour. Shared by the DB
 * and in-memory data sources until GTFS normals per stretch exist (issue #9).
 */
export function resumirHistorico(
  posicoes: PosicaoReplay[],
  shapeId: string | null,
  desde: string,
  ate: string,
): HistoricoTrecho {
  const linhas = shapeId ? posicoes.filter((p) => p.shapeId === shapeId) : posicoes;
  const velocidades = linhas.map((p) => p.velocidade).filter((v): v is number => v != null);
  const porMinuto = new Map<string, Set<string>>();
  for (const p of linhas) {
    const s = porMinuto.get(p.instante) ?? new Set<string>();
    s.add(p.idVeiculo);
    porMinuto.set(p.instante, s);
  }
  return {
    fonte: "posicoes_replay",
    gtfsDisponivel: false,
    observacao:
      "Normais por trecho do GTFS ainda não carregados; números derivados das posições da própria janela de replay.",
    desde,
    ate,
    shapeId,
    amostras: linhas.length,
    medianaVelocidadeKmh: arred(mediana(velocidades)),
    fracaoParado: velocidades.length ? arred(velocidades.filter((v) => v < 3).length / velocidades.length, 2) : null,
    veiculosPorMinutoMediana: mediana([...porMinuto.values()].map((s) => s.size)),
  };
}

/**
 * Tools the Monitor agent may call, bound to one event. All read-only, and all
 * capped at the event's `detectadoEm`: the agent cannot see the future.
 */
export function criarFerramentasMonitor(dados: MonitorDados, evento: Evento) {
  const ate = Date.parse(evento.detectadoEm);
  const ateIso = iso(ate);
  const disponivel = conhecidoAte(ate);

  const posicoesDoVeiculo = async (idVeiculo: string, minutos: number) =>
    (await dados.posicoesDoVeiculo(idVeiculo, iso(ate - minutos * MIN), ateIso)).filter(disponivel);

  const posicoesDaLinha = async (minutos: number) =>
    (await dados.posicoesDaLinha(evento.servico, iso(ate - minutos * MIN), ateIso)).filter(disponivel);

  const posicaoDoEvento = async () => {
    if (!evento.idVeiculo) return null;
    const ps = await posicoesDoVeiculo(evento.idVeiculo, 10);
    return ps.at(-1) ?? null;
  };

  return {
    trajetoDoVeiculo: tool({
      description:
        "Posições recentes de um veículo (uma por minuto) até o instante do evento. Sem idVeiculo, usa o veículo do evento.",
      inputSchema: z.object({
        idVeiculo: z.string().optional(),
        minutos: z.number().int().min(1).max(60).default(15),
      }),
      execute: async ({ idVeiculo, minutos }) => {
        const id = idVeiculo ?? evento.idVeiculo;
        if (!id) return { erro: "Evento sem veículo; informe idVeiculo." };
        const ps = await posicoesDoVeiculo(id, minutos);
        if (!ps.length) return { idVeiculo: id, ate: ateIso, posicoes: [], aviso: "Nenhuma posição na janela." };
        let percorrido = 0;
        for (let i = 1; i < ps.length; i++) percorrido += distanciaM(ps[i - 1], ps[i]);
        return {
          idVeiculo: id,
          ate: ateIso,
          distanciaPercorridaM: Math.round(percorrido),
          medianaVelocidadeKmh: arred(mediana(ps.map((p) => p.velocidade).filter((v): v is number => v != null))),
          posicoes: ps.map((p) => ({
            instante: p.instante,
            latitude: p.latitude,
            longitude: p.longitude,
            velocidade: p.velocidade,
            sentido: p.sentido,
            shapeId: p.shapeId,
            idadeS: p.idadeS,
          })),
        };
      },
    }),

    veiculosVizinhos: tool({
      description:
        "Outros veículos da mesma linha no instante do evento, com distância ao veículo do evento. Use para ver comboio, buraco ou se o problema é geral.",
      inputSchema: z.object({ raioM: z.number().int().min(100).max(20_000).default(3_000) }),
      execute: async ({ raioM }) => {
        const ref = await posicaoDoEvento();
        const ultimas = ultimaPorVeiculo(await posicoesDaLinha(5)).filter((p) => p.idVeiculo !== evento.idVeiculo);
        const vizinhos = ultimas
          .map((p) => ({
            idVeiculo: p.idVeiculo,
            sentido: p.sentido,
            shapeId: p.shapeId,
            instante: p.instante,
            velocidade: p.velocidade,
            idadeS: p.idadeS,
            distanciaM: ref ? Math.round(distanciaM(ref, p)) : null,
          }))
          .filter((v) => v.distanciaM == null || v.distanciaM <= raioM)
          .sort((a, b) => (a.distanciaM ?? 0) - (b.distanciaM ?? 0))
          .slice(0, 20);
        return {
          servico: evento.servico,
          ate: ateIso,
          referencia: ref ? { idVeiculo: ref.idVeiculo, sentido: ref.sentido, instante: ref.instante } : null,
          veiculosDaLinha: ultimas.length,
          vizinhos,
          ...(ref ? {} : { aviso: "Evento sem posição de veículo; distâncias indisponíveis." }),
        };
      },
    }),

    distanciaAoTracado: tool({
      description:
        "Distância em metros de cada leitura recente do veículo do evento até o traçado GTFS que ele informa (shape_id). " +
        "É a única forma de saber se o veículo está de fato na rota: o shape_id sozinho é só o que a operadora declarou. " +
        "Use sempre em eventos de desvio.",
      inputSchema: z.object({ minutos: z.number().int().min(5).max(60).default(15) }),
      execute: async ({ minutos }) => {
        if (!evento.idVeiculo) return { erro: "Evento sem veículo: não há trajeto para medir" };
        const vistas = new Set<string>();
        const leituras = (await posicoesDoVeiculo(evento.idVeiculo, minutos)).filter(
          (p) => !vistas.has(p.registradoEm) && vistas.add(p.registradoEm),
        );
        const tracados = new Map<string, [number, number][] | null>();
        for (const id of new Set(leituras.map((p) => p.shapeId).filter((x): x is string => !!x))) {
          tracados.set(id, await dados.tracado(id));
        }
        const medidas = leituras.map((p) => {
          const t = p.shapeId ? tracados.get(p.shapeId) : null;
          return {
            registradoEm: p.registradoEm,
            shapeId: p.shapeId,
            distanciaM: t?.length ? Math.round(distanciaAoTracadoM(p.latitude, p.longitude, t)) : null,
          };
        });
        const medidos = medidas.filter((m) => m.distanciaM != null);
        const fora = medidos.filter((m) => m.distanciaM! > FORA_DO_TRACADO_M);
        return {
          idVeiculo: evento.idVeiculo,
          limiteForaDoTracadoM: FORA_DO_TRACADO_M,
          leituras: medidas,
          maxDistanciaM: medidos.length ? Math.max(...medidos.map((m) => m.distanciaM!)) : null,
          leiturasForaDoTracado: fora.length,
          primeiraForaDoTracado: fora[0]?.registradoEm ?? null,
          ultimaForaDoTracado: fora.at(-1)?.registradoEm ?? null,
          semTracado: [...tracados].filter(([, t]) => !t).map(([id]) => id),
        };
      },
    }),

    historicoDoTrecho: tool({
      description:
        "Comportamento típico da linha (ou do traçado do veículo do evento) mais cedo na janela, comparado aos últimos 10 min: velocidade mediana, fração parada, veículos por minuto.",
      inputSchema: z.object({
        minutos: z.number().int().min(20).max(120).default(60),
        porTracado: z.boolean().default(true).describe("Restringe ao shape_id do veículo do evento, se houver"),
      }),
      execute: async ({ minutos, porTracado }) => {
        const shapeId = porTracado ? ((await posicaoDoEvento())?.shapeId ?? null) : null;
        const corte = iso(ate - 10 * MIN);
        const [referencia, ultimos10Min] = await Promise.all([
          dados.historicoDoTrecho(evento.servico, shapeId, iso(ate - minutos * MIN), corte),
          dados.historicoDoTrecho(evento.servico, shapeId, corte, ateIso),
        ]);
        const r = referencia.medianaVelocidadeKmh;
        const a = ultimos10Min.medianaVelocidadeKmh;
        return {
          servico: evento.servico,
          shapeId,
          referencia,
          ultimos10Min,
          variacaoVelocidade: r && a != null ? arred((a - r) / r, 2) : null,
        };
      },
    }),

    qualidadeDoGps: tool({
      description:
        "Qualidade do GPS até o evento: idade da última leitura, lacunas e número de leituras do veículo, e quantos veículos da linha estão mudos.",
      inputSchema: z.object({ minutos: z.number().int().min(5).max(60).default(15) }),
      execute: async ({ minutos }) => {
        const linha = await posicoesDaLinha(minutos);
        const ultimas = ultimaPorVeiculo(linha);
        const idadeAgora = (p: PosicaoReplay) => Math.round((ate - Date.parse(p.registradoEm)) / 1000);
        const idades = ultimas.map(idadeAgora);

        let veiculo: Record<string, unknown> | null = null;
        if (evento.idVeiculo) {
          const leituras = [
            ...new Set(linha.filter((p) => p.idVeiculo === evento.idVeiculo).map((p) => Date.parse(p.registradoEm))),
          ].sort((x, y) => x - y);
          let maiorLacunaS = 0;
          for (let i = 1; i < leituras.length; i++) {
            maiorLacunaS = Math.max(maiorLacunaS, (leituras[i] - leituras[i - 1]) / 1000);
          }
          const ultima = leituras.at(-1);
          veiculo = {
            idVeiculo: evento.idVeiculo,
            leiturasDistintas: leituras.length,
            ultimaLeitura: ultima ? iso(ultima) : null,
            idadeUltimaLeituraS: ultima ? Math.round((ate - ultima) / 1000) : null,
            maiorLacunaS: Math.round(maiorLacunaS),
            mudo: ultima ? (ate - ultima) / 1000 > GPS_MUDO_S : true,
          };
        }
        return {
          servico: evento.servico,
          ate: ateIso,
          janelaMin: minutos,
          veiculo,
          linha: {
            veiculos: ultimas.length,
            veiculosMudos: idades.filter((s) => s > GPS_MUDO_S).length,
            medianaIdadeS: mediana(idades),
          },
        };
      },
    }),

    memoriaDaLinha: tool({
      description:
        "Eventos anteriores da mesma linha (antes deste) com a recomendação da triagem e a decisão do operador. Use para ver recorrência e falsos alarmes.",
      inputSchema: z.object({ limite: z.number().int().min(1).max(20).default(10) }),
      execute: async ({ limite }) =>
        (await dados.memoriaDaLinha(evento.servico, ateIso, limite)).filter((m) => Date.parse(m.detectadoEm) < ate),
    }),
  };
}
