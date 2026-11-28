/**
 * The rules. Each one is a pure function: same inputs, same answer. They
 * return a draft (no id, no detection time); the detector adds both, after
 * deduplication.
 */
import { horaRio, horaZ, minutos, type Evento } from "./evento";
import { distanciaPlanaM } from "./geo";
import { intervaloPlanejadoS, type Tracado } from "./gtfs";
import { LIMIARES, type Limiares } from "./limiares";

export type Rascunho = Omit<Evento, "idEvento" | "detectadoEm"> & {
  /** What makes this detection unique (a vehicle pair, a silence episode...). */
  chave: string;
};

/** A vehicle passing a stop, interpolated between two GPS readings. */
export type Passagem = {
  idVeiculo: string;
  servico: string;
  shapeId: string;
  stopId: string;
  nomePonto: string;
  /** Index of the stop in `Tracado.pontos`. */
  indicePonto: number;
  /** Interpolated passage instant, epoch ms. */
  t: number;
  /** The two readings it was interpolated between, epoch ms. */
  leituraAntes: number;
  leituraDepois: number;
};

/** What a headway is compared against. */
export type ReferenciaIntervalo = { planejadoS: number | null; historicoS: number | null };

export type Contexto = { tracado: Tracado; fonte: string };

const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const arred = (v: number) => Math.round(v * 100) / 100;
const km = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace(".", ",")} km` : `${Math.round(m)} m`);
const sentido = (t: Tracado) => (t.destino ? `sentido ${t.destino}` : `traçado ${t.shapeId}`);

function noMeioDoTracado(t: Tracado, indice: number, margem: number): boolean {
  return indice >= margem && indice <= t.pontos.length - 1 - margem;
}

function textoReferencia(ref: ReferenciaIntervalo): string {
  const partes: string[] = [];
  if (ref.planejadoS != null) partes.push(`Planejado: ${minutos(ref.planejadoS)}`);
  if (ref.historicoS != null) partes.push(`mediana de dias anteriores: ${minutos(ref.historicoS)}`);
  return partes.join("; ");
}

const descreverPassagem = (p: Passagem) =>
  `${p.idVeiculo} às ${horaZ(p.t)} (entre registros de ${horaZ(p.leituraAntes)} e ${horaZ(p.leituraDepois)})`;

/**
 * Headway gap ("buraco"): two consecutive passages at a stop far apart
 * compared to the planned headway and the historical median, whichever is
 * larger (the conservative reference).
 */
export function regraBuraco(
  anterior: Passagem,
  atual: Passagem,
  ref: ReferenciaIntervalo,
  ctx: Contexto,
  lim: Limiares["buraco"] = LIMIARES.buraco,
  /** Other vehicles of the line seen near the stop between the two passages. */
  avistadosNoIntervalo: string[] = [],
): Rascunho | null {
  if (atual.t <= anterior.t) return null;
  if (avistadosNoIntervalo.length) return null;
  if (!noMeioDoTracado(ctx.tracado, atual.indicePonto, lim.margemTerminalPontos)) return null;
  const referencia = Math.max(ref.planejadoS ?? 0, ref.historicoS ?? 0);
  if (referencia <= 0) return null;
  const intervalo = (atual.t - anterior.t) / 1000;
  if (intervalo < lim.razaoMin * referencia || intervalo - referencia < lim.excessoMinS) return null;

  const razao = intervalo / referencia;
  let confianca = 0.5 + Math.min(0.3, 0.1 * (razao - lim.razaoMin));
  if (ref.historicoS == null || ref.planejadoS == null) confianca -= 0.1;
  return {
    tipo: "buraco",
    servico: ctx.tracado.servico,
    idVeiculo: null,
    stopId: atual.stopId,
    descricao: `Intervalo de ${minutos(intervalo)} no ponto ${atual.nomePonto}, ${sentido(ctx.tracado)}. ${textoReferencia(ref)}.`,
    evidencia:
      `${ctx.fonte}: passagens consecutivas neste ponto (traçado ${atual.shapeId}) de ` +
      `${descreverPassagem(anterior)} e de ${descreverPassagem(atual)}; nenhum outro veículo da linha ` +
      `registrado a menos de ${lim.raioAvistamentoM} m do ponto entre elas.`,
    confianca: arred(limitar(confianca, 0.3, 0.85)),
    modeloDetector: "regra-intervalo-v1",
    chave: `buraco|${atual.shapeId}|${anterior.idVeiculo}|${atual.idVeiculo}`,
  };
}

/** One sighting of two vehicles of the same shape too close together at a stop. */
export type IndicioComboio = { primeiro: Passagem; segundo: Passagem; diferencaS: number; ref: ReferenciaIntervalo };

export function indicioComboio(
  anterior: Passagem,
  atual: Passagem,
  ref: ReferenciaIntervalo,
  ctx: Contexto,
  lim: Limiares["comboio"] = LIMIARES.comboio,
): IndicioComboio | null {
  if (anterior.idVeiculo === atual.idVeiculo) return null;
  if (!noMeioDoTracado(ctx.tracado, atual.indicePonto, lim.margemTerminalPontos)) return null;
  const [primeiro, segundo] = anterior.t <= atual.t ? [anterior, atual] : [atual, anterior];
  const diferenca = (segundo.t - primeiro.t) / 1000;
  if (diferenca > lim.intervaloMaxS) return null;
  // Conservative: the smaller of the two references must still be far above the gap.
  const refs = [ref.planejadoS, ref.historicoS].filter((v): v is number => v != null);
  if (!refs.length) return null;
  const referencia = Math.min(...refs);
  if (referencia < lim.referenciaMinS || referencia < lim.razaoMin * Math.max(diferenca, 1)) return null;
  return { primeiro, segundo, diferencaS: diferenca, ref };
}

/** Bunching ("comboio"): the same pair seen together at several stops. */
export function regraComboio(
  indicios: IndicioComboio[],
  ctx: Contexto,
  lim: Limiares["comboio"] = LIMIARES.comboio,
): Rascunho | null {
  const porPonto = new Map<string, IndicioComboio>();
  for (const i of indicios) if (!porPonto.has(i.segundo.stopId)) porPonto.set(i.segundo.stopId, i);
  if (porPonto.size < lim.confirmacoes) return null;
  const lista = [...porPonto.values()].sort((a, b) => a.segundo.t - b.segundo.t);
  const ultimo = lista[lista.length - 1]!;
  const lider = ultimo.primeiro.idVeiculo;
  const seguidor = ultimo.segundo.idVeiculo;
  const mediaS = lista.reduce((s, i) => s + i.diferencaS, 0) / lista.length;
  let confianca = 0.6 + 0.05 * (lista.length - lim.confirmacoes);
  if (mediaS <= 60) confianca += 0.05;
  if (ultimo.ref.historicoS != null && ultimo.ref.historicoS >= lim.razaoMin * mediaS) confianca += 0.05;
  return {
    tipo: "comboio",
    servico: ctx.tracado.servico,
    idVeiculo: lider,
    stopId: ultimo.segundo.stopId,
    descricao:
      `Dois veículos da linha ${ctx.tracado.servico} (${lider} e ${seguidor}) passaram juntos por ${lista.length} pontos, ` +
      `com ${Math.round(ultimo.diferencaS)} s de diferença no ponto ${ultimo.segundo.nomePonto}, ${sentido(ctx.tracado)}. ` +
      `${textoReferencia(ultimo.ref)}.`,
    evidencia:
      `${ctx.fonte}: traçado ${ultimo.segundo.shapeId}; ` +
      lista
        .slice(-lim.pontosNaEvidencia)
        .map((i) => `${i.segundo.nomePonto} (${i.segundo.stopId}): ${i.primeiro.idVeiculo} às ${horaZ(i.primeiro.t)} e ${i.segundo.idVeiculo} às ${horaZ(i.segundo.t)}`)
        .join("; ") +
      (lista.length > lim.pontosNaEvidencia ? `; e mais ${lista.length - lim.pontosNaEvidencia} pontos antes` : ""),
    confianca: arred(limitar(confianca, 0.5, 0.9)),
    modeloDetector: "regra-intervalo-v1",
    chave: `comboio|${ultimo.segundo.shapeId}|${[lider, seguidor].sort().join("|")}`,
  };
}

/** A reading far from its own shape. */
export type LeituraFora = { t: number; lat: number; lon: number; afastamentoM: number };

/**
 * Detour ("desvio"): a moving vehicle far from its shape for several
 * consecutive readings. `distanciaOutroTracadoM` is how close it is to any
 * other shape of the same line (near one = wrong shape label, not a detour).
 */
export function regraDesvio(
  idVeiculo: string,
  leituras: LeituraFora[],
  ctx: Contexto & { estavaNoTracado: boolean; ultimaNoTracado: number | null; distanciaOutroTracadoM: number },
  lim: Limiares["desvio"] = LIMIARES.desvio,
): Rascunho | null {
  if (leituras.length < lim.leiturasMin) return null;
  const primeira = leituras[0]!;
  const ultima = leituras[leituras.length - 1]!;
  const duracao = (ultima.t - primeira.t) / 1000;
  if (duracao < lim.duracaoMinS) return null;
  const deslocamento = Math.max(...leituras.map((l) => distanciaPlanaM(primeira.lat, primeira.lon, l.lat, l.lon)));
  if (deslocamento < lim.deslocamentoMinM) return null;
  if (ctx.distanciaOutroTracadoM <= lim.outroTracadoM) return null;
  if (lim.exigirPassagemPeloTracado && !ctx.estavaNoTracado) return null;

  const maxAfast = Math.max(...leituras.map((l) => l.afastamentoM));
  const minAfast = Math.min(...leituras.map((l) => l.afastamentoM));
  let confianca = 0.45 + Math.min(0.2, 0.05 * (duracao / 60 - lim.duracaoMinS / 60));
  confianca += ctx.estavaNoTracado ? 0.1 : -0.1;
  return {
    tipo: "desvio",
    servico: ctx.tracado.servico,
    idVeiculo,
    stopId: null,
    descricao:
      `Veículo a mais de ${lim.afastamentoMinM} m do traçado ${ctx.tracado.shapeId} (${sentido(ctx.tracado)}) por ` +
      `${minutos(duracao)} seguidos, chegando a ${km(maxAfast)} dele.`,
    evidencia:
      `${ctx.fonte}: ${leituras.length} registros de ${idVeiculo} entre ${horaZ(primeira.t)} e ${horaZ(ultima.t)}, ` +
      `de ${km(minAfast)} a ${km(maxAfast)} do traçado, deslocamento de ${km(deslocamento)}; ` +
      (ctx.ultimaNoTracado != null
        ? `último registro no traçado às ${horaZ(ctx.ultimaNoTracado)}`
        : "nenhum registro no traçado antes disso na janela") +
      // The line may have a single shape: then there is no other one to compare.
      (Number.isFinite(ctx.distanciaOutroTracadoM)
        ? `; outro traçado da linha mais próximo a ${km(ctx.distanciaOutroTracadoM)}.`
        : "; a linha não tem outro traçado no GTFS."),
    confianca: arred(limitar(confianca, 0.3, 0.8)),
    modeloDetector: "distancia-ao-shape-v1",
    chave: `desvio|${idVeiculo}|${primeira.t}`,
  };
}

/** The vehicle's last known state, as the GPS-silence rule needs it. */
export type UltimaLeitura = {
  idVeiculo: string;
  registradoEm: number;
  recebidoEm: number;
  /** Projection of the last reading on its shape. */
  distNoTracadoM: number;
  afastamentoM: number;
  /** How far it moved in the minutes before the last reading. */
  deslocamentoRecenteM: number;
  leiturasRecentes: number;
};

/** GPS silence ("gps_mudo"): a vehicle mid-route that stopped reporting. */
export function regraGpsMudo(
  u: UltimaLeitura,
  instante: number,
  ctx: Contexto,
  lim: Limiares["gpsMudo"] = LIMIARES.gpsMudo,
): Rascunho | null {
  const silencio = (instante - u.registradoEm) / 1000;
  if (silencio <= lim.silencioMinS || silencio > lim.silencioMaxS) return null;
  if (u.afastamentoM > lim.afastamentoMaxM) return null;
  const ateFim = ctx.tracado.linha.comprimento - u.distNoTracadoM;
  if (u.distNoTracadoM < lim.distanciaTerminalM || ateFim < lim.distanciaTerminalM) return null;
  if (u.deslocamentoRecenteM < lim.deslocamentoMinM) return null;

  const confianca = 0.5 + Math.min(0.25, 0.02 * (silencio / 60 - lim.silencioMinS / 60));
  return {
    tipo: "gps_mudo",
    servico: ctx.tracado.servico,
    idVeiculo: u.idVeiculo,
    stopId: null,
    descricao:
      `Veículo sem enviar GPS há ${minutos(silencio)} no meio da viagem, ${sentido(ctx.tracado)} ` +
      `(a ${km(u.distNoTracadoM)} do início e ${km(ateFim)} do fim do traçado).`,
    evidencia:
      `${ctx.fonte}: último registro de ${u.idVeiculo} às ${horaZ(u.registradoEm)} (recebido no minuto ${horaZ(u.recebidoEm)}), ` +
      `a ${km(u.afastamentoM)} do traçado ${ctx.tracado.shapeId}; ${u.leiturasRecentes} registros nos 5 min anteriores, ` +
      `deslocamento de ${km(u.deslocamentoRecenteM)}; nenhum registro depois até ${horaZ(instante)}.`,
    confianca: arred(limitar(confianca, 0.4, 0.75)),
    modeloDetector: "regra-gps-mudo-v1",
    chave: `gps_mudo|${u.idVeiculo}|${u.registradoEm}`,
  };
}

/** Planned fleet on a line at an instant: sum over shapes of trip duration / headway. */
export function frotaPlanejada(tracados: Tracado[], instante: number) {
  const partes: { tracado: Tracado; intervaloS: number; duracaoS: number; veiculos: number }[] = [];
  for (const t of tracados) {
    const intervalo = intervaloPlanejadoS(t, instante);
    if (intervalo == null || !t.duracaoViagemS || t.duracaoViagemS <= 0) continue;
    partes.push({ tracado: t, intervaloS: intervalo, duracaoS: t.duracaoViagemS, veiculos: t.duracaoViagemS / intervalo });
  }
  return { total: partes.reduce((s, p) => s + p.veiculos, 0), partes };
}

/**
 * Trips that did not run ("viagem_nao_saiu"): far fewer vehicles active on
 * the line than the planned frequencies need. Low confidence on purpose:
 * vehicles without line or shape in the GPS look the same as missing ones.
 */
export function regraViagemNaoSaiu(
  servico: string,
  ativos: string[],
  tracados: Tracado[],
  instante: number,
  fonte: string,
  lim: Limiares["viagemNaoSaiu"] = LIMIARES.viagemNaoSaiu,
): Rascunho | null {
  const { total, partes } = frotaPlanejada(tracados, instante);
  if (!partes.length) return null;
  const esperado = Math.round(total);
  const faltando = esperado - ativos.length;
  if (lim.exigirAoMenosUm && ativos.length === 0) return null;
  if (ativos.length > lim.fracaoMax * total || faltando < lim.faltandoMin) return null;

  const confianca = 0.3 + 0.15 * (1 - ativos.length / (lim.fracaoMax * total));
  const ordenados = [...ativos].sort();
  return {
    tipo: "viagem_nao_saiu",
    servico,
    idVeiculo: null,
    stopId: null,
    descricao:
      `Linha ${servico} com ${ativos.length} ${ativos.length === 1 ? "veículo" : "veículos"} em circulação às ${horaRio(instante)} (hora do Rio). ` +
      `A programação indica cerca de ${esperado}; podem faltar ${faltando} viagens.`,
    evidencia:
      `${fonte}: veículos da linha com GPS nos últimos ${minutos(lim.idadeMaxS)} até ${horaZ(instante)}: ` +
      `${ordenados.join(", ")}. GTFS (frequencies.txt, serviços do dia): ` +
      partes
        .map((p) => `traçado ${p.tracado.shapeId} (${sentido(p.tracado)}) a cada ${minutos(p.intervaloS)}, viagem de ${minutos(p.duracaoS)}`)
        .join("; ") +
      ".",
    confianca: arred(limitar(confianca, 0.3, 0.45)),
    modeloDetector: "regra-frota-v1",
    chave: `viagem_nao_saiu|${servico}`,
  };
}
