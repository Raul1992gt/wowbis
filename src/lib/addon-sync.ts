import { getAddonPolicyFromConfig } from "./addon-policy";
import { getAddonConsumables } from "./consumables";
import { getSpec } from "./game-data";
import { getItemById } from "./items";
import { evaluateLoot } from "./loot";
import { getRaidLootZoneIndex } from "./raid-loot";
import type { AppConfig, Member, RosterState } from "./types";

export const ADDON_SCHEMA_VERSION = 1;

const STATUS_CODE: Record<string, string> = {
  bis: "b",
  upgrade: "u",
  equal: "e",
  downgrade: "w",
  owned: "o",
  equipped: "q",
};

export interface AddonExportPayload {
  v: number;
  kind: "raid";
  test?: boolean;
  generatedAt: string;
  group: { id: string; name: string };
  zone: { id: number; name: string };
  policy: ReturnType<typeof getAddonPolicyFromConfig>;
  consumables: ReturnType<typeof getAddonConsumables>;
  members: Array<{
    id: string;
    name: string;
    char: string;
    cls: string;
    spec: string;
    role: string;
    progress: number;
  }>;
  bosses: Array<{ key: string; name: string; items: number[] }>;
  items: Record<string, { n: string; il: number; q: number; b?: string }>;
  rankings: Record<string, Array<{ m: number; s: string; d: number; p: number; r?: number }>>;
}

function memberBisProgress(member: Member): number {
  const bisItems = Object.values(member.bis || {}).filter(Boolean);
  if (bisItems.length === 0) return 0;
  const received = new Set((member.received || []).map(String));
  const equipped = new Set(
    Object.values(member.current || {})
      .filter(Boolean)
      .map((eq) => String(eq!.id))
  );
  let done = 0;
  for (const eq of bisItems) {
    const id = String(eq!.id);
    if (received.has(id) || equipped.has(id)) done++;
  }
  return Math.max(0, Math.min(1, done / bisItems.length));
}

export function buildAddonExportPayload(
  roster: RosterState,
  config: AppConfig,
  zoneId: number,
  groupId: string,
  options?: { test?: boolean }
): { payload: AddonExportPayload; code: string } | null {
  const zone = getRaidLootZoneIndex(zoneId);
  if (!zone) return null;

  let group = { id: "all", name: "Todo el roster" };
  let members: Member[] = roster.members;
  if (groupId && groupId !== "all") {
    const found = (roster.groups || []).find((g) => g.id === groupId);
    if (!found) return null;
    group = { id: found.id, name: found.name };
    const ids = new Set(found.memberIds);
    members = roster.members.filter((m) => ids.has(m.id));
  }

  const memberIndex = new Map<string, number>();
  const payloadMembers: AddonExportPayload["members"] = members.map((m, i) => {
    memberIndex.set(m.id, i + 1); // 1-based para Lua
    return {
      id: m.id,
      name: m.name,
      char: m.charName || m.name,
      cls: m.classKey,
      spec: m.specKey,
      role: getSpec(m)?.role || "melee",
      progress: Math.round(memberBisProgress(m) * 100) / 100,
    };
  });

  const items: AddonExportPayload["items"] = {};
  const rankings: AddonExportPayload["rankings"] = {};
  const bosses: AddonExportPayload["bosses"] = [];

  for (const boss of zone.bosses) {
    const bossItemIds: number[] = [];
    for (const itemId of boss.itemIds) {
      const raw = getItemById(itemId);
      if (!raw) continue;
      bossItemIds.push(itemId);
      if (!items[String(itemId)]) {
        items[String(itemId)] = {
          n: raw.name,
          il: raw.ilvl,
          q: raw.quality,
          b: boss.key,
        };
      }
      const evaluation = evaluateLoot(itemId, members, config);
      if (!evaluation) continue;
      const entries: Array<{ m: number; s: string; d: number; p: number; r?: number }> = [];
      for (const c of evaluation.candidates) {
        if (!c.usable) continue;
        const idx = memberIndex.get(c.memberId);
        if (!idx) continue;
        const code = STATUS_CODE[c.status];
        if (!code) continue;
        const entry: { m: number; s: string; d: number; p: number; r?: number } = {
          m: idx,
          s: code,
          d: c.delta,
          p: c.deltaPct,
        };
        if (c.received) entry.r = 1;
        entries.push(entry);
      }
      if (entries.length > 0) rankings[String(itemId)] = entries;
    }
    if (bossItemIds.length > 0) {
      bosses.push({ key: boss.key, name: boss.name, items: bossItemIds });
    }
  }

  const payload: AddonExportPayload = {
    v: ADDON_SCHEMA_VERSION,
    kind: "raid",
    ...(options?.test ? { test: true } : {}),
    generatedAt: new Date().toISOString(),
    group,
    zone: { id: zone.id, name: zone.name },
    policy: getAddonPolicyFromConfig(config),
    consumables: getAddonConsumables(),
    members: payloadMembers,
    bosses,
    items,
    rankings,
  };

  return { payload, code: JSON.stringify(payload) };
}
