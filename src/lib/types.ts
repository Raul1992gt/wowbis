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
  /** IDs de objetos que alguna vez se han visto equipados en este personaje. */
  equippedHistory?: string[];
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
  addonPolicy?: AddonPolicy;
}

// ---------------------------------------------------------------------------
// Addon WoWBis: política de prioridad, consumibles y sesiones de raid
// ---------------------------------------------------------------------------

export type AddonRole = "tank" | "heal" | "melee" | "ranged";

export interface ConsumableDef {
  key: string;
  kind: "flask" | "elixir";
  itemId?: number | null;
  recipeItemId?: number;
  spellId?: number;
  name: string;
  auraIds: number[];
  /** Nombres del aura por locale del cliente (enUS, esES...). */
  auraNames: Record<string, string>;
  roles: AddonRole[];
  bonusZonesOnly: boolean;
  confirmed: boolean;
  notes?: string;
}

export interface AddonWeights {
  /** Puntuación base de un BiS que le falta al miembro. */
  bis: number;
  /** Multiplicador de deltaPct (mejora relativa). */
  deltaPct: number;
  /** Tope de deltaPct que puntúa (el resto no suma más). */
  deltaPctCap: number;
  /** Bonus por progreso de BiS restante (1 - progreso). */
  progress: number;
  /** Penalización por cada objeto recibido esta sesión. */
  sessionPerItem: number;
  /** Penalización por el valor de lo ya recibido esta sesión. */
  sessionValue: number;
  /** Diferencia máxima de puntuación primaria para considerarla empate. */
  tieEpsilon: number;
  flaskBonus: number;
  flaskMissingPenalty: number;
  elixirBonus: number;
  attendanceBonus: number;
  punctualityBonus: number;
  attitudeBonus: number;
}

export interface AddonPolicy {
  weights: AddonWeights;
  /** Excluir del reparto a quien no tenga frasco confirmado. */
  requireFlask: boolean;
  /** Los frascos naturales cuentan como frasco en cualquier zona. */
  countNaturalFlasksAnywhere: boolean;
  /** Autodetección de buffs al pulsar «Escanear». */
  detectBuffs: boolean;
}

export type Punctuality = "on_time" | "late" | "absent" | "unknown";

export interface RaidSessionParticipant {
  memberId: string;
  present?: boolean;
  punctuality?: Punctuality;
  /** true = frasco detectado/confirmado, false = confirmado sin frasco, null = sin datos. */
  flask?: boolean | null;
  /** Claves de elixires activos (elixir-phalanx, etc.). */
  elixirs?: string[];
  /** -1, 0 o 1 (desempate). */
  attitude?: number;
  note?: string;
}

export type AwardKind = "main" | "offspec" | "free" | "de" | "bank" | "unassigned";

export interface RaidSessionAward {
  id: string;
  itemId: number;
  memberId?: string | null;
  bossKey?: string;
  kind: AwardKind;
  /** Valor de equidad consumido (1 = BiS, 0..1 = mejora relativa). */
  value?: number;
  at?: string;
  by?: string;
  note?: string;
}

export interface RaidSession {
  id: string;
  createdAt: string;
  importedAt?: string;
  zoneId?: number;
  zoneName?: string;
  groupId?: string;
  groupName?: string;
  host?: string;
  lootMode?: "ml" | "group";
  startedAt?: string;
  endedAt?: string;
  participants: RaidSessionParticipant[];
  awards: RaidSessionAward[];
  notes?: string;
  source?: string;
  exportedAt?: string;
  /** Sesión de prueba: no modifica objetos recibidos del roster. */
  isTest?: boolean;
}

export interface RaidSessionSummary {
  id: string;
  createdAt: string;
  importedAt?: string;
  zoneId?: number;
  zoneName?: string;
  groupId?: string;
  groupName?: string;
  host?: string;
  lootMode?: "ml" | "group";
  participantCount: number;
  presentCount: number;
  awardCount: number;
  mainAwardCount: number;
  isTest?: boolean;
}

export interface ItemDrop {
  zoneId: number;
  zone: string;
  boss: string;
  npcId?: number;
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
  /** Zonas/jefes donde cae el objeto según WowSims db.json. */
  drops?: ItemDrop[];
}

export interface LootBossIndex {
  key: string;
  name: string;
  npcId?: number;
  itemIds: number[];
}

export interface LootZoneIndex {
  id: number;
  name: string;
  bosses: LootBossIndex[];
}

export interface LootIndexFile {
  generatedAt: string;
  source: string;
  zones: LootZoneIndex[];
}

export type LootCandidateStatus = "bis" | "upgrade" | "equal" | "downgrade" | "owned" | "equipped" | "unusable";

export interface RaidLootCandidateSummary {
  memberId: string;
  name: string;
  classKey: ClassKey;
  specKey: string;
  status: LootCandidateStatus;
  delta: number;
  deltaPct: number;
  received: boolean;
}

export interface RaidLootItem {
  item: ItemIndexEntry;
  bisCount: number;
  upgradeCount: number;
  wantedCount: number;
  top: RaidLootCandidateSummary[];
}

export interface RaidLootBoss {
  key: string;
  name: string;
  npcId?: number;
  items: RaidLootItem[];
}

export interface RaidLootZoneInfo {
  id: number;
  name: string;
  itemCount: number;
  bossCount: number;
}

export interface RaidLootZoneResponse {
  zone: { id: number; name: string };
  bosses: RaidLootBoss[];
}

export interface MemberUpgradeOption {
  slot: Slot;
  item: ItemIndexEntry;
  current?: ItemIndexEntry;
  delta: number;
  deltaPct: number;
  contestedBy: number;
}

export type MemberBisStatus = "missing" | "equipped" | "history" | "received" | "unset";

export interface MemberBisRow {
  slot: Slot;
  bisId?: number;
  bis?: ItemIndexEntry;
  currentId?: number;
  current?: ItemIndexEntry;
  status: MemberBisStatus;
  contestedBy: number;
}

export interface MemberMissingBis {
  slot: Slot;
  bisId?: number;
  bis?: ItemIndexEntry;
  currentId?: number;
  current?: ItemIndexEntry;
  received: boolean;
  contestedBy: number;
}

export interface MemberUpgradesResponse {
  member: {
    id: string;
    name: string;
    charName: string;
    classKey: ClassKey;
    specKey: string;
    specLabel: string;
    notes?: string;
  };
  progress: { owned: number; total: number; pct: number; ownedNotEquipped?: number };
  /** Todos los slots con su BiS, o sin BiS definido, para mostrar el estado completo. */
  bisSlots: MemberBisRow[];
  missingBis: MemberMissingBis[];
  upgrades: MemberUpgradeOption[];
  generatedAt: string;
}
