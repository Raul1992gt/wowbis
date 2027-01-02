import type { AddonExportPayload } from "./addon-sync";
import type { RaidSession, RaidSessionAward, RaidSessionParticipant } from "./types";

/**
 * Construye una sesión de prueba realista a partir de un payload de addon,
 * para probar la importación web sin necesitar el cliente de WoW.
 */
export function buildSimulatedTestSession(payload: AddonExportPayload): RaidSession | null {
  if (!payload.members || payload.members.length === 0) return null;
  const ranked: Array<{ itemId: number; ranking: AddonExportPayload["rankings"][string] }> = [];
  for (const [rawId, ranking] of Object.entries(payload.rankings || {})) {
    const itemId = Number(rawId);
    if (Number.isFinite(itemId) && Array.isArray(ranking) && ranking.length > 0) {
      ranked.push({ itemId, ranking });
    }
  }
  if (ranked.length === 0) return null;
  ranked.sort((a, b) => a.itemId - b.itemId);

  const picks: typeof ranked = [];
  const step = Math.max(1, Math.floor(ranked.length / 4));
  for (let i = 0; i < ranked.length && picks.length < 4; i += step) {
    picks.push(ranked[i]);
  }

  const kinds: RaidSessionAward["kind"][] = ["main", "offspec", "de", "free"];
  const awards: RaidSessionAward[] = [];
  const nowIso = new Date().toISOString();
  picks.forEach((pick, index) => {
    const kind = kinds[index % kinds.length];
    const candidate = pick.ranking[index % pick.ranking.length];
    const member = candidate ? payload.members[candidate.m - 1] : undefined;
    const info = payload.items[String(pick.itemId)];
    const award: RaidSessionAward = {
      id: `test-a-${Date.now().toString(36)}-${index}`,
      itemId: pick.itemId,
      kind,
      at: nowIso,
      by: "TestHost",
      ...(info?.b ? { bossKey: info.b } : {}),
      ...(kind === "main" || kind === "offspec"
        ? {
            ...(member ? { memberId: member.id } : {}),
            value: kind === "main" ? (candidate?.s === "b" ? 1 : 0.5) : 0.4,
          }
        : {}),
    };
    awards.push(award);
  });

  const elixirKeys = (payload.consumables || [])
    .filter((c) => c.kind === "elixir")
    .map((c) => c.key);
  const participants: RaidSessionParticipant[] = payload.members.map((m, index) => {
    const elixirs = elixirKeys
      .filter((_, k) => (index + k) % 3 === 0)
      .slice(0, 2);
    const participant: RaidSessionParticipant = {
      memberId: m.id,
      present: index % 5 !== 4,
      punctuality: index % 4 === 0 ? "late" : "on_time",
      flask: index % 3 === 0 ? true : index % 3 === 1 ? false : undefined,
      attitude: index % 3 === 0 ? 1 : index % 3 === 1 ? 0 : -1,
      ...(elixirs.length > 0 ? { elixirs } : {}),
      ...(index === 0 ? { note: "Nota de prueba" } : {}),
    };
    return participant;
  });

  const zoneId = payload.zone.id;
  const zoneName = payload.zone.name;
  return {
    id: `test-sim-${Date.now().toString(36)}`,
    createdAt: nowIso,
    importedAt: nowIso,
    startedAt: nowIso,
    endedAt: nowIso,
    exportedAt: nowIso,
    host: "TestHost",
    lootMode: "ml",
    zoneId,
    zoneName,
    groupId: payload.group.id,
    groupName: payload.group.name,
    participants,
    awards,
    isTest: true,
  };
}
