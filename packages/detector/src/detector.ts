import type { Posicao } from "@repo/gps";
import { criarAvistamentos } from "./avistamentos";
import { distanciaPlanaM, projetar, type Projecao } from "./geo";
import { idDoEvento, isoZ, type Evento } from "./evento";
import { intervaloPlanejadoS, type Gtfs, type Tracado } from "./gtfs";
import { LIMIARES, type Limiares } from "./limiares";
import { intervaloHistoricoS, referenciaVazia, type Referencia } from "./referencia";
import {
  indicioComboio,
  regraBuraco,
  regraComboio,
  regraDesvio,
  regraGpsMudo,
  regraViagemNaoSaiu,
  type IndicioComboio,
  type LeituraFora,
  type Passagem,
  type Rascunho,
  type ReferenciaIntervalo,
} from "./regras";

export type OpcoesDetector = {
  gtfs: Gtfs;
  /** Historical headways (optional; without it only the plan is the reference). */
  referencia?: Referencia;
  /** File name quoted in the evidence, e.g. "gps-sabado-a.jsonl.xz". */
  fonte?: string;
  limiares?: Limiares;
  tiposHabilitados?: readonly Evento["tipo"][];
  guardarEventos?: boolean;
};

type EstadoVeiculo = {
  ultima: Posicao;
  /** Readings of the last minutes, for "did it move" checks. */
  recentes: { t: number; lat: number; lon: number }[];
  shapeId: string | null;
  /** Passage tracking (same rules as CHEGADAS.md). */
  distAnterior: number | null;
  tAnterior: number | null;
  vistos: Set<string>;
  ultimaProj: Projecao | null;
  ultimaNoTracado: number | null;
  /** Loose passage tracking, only for the gap cross-check. */
  distSolta: number | null;
  tSolta: number | null;
  fora: LeituraFora[];
  /** The current off-route run was already judged (once is enough). */
  foraAvisado: boolean;
};

const JANELA_RECENTES_MS = 5 * 60_000;

/**
 * The event detector. Feed it cleaned positions (`adicionar`) and advance the
 * simulated clock minute by minute (`avancar`). At instant T it only uses
 * readings available at T (README availability rule: `datetime` before T and
 * received in a minute before T), so every event's `detectadoEm` is T.
 * Deterministic: the same input always yields the same events and ids.
 */
export function criarDetector(op: OpcoesDetector) {
  const lim: Limiares = op.limiares ?? LIMIARES;
  const ref = op.referencia ?? referenciaVazia();
  const fonte = op.fonte ?? "gps";
  const { gtfs } = op;

  let pendentes: Posicao[] = [];
  const veiculos = new Map<string, EstadoVeiculo>();
  const ultimaPassagem = new Map<string, Passagem>();
  const indicios = new Map<string, IndicioComboio[]>();
  const emitidosChave = new Map<string, number>();
  const emitidosJanela = new Map<string, number>();
  const todos: Evento[] = [];
  let primeiroInstante: number | null = null;
  const avistamentos = criarAvistamentos(gtfs, lim.buraco.raioAvistamentoM);

  const referenciaDe = (tr: Tracado, stopId: string, t: number): ReferenciaIntervalo => ({
    planejadoS: intervaloPlanejadoS(tr, t),
    historicoS: intervaloHistoricoS(ref, tr.shapeId, stopId),
  });

  function emitir(r: Rascunho | null, instante: number, saida: Evento[]) {
    if (!r || (op.tiposHabilitados && !op.tiposHabilitados.includes(r.tipo))) return;
    const janelaMs = lim.janelaDeduplicacaoS * 1000;
    const kJanela = `${r.tipo}|${r.servico}|${r.stopId ?? ""}|${r.idVeiculo ?? ""}`;
    const ultChave = emitidosChave.get(r.chave);
    const ultJanela = emitidosJanela.get(kJanela);
    if (ultChave != null) return;
    if (ultJanela != null && instante - ultJanela < janelaMs) return;
    emitidosChave.set(r.chave, instante);
    emitidosJanela.set(kJanela, instante);
    const { chave, ...resto } = r;
    const base = { ...resto, detectadoEm: isoZ(instante) };
    saida.push({ idEvento: idDoEvento(base, chave), ...base });
  }

  /** Processes one newly available reading; returns the stop passages it closes. */
  function processar(p: Posicao, instante: number, saida: Evento[]): Passagem[] {
    let st = veiculos.get(p.idVeiculo);
    if (st && p.registradoEm <= st.ultima.registradoEm) return []; // late, older reading
    if (!st) {
      st = {
        ultima: p,
        recentes: [],
        shapeId: null,
        distAnterior: null,
        tAnterior: null,
        vistos: new Set(),
        ultimaProj: null,
        ultimaNoTracado: null,
        distSolta: null,
        tSolta: null,
        fora: [],
        foraAvisado: false,
      };
      veiculos.set(p.idVeiculo, st);
    }
    st.ultima = p;
    st.recentes.push({ t: p.registradoEm, lat: p.lat, lon: p.lon });
    while (st.recentes.length && st.recentes[0]!.t < p.registradoEm - JANELA_RECENTES_MS) st.recentes.shift();
    if (p.servico) avistamentos.registrar(p.servico, p.idVeiculo, p.shapeId, p.lat, p.lon, p.registradoEm);

    if (p.shapeId !== st.shapeId) {
      st.shapeId = p.shapeId;
      st.distAnterior = null;
      st.tAnterior = null;
      st.vistos = new Set();
      st.ultimaNoTracado = null;
      st.distSolta = null;
      st.tSolta = null;
      st.fora = [];
      st.foraAvisado = false;
    }
    const tr = p.shapeId ? gtfs.tracados.get(p.shapeId) : undefined;
    if (!tr) {
      st.ultimaProj = null;
      return [];
    }

    const lp = lim.passagem;
    const pr = projetar(tr.linha, p.lat, p.lon, st.distAnterior ?? undefined, [-150, 2500], lp.afastamentoMaxM);
    st.ultimaProj = pr;
    const passagens: Passagem[] = [];

    if (pr.afastamento > lp.afastamentoMaxM) {
      st.tAnterior = null;
    } else {
      st.ultimaNoTracado = p.registradoEm;
      let tAnt = st.tAnterior;
      if (st.distAnterior != null && pr.dist < st.distAnterior - lp.recuoNovaVoltaM) {
        st.vistos = new Set();
        tAnt = null;
      }
      if (tAnt != null && st.distAnterior != null) {
        const dt = (p.registradoEm - tAnt) / 1000;
        const dd = pr.dist - st.distAnterior;
        if (dt > 0 && dt <= lp.intervaloMaxS && dd > 0 && dd <= lp.avancoMaxM) {
          tr.pontos.forEach((pt, i) => {
            if (pt.dist <= st.distAnterior! || pt.dist > pr.dist || st.vistos.has(pt.stopId)) return;
            st.vistos.add(pt.stopId);
            const f = (pt.dist - st.distAnterior!) / dd;
            passagens.push({
              idVeiculo: p.idVeiculo,
              servico: tr.servico,
              shapeId: tr.shapeId,
              stopId: pt.stopId,
              nomePonto: pt.nome,
              indicePonto: i,
              t: tAnt! + f * (p.registradoEm - tAnt!),
              leituraAntes: tAnt!,
              leituraDepois: p.registradoEm,
            });
          });
        }
      }
      st.distAnterior = pr.dist;
      st.tAnterior = p.registradoEm;
    }

    const ps = lim.buraco.passagemSolta;
    if (pr.afastamento <= ps.afastamentoMaxM) {
      if (st.tSolta != null && st.distSolta != null) {
        const dt = (p.registradoEm - st.tSolta) / 1000;
        const dd = pr.dist - st.distSolta;
        if (dt > 0 && dt <= ps.intervaloMaxS && dd > 0 && dd <= ps.avancoMaxM) {
          for (const pt of tr.pontos) {
            if (pt.dist <= st.distSolta || pt.dist > pr.dist) continue;
            const t = st.tSolta + ((pt.dist - st.distSolta) / dd) * (p.registradoEm - st.tSolta);
            avistamentos.registrarPassagem(tr.servico, p.idVeiculo, tr.shapeId, pt.stopId, t);
          }
        }
      }
      st.distSolta = pr.dist;
      st.tSolta = p.registradoEm;
    } else {
      st.tSolta = null;
    }

    // Detour: a run of consecutive readings far from the shape.
    if (pr.afastamento > lim.desvio.afastamentoMinM) {
      st.fora.push({ t: p.registradoEm, lat: p.lat, lon: p.lon, afastamentoM: pr.afastamento });
      if (st.fora.length >= lim.desvio.leiturasMin && !st.foraAvisado) {
        const ctx = {
          tracado: tr,
          fonte,
          estavaNoTracado: st.ultimaNoTracado != null,
          ultimaNoTracado: st.ultimaNoTracado,
          distanciaOutroTracadoM: Infinity,
        };
        // Cheap checks first; the distance to the line's other shapes only when needed.
        if (regraDesvio(p.idVeiculo, st.fora, ctx, lim.desvio)) {
          for (const o of gtfs.tracadosPorServico.get(tr.servico) ?? []) {
            if (o.shapeId === tr.shapeId) continue;
            ctx.distanciaOutroTracadoM = Math.min(ctx.distanciaOutroTracadoM, projetar(o.linha, p.lat, p.lon).afastamento);
          }
          st.foraAvisado = true;
          emitir(regraDesvio(p.idVeiculo, st.fora, ctx, lim.desvio), instante, saida);
        }
      }
    } else {
      st.fora = [];
      st.foraAvisado = false;
    }
    return passagens;
  }

  function avaliarPassagem(atual: Passagem, instante: number, saida: Evento[]) {
    const tr = gtfs.tracados.get(atual.shapeId)!;
    const k = `${atual.shapeId}|${atual.stopId}`;
    const anterior = ultimaPassagem.get(k);
    if (!anterior || atual.t >= anterior.t) ultimaPassagem.set(k, atual);
    if (!anterior) return;
    const r = referenciaDe(tr, atual.stopId, atual.t);
    const ctx = { tracado: tr, fonte };
    if (atual.t > anterior.t) {
      const avistados = avistamentos.entre(tr.servico, atual.stopId, anterior.t, atual.t, [anterior.idVeiculo, atual.idVeiculo]);
      emitir(regraBuraco(anterior, atual, r, ctx, lim.buraco, avistados), instante, saida);
    }

    const ind = indicioComboio(anterior, atual, r, ctx, lim.comboio);
    if (!ind) return;
    const kPar = `${atual.shapeId}|${[anterior.idVeiculo, atual.idVeiculo].sort().join("|")}`;
    const janelaMs = lim.janelaDeduplicacaoS * 1000;
    const lista = (indicios.get(kPar) ?? []).filter((i) => ind.segundo.t - i.segundo.t < janelaMs);
    lista.push(ind);
    indicios.set(kPar, lista);
    emitir(regraComboio(lista, ctx, lim.comboio), instante, saida);
  }

  function avaliarFrota(instante: number, saida: Evento[]) {
    const ativos = new Map<string, string[]>();
    for (const [id, st] of veiculos) {
      const s = st.ultima.servico;
      if (!s || instante - st.ultima.registradoEm > lim.viagemNaoSaiu.idadeMaxS * 1000) continue;
      let l = ativos.get(s);
      if (!l) ativos.set(s, (l = []));
      l.push(id);
    }
    const servicos = [...gtfs.tracadosPorServico.keys()].sort();
    for (const s of servicos) {
      emitir(
        regraViagemNaoSaiu(s, ativos.get(s) ?? [], gtfs.tracadosPorServico.get(s)!, instante, fonte, lim.viagemNaoSaiu),
        instante,
        saida,
      );
    }
  }

  function avaliarSilencios(instante: number, saida: Evento[]) {
    const ids = [...veiculos.keys()].sort();
    for (const id of ids) {
      const st = veiculos.get(id)!;
      const tr = st.shapeId ? gtfs.tracados.get(st.shapeId) : undefined;
      if (!tr || !st.ultimaProj) continue;
      const u = st.ultima;
      const desloc = Math.max(0, ...st.recentes.map((r) => distanciaPlanaM(r.lat, r.lon, u.lat, u.lon)));
      emitir(
        regraGpsMudo(
          {
            idVeiculo: id,
            registradoEm: u.registradoEm,
            recebidoEm: u.recebidoEm,
            distNoTracadoM: st.ultimaProj.dist,
            afastamentoM: st.ultimaProj.afastamento,
            deslocamentoRecenteM: desloc,
            leiturasRecentes: st.recentes.length,
          },
          instante,
          { tracado: tr, fonte },
          lim.gpsMudo,
        ),
        instante,
        saida,
      );
    }
  }

  return {
    /** Adds a cleaned position. It is used once it becomes available. */
    adicionar(p: Posicao) {
      pendentes.push(p);
    },

    /** Advances the simulated clock to `instante` (epoch ms) and returns the new events. */
    avancar(instante: number): Evento[] {
      if (primeiroInstante == null) primeiroInstante = instante;
      const saida: Evento[] = [];
      const prontos: Posicao[] = [];
      const ainda: Posicao[] = [];
      for (const p of pendentes) (p.recebidoEm < instante && p.registradoEm < instante ? prontos : ainda).push(p);
      pendentes = ainda;
      prontos.sort((a, b) => a.registradoEm - b.registradoEm || (a.idVeiculo < b.idVeiculo ? -1 : a.idVeiculo > b.idVeiculo ? 1 : 0));

      const passagens: Passagem[] = [];
      for (const p of prontos) passagens.push(...processar(p, instante, saida));
      passagens.sort((a, b) => a.t - b.t || (a.idVeiculo < b.idVeiculo ? -1 : 1));
      for (const ps of passagens) avaliarPassagem(ps, instante, saida);

      avaliarSilencios(instante, saida);
      const minutosDecorridos = Math.round((instante - primeiroInstante) / 60_000);
      if (lim.viagemNaoSaiu.minutosDeAvaliacao.includes(minutosDecorridos)) avaliarFrota(instante, saida);

      if (op.guardarEventos !== false) todos.push(...saida);
      return saida;
    },

    /** Every event emitted so far, in detection order. */
    eventos(): Evento[] {
      return [...todos];
    },
  };
}

export type Detector = ReturnType<typeof criarDetector>;
