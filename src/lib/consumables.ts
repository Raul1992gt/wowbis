import raw from "../../data/consumables.json";
import type { ConsumableDef } from "./types";

export function getConsumables(): ConsumableDef[] {
  return (raw as unknown as { items: ConsumableDef[] }).items;
}

export interface AddonConsumable {
  key: string;
  name: string;
  kind: "flask" | "elixir";
  itemId?: number | null;
  auraIds: number[];
  auraNames: string[];
  roles: string[];
  bonusZonesOnly: boolean;
  confirmed: boolean;
}

/** Formato compacto para el addon: lista de auras y nombres sin mapas por locale. */
export function getAddonConsumables(): AddonConsumable[] {
  return getConsumables().map((c) => {
    const auraIds = new Set<number>([...(c.auraIds || []).map(Number)]);
    if (c.spellId) auraIds.add(c.spellId);
    const names = new Set<string>();
    for (const v of Object.values(c.auraNames || {})) {
      if (typeof v === "string" && v.trim()) names.add(v.trim());
    }
    if (c.name) names.add(c.name);
    return {
      key: c.key,
      name: c.name,
      kind: c.kind,
      itemId: c.itemId ?? null,
      auraIds: [...auraIds].filter((n) => Number.isFinite(n) && n > 0),
      auraNames: [...names],
      roles: c.roles || [],
      bonusZonesOnly: Boolean(c.bonusZonesOnly),
      confirmed: Boolean(c.confirmed),
    };
  });
}
