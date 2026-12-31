import lootData from "../../data/loot.index.json";
import { getItemById, withTranslations } from "./items";
import { evaluateLoot } from "./loot";
import type {
  AppConfig,
  LootIndexFile,
  LootZoneIndex,
  Member,
  RaidLootBoss,
  RaidLootCandidateSummary,
  RaidLootItem,
  RaidLootZoneInfo,
  RaidLootZoneResponse,
} from "./types";

const LOOT = lootData as unknown as LootIndexFile;

export function listRaidLootZones(): RaidLootZoneInfo[] {
  return LOOT.zones
    .map((zone) => {
      const ids = new Set<number>();
      for (const boss of zone.bosses) for (const id of boss.itemIds) ids.add(id);
      return {
        id: zone.id,
        name: zone.name,
        itemCount: ids.size,
        bossCount: zone.bosses.length,
      };
    })
    .sort((a, b) => b.itemCount - a.itemCount || a.name.localeCompare(b.name));
}

export function getRaidLootZoneIndex(zoneId: number): LootZoneIndex | undefined {
  return LOOT.zones.find((z) => z.id === zoneId);
}

export function buildRaidLootZone(
  zoneId: number,
  roster: Member[],
  config: AppConfig,
  translations: Record<number, string>
): RaidLootZoneResponse | null {
  const zoneIdx = getRaidLootZoneIndex(zoneId);
  if (!zoneIdx) return null;

  const bosses: RaidLootBoss[] = [];
  for (const boss of zoneIdx.bosses) {
    const items: RaidLootItem[] = [];
    for (const itemId of boss.itemIds) {
      const raw = getItemById(itemId);
      if (!raw) continue;
      const evaluation = evaluateLoot(itemId, roster, config);
      if (!evaluation) continue;

      const interested = evaluation.candidates.filter(
        (c) => c.usable && !c.received && (c.status === "bis" || c.status === "upgrade")
      );
      const top: RaidLootCandidateSummary[] = interested.slice(0, 5).map((c) => ({
        memberId: c.memberId,
        name: c.name,
        classKey: c.classKey,
        specKey: c.specKey,
        status: c.status,
        delta: c.delta,
        deltaPct: c.deltaPct,
        received: c.received,
      }));

      items.push({
        item: withTranslations(raw, translations),
        bisCount: interested.filter((c) => c.status === "bis").length,
        upgradeCount: interested.filter((c) => c.status === "upgrade").length,
        wantedCount: interested.length,
        top,
      });
    }
    if (items.length === 0) continue;
    items.sort(
      (a, b) =>
        b.wantedCount - a.wantedCount ||
        b.bisCount - a.bisCount ||
        b.item.ilvl - a.item.ilvl ||
        a.item.name.localeCompare(b.item.name)
    );
    bosses.push({
      key: boss.key,
      name: boss.name,
      ...(boss.npcId ? { npcId: boss.npcId } : {}),
      items,
    });
  }

  return { zone: { id: zoneIdx.id, name: zoneIdx.name }, bosses };
}
