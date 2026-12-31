"use client";

import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { useCouncil } from "@/components/CouncilProvider";
import { CLASSES, defaultWeightsForSpec, STAT_NAMES } from "@/lib/game-data";
import type { AppConfig, ClassKey, WeightsConfig } from "@/lib/types";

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
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  function removeStat(stat: string) {
    if (!config) return;
    const next = { ...weights };
    delete next[stat];
    setConfig({ ...config, specWeights: { ...config.specWeights, [specKey]: next } });
  }

  async function importFile(file: File) {
    if (!config) return;
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      setMessage({ text: "El archivo no es un JSON válido", ok: false });
      return;
    }
    const root = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
    const raw = root && root.specWeights && typeof root.specWeights === "object" && !Array.isArray(root.specWeights)
      ? (root.specWeights as Record<string, unknown>)
      : root;
    if (!raw) {
      setMessage({ text: "El JSON debe ser un objeto de specs con sus pesos", ok: false });
      return;
    }

    const knownSpecs = new Set(ALL_SPECS.map((s) => s.key));
    const errors: string[] = [];
    const imported: WeightsConfig = {};

    for (const [key, value] of Object.entries(raw)) {
      if (!knownSpecs.has(key)) {
        errors.push(`Spec desconocida: "${key}"`);
        continue;
      }
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        errors.push(`"${key}" debe ser un objeto stat → peso`);
        continue;
      }
      const clean: Record<string, number> = {};
      for (const [stat, weight] of Object.entries(value as Record<string, unknown>)) {
        if (!(stat in STAT_LABELS)) {
          errors.push(`"${key}": stat desconocida "${stat}"`);
          continue;
        }
        const num = typeof weight === "number"
          ? weight
          : typeof weight === "string" && weight.trim() !== ""
            ? Number(weight)
            : NaN;
        if (!Number.isFinite(num)) {
          errors.push(`"${key}": peso no numérico para "${stat}"`);
          continue;
        }
        clean[stat] = num;
      }
      imported[key] = clean;
    }

    if (errors.length > 0) {
      const shown = errors.slice(0, 4).join("; ");
      const extra = errors.length > 4 ? ` y ${errors.length - 4} más` : "";
      setMessage({ text: `No se importó: ${shown}${extra}`, ok: false });
      return;
    }

    // Reemplaza todos los pesos actuales; las specs ausentes vuelven a los pesos por defecto.
    const specWeights: WeightsConfig = {};
    for (const spec of ALL_SPECS) {
      const fileWeights = imported[spec.key];
      specWeights[spec.key] = fileWeights && Object.keys(fileWeights).length > 0
        ? fileWeights
        : defaultWeightsForSpec(spec.key);
    }
    setConfig({ ...config, specWeights });
    const count = Object.keys(imported).length;
    setMessage({
      text: `Archivo importado (${count} ${count === 1 ? "spec" : "specs"}). Revisa y pulsa «Guardar pesos» para aplicarlo.`,
      ok: true,
    });
  }

  async function handleImportFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await importFile(file);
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
          {council && (
            <>
              <button className="btn btn-primary" onClick={save} disabled={!config}>Guardar pesos</button>
              <button className="btn btn-secondary" onClick={() => fileInputRef.current?.click()} disabled={!config}>
                Importar JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleImportFile}
              />
            </>
          )}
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
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    step="0.05"
                    disabled={!council}
                    className="w-20 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-right text-xs"
                    value={value}
                    onChange={(e) => updateWeight(stat, e.target.value)}
                  />
                  {council && (
                    <button
                      type="button"
                      className="rounded px-1.5 py-0.5 text-sm leading-none text-slate-500 hover:bg-red-950/50 hover:text-red-400"
                      title={`Quitar ${STAT_LABELS[stat] || `Stat ${stat}`}`}
                      aria-label={`Quitar ${STAT_LABELS[stat] || `Stat ${stat}`}`}
                      onClick={() => removeStat(stat)}
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-500">Cargando...</p>
        )}

        {council && (
          <>
            <div className="mt-4 flex items-center gap-2">
              <select className="input max-w-xs" value={newStat} onChange={(e) => setNewStat(e.target.value)}>
                {Object.entries(STAT_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
              <button className="btn btn-secondary" onClick={addStat}>Añadir stat</button>
            </div>
            <p className="mt-4 text-xs text-slate-500">
              Importar JSON sustituye todos los pesos actuales (las specs que no aparezcan en el archivo usarán los
              pesos por defecto). Formato:{" "}
              <code className="rounded bg-slate-950 px-1 py-0.5 text-slate-400">
                {`{"paladin-holy": {"3": 1, "5": 1.1, "dps": 1.2}, ...}`}
              </code>
              . Después de importar, pulsa «Guardar pesos».
            </p>
          </>
        )}
      </div>
    </div>
  );
}
