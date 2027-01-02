import fs from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";
import type { AppConfig, RaidSession, RaidSessionSummary, RosterState, WeightsConfig } from "./types";
import { CLASSES, defaultWeightsForSpec } from "./game-data";
import { mergeEquippedHistory } from "./equipment-history";
import type { ClassKey } from "./types";
import baseItemEs from "../../data/items.es.json";

const ROSTER_KEY = "wowbis:roster";
const CONFIG_KEY = "wowbis:config";
const ITEM_NAMES_KEY = "wowbis:item_names_es";
const SESSIONS_INDEX_KEY = "wowbis:sessions:index";
const SESSION_KEY_PREFIX = "wowbis:session:";
const LOCAL_ROSTER = path.join(process.cwd(), "data", "roster.local.json");
const LOCAL_CONFIG = path.join(process.cwd(), "data", "config.local.json");
const LOCAL_ITEM_NAMES = path.join(process.cwd(), "data", "items.es.local.json");
const LOCAL_SESSIONS = path.join(process.cwd(), "data", "sessions.local.json");

function getRedis(): Redis | null {
  // Vercel KV / Upstash Marketplace inyecta KV_REST_API_*;
  // Upstash directo usa UPSTASH_REDIS_REST_*.
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  return new Redis({ url, token });
}

export function emptyRoster(): RosterState {
  return { version: 1, updatedAt: new Date().toISOString(), members: [], groups: [] };
}

function normalizeRoster(state: RosterState): RosterState {
  const members = (Array.isArray(state.members) ? state.members : []).map((m) => ({
    ...m,
    received: [...new Set((Array.isArray(m.received) ? m.received : []).map(String))],
    equippedHistory: mergeEquippedHistory(m.equippedHistory, m.current),
  }));
  const validIds = new Set(members.map((m) => m.id));
  const groups = (Array.isArray(state.groups) ? state.groups : [])
    .map((g) => ({
      ...g,
      id: String(g.id || ""),
      name: String(g.name || "").trim(),
      memberIds: [...new Set((Array.isArray(g.memberIds) ? g.memberIds : []).filter((id) => validIds.has(id)))].slice(0, 10),
    }))
    .filter((g) => g.id && g.name);
  return { ...state, version: 1, members, groups };
}

export function defaultConfig(): AppConfig {
  const specWeights: WeightsConfig = {};
  for (const cls of Object.values(CLASSES) as (typeof CLASSES)[ClassKey][]) {
    for (const spec of cls.specs) {
      specWeights[spec.key] = defaultWeightsForSpec(spec.key);
    }
  }
  return { specWeights };
}

function readLocal<T>(file: string): T | null {
  try {
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

function writeLocal(file: string, data: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
}

export async function getRoster(): Promise<RosterState> {
  const redis = getRedis();
  if (redis) {
    const value = await redis.get<RosterState>(ROSTER_KEY);
    return value && Array.isArray(value.members) ? normalizeRoster(value) : emptyRoster();
  }
  const local = readLocal<RosterState>(LOCAL_ROSTER);
  return local ? normalizeRoster(local) : emptyRoster();
}

export async function saveRoster(state: RosterState): Promise<RosterState> {
  const next = normalizeRoster({ ...state, updatedAt: new Date().toISOString() });
  const redis = getRedis();
  if (redis) {
    await redis.set(ROSTER_KEY, next);
  } else {
    writeLocal(LOCAL_ROSTER, next);
  }
  return next;
}

export async function getConfig(): Promise<AppConfig> {
  const redis = getRedis();
  if (redis) {
    const value = await redis.get<AppConfig>(CONFIG_KEY);
    if (value?.specWeights) return value;
    const base = defaultConfig();
    await redis.set(CONFIG_KEY, base);
    return base;
  }
  return readLocal<AppConfig>(LOCAL_CONFIG) || defaultConfig();
}

export async function saveConfig(config: AppConfig): Promise<AppConfig> {
  const redis = getRedis();
  if (redis) {
    await redis.set(CONFIG_KEY, config);
  } else {
    writeLocal(LOCAL_CONFIG, config);
  }
  return config;
}

function normalizeItemNames(raw: Record<string, string> | null | undefined): Record<number, string> {
  const out: Record<number, string> = {};
  for (const [k, v] of Object.entries(raw || {})) {
    const id = Number(k);
    if (Number.isFinite(id) && id > 0 && typeof v === "string" && v.trim()) out[id] = v.trim();
  }
  return out;
}

/** Traducciones base versionadas en data/items.es.json. */
function baseItemNames(): Record<number, string> {
  return normalizeItemNames(baseItemEs as unknown as Record<string, string>);
}

/**
 * Nombres en español de objetos: base de data/items.es.json + los capturados
 * automáticamente desde Armory (Redis en producción, fichero local en dev).
 */
export async function getItemNameTranslations(): Promise<Record<number, string>> {
  const base = baseItemNames();
  try {
    const redis = getRedis();
    if (redis) {
      const stored = await redis.get<Record<string, string>>(ITEM_NAMES_KEY);
      return { ...base, ...normalizeItemNames(stored) };
    }
    const local = readLocal<Record<string, string>>(LOCAL_ITEM_NAMES);
    return { ...base, ...normalizeItemNames(local) };
  } catch {
    return base;
  }
}

// ---------------------------------------------------------------------------
// Sesiones de raid (historial del addon). Solo se leen desde el council.
// ---------------------------------------------------------------------------

export function summarizeSession(session: RaidSession): RaidSessionSummary {
  const participants = session.participants || [];
  const awards = session.awards || [];
  return {
    id: session.id,
    createdAt: session.createdAt,
    ...(session.importedAt ? { importedAt: session.importedAt } : {}),
    ...(session.zoneId ? { zoneId: session.zoneId } : {}),
    ...(session.zoneName ? { zoneName: session.zoneName } : {}),
    ...(session.groupId ? { groupId: session.groupId } : {}),
    ...(session.groupName ? { groupName: session.groupName } : {}),
    ...(session.host ? { host: session.host } : {}),
    ...(session.lootMode ? { lootMode: session.lootMode } : {}),
    participantCount: participants.length,
    presentCount: participants.filter((p) => p.present === true).length,
    awardCount: awards.length,
    mainAwardCount: awards.filter((a) => a.kind === "main" || a.kind === "offspec").length,
    ...(session.isTest ? { isTest: true } : {}),
  };
}

function normalizeSession(raw: RaidSession): RaidSession {
  return {
    ...raw,
    id: String(raw.id),
    createdAt: raw.createdAt || new Date().toISOString(),
    participants: Array.isArray(raw.participants) ? raw.participants : [],
    awards: Array.isArray(raw.awards) ? raw.awards : [],
  };
}

export async function listSessions(): Promise<RaidSessionSummary[]> {
  const redis = getRedis();
  if (redis) {
    const value = await redis.get<RaidSessionSummary[]>(SESSIONS_INDEX_KEY);
    return Array.isArray(value) ? [...value].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))) : [];
  }
  const local = readLocal<RaidSession[]>(LOCAL_SESSIONS) || [];
  return local.map(summarizeSession).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export async function getSession(id: string): Promise<RaidSession | null> {
  const redis = getRedis();
  if (redis) {
    const value = await redis.get<RaidSession>(`${SESSION_KEY_PREFIX}${id}`);
    return value ? normalizeSession(value) : null;
  }
  const local = readLocal<RaidSession[]>(LOCAL_SESSIONS) || [];
  const found = local.find((s) => s.id === id);
  return found ? normalizeSession(found) : null;
}

export async function saveSession(session: RaidSession): Promise<RaidSession> {
  const next = normalizeSession(session);
  const summary = summarizeSession(next);
  const redis = getRedis();
  if (redis) {
    const index = (await redis.get<RaidSessionSummary[]>(SESSIONS_INDEX_KEY)) || [];
    const cleanIndex = Array.isArray(index) ? index.filter((s) => s.id !== next.id) : [];
    cleanIndex.unshift(summary);
    await redis.set(`${SESSION_KEY_PREFIX}${next.id}`, next);
    await redis.set(SESSIONS_INDEX_KEY, cleanIndex.slice(0, 200));
    return next;
  }
  const local = readLocal<RaidSession[]>(LOCAL_SESSIONS) || [];
  const merged = [next, ...local.filter((s) => s.id !== next.id)];
  writeLocal(LOCAL_SESSIONS, merged.slice(0, 200));
  return next;
}

export async function deleteTestSessions(): Promise<number> {
  const sessions = await listSessions();
  const tests = sessions.filter((s) => s.isTest);
  for (const session of tests) {
    await deleteSession(session.id);
  }
  return tests.length;
}

export async function deleteSession(id: string): Promise<boolean> {
  const redis = getRedis();
  if (redis) {
    const index = (await redis.get<RaidSessionSummary[]>(SESSIONS_INDEX_KEY)) || [];
    const clean = (Array.isArray(index) ? index : []).filter((s) => s.id !== id);
    await redis.set(SESSIONS_INDEX_KEY, clean);
    await redis.del(`${SESSION_KEY_PREFIX}${id}`);
    return true;
  }
  const local = readLocal<RaidSession[]>(LOCAL_SESSIONS) || [];
  const next = local.filter((s) => s.id !== id);
  writeLocal(LOCAL_SESSIONS, next);
  return next.length !== local.length;
}

/** Guarda (fusionando) nombres en español obtenidos de la API de Armory. */
export async function saveItemNameTranslations(entries: Record<number, string>): Promise<void> {
  const clean = normalizeItemNames(entries as unknown as Record<string, string>);
  if (Object.keys(clean).length === 0) return;
  try {
    const redis = getRedis();
    const stored = redis
      ? await redis.get<Record<string, string>>(ITEM_NAMES_KEY)
      : readLocal<Record<string, string>>(LOCAL_ITEM_NAMES);
    const existing = normalizeItemNames(stored);
    const merged: Record<string, string> = {};
    for (const [id, name] of Object.entries(existing)) merged[String(id)] = name;
    let changed = false;
    for (const [id, name] of Object.entries(clean)) {
      if (merged[String(id)] !== name) {
        merged[String(id)] = name;
        changed = true;
      }
    }
    if (!changed) return;
    if (redis) {
      await redis.set(ITEM_NAMES_KEY, merged);
    } else {
      writeLocal(LOCAL_ITEM_NAMES, merged);
    }
  } catch {
    // No bloquear la actualización de Armory si falla el guardado de traducciones.
  }
}
