import type { ClassInfo, ClassKey, ItemIndexEntry, Member, Slot } from "./types";

// classId = enum Class de wowsims/forever proto/common.proto
export const CLASSES: Record<ClassKey, ClassInfo> = {
  warrior: {
    key: "warrior",
    label: "Guerrero",
    wowSimClass: "ClassWarrior",
    classId: 1,
    armor: 4,
    specs: [
      { key: "warrior-arms", label: "Armas", role: "melee" },
      { key: "warrior-fury", label: "Furia", role: "melee" },
      { key: "warrior-protection", label: "Protección", role: "tank" },
    ],
  },
  paladin: {
    key: "paladin",
    label: "Paladín",
    wowSimClass: "ClassPaladin",
    classId: 2,
    armor: 4,
    specs: [
      { key: "paladin-holy", label: "Sagrado", role: "heal" },
      { key: "paladin-protection", label: "Protección", role: "tank" },
      { key: "paladin-retribution", label: "Reprensión", role: "melee" },
    ],
  },
  hunter: {
    key: "hunter",
    label: "Cazador",
    wowSimClass: "ClassHunter",
    classId: 3,
    armor: 3,
    specs: [
      { key: "hunter-beast-mastery", label: "Maestría de bestias", role: "ranged" },
      { key: "hunter-marksmanship", label: "Tiro de precisión", role: "ranged" },
      { key: "hunter-survival", label: "Supervivencia", role: "ranged" },
    ],
  },
  rogue: {
    key: "rogue",
    label: "Pícaro",
    wowSimClass: "ClassRogue",
    classId: 4,
    armor: 2,
    specs: [
      { key: "rogue-assassination", label: "Asesinato", role: "melee" },
      { key: "rogue-combat", label: "Combate", role: "melee" },
      { key: "rogue-subtlety", label: "Sutileza", role: "melee" },
    ],
  },
  priest: {
    key: "priest",
    label: "Sacerdote",
    wowSimClass: "ClassPriest",
    classId: 5,
    armor: 1,
    specs: [
      { key: "priest-discipline", label: "Disciplina", role: "heal" },
      { key: "priest-holy", label: "Sagrado", role: "heal" },
      { key: "priest-shadow", label: "Sombra", role: "ranged" },
    ],
  },
  shaman: {
    key: "shaman",
    label: "Chamán",
    wowSimClass: "ClassShaman",
    classId: 7,
    armor: 3,
    specs: [
      { key: "shaman-elemental", label: "Elemental", role: "ranged" },
      { key: "shaman-enhancement", label: "Mejora", role: "melee" },
      { key: "shaman-restoration", label: "Restauración", role: "heal" },
    ],
  },
  mage: {
    key: "mage",
    label: "Mago",
    wowSimClass: "ClassMage",
    classId: 8,
    armor: 1,
    specs: [
      { key: "mage-arcane", label: "Arcano", role: "ranged" },
      { key: "mage-fire", label: "Fuego", role: "ranged" },
      { key: "mage-frost", label: "Escarcha", role: "ranged" },
    ],
  },
  warlock: {
    key: "warlock",
    label: "Brujo",
    wowSimClass: "ClassWarlock",
    classId: 9,
    armor: 1,
    specs: [
      { key: "warlock-affliction", label: "Aflicción", role: "ranged" },
      { key: "warlock-destruction", label: "Destrucción", role: "ranged" },
      { key: "warlock-demonology", label: "Demonología", role: "ranged" },
    ],
  },
  druid: {
    key: "druid",
    label: "Druida",
    wowSimClass: "ClassDruid",
    classId: 11,
    armor: 2,
    specs: [
      { key: "druid-balance", label: "Equilibrio", role: "ranged" },
      { key: "druid-feral", label: "Feral", role: "melee" },
      { key: "druid-restoration", label: "Restauración", role: "heal" },
    ],
  },
};

export const CLASS_BY_WOWSIM: Record<string, ClassKey> = Object.fromEntries(
  Object.values(CLASSES).map((c) => [c.wowSimClass, c.key]),
);

export const CLASS_BY_ID: Record<number, ClassKey> = Object.fromEntries(
  Object.values(CLASSES).map((c) => [c.classId, c.key]),
);

export const STAT_NAMES: Record<string, string> = {
  "0": "Fuerza",
  "1": "Agilidad",
  "2": "Aguante",
  "3": "Intelecto",
  "4": "Poder de curación",
  "5": "Poder de hechizos",
  "6": "Daño arcano",
  "7": "Daño de fuego",
  "8": "Daño de escarcha",
  "9": "Daño sagrado",
  "10": "Daño de naturaleza",
  "11": "Daño de sombras",
  "12": "Penetración de hechizos",
  "13": "Espíritu",
  "14": "Poder de ataque",
  "15": "Poder de ataque a distancia",
  "16": "Poder de ataque feral",
  "17": "Índice de golpe",
  "18": "Índice de crítico",
  "19": "Índice de celeridad",
  "20": "Penetración de armadura",
  "21": "Índice de pericia",
  "22": "Índice de defensa",
  "23": "Índice de bloqueo",
  "24": "Valor de bloqueo",
  "25": "Índice de esquivar",
  "26": "Índice de parada",
  "27": "Armadura",
  "28": "Armadura adicional",
  "29": "Salud",
  "30": "Maná",
  "31": "MP5",
  "32": "Resistencia arcana",
  "33": "Resistencia al fuego",
  "34": "Resistencia a la escarcha",
  "35": "Resistencia a la naturaleza",
  "36": "Resistencia a las sombras",
  "37": "Daño físico",
};

export const QUALITY_COLORS: Record<number, string> = {
  0: "#9d9d9d",
  1: "#ffffff",
  2: "#1eff00",
  3: "#0070dd",
  4: "#a335ee",
  5: "#ff8000",
};

export function getSpec(member: Pick<Member, "classKey" | "specKey">) {
  const cls = CLASSES[member.classKey];
  return cls?.specs.find((s) => s.key === member.specKey) || cls?.specs[0];
}

export function getSpecLabel(classKey: ClassKey, specKey: string): string {
  const cls = CLASSES[classKey];
  const spec = cls?.specs.find((s) => s.key === specKey);
  return spec ? `${cls.label} · ${spec.label}` : cls?.label || specKey;
}

// Tipos de arma (enum WeaponType de wowsims/forever): 1 hacha, 2 daga, 3 puño,
// 4 maza, 5 objeto de mano secundaria, 6 arma de asta, 7 escudo, 8 bastón, 9 espada.
// Habilidades de arma de WoW Forever por clase (una mano vs dos manos).
const CLASS_WEAPON_SKILLS: Record<ClassKey, { oneHand: number[]; twoHand: number[] }> = {
  warrior: { oneHand: [1, 2, 3, 4, 9], twoHand: [1, 4, 6, 8, 9] },
  paladin: { oneHand: [1, 4, 9], twoHand: [1, 4, 6, 9] },
  hunter: { oneHand: [1, 2, 3, 9], twoHand: [1, 6, 8, 9] },
  rogue: { oneHand: [1, 2, 3, 4, 9], twoHand: [] },
  priest: { oneHand: [2, 4], twoHand: [8] },
  shaman: { oneHand: [1, 2, 3, 4], twoHand: [1, 4, 8] },
  mage: { oneHand: [2, 9], twoHand: [8] },
  warlock: { oneHand: [2, 9], twoHand: [8] },
  druid: { oneHand: [2, 3, 4], twoHand: [4, 6, 8] },
};

// Solo guerreros, pícaros y cazadores pueden empuñar dos armas (dual wield).
export function canDualWield(classKey: ClassKey): boolean {
  return classKey === "warrior" || classKey === "rogue" || classKey === "hunter";
}

/** ¿Puede esta clase llevar el objeto en este slot concreto (p. ej. un arma en la mano secundaria)? */
export function canUseItemInSlot(item: ItemIndexEntry, member: Member, slot: Slot): boolean {
  if (slot !== "offhand") return true;
  // Escudos y objetos de mano secundaria (libros/orbes) no requieren dual wield.
  if (item.weaponType === 7 || item.weaponType === 5) return true;
  if (item.weaponType > 0) return canDualWield(member.classKey);
  return true;
}

// Reglas de uso: armadura, clase, tipo de arma y slot.
export function canEquip(item: ItemIndexEntry, member: Member): { ok: boolean; reason?: string } {
  const cls = CLASSES[member.classKey];
  if (!cls) return { ok: false, reason: "Clase desconocida" };

  if (item.classAllowlist && item.classAllowlist.length > 0) {
    if (!item.classAllowlist.includes(cls.classId)) {
      return { ok: false, reason: "Restringido a otra clase" };
    }
  }

  // Cada clase puede llevar armadura de su tipo máximo o inferior (tela < cuero < malla < placas).
  if (item.armorType > 0 && item.armorType > cls.armor) {
    return { ok: false, reason: "Tipo de armadura superior a su clase" };
  }

  const w = item.weaponType;
  const h = item.handType;
  const r = item.rangedWeaponType;

  if (r) {
    if (r === 5) {
      // Varitas: solo magos, sacerdotes y brujos.
      if (!["mage", "priest", "warlock"].includes(cls.key)) {
        return { ok: false, reason: "No puede usar varitas" };
      }
      return { ok: true };
    }
    if (r === 6) {
      if (cls.key !== "druid") return { ok: false, reason: "Tótem de otra clase" };
      return { ok: true };
    }
    if (r === 7) {
      if (cls.key !== "paladin") return { ok: false, reason: "Símbolo de otra clase" };
      return { ok: true };
    }
    if (r === 8) {
      if (cls.key !== "shaman") return { ok: false, reason: "Tótem de chamán" };
      return { ok: true };
    }
    if (r === 1 || r === 2 || r === 3 || r === 4) {
      // Arcos, ballestas, armas de fuego, arrojadizas.
      if (!["warrior", "hunter", "rogue"].includes(cls.key)) {
        return { ok: false, reason: "No usa este arma a distancia" };
      }
      return { ok: true };
    }
    return { ok: false, reason: "Arma a distancia no válida" };
  }

  if (!w) return { ok: true }; // armadura, anillos, abalorios, etc.

  if (w === 7) {
    // Escudos
    if (!["warrior", "paladin", "shaman"].includes(cls.key)) {
      return { ok: false, reason: "No puede llevar escudos" };
    }
    return { ok: true };
  }

  if (w === 5) {
    // Objetos de mano secundaria (libros, orbes, frascos): cualquier clase,
    // salvo que el objeto tenga classAllowlist (ya comprobado arriba).
    return { ok: true };
  }

  const skills = CLASS_WEAPON_SKILLS[cls.key];
  const twoHand = h === 4;
  const allowed = twoHand ? skills.twoHand : skills.oneHand;
  if (!allowed.includes(w)) {
    return {
      ok: false,
      reason: twoHand
        ? "No puede usar armas a dos manos de ese tipo"
        : "No puede usar ese tipo de arma",
    };
  }
  return { ok: true };
}

// Pesos base por rol/spec. Editables en la UI.
export function defaultWeightsForSpec(specKey: string): Record<string, number> {
  const clsKey = (Object.keys(CLASSES) as ClassKey[]).find((k) =>
    CLASSES[k].specs.some((s) => s.key === specKey),
  );
  const spec = clsKey ? CLASSES[clsKey].specs.find((s) => s.key === specKey) : undefined;
  const role = spec?.role || "melee";

  if (role === "heal") {
    return {
      "3": 1, // Intelecto
      "13": 0.35, // Espíritu
      "5": 1.1, // Poder de hechizos
      "4": 0.6, // Poder de curación
      "2": 0.12, // Aguante
      "17": 0.5, // Golpe
      "18": 0.45, // Crítico
      "19": 0.3, // Celeridad
      "31": 0.4, // MP5
    };
  }
  if (role === "tank") {
    return {
      "0": 0.8, // Fuerza
      "2": 1.0, // Aguante
      "1": 0.5, // Agilidad
      "22": 0.6, // Defensa
      "24": 0.5, // Valor de bloqueo
      "25": 0.6, // Esquivar
      "26": 0.6, // Parada
      "23": 0.3, // Bloqueo
      "27": 0.02, // Armadura
      "17": 0.4, // Golpe
      "21": 0.4, // Pericia
      dps: 1.2,
    };
  }
  if (role === "ranged") {
    // caster / cazador
    const isHunter = clsKey === "hunter";
    return isHunter
      ? {
          "1": 1.0,
          "0": 0.2,
          "2": 0.15,
          "14": 0.5,
          "15": 0.9,
          "17": 0.9,
          "18": 0.7,
          "19": 0.4,
          "20": 0.2,
          "21": 0.2,
          dps: 1.5,
        }
      : {
          "3": 1.0,
          "5": 1.2,
          "2": 0.12,
          "13": 0.2,
          "17": 1.1,
          "18": 0.8,
          "19": 0.4,
          "12": 0.15,
          dps: 0.4,
        };
  }
  // melee
  return {
    "0": 1.0,
    "1": 0.8,
    "2": 0.2,
    "14": 0.55,
    "17": 0.9,
    "18": 0.75,
    "19": 0.35,
    "20": 0.25,
    "21": 0.5,
    dps: 1.5,
  };
}

export function scoreItem(
  item: ItemIndexEntry | undefined,
  weights: Record<string, number>,
): number {
  if (!item) return 0;
  let score = 0;
  for (const [statId, value] of Object.entries(item.stats)) {
    const w = weights[statId];
    if (w !== undefined) score += value * w;
  }
  if (item.dps && (weights["dps"] || Object.keys(weights).length > 0)) {
    // el DPS del arma se incluye como contribución suave para comparar armas
    const isWeapon = item.weaponType > 0 || item.rangedWeaponType > 0;
    if (isWeapon) score += item.dps * (weights["dps"] ?? 1.5);
  }
  return Math.round(score * 10) / 10;
}
