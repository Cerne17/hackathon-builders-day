"use client";

/**
 * "Avisar fora do app": trip notifications that update while the phone is in
 * the pocket. Chrome on Android only shows them through a service worker, so
 * that is the first choice; desktop browsers fall back to `new Notification`.
 * iPhone only allows them when the site is added to the home screen.
 */
export type EstadoAvisos = "ok" | "negado" | "sem-suporte";

async function registro() {
  if (!("serviceWorker" in navigator)) return null;
  try {
    await navigator.serviceWorker.register("/sw-avisos.js", { scope: "/" });
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

export async function permitirAvisos(): Promise<EstadoAvisos> {
  if (typeof window === "undefined" || !("Notification" in window)) return "sem-suporte";
  let permissao = Notification.permission;
  if (permissao === "default") permissao = await Notification.requestPermission().catch(() => "denied" as const);
  return permissao === "granted" ? "ok" : "negado";
}

/** Shows or replaces the single trip notification (same tag). */
export async function mostrarAviso(titulo: string, corpo: string) {
  if (typeof window === "undefined" || !("Notification" in window) || Notification.permission !== "granted") return false;
  const opcoes: NotificationOptions = { body: corpo, tag: "viagem", silent: true, icon: "/passageiro/icon.png" };
  const reg = await registro();
  try {
    if (reg) await reg.showNotification(titulo, opcoes);
    else new Notification(titulo, opcoes);
    return true;
  } catch {
    return false;
  }
}

export async function fecharAvisos() {
  const reg = await registro();
  (await reg?.getNotifications({ tag: "viagem" }))?.forEach((n) => n.close());
}
