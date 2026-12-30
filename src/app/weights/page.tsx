"use client";

import { useEffect, useState } from "react";
import { useCouncil } from "@/components/CouncilProvider";
import { CLASSES, STAT_NAMES } from "@/lib/game-data";
import type { AppConfig, ClassKey } from "@/lib/types";

const ALL_SPECS = (Object.keys(CLASSES) as ClassKey[]).flatMap((k) =>
  CLASSES[k].specs.map((s) => ({ key: s.key, label: `${CLASSES[k].label} · ${s.label}` })),
);

const EXTRA_STATS: Record<string, string> = { dps: "DPS de arma" };
const STAT_LABELS = { ...STAT_NAMES, ...EXTRA_STATS };

export default function WeightsPage() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const { council } = useCouncil();
  const [specKey, setSpecKey] = useState(ALL_SPECS[0].key);
  const [newStat, setNewStat] = useState("0");
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    fetch("/api/config").then((r) => r.json()).then(setConfig).catch(() => {});
  }, []);

  const weights = config?.specWeights[specKey] || {};

  function updateWeight(stat: string, value: string) {
    if (!config) return;
    const num = Number(value);
    const next = { ...weights };
    if (!Number.isFinite(num) || value === "") delete next[stat];
    else next[stat] = num;
    setConfig({ ...config, specWeights: { ...config.specWeights, [specKey]: next } });
  }

  function addStat() {
    if (!config || newStat in weights) return;
    updateWeight(newStat, "1");
  }

  async function save() {
    if (!config) return;
    setMessage(null);
    const res = await fetch("/api/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
    });
    const data = await res.json().catch(() => ({}));
    setMessage(res.ok
      ? { text: "Pesos guardados", ok: true }
      : { text: data.error || "Error al guardar", ok: false });
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">Pesos de stats</h1>
        <p className="mt-1 text-sm text-slate-400">
          Puntuación = Σ (stat del objeto × peso de tu spec) + DPS del arma × peso. Se usa para estimar mejoras
          cuando nadie tiene el objeto como BiS. Puedes ajustarlos a vuestra realidad de raid.
        </p>
      </div>

      <div className="card p-5">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs text-slate-400">Spec</label>
          <select className="input max-w-xs" value={specKey} onChange={(e) => setSpecKey(e.target.value)}>
            {ALL_SPECS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          {council && <button className="btn btn-primary" onClick={save}>Guardar pesos</button>}
          {message && (
            <span className={message.ok ? "text-xs text-emerald-400" : "text-xs text-red-400"}>
              {message.text}
            </span>
          )}
        </div>

        {config ? (
          <div className="mt-5 grid gap-2 sm:grid-cols-2 md:grid-cols-3">
            {Object.entries(weights).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map(([stat, value]) => (
              <div key={stat} className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2">
                <span className="text-xs text-slate-300">{STAT_LABELS[stat] || `Stat ${stat}`}</span>
                <input
                  type="number"
                  step="0.05"
                  disabled={!council}
                  className="w-20 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-right text-xs"
                  value={value}
                  onChange={(e) => updateWeight(stat, e.target.value)}
                />
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-500">Cargando...</p>
        )}

        {council && (
          <div className="mt-4 flex items-center gap-2">
            <select className="input max-w-xs" value={newStat} onChange={(e) => setNewStat(e.target.value)}>
              {Object.entries(STAT_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
            <button className="btn btn-secondary" onClick={addStat}>Añadir stat</button>
          </div>
        )}
      </div>
    </div>
  );
}
