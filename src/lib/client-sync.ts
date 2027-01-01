const ROSTER_UPDATED_KEY = "wowbis:roster-updated";

/** Avisa a otras pestañas/páginas abiertas de que el roster cambió en el servidor. */
export function notifyRosterUpdated(): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ROSTER_UPDATED_KEY, `${Date.now()}-${Math.random()}`);
}

/** Escucha cambios de roster hechos desde otra pestaña/página. */
export function subscribeRosterUpdated(handler: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === ROSTER_UPDATED_KEY) handler();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}
