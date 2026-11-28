/**
 * Human labels for the replay window, in Rio time: the screens describe
 * whatever day and hours were loaded instead of a fixed "sábado, 10h–11h10".
 */
const FUSO = "America/Sao_Paulo";

/** "sábado", "terça-feira"… */
export const diaDaSemana = (ms: number) => new Date(ms).toLocaleDateString("pt-BR", { weekday: "long", timeZone: FUSO });

/** "10h", "11h10". */
export function horaCurta(ms: number) {
  const [h, m] = new Date(ms)
    .toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: FUSO })
    .split(":");
  return `${Number(h)}h${m === "00" ? "" : m}`;
}

/** "sábado 03/01, 10h–11h10". */
export function descreverJanela(inicioMs: number, fimMs: number) {
  const data = new Date(inicioMs).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: FUSO });
  return `${diaDaSemana(inicioMs)} ${data}, ${horaCurta(inicioMs)}–${horaCurta(fimMs)}`;
}
