export const SLOTS = [
  "head",
  "neck",
  "shoulder",
  "back",
  "chest",
  "wrist",
  "hands",
  "waist",
  "legs",
  "feet",
  "finger1",
  "finger2",
  "trinket1",
  "trinket2",
  "mainhand",
  "offhand",
  "ranged",
] as const;

export type Slot = (typeof SLOTS)[number];

export const SLOT_LABELS: Record<Slot, string> = {
  head: "Cabeza",
  neck: "Cuello",
  shoulder: "Hombros",
  back: "Espalda",
  chest: "Pecho",
  wrist: "Muñecas",
  hands: "Manos",
  waist: "Cintura",
  legs: "Piernas",
  feet: "Pies",
  finger1: "Anillo 1",
  finger2: "Anillo 2",
  trinket1: "Abalorio 1",
  trinket2: "Abalorio 2",
  mainhand: "Mano principal",
  offhand: "Mano secundaria",
  ranged: "A distancia",
};

export type SlotMap = Partial<Record<Slot, EquippedItem>>;

export interface EquippedItem {
  id: number;
  enchant?: number;
  gems?: number[];
}

export type ClassKey =
  | "warrior"
  | "paladin"
  | "hunter"
  | "rogue"
  | "priest"
  | "shaman"
  | "mage"
  | "warlock"
  | "druid";

export interface SpecInfo {
  key: string;
  label: string;
  role: "tank" | "heal" | "melee" | "ranged";
}

export interface ClassInfo {
  key: ClassKey;
  label: string;
  wowSimClass: string;
  classId: number; // enum Class de wowsims (demo: warlock=9)
  armor: number; // 1 cloth, 2 leather, 3 mail, 4 plate
  specs: SpecInfo[];
}

export interface Member {
  id: string;
  name: string;
  charName: string; // "Nombre-Apellido" para Armory EU
  region: "eu";
  classKey: ClassKey;
  specKey: string;
  bis: SlotMap;
  current: SlotMap;
  currentSource: "armory" | "manual" | "none";
  currentUpdatedAt?: string;
  received: string[]; // ids de item recibidos
  notes?: string;
}

export interface RaidGroup {
  id: string;
  name: string; // "Raid-Sisca"
  leader?: string; // etiqueta del RL, sin implicaciones de permisos
  memberIds: string[]; // referencias a Member.id, máx. 10
  notes?: string;
  createdAt?: string;
}

export interface RosterState {
  version: number;
  updatedAt: string;
  members: Member[];
  groups?: RaidGroup[];
}

export interface WeightsConfig {
  [specKey: string]: Record<string, number>; // statId -> peso
}

export interface AppConfig {
  specWeights: WeightsConfig;
}

export interface ItemIndexEntry {
  id: number;
  name: string;
  nameEs?: string;
  icon: string;
  /** URL de icono alternativa (Blizzard) para objetos sin `icon` en db.json. */
  iconUrl?: string;
  slots: Slot[];
  quality: number;
  ilvl: number;
  reqLvl: number;
  phase: number;
  armorType: number;
  weaponType: number;
  handType: number;
  rangedWeaponType: number;
  weaponSpeed: number;
  dps: number;
  stats: Record<string, number>;
  classAllowlist?: number[];
  setName?: string;
}
