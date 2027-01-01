import type { AddonPolicy, AddonWeights } from "./types";

export const DEFAULT_ADDON_WEIGHTS: AddonWeights = {
  bis: 100,
  deltaPct: 1,
  deltaPctCap: 30,
  progress: 10,
  sessionPerItem: 8,
  sessionValue: 6,
  tieEpsilon: 1,
  flaskBonus: 2,
  flaskMissingPenalty: 2,
  elixirBonus: 1,
  attendanceBonus: 0.5,
  punctualityBonus: 0.5,
  attitudeBonus: 0.5,
};

export const DEFAULT_ADDON_POLICY: AddonPolicy = {
  weights: DEFAULT_ADDON_WEIGHTS,
  requireFlask: false,
  countNaturalFlasksAnywhere: true,
  detectBuffs: true,
};

const WEIGHT_KEYS: (keyof AddonWeights)[] = [
  "bis",
  "deltaPct",
  "deltaPctCap",
  "progress",
  "sessionPerItem",
  "sessionValue",
  "tieEpsilon",
  "flaskBonus",
  "flaskMissingPenalty",
  "elixirBonus",
  "attendanceBonus",
  "punctualityBonus",
  "attitudeBonus",
];

function num(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : fallback;
}

/** Mezcla una política parcial (p. ej. de Redis) con los valores por defecto. */
export function normalizeAddonPolicy(raw: Partial<AddonPolicy> | undefined | null): AddonPolicy {
  const weights = { ...DEFAULT_ADDON_WEIGHTS };
  for (const key of WEIGHT_KEYS) {
    if (raw?.weights && raw.weights[key] !== undefined) {
      weights[key] = num(raw.weights[key], DEFAULT_ADDON_WEIGHTS[key]);
    }
  }
  return {
    weights,
    requireFlask: Boolean(raw?.requireFlask),
    countNaturalFlasksAnywhere: raw?.countNaturalFlasksAnywhere !== false,
    detectBuffs: raw?.detectBuffs !== false,
  };
}

export function getAddonPolicyFromConfig(config: { addonPolicy?: Partial<AddonPolicy> }): AddonPolicy {
  return normalizeAddonPolicy(config.addonPolicy);
}
