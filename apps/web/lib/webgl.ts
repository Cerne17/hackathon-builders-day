/**
 * MapLibre needs WebGL. Old phones, hardware acceleration turned off, some VMs
 * and locked-down browsers have none, and `new Map()` then throws and takes the
 * whole page down (#102). Check first and show the rest of the screen without the map.
 */
export function temWebGL(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

export const AVISO_SEM_MAPA = "Mapa indisponível neste navegador (sem WebGL). O resto da tela funciona normalmente.";
