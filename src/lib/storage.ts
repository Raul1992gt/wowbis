import fs from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";
import type { AppConfig, RosterState, WeightsConfig } from "./types";
import { CLASSES, defaultWeightsForSpec } from "./game-data";
import type { ClassKey } from "./types";

const ROSTER_KEY = "wowbis:roster";
const CONFIG_KEY = "wowbis:config";
const LOCAL_ROSTER = path.join(process.cwd(), "data", "roster.local.json");
const LOCAL_CONFIG = path.join(process.cwd(), "data", "config.local.json");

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
  const members = Array.isArray(state.members) ? state.members : [];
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
