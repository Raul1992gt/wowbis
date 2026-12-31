import type { Slot, SlotMap } from "./types";

const SLOT_MAP: Record<string, Slot> = {
  HEAD: "head",
  NECK: "neck",
  SHOULDER: "shoulder",
  BACK: "back",
  CHEST: "chest",
  WRIST: "wrist",
  HANDS: "hands",
  WAIST: "waist",
  LEGS: "legs",
  FEET: "feet",
  FINGER_1: "finger1",
  FINGER_2: "finger2",
  TRINKET_1: "trinket1",
  TRINKET_2: "trinket2",
  MAIN_HAND: "mainhand",
  OFF_HAND: "offhand",
  RANGED: "ranged",
};

let tokenCache: { value: string; expiresAt: number } | null = null;

async function getToken(): Promise<string> {
  const id = process.env.BLIZZARD_CLIENT_ID;
  const secret = process.env.BLIZZARD_CLIENT_SECRET;
  if (!id || !secret) {
    throw new Error("Faltan BLIZZARD_CLIENT_ID / BLIZZARD_CLIENT_SECRET");
  }
  if (tokenCache && tokenCache.expiresAt > Date.now()) return tokenCache.value;
  const body = new URLSearchParams({ grant_type: "client_credentials" });
  const res = await fetch("https://oauth.battle.net/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`No se pudo obtener token de Blizzard (${res.status})`);
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  tokenCache = {
    value: json.access_token,
    expiresAt: Date.now() + Math.max(0, json.expires_in - 60) * 1000,
  };
  return json.access_token;
}

export interface ArmoryEquipmentResult {
  slots: SlotMap;
  equipmentSummaryUrl: string;
  /** Nombres en español de los objetos equipados (id -> nombre), tal como los da Armory. */
  namesEs: Record<number, string>;
}

export async function fetchArmoryEquipment(charName: string, region: "eu" = "eu"): Promise<ArmoryEquipmentResult> {
  const token = await getToken();
  const slug = charName.trim().toLowerCase().replace(/\s+/g, "-");
  const url = `https://${region}.api.blizzard.com/profile/wow/character/${encodeURIComponent(slug)}/equipment?namespace=profile-forever-${region}&locale=es_ES`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    next: { revalidate: 600 },
  });
  if (!res.ok) {
    if (res.status === 404) {
      throw new Error("Personaje no encontrado en la Armory (debe ser nivel 10+ y nombre exacto Nombre-Apellido)");
    }
    throw new Error(`Error de la Armory (${res.status})`);
  }
  const json = (await res.json()) as {
    equipped_items?: Array<{
      item?: { id?: number };
      name?: string;
      slot?: { type?: string; name?: string };
      enchantments?: Array<{ enchantment_id?: number }>;
    }>;
  };
  const slots: SlotMap = {};
  const namesEs: Record<number, string> = {};
  for (const eq of json.equipped_items || []) {
    const id = eq.item?.id;
    const slotKey = eq.slot?.type;
    if (!id || !slotKey) continue;
    if (eq.name) namesEs[id] = eq.name;
    const slot = SLOT_MAP[slotKey];
    if (!slot) continue;
    const enchant = eq.enchantments?.[0]?.enchantment_id;
    slots[slot] = { id, ...(enchant ? { enchant } : {}) };
  }
  return { slots, equipmentSummaryUrl: url, namesEs };
}
