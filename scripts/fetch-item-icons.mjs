// Rellena iconUrl en data/items.index.json para objetos sin icono en db.json,
// usando la API de media de Blizzard (namespace static-forever-eu).
// Uso: npm run fetch-icons
// Lee BLIZZARD_CLIENT_ID / BLIZZARD_CLIENT_SECRET de .env.local o del entorno.
import fs from "node:fs";
import path from "node:path";

function loadEnv() {
  const file = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

loadEnv();

const id = process.env.BLIZZARD_CLIENT_ID;
const secret = process.env.BLIZZARD_CLIENT_SECRET;
if (!id || !secret) {
  console.error("Faltan BLIZZARD_CLIENT_ID / BLIZZARD_CLIENT_SECRET.");
  process.exit(1);
}

const indexPath = path.join(process.cwd(), "data", "items.index.json");
const payload = JSON.parse(fs.readFileSync(indexPath, "utf8"));
const items = payload.items || [];

function needsIcon(item) {
  return (!item.icon || item.icon.startsWith("unknown_")) && !item.iconUrl;
}

const targets = items.filter(needsIcon);
console.log(`Objetos sin icono: ${targets.length}`);
if (targets.length === 0) process.exit(0);

async function getToken() {
  const res = await fetch("https://oauth.battle.net/token", {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) throw new Error(`Token Blizzard (${res.status})`);
  const json = await res.json();
  return json.access_token;
}

const token = await getToken();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchIconUrl(itemId) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(
      `https://eu.api.blizzard.com/data/wow/media/item/${itemId}?namespace=static-forever-eu`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.ok) {
      const json = await res.json();
      const asset = (json.assets || []).find((a) => a.key === "icon");
      return asset?.value || null;
    }
    if (res.status === 404) return null;
    if (res.status === 429) {
      await sleep(1000 * (attempt + 1));
      continue;
    }
    return null;
  }
  return null;
}

let next = 0;
let found = 0;
let missing = 0;
let done = 0;
const CONCURRENCY = 8;

async function worker() {
  while (next < targets.length) {
    const item = targets[next++];
    try {
      const url = await fetchIconUrl(item.id);
      if (url) {
        item.iconUrl = url;
        found++;
      } else {
        missing++;
      }
    } catch {
      missing++;
    }
    done++;
    if (done % 100 === 0 || done === targets.length) {
      console.log(`  ${done}/${targets.length} (${found} con icono, ${missing} sin datos)`);
    }
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, worker));

fs.writeFileSync(indexPath, JSON.stringify(payload));
console.log(`Índice actualizado: ${found} iconUrl añadidos, ${missing} sin icono en Blizzard -> ${indexPath}`);
