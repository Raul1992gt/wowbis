import indexData from "../../data/items.index.json";
import type { ItemIndexEntry, Slot } from "./types";

const ITEMS = indexData.items as ItemIndexEntry[];
const BY_ID = new Map<number, ItemIndexEntry>(ITEMS.map((i) => [i.id, i]));

export function getAllItems(): ItemIndexEntry[] {
  return ITEMS;
}

export function getItemById(id: number): ItemIndexEntry | undefined {
  return BY_ID.get(id);
}

/** Aplica las traducciones dinámicas (p. ej. capturadas de Armory) a una entrada del índice. */
export function withTranslations(
  item: ItemIndexEntry,
  translations: Record<number, string>
): ItemIndexEntry {
  const nameEs = translations[item.id] || item.nameEs;
  return nameEs === item.nameEs ? item : { ...item, nameEs };
}

export function searchItems(
  query: string,
  limit = 20,
  translations: Record<number, string> = {}
): ItemIndexEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  if (/^\d+$/.test(q)) {
    const exact = BY_ID.get(Number(q));
    return exact ? [exact] : [];
  }
  const words = q.split(/\s+/);
  const scored: { item: ItemIndexEntry; score: number }[] = [];
  for (const item of ITEMS) {
    const names = [item.name];
    const nameEs = translations[item.id] || item.nameEs;
    if (nameEs) names.push(nameEs);
    let best: number | null = null;
    for (const raw of names) {
      const name = raw.toLowerCase();
      if (!words.every((w) => name.includes(w))) continue;
      let score = 0;
      if (name.startsWith(q)) score += 100;
      else if (name.includes(q)) score += 50;
      score += Math.max(0, 30 - name.length * 0.2);
      if (item.quality === 4) score += 10;
      if (item.reqLvl >= 60) score += 5;
      if (best === null || score > best) best = score;
    }
    if (best !== null) scored.push({ item, score: best });
  }
  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
  return scored.slice(0, limit).map((s) => s.item);
}

export function itemSlotsForMember(item: ItemIndexEntry, memberUsable: boolean): Slot[] {
  return item.slots;
}
