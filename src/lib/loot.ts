import { hasHistoricallyEquipped } from "./equipment-history";
import {
  canEquip,
  canUseItemInSlot,
  defaultWeightsForSpec,
  getSpec,
  getSpecLabel,
  scoreItem,
} from "./game-data";
import { getItemById } from "./items";
import type { AppConfig, ItemIndexEntry, Member, Slot } from "./types";

export type CandidateStatus = "bis" | "upgrade" | "equal" | "downgrade" | "owned" | "equipped" | "unusable";

export interface Candidate {
  memberId: string;
  name: string;
  classKey: Member["classKey"];
  specKey: string;
  specLabel: string;
  role: string;
  status: CandidateStatus;
  usable: boolean;
  unusableReason?: string;
  isBis: boolean;
  bisSlot?: Slot;
  alreadyEquipped: boolean;
  /** Se ha visto equipado antes (aunque ahora no lo lleve puesto). */
  previouslyEquipped: boolean;
  received: boolean;
  currentSlot: Slot;
  currentItem?: ItemIndexEntry;
  currentScore: number;
  newScore: number;
  delta: number;
  deltaPct: number;
  note?: string;
}

export interface LootEvaluation {
  item: ItemIndexEntry;
  candidates: Candidate[];
}

function weightsFor(member: Member, config: AppConfig): Record<string, number> {
  return config.specWeights[member.specKey] || defaultWeightsForSpec(member.specKey);
}

function relevantSlots(item: ItemIndexEntry): Slot[] {
  if (item.slots.length === 2 && (item.slots[0] === "finger1" || item.slots[0] === "trinket1")) {
    return item.slots;
  }
  return item.slots;
}

export function evaluateLoot(itemId: number, roster: Member[], config: AppConfig): LootEvaluation | null {
  const item = getItemById(itemId);
  if (!item) return null;
  const slots = relevantSlots(item);
  const isTwoHand = item.handType === 4;
  const isOneHand = item.handType === 1 || item.handType === 2;

  const candidates: Candidate[] = roster.map((member) => {
    let bisSlot: Slot | undefined;
    for (const s of slots) {
      if (member.bis[s]?.id === itemId) {
        bisSlot = s;
        break;
      }
    }
    const isBis = Boolean(bisSlot);
    // Slots válidos para esta clase (p. ej. arma en mano secundaria solo con dual wield).
    const memberSlots = isBis ? slots : slots.filter((s) => canUseItemInSlot(item, member, s));
    // Si el propio BiS del sim incluye el objeto, es usable por esa clase pase lo que pase.
    const usable = isBis
      ? { ok: true }
      : memberSlots.length === 0
        ? { ok: false, reason: "No puede usar ese objeto en esa mano" }
        : canEquip(item, member);
    const weights = weightsFor(member, config);
    const newScore = scoreItem(item, weights);
    const spec = getSpec(member);
    const received = (member.received || []).some((id) => String(id) === String(itemId));
    const previouslyEquipped = hasHistoricallyEquipped(member, itemId);
    const base = {
      memberId: member.id,
      name: member.name,
      classKey: member.classKey,
      specKey: member.specKey,
      specLabel: getSpecLabel(member.classKey, member.specKey),
      role: spec?.role || "",
      usable: usable.ok,
      unusableReason: usable.reason,
      isBis,
      bisSlot,
      alreadyEquipped: false,
      previouslyEquipped,
      received,
    };

    if (!usable.ok) {
      return { ...base, status: "unusable" as const, currentSlot: memberSlots[0] || slots[0], currentScore: 0, newScore, delta: 0, deltaPct: 0 };
    }

    let alreadyEquipped = false;
    let currentSlot: Slot = memberSlots[0] || slots[0];
    let bestDelta = -Infinity;
    let currentScore = 0;
    let currentItem: ItemIndexEntry | undefined;
    let note: string | undefined;

    // Para cada slot donde encaja el objeto, comparamos contra lo que lleva ahora.
    for (const s of memberSlots) {
      const eq = member.current[s];
      const equipped = eq ? getItemById(eq.id) : undefined;
      const eqScore = scoreItem(equipped, weights);
      if (eq?.id === itemId) alreadyEquipped = true;

      let delta = newScore - eqScore;
      let slotNote: string | undefined;

      // Si es 2H, reemplaza también la mano secundaria.
      if (isTwoHand && s === "mainhand") {
        const off = member.current.offhand ? getItemById(member.current.offhand.id) : undefined;
        delta -= scoreItem(off, weights);
        if (off) slotNote = `Reemplaza también ${off.name}`;
      }
      // Si es 1H y lleva 2H, perdería el offhand.
      if (isOneHand && s === "mainhand") {
        const mh = member.current.mainhand ? getItemById(member.current.mainhand.id) : undefined;
        if (mh?.handType === 4) {
          delta = -Infinity;
          slotNote = `Lleva 2H (${mh.name}); no aplica 1H directo`;
        }
      }

      if (delta > bestDelta) {
        bestDelta = delta;
        currentSlot = s;
        currentScore = isTwoHand && s === "mainhand"
          ? eqScore + scoreItem(member.current.offhand ? getItemById(member.current.offhand.id) : undefined, weights)
          : eqScore;
        currentItem = equipped;
        note = slotNote;
      }
    }

    if (!Number.isFinite(bestDelta)) bestDelta = 0;
    const delta = Math.round(bestDelta * 10) / 10;
    const deltaPct = currentScore > 0 ? Math.round((delta / currentScore) * 1000) / 10 : 100;

    let status: CandidateStatus;
    if (alreadyEquipped) status = "equipped";
    else if (isBis && (previouslyEquipped || received)) status = "owned";
    else if (isBis) status = "bis";
    else if (delta > 0.5) status = "upgrade";
    else if (delta >= -0.5) status = "equal";
    else status = "downgrade";

    return {
      ...base,
      isBis,
      bisSlot,
      alreadyEquipped,
      status,
      currentSlot,
      currentItem,
      currentScore: Math.round(currentScore * 10) / 10,
      newScore,
      delta,
      deltaPct,
      note,
    };
  });

  const rank: Record<CandidateStatus, number> = {
    bis: 0,
    upgrade: 1,
    equal: 2,
    downgrade: 3,
    owned: 4,
    equipped: 5,
    unusable: 6,
  };
  candidates.sort((a, b) => {
    if (a.received !== b.received) return a.received ? 1 : -1;
    if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
    if (a.isBis !== b.isBis) return a.isBis ? -1 : 1;
    return b.delta - a.delta;
  });

  return { item, candidates };
}
