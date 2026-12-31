"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useCouncil } from "@/components/CouncilProvider";
import { useLanguage } from "@/components/LanguageProvider";
import { getSpecLabel, QUALITY_COLORS, STAT_NAMES } from "@/lib/game-data";
import { SLOT_LABELS, type ItemIndexEntry, type Member, type RaidGroup } from "@/lib/types";
import type { Candidate, LootEvaluation } from "@/lib/loot";

const STATUS_META: Record<Candidate["status"], { label: string; cls: string }> = {
  bis: { label: "BiS", cls: "bg-purple-600/30 text-purple-200 border-purple-500/50" },
  upgrade: { label: "Mejora", cls: "bg-emerald-600/25 text-emerald-200 border-emerald-500/50" },
  equal: { label: "Igual", cls: "bg-slate-700/50 text-slate-300 border-slate-600" },
  downgrade: { label: "Baja", cls: "bg-red-600/20 text-red-300 border-red-500/40" },
  equipped: { label: "Ya lo lleva", cls: "bg-sky-600/20 text-sky-200 border-sky-500/40" },
  unusable: { label: "No usable", cls: "bg-slate-800 text-slate-500 border-slate-700" },
};

export default function HomePage() {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<ItemIndexEntry[]>([]);
  const [item, setItem] = useState<ItemIndexEntry | null>(null);
  const [result, setResult] = useState<LootEvaluation | null>(null);
  const [roster, setRoster] = useState<Member[]>([]);
  const [groups, setGroups] = useState<RaidGroup[]>([]);
  const { council } = useCouncil();
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [showUnusable, setShowUnusable] = useState(false);
  const [roleFilter, setRoleFilter] = useState("all");
  const [groupScope, setGroupScope] = useState("all");
  const [error, setError] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/roster")
      .then((r) => r.json())
      .then((d) => {
        setRoster(d.members || []);
        setGroups(d.groups || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/items/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        const d = await res.json();
        setSuggestions(d.items || []);
      } catch {}
    }, 180);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [query]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setSuggestions([]);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const pickItem = useCallback(async (selected: ItemIndexEntry) => {
    setQuery(t(selected));
    setSuggestions([]);
    setItem(selected);
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/loot?itemId=${selected.id}`);
      if (!res.ok) throw new Error("No se pudo evaluar el objeto");
      setResult(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, [t]);

  const searchNow = useCallback(async () => {
    const q = query.trim();
    if (!q) return;
    if (suggestions[0]) return pickItem(suggestions[0]);
    try {
      const res = await fetch(`/api/items/search?q=${encodeURIComponent(q)}&limit=1`);
      const d = await res.json();
      if (d.items?.[0]) await pickItem(d.items[0]);
      else setError(`No se encontró ningún objeto para «${q}»`);
    } catch {
      setError("Error al buscar el objeto");
    }
  }, [query, suggestions, pickItem]);

  async function toggleReceived(memberId: string, itemId: number) {
    if (!council) return;
    const res = await fetch("/api/roster", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ toggleReceived: { memberId, itemId: String(itemId) } }),
    });
    if (res.ok) {
      const updated = await res.json();
      setRoster(updated.members);
      setGroups(updated.groups || []);
      const loot = await fetch(`/api/loot?itemId=${itemId}`).then((r) => r.json());
      setResult(loot);
    }
  }

  const scopedGroup = groups.find((g) => g.id === groupScope);
  const scopeIds = scopedGroup ? new Set(scopedGroup.memberIds) : null;

  const candidates = (result?.candidates || []).filter((c) => {
    if (!showUnusable && c.status === "unusable") return false;
    if (roleFilter !== "all" && c.role !== roleFilter) return false;
    if (scopeIds && !scopeIds.has(c.memberId)) return false;
    return true;
  });

  const bisCount = candidates.filter((c) => c.status === "bis" && !c.received).length;
  const upgradeCount = candidates.filter((c) => c.status === "upgrade" && !c.received).length;

  return (
    <div className="space-y-6">
      <div className="card p-5">
        <h1 className="text-xl font-bold text-slate-100">¿Quién quiere este drop?</h1>
        <p className="mt-1 text-sm text-slate-400">
          Busca por nombre o ID. Cruza BiS (WowSims), equipo actual (Armory) y mejora estimada por pesos de spec.
        </p>
        <div ref={boxRef} className="relative mt-4 max-w-xl">
          <input
            className="input pr-24 text-base"
            placeholder="Ej. Tempestwing Circlet o 278280..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") searchNow();
            }}
          />
          <button
            className="btn btn-primary absolute right-1 top-1/2 -translate-y-1/2"
            onClick={searchNow}
          >
            Buscar
          </button>
          {suggestions.length > 0 && (
            <div className="absolute z-20 mt-1 max-h-80 w-full overflow-auto rounded-lg border border-slate-700 bg-slate-900 shadow-2xl">
              {suggestions.map((s) => (
                <button
                  key={s.id}
                  onClick={() => pickItem(s)}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-slate-800"
                >
                  <span style={{ color: QUALITY_COLORS[s.quality] || "#fff" }}>{t(s)}</span>
                  <span className="shrink-0 text-xs text-slate-500">
                    {s.slots.map((sl) => SLOT_LABELS[sl]).join("/")} · ilvl {s.ilvl} · #{s.id}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
      </div>

      {item && (
        <div className="card p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-xl">
                  🛡️
                </div>
                <div>
                  <h2 className="text-lg font-bold" style={{ color: QUALITY_COLORS[item.quality] || "#fff" }}>
                    {t(item)}
                  </h2>
                  <p className="text-xs text-slate-400">
                    #{item.id} · {item.slots.map((s) => SLOT_LABELS[s]).join(" / ")} · ilvl {item.ilvl} · req. lvl {item.reqLvl}
                    {item.setName ? ` · Set: ${item.setName}` : ""}
                  </p>
                </div>
              </div>
              {Object.keys(item.stats).length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {Object.entries(item.stats).map(([k, v]) => (
                    <span key={k} className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-xs text-slate-300">
                      {STAT_NAMES[k] || `Stat ${k}`} +{v}
                    </span>
                  ))}
                  {item.dps > 0 && (
                    <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-xs text-slate-300">
                      DPS {item.dps.toFixed(1)} · Vel {item.weaponSpeed}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="flex gap-2 text-center text-sm">
              <div className="rounded-lg border border-purple-500/40 bg-purple-500/10 px-4 py-2">
                <div className="text-xl font-bold text-purple-300">{bisCount}</div>
                <div className="text-xs text-purple-200/70">BiS</div>
              </div>
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2">
                <div className="text-xl font-bold text-emerald-300">{upgradeCount}</div>
                <div className="text-xs text-emerald-200/70">Mejoras</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {result && (
        <div className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold text-slate-200">Candidatos ({candidates.length})</h3>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={showUnusable}
                  onChange={(e) => setShowUnusable(e.target.checked)}
                  className="accent-amber-500"
                />
                Mostrar no usables
              </label>
              <select
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs"
                value={groupScope}
                onChange={(e) => setGroupScope(e.target.value)}
                title="Ámbito de personajes a evaluar"
              >
                <option value="all">Todo el roster (20/40)</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name} ({g.memberIds.length}/10)</option>
                ))}
              </select>
              <select
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
              >
                <option value="all">Todos los roles</option>
                <option value="tank">Tank</option>
                <option value="heal">Heal</option>
                <option value="melee">Melee</option>
                <option value="ranged">Ranged</option>
              </select>
            </div>
          </div>

          {candidates.length === 0 ? (
            <p className="text-sm text-slate-500">Nadie coincide con los filtros.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Jugador</th>
                    <th className="py-2 pr-3">Estado</th>
                    <th className="py-2 pr-3">Equipado ahora</th>
                    <th className="py-2 pr-3 text-right">Delta</th>
                    <th className="py-2 pr-3">Nota</th>
                    {council && <th className="py-2">Recibido</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {candidates.map((c) => {
                    const meta = STATUS_META[c.status];
                    return (
                      <tr key={c.memberId} className={c.received ? "opacity-50" : ""}>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-100">{c.name}</div>
                          <div className="text-xs text-slate-500">{getSpecLabel(c.classKey, c.specKey)}</div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className={`inline-flex rounded border px-2 py-0.5 text-xs font-medium ${meta.cls}`}>
                            {meta.label}{c.isBis && c.status !== "bis" ? " · en BiS" : ""}
                          </span>
                          {c.received && (
                            <span className="ml-1 rounded border border-slate-600 px-1.5 py-0.5 text-[10px] text-slate-400">
                              recibido
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-300">
                          {c.currentItem ? (
                            <span style={{ color: QUALITY_COLORS[c.currentItem.quality] }}>
                              {t(c.currentItem)} <span className="text-slate-500">(ilvl {c.currentItem.ilvl})</span>
                            </span>
                          ) : (
                            <span className="text-slate-500">Hueco ({SLOT_LABELS[c.currentSlot]})</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-right text-xs">
                          {c.usable ? (
                            <span className={c.delta > 0 ? "text-emerald-400" : c.delta < 0 ? "text-red-400" : "text-slate-400"}>
                              {c.delta > 0 ? "+" : ""}{c.delta} ({c.deltaPct > 0 ? "+" : ""}{c.deltaPct}%)
                            </span>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-500">
                          {c.unusableReason || c.note || (c.bisSlot ? `BiS en ${SLOT_LABELS[c.bisSlot]}` : "")}
                        </td>
                        {council && (
                          <td className="py-2.5">
                            <button
                              className="btn btn-secondary text-xs"
                              onClick={() => toggleReceived(c.memberId, result.item.id)}
                            >
                              {c.received ? "Desmarcar" : "Marcar"}
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-4 text-xs text-slate-500">
            El BiS marcado en WowSims manda. La puntuación de mejora usa pesos por spec editables en «Pesos»;
            no sustituye a una simulación.
          </p>
        </div>
      )}

      {loading && <p className="text-sm text-slate-400">Evaluando...</p>}
    </div>
  );
}
