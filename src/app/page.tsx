"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import LootCandidatesPanel from "@/components/LootCandidatesPanel";
import { useLanguage } from "@/components/LanguageProvider";
import ItemTooltip, { ItemIcon, type TooltipState } from "@/components/ItemTooltip";
import { getSpecLabel, QUALITY_COLORS, STAT_NAMES } from "@/lib/game-data";
import { SLOT_LABELS, type ItemIndexEntry, type RaidGroup } from "@/lib/types";
import type { LootEvaluation } from "@/lib/loot";

export default function HomePage() {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<ItemIndexEntry[]>([]);
  const [item, setItem] = useState<ItemIndexEntry | null>(null);
  const [result, setResult] = useState<LootEvaluation | null>(null);
  const [groups, setGroups] = useState<RaidGroup[]>([]);
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const deepLinkDone = useRef(false);

  function openTooltip(e: ReactMouseEvent<HTMLElement>, target: ItemIndexEntry, label?: string) {
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({ item: target, x: rect.left, y: rect.bottom, label });
  }

  useEffect(() => {
    fetch("/api/roster")
      .then((r) => r.json())
      .then((d) => {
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

  // Enlace compartido /?member=kim-jongcura abre la página de mejoras del personaje.
  useEffect(() => {
    const member = new URLSearchParams(window.location.search).get("member");
    if (member) {
      window.location.replace(`/mejoras?member=${encodeURIComponent(member)}`);
    }
  }, []);

  // Enlace directo /?item=278280 para compartir un objeto por Discord.
  useEffect(() => {
    if (deepLinkDone.current) return;
    const params = new URLSearchParams(window.location.search);
    const id = Number(params.get("item"));
    if (!Number.isFinite(id) || id <= 0) return;
    deepLinkDone.current = true;
    fetch(`/api/items/lookup?ids=${id}`)
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => {
        if (d.items?.[0]) pickItem(d.items[0]);
      })
      .catch(() => {});
  }, [pickItem]);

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

  const bisCount = (result?.candidates || []).filter((c) => c.status === "bis" && !c.received).length;
  const upgradeCount = (result?.candidates || []).filter((c) => c.status === "upgrade" && !c.received).length;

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
                <button
                  type="button"
                  className="rounded-lg transition hover:ring-2 hover:ring-amber-500/50"
                  title="Ver detalles del objeto"
                  onClick={(e) => openTooltip(e, item, "Objeto buscado")}
                >
                  <ItemIcon
                    icon={item.icon}
                    iconUrl={item.iconUrl}
                    color={QUALITY_COLORS[item.quality] || "#fff"}
                    size={48}
                  />
                </button>
                <div>
                  <button
                    type="button"
                    className="text-left"
                    title="Ver detalles del objeto"
                    onClick={(e) => openTooltip(e, item, "Objeto buscado")}
                  >
                    <h2 className="text-lg font-bold hover:underline" style={{ color: QUALITY_COLORS[item.quality] || "#fff" }}>
                      {t(item)}
                    </h2>
                  </button>
                  <p className="text-xs text-slate-400">
                    #{item.id} · {item.slots.map((s) => SLOT_LABELS[s]).join(" / ")} · ilvl {item.ilvl} · req. lvl {item.reqLvl}
                    {item.setName ? ` · Set: ${item.setName}` : ""}
                  </p>
                  {item.drops && item.drops.length > 0 && (
                    <p className="mt-1 text-xs text-slate-400">
                      Cae en:{" "}
                      {item.drops.map((d, idx) => (
                        <span key={`${d.zoneId}-${d.boss}`}>
                          {idx > 0 && ", "}
                          <Link
                            href={`/raid-loot?zone=${d.zoneId}`}
                            className="text-amber-400 hover:underline"
                          >
                            {d.boss}
                          </Link>
                          <span className="text-slate-500"> · {d.zone}</span>
                        </span>
                      ))}
                    </p>
                  )}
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
        <LootCandidatesPanel result={result} groups={groups} onResultChange={setResult} />
      )}

      {loading && <p className="text-sm text-slate-400">Evaluando...</p>}

      <p className="text-xs text-slate-500">
        ¿Buscas qué cae en un jefe? Prueba <Link href="/raid-loot" className="text-amber-400 hover:underline">Botín de raid</Link>{" "}
        o mira tus <Link href="/mejoras" className="text-amber-400 hover:underline">mejoras pendientes</Link>.
      </p>

      <ItemTooltip tooltip={tooltip} onClose={() => setTooltip(null)} />
    </div>
  );
}
