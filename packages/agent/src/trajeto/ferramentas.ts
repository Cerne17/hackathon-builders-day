import { tool } from "ai";
import { z } from "zod";
import { distanciaM } from "../monitor/ferramentas";
import type { PontoEncontrado, RotasPlanejadas, TrajetoDados } from "./tipos";

/** Stops of one place that are at most this far apart count as the same destination. */
const MESMA_REGIAO_M = 800;

/** A destination candidate: neighbouring stops of one place. */
export type GrupoLugar = { usar: string; nome: string; nomes: string[]; lat: number; lon: number };

/** Mutable record of the last plan / search, so tools and the code check see the same data. */
export type Memoria = {
  ultimoPlano: RotasPlanejadas | null;
  opcoes?: GrupoLugar[];
  /** Set when the passenger already picked the destination stop. */
  destinoEscolhido?: string;
};

/**
 * Single-link clustering of stops within MESMA_REGIAO_M: "Maracanã - Acesso
 * Sul" and "- Acesso Leste" become one place; a "Maracanã" stop 2 km away on
 * Rua Maracanã becomes another, so the agent asks instead of guessing.
 */
export function agruparPorRegiao(pontos: PontoEncontrado[]): GrupoLugar[] {
  const grupo = pontos.map((_, i) => i);
  const raiz = (i: number): number => (grupo[i] === i ? i : (grupo[i] = raiz(grupo[i])));
  for (let i = 0; i < pontos.length; i++)
    for (let j = i + 1; j < pontos.length; j++) {
      const d = distanciaM({ latitude: pontos[i].lat, longitude: pontos[i].lon }, { latitude: pontos[j].lat, longitude: pontos[j].lon });
      if (d <= MESMA_REGIAO_M) grupo[raiz(i)] = raiz(j);
    }
  const porRaiz = new Map<number, PontoEncontrado[]>();
  pontos.forEach((p, i) => porRaiz.set(raiz(i), [...(porRaiz.get(raiz(i)) ?? []), p]));
  const grupos = [...porRaiz.values()].map((ps) => {
    const nomes = [...new Set(ps.map((p) => p.nome))];
    return { usar: ps[0].stopId, nome: nomes.join(" / "), nomes, lat: ps[0].lat, lon: ps[0].lon };
  });
  // A group whose names all appear in a bigger group is the same place seen
  // from a farther stop ("Maracanã" vs "Maracanã / Acesso Sul / Acesso Leste"):
  // drop it instead of asking the passenger to choose between them (#105).
  return grupos.filter(
    (g) => !grupos.some((o) => o !== g && o.nomes.length > g.nomes.length && g.nomes.every((n) => o.nomes.includes(n))),
  );
}

const lugar = z.string().describe("'lat,lon' ou um stop_id retornado por buscarLugar");

const hhmmParaInstante = (hhmm: string, agora: number) => {
  const [h, m] = hhmm.split(":").map(Number);
  // Local time in Rio (UTC−3, no DST): same calendar day as `agora`.
  const local = new Date(agora - 3 * 3_600_000);
  return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), h + 3, m);
};

/** Tools of the passenger trip agent. All read-only. */
export function criarFerramentasTrajeto(dados: TrajetoDados, memoria: Memoria) {
  return {
    buscarLugar: tool({
      description:
        "Busca pontos de ônibus pelo nome do lugar (ex.: 'Maracanã', 'Praça XV'). Use para achar o destino antes de planejar.",
      inputSchema: z.object({ texto: z.string().min(2) }),
      execute: async ({ texto }) => {
        const pontos = await dados.buscarLugar(texto);
        if (!pontos.length) return { grupos: [], aviso: `Nenhum ponto com '${texto}' no nome` };
        const grupos = agruparPorRegiao(pontos);
        memoria.opcoes = grupos;
        return grupos.length === 1
          ? { grupos, mesmaRegiao: true, usar: grupos[0].usar }
          : { grupos, mesmaRegiao: false };
      },
    }),
    planejarRotas: tool({
      description:
        "Planeja rotas de ônibus com até 3 baldeações e trechos a pé. Devolve a mais rápida e a com menos baldeações, com alertas publicados nas linhas e pontos usados.",
      inputSchema: z.object({ de: lugar, para: lugar, k: z.number().int().min(1).max(5).optional() }),
      execute: async ({ de, para, k }) => {
        // Guardrail in code, not just in the prompt: with several distant places
        // of the same name and no choice from the passenger, refuse to plan.
        const ambiguo = (memoria.opcoes?.length ?? 0) > 1 && memoria.destinoEscolhido !== para;
        if (ambiguo) {
          return {
            erro: "Destino ambíguo: pergunte ao passageiro qual destes lugares (precisaEsclarecer)",
            grupos: memoria.opcoes!.map((g) => g.nome),
          };
        }
        const plano = await dados.planejarRotas({ de, para, k });
        memoria.ultimoPlano = plano;
        if (!plano) return { erro: "Origem ou destino não encontrado" };
        const resumo = (r: RotasPlanejadas["maisRapida"]) =>
          r && {
            totalMin: Math.round(r.totalS / 60),
            baldeacoes: r.baldeacoes,
            aPeM: Math.round(r.aPeM),
            // Legs in travel order, so a transfer reads as "then", never "or".
            passos: r.pernas.map((p, i) =>
              p.tipo === "pe"
                ? `${i + 1}. a pé ${Math.round(p.distM)} m até ${p.para.nome}`
                : `${i + 1}. ônibus ${p.linha} (sentido ${p.destino ?? "?"}) de ${p.paradas[0].nome} até ${p.paradas.at(-1)!.nome}, espera ~${Math.round(p.esperaS / 60)} min`,
            ),
          };
        return { maisRapida: resumo(plano.maisRapida), menosBaldeacoes: resumo(plano.menosBaldeacoes), alertas: plano.alertas };
      },
    }),
    proximosOnibus: tool({
      description: "Próximos ônibus num ponto, com previsão de chegada e idade do GPS.",
      inputSchema: z.object({ stopId: z.string() }),
      execute: async ({ stopId }) => (await dados.proximosOnibus(stopId)) ?? { erro: `Ponto ${stopId} não encontrado` },
    }),
    conferirChegada: tool({
      description:
        "Confere se a rota escolhida do último planejamento chega antes de um horário (HH:MM, hora do Rio). Use quando o passageiro der um horário-limite.",
      inputSchema: z.object({
        escolha: z.enum(["mais_rapida", "menos_baldeacoes"]),
        chegarAte: z.string().regex(/^\d{1,2}:\d{2}$/),
      }),
      execute: async ({ escolha, chegarAte }) => {
        const rota = escolha === "mais_rapida" ? memoria.ultimoPlano?.maisRapida : memoria.ultimoPlano?.menosBaldeacoes;
        if (!rota) return { erro: "Planeje a rota antes de conferir" };
        const agora = dados.instante();
        const chegada = agora + rota.totalS * 1000;
        const limite = hhmmParaInstante(chegarAte, agora);
        return {
          chegadaPrevista: new Date(chegada).toISOString(),
          cabe: chegada <= limite,
          folgaMin: Math.round((limite - chegada) / 60_000),
        };
      },
    }),
  };
}

export { hhmmParaInstante };
