import { hasHistoricallyEquipped } from "./equipment-history";
import { canEquip, canUseItemInSlot, defaultWeightsForSpec, getSpecLabel, scoreItem } from "./game-data";
import { evaluateLoot } from "./loot";
import { getAllItems, getItemById, withTranslations } from "./items";
import {
  SLOTS,
  type AppConfig,
  type ItemIndexEntry,
  type Member,
  type MemberBisRow,
  type MemberMissingBis,
  type MemberUpgradeOption,
  type MemberUpgradesResponse,
  type Slot,
} from "./types";

const round1 = (n: number) => Math.round(n * 10) / 10;

function isTwoHand(item: ItemIndexEntry | undefined): boolean {
  return item?.handType === 4;
}

function isOneHand(item: ItemIndexEntry | undefined): boolean {
  return item?.handType === 1 || item?.handType === 2;
}

interface SlotDelta {
  delta: number;
  deltaPct: number;
  current?: ItemIndexEntry;
}

/**
 * Compara un objeto contra lo equipado en un slot usando los pesos de la spec.
 * Misma lógica que evaluateLoot para armas 1H/2H y offhand.
 */
function upgradeDelta(
  item: ItemIndexEntry,
  member: Member,
  slot: Slot,
  weights: Record<string, number>
): SlotDelta | null {
  const curEq = member.current[slot];
  const current = curEq ? getItemById(curEq.id) : undefined;
  const currentMain = member.current.mainhand ? getItemById(member.current.mainhand.id) : undefined;
  const off = member.current.offhand ? getItemById(member.current.offhand.id) : undefined;

  if (!canUseItemInSlot(item, member, slot)) return null;
  if (slot === "offhand" && isTwoHand(currentMain)) return null;

  let currentScore = scoreItem(current, weights);
  let delta = scoreItem(item, weights) - currentScore;

  if (slot === "mainhand") {
    if (isTwoHand(item)) {
      // Un 2H reemplaza también la mano secundaria.
      delta -= scoreItem(off, weights);
      currentScore += scoreItem(off, weights);
    } else if (isOneHand(item) && isTwoHand(currentMain)) {
      // Lleva un 2H: un 1H no es una mejora directa de mainhand.
      return null;
    }
  }

  if (delta <= 0.5) return null;

  const deltaPct = currentScore > 0 ? round1((delta / currentScore) * 100) : 100;
  return { delta: round1(delta), deltaPct, ...(current ? { current } : {}) };
}

export function buildMemberUpgrades(
  member: Member,
  roster: Member[],
  config: AppConfig,
  translations: Record<number, string>
): MemberUpgradesResponse {
  const weights = config.specWeights[member.specKey] || defaultWeightsForSpec(member.specKey);
  const receivedSet = new Set((member.received || []).map(String));

  // Propietarios de cada BiS en el roster (para saber cuánta competencia hay).
  const bisOwners = new Map<number, Set<string>>();
  for (const m of roster) {
    for (const slot of SLOTS) {
      const id = m.bis[slot]?.id;
      if (!id) continue;
      if (!bisOwners.has(id)) bisOwners.set(id, new Set());
      bisOwners.get(id)!.add(m.id);
    }
  }
  const otherBisCount = (itemId: number) => {
    const owners = bisOwners.get(itemId);
    if (!owners) return 0;
    return owners.has(member.id) ? owners.size - 1 : owners.size;
  };

  // BiS que le faltan (el BiS de WowSims manda).
  let totalBis = 0;
  let ownedBis = 0;
  let ownedNotEquipped = 0;
  const bisSlots: MemberBisRow[] = [];
  const missingBis: MemberMissingBis[] = [];
  for (const slot of SLOTS) {
    const bisEq = member.bis[slot];
    const curEq = member.current[slot];
    const curRaw = curEq ? getItemById(curEq.id) : undefined;
    if (!bisEq) {
      bisSlots.push({
        slot,
        ...(curEq ? { currentId: curEq.id } : {}),
        ...(curRaw ? { current: withTranslations(curRaw, translations) } : {}),
        status: "unset",
        contestedBy: 0,
      });
      continue;
    }
    totalBis++;
    const bisRaw = getItemById(bisEq.id);
    const status: MemberBisRow["status"] =
      curEq?.id === bisEq.id
        ? "equipped"
        : hasHistoricallyEquipped(member, bisEq.id)
          ? "history"
          : receivedSet.has(String(bisEq.id))
            ? "received"
            : "missing";
    const contestedBy = otherBisCount(bisEq.id);
    bisSlots.push({
      slot,
      bisId: bisEq.id,
      ...(bisRaw ? { bis: withTranslations(bisRaw, translations) } : {}),
      ...(curEq ? { currentId: curEq.id } : {}),
      ...(curRaw ? { current: withTranslations(curRaw, translations) } : {}),
      status,
      contestedBy,
    });
    if (status !== "missing") {
      ownedBis++;
      if (status !== "equipped") ownedNotEquipped++;
      continue;
    }
    missingBis.push({
      slot,
      bisId: bisEq.id,
      ...(bisRaw ? { bis: withTranslations(bisRaw, translations) } : {}),
      ...(curEq ? { currentId: curEq.id } : {}),
      ...(curRaw ? { current: withTranslations(curRaw, translations) } : {}),
      received: false,
      contestedBy,
    });
  }

  // Mejoras estimadas fuera del BiS: objetos usables que mejorarían lo equipado.
  const allItems = getAllItems();
  const bestByItem = new Map<number, MemberUpgradeOption>();
  for (const slot of SLOTS) {
    const curId = member.current[slot]?.id;
    const bisId = member.bis[slot]?.id;
    for (const item of allItems) {
      if (!item.slots.includes(slot)) continue;
      if (!canUseItemInSlot(item, member, slot)) continue;
      if (item.id === curId || item.id === bisId) continue;
      if (receivedSet.has(String(item.id))) continue;
      if (item.quality < 3) continue;
      if (!(item.reqLvl >= 55 || item.ilvl >= 60)) continue;
      if (!canEquip(item, member).ok) continue;

      const res = upgradeDelta(item, member, slot, weights);
      if (!res) continue;

      const existing = bestByItem.get(item.id);
      if (existing && existing.delta >= res.delta) continue;
      bestByItem.set(item.id, {
        slot,
        item,
        ...(res.current ? { current: res.current } : {}),
        delta: res.delta,
        deltaPct: res.deltaPct,
        contestedBy: 0,
      });
    }
  }

  // Top 3 por slot, luego ordenadas por delta descendente.
  const bySlot = new Map<Slot, MemberUpgradeOption[]>();
  for (const opt of bestByItem.values()) {
    if (!bySlot.has(opt.slot)) bySlot.set(opt.slot, []);
    bySlot.get(opt.slot)!.push(opt);
  }
  const shortlist: MemberUpgradeOption[] = [];
  for (const opts of bySlot.values()) {
    opts.sort(
      (a, b) =>
        b.delta - a.delta ||
        b.deltaPct - a.deltaPct ||
        a.item.name.localeCompare(b.item.name)
    );
    shortlist.push(...opts.slice(0, 3));
  }
  shortlist.sort(
    (a, b) =>
      b.delta - a.delta ||
      b.deltaPct - a.deltaPct ||
      a.item.name.localeCompare(b.item.name)
  );

  // Competencia real: cuántos otros miembros lo quieren como BiS o mejora.
  const contestedCache = new Map<number, number>();
  const contestedFor = (itemId: number) => {
    const cached = contestedCache.get(itemId);
    if (cached !== undefined) return cached;
    const evaluation = evaluateLoot(itemId, roster, config);
    const count = (evaluation?.candidates || []).filter(
      (c) =>
        c.memberId !== member.id &&
        c.usable &&
        !c.received &&
        (c.status === "bis" || c.status === "upgrade")
    ).length;
    contestedCache.set(itemId, count);
    return count;
  };

  const upgrades: MemberUpgradeOption[] = shortlist.map((opt) => ({
    ...opt,
    item: withTranslations(opt.item, translations),
    ...(opt.current ? { current: withTranslations(opt.current, translations) } : {}),
    contestedBy: contestedFor(opt.item.id),
  }));

  return {
    member: {
      id: member.id,
      name: member.name,
      charName: member.charName,
      classKey: member.classKey,
      specKey: member.specKey,
      specLabel: getSpecLabel(member.classKey, member.specKey),
      ...(member.notes ? { notes: member.notes } : {}),
    },
    progress: {
      owned: ownedBis,
      total: totalBis,
      pct: totalBis > 0 ? Math.round((ownedBis / totalBis) * 100) : 0,
      ownedNotEquipped,
    },
    bisSlots,
    missingBis,
    upgrades,
    generatedAt: new Date().toISOString(),
  };
}
