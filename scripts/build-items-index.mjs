// Genera data/items.index.json a partir del DB de WowSims Forever (data/db.json).
// Fuente: https://github.com/wowsims/forever/blob/master/assets/database/db.json
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const src = path.join(root, "data", "db.json");
const out = path.join(root, "data", "items.index.json");

if (!fs.existsSync(src)) {
  if (fs.existsSync(out)) {
    console.log("No hay data/db.json; se usa data/items.index.json ya generado.");
    process.exit(0);
  }
  console.error("No existe data/db.json ni data/items.index.json. Descarga data/db.json de wowsims/forever/assets/database/db.json");
  process.exit(1);
}

const db = JSON.parse(fs.readFileSync(src, "utf8"));

// Enums de proto/common.proto (wowsims/forever)
const ITEM_TYPE_TO_SLOTS = {
  1: ["head"],
  2: ["neck"],
  3: ["shoulder"],
  4: ["back"],
  5: ["chest"],
  6: ["wrist"],
  7: ["hands"],
  8: ["waist"],
  9: ["legs"],
  10: ["feet"],
  11: ["finger1", "finger2"],
  12: ["trinket1", "trinket2"],
  13: null, // weapon: se resuelve por handType
  14: ["ranged"],
};

const HAND_TYPE_TO_SLOTS = {
  1: ["mainhand"], // MainHand (normalmente 2H, pero admitimos mainhand)
  2: ["mainhand", "offhand"], // OneHand
  3: ["offhand"], // OffHand / Shield
  4: ["mainhand"], // TwoHand
};

const items = [];
for (const raw of db.items || []) {
  if (!raw || typeof raw.id !== "number" || !raw.name) continue;
  const scaling = raw.scalingOptions?.["0"] || {};
  const stats = {};
  for (const [k, v] of Object.entries(scaling.stats || {})) {
    const num = Number(v);
    if (Number.isFinite(num) && num !== 0) stats[k] = num;
  }

  let slots = ITEM_TYPE_TO_SLOTS[raw.type];
  if (raw.type === 13) {
    if (raw.weaponType === 7) {
      slots = ["offhand"]; // escudos
    } else if (raw.weaponType === 5) {
      slots = ["offhand"]; // offhand (libros, orbes)
    } else {
      slots = HAND_TYPE_TO_SLOTS[raw.handType] || ["mainhand"];
    }
  }
  if (!slots || slots.length === 0) continue;

  const item = {
    id: raw.id,
    name: raw.name,
    icon: raw.icon || "",
    slots,
    quality: raw.quality ?? 0,
    ilvl: scaling.ilvl ?? 0,
    reqLvl: raw.reqLvl ?? 0,
    phase: raw.phase ?? 0,
    armorType: raw.armorType ?? 0,
    weaponType: raw.weaponType ?? 0,
    handType: raw.handType ?? 0,
    rangedWeaponType: raw.rangedWeaponType ?? 0,
    weaponSpeed: raw.weaponSpeed ?? 0,
    dps: scaling.unroundedDps ?? 0,
    stats,
  };
  if (Array.isArray(raw.classAllowlist) && raw.classAllowlist.length) {
    item.classAllowlist = raw.classAllowlist;
  }
  if (raw.setName) item.setName = raw.setName;
  items.push(item);
}

items.sort((a, b) => a.id - b.id);
const payload = {
  generatedAt: new Date().toISOString(),
  source: "wowsims/forever assets/database/db.json",
  count: items.length,
  items,
};
fs.writeFileSync(out, JSON.stringify(payload));
console.log(`Índice generado: ${items.length} items -> ${out}`);
