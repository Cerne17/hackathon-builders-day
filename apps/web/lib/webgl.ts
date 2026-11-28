/**
 * MapLibre needs WebGL. Old phones, browsers with hardware acceleration off and
 * some locked-down machines have none, and creating the map then throws, which
 * took the whole screen down (#102). Maps check this first and show a short
 * notice instead, keeping the rest of the screen.
 */
export function webglDisponivel(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

export const AVISO_SEM_MAPA = "Mapa indisponível neste navegador (sem WebGL). O restante da tela continua funcionando.";
