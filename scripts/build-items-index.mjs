// Genera data/items.index.json a partir del DB de WowSims Forever (data/db.json).
// Fuente: https://github.com/wowsims/forever/blob/master/assets/database/db.json
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const src = path.join(root, "data", "db.json");
const out = path.join(root, "data", "items.index.json");

const DB_URL =
  process.env.WOWSIMS_DB_URL ||
  "https://raw.githubusercontent.com/wowsims/forever/master/assets/database/db.json";

// Conserva iconUrl y nameEs del índice anterior al reconstruir.
const prevIconUrls = new Map();
const prevNameEs = new Map();
let hasPrevIndex = false;
if (fs.existsSync(out)) {
  try {
    const prev = JSON.parse(fs.readFileSync(out, "utf8"));
    if (Array.isArray(prev.items)) hasPrevIndex = true;
    for (const it of prev.items || []) {
      if (it.iconUrl) prevIconUrls.set(it.id, it.iconUrl);
      if (it.nameEs) prevNameEs.set(it.id, it.nameEs);
    }
  } catch {}
}

async function downloadDb() {
  console.log(`data/db.json no existe; descargando de ${DB_URL} ...`);
  const res = await fetch(DB_URL, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed?.items)) throw new Error("el JSON no contiene items");
  fs.mkdirSync(path.dirname(src), { recursive: true });
  fs.writeFileSync(src, text, "utf8");
  console.log(`data/db.json descargado (${parsed.items.length} objetos).`);
  return parsed;
}

let db;
if (fs.existsSync(src)) {
  db = JSON.parse(fs.readFileSync(src, "utf8"));
} else {
  try {
    db = await downloadDb();
  } catch (err) {
    if (hasPrevIndex) {
      console.warn(`No se pudo descargar data/db.json (${err.message}); se usa data/items.index.json ya generado.`);
      process.exit(0);
    }
    console.error(`No existe data/db.json, falló la descarga (${err.message}) y no hay data/items.index.json.`);
    process.exit(1);
  }
}

let esMap = {};
const esPath = path.join(root, "data", "items.es.json");
if (fs.existsSync(esPath)) {
  try {
    esMap = JSON.parse(fs.readFileSync(esPath, "utf8"));
  } catch (e) {
    console.warn("No se pudo parsear data/items.es.json:", e);
  }
}
for (const [id, nameEs] of prevNameEs) {
  if (!(esMap[id] || esMap[String(id)])) esMap[id] = nameEs;
}

const zoneNameById = new Map((db.zones || []).map((z) => [z.id, z.name]));
const npcNameById = new Map((db.npcs || []).map((n) => [n.id, n.name]));

function slugPart(value) {
  return String(value)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Fuentes de drop con zona (los "World Drop" sin zona no entran en el mapa de raids).
function extractDrops(raw) {
  const out = [];
  const seen = new Set();
  for (const source of raw.sources || []) {
    const drop = source?.drop;
    if (!drop || !drop.zoneId) continue;
    const zone = zoneNameById.get(drop.zoneId) || `Zona #${drop.zoneId}`;
    const boss = drop.npcId
      ? npcNameById.get(drop.npcId) || `NPC #${drop.npcId}`
      : drop.otherName || "Otros";
    const key = drop.npcId ? `npc-${drop.npcId}` : `other-${slugPart(boss) || "otros"}`;
    const dedupeKey = `${drop.zoneId}:${key}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push({
      zoneId: drop.zoneId,
      zone,
      boss,
      key,
      ...(drop.npcId ? { npcId: drop.npcId } : {}),
    });
  }
  return out;
}

const lootZones = new Map();
function addToLootIndex(itemId, drops) {
  for (const d of drops) {
    if (!lootZones.has(d.zoneId)) {
      lootZones.set(d.zoneId, { id: d.zoneId, name: d.zone, bosses: new Map() });
    }
    const zone = lootZones.get(d.zoneId);
    if (!zone.bosses.has(d.key)) {
      zone.bosses.set(d.key, {
        key: d.key,
        name: d.boss,
        ...(d.npcId ? { npcId: d.npcId } : {}),
        itemIds: new Set(),
      });
    }
    zone.bosses.get(d.key).itemIds.add(itemId);
  }
}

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
    ...(esMap[raw.id] || esMap[String(raw.id)] ? { nameEs: esMap[raw.id] || esMap[String(raw.id)] } : {}),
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
  if (prevIconUrls.has(raw.id)) item.iconUrl = prevIconUrls.get(raw.id);
  const drops = extractDrops(raw);
  if (drops.length) {
    item.drops = drops.map(({ zoneId, zone, boss, npcId }) => ({
      zoneId,
      zone,
      boss,
      ...(npcId ? { npcId } : {}),
    }));
    addToLootIndex(raw.id, drops);
  }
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

const OTHER_BOSS_RE = /^(trash|multiple npcs|cache|chest|arena|otros)/i;
const lootIndex = [...lootZones.values()]
  .map((zone) => ({
    id: zone.id,
    name: zone.name,
    bosses: [...zone.bosses.values()]
      .map((b) => ({
        key: b.key,
        name: b.name,
        ...(b.npcId ? { npcId: b.npcId } : {}),
        itemIds: [...b.itemIds].sort((a, b) => a - b),
      }))
      .sort((a, b) => {
        const aOther = OTHER_BOSS_RE.test(a.name) ? 1 : 0;
        const bOther = OTHER_BOSS_RE.test(b.name) ? 1 : 0;
        if (aOther !== bOther) return aOther - bOther;
        return a.name.localeCompare(b.name);
      }),
  }))
  .sort((a, b) => a.name.localeCompare(b.name));
const lootOut = path.join(root, "data", "loot.index.json");
fs.writeFileSync(
  lootOut,
  JSON.stringify({
    generatedAt: payload.generatedAt,
    source: payload.source,
    zones: lootIndex,
  })
);
const bossCount = lootIndex.reduce((acc, z) => acc + z.bosses.length, 0);
console.log(`Índice de botín: ${lootIndex.length} zonas, ${bossCount} jefes/grupos -> ${lootOut}`);
