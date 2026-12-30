import { CLASS_BY_WOWSIM } from "./game-data";
import { SLOTS, type ClassKey, type Slot, type SlotMap } from "./types";

export interface ParsedWowSimsExport {
  classKey?: ClassKey;
  slots: SlotMap;
  raw: unknown;
}

export function parseWowSimsExport(text: string): ParsedWowSimsExport {
  const data = JSON.parse(text);
  const player = data?.player || data;
  const items = player?.equipment?.items;
  if (!Array.isArray(items)) {
    throw new Error("No se encontró player.equipment.items en el JSON de WowSims");
  }
  const classKey = CLASS_BY_WOWSIM[player?.class];
  const slots: SlotMap = {};
  for (let i = 0; i < Math.min(SLOTS.length, items.length); i++) {
    const entry = items[i];
    if (!entry || typeof entry.id !== "number" || entry.id <= 0) continue;
    const slot: Slot = SLOTS[i];
    slots[slot] = {
      id: entry.id,
      ...(entry.enchant ? { enchant: entry.enchant } : {}),
      ...(Array.isArray(entry.gems) ? { gems: entry.gems } : {}),
    };
  }
  return { classKey, slots, raw: data };
}
