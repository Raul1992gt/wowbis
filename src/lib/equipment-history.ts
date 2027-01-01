import type { Member, SlotMap } from "./types";

/** IDs de objetos actualmente equipados en un mapa de slots. */
export function equippedItemIds(slots: SlotMap | undefined): string[] {
  const ids = new Set<string>();
  for (const eq of Object.values(slots || {})) {
    const id = eq?.id;
    if (typeof id === "number" && Number.isFinite(id) && id > 0) ids.add(String(id));
  }
  return [...ids];
}

/** Une el historial existente con los objetos equipados en los mapas dados. */
export function mergeEquippedHistory(
  existing: unknown,
  ...slotMaps: (SlotMap | undefined)[]
): string[] {
  const ids = new Set<string>();
  for (const id of Array.isArray(existing) ? existing : []) {
    const n = Number(id);
    if (Number.isFinite(n) && n > 0) ids.add(String(n));
  }
  for (const slots of slotMaps) {
    for (const id of equippedItemIds(slots)) ids.add(id);
  }
  return [...ids];
}

/** ¿Se ha visto este objeto equipado en el personaje alguna vez (incluido ahora)? */
export function hasHistoricallyEquipped(
  member: Pick<Member, "equippedHistory" | "current">,
  itemId: number | string
): boolean {
  const id = String(itemId);
  if ((member.equippedHistory || []).some((x) => String(x) === id)) return true;
  return equippedItemIds(member.current).includes(id);
}

/** BiS conseguido: equipado ahora, visto equipado antes o marcado como recibido. */
export function isBisOwned(
  member: Pick<Member, "equippedHistory" | "current" | "received">,
  itemId: number | string
): boolean {
  const id = String(itemId);
  if ((member.received || []).some((x) => String(x) === id)) return true;
  return hasHistoricallyEquipped(member, itemId);
}
