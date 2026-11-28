"use client";

/** Reads a text aloud in Brazilian Portuguese with the browser's own speech (free, no AI). */
export function falar(texto: string, aoTerminar?: () => void) {
  try {
    const ss = window.speechSynthesis;
    if (!ss) return false;
    ss.cancel();
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = "pt-BR";
    u.rate = 0.95;
    const voz = ss.getVoices().find((v) => /pt[-_]BR/i.test(v.lang));
    if (voz) u.voice = voz;
    u.onend = u.onerror = () => aoTerminar?.();
    ss.speak(u);
    return true;
  } catch {
    return false;
  }
}

export function pararFala() {
  try {
    window.speechSynthesis?.cancel();
  } catch {}
}

type Reconhecimento = {
  lang: string;
  interimResults: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onend: () => void;
  onerror: () => void;
  start: () => void;
  stop: () => void;
};

/** Speech-to-text when the browser supports it (Chrome/Android; partial on Safari). */
export function criarReconhecimento(): Reconhecimento | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Reconhecimento; webkitSpeechRecognition?: new () => Reconhecimento };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!C) return null;
  const r = new C();
  r.lang = "pt-BR";
  r.interimResults = false;
  return r;
}
