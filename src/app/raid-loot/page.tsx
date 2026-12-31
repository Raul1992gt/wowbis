"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import LootCandidatesPanel from "@/components/LootCandidatesPanel";
import ItemTooltip, { ItemIcon, type TooltipState } from "@/components/ItemTooltip";
import { useLanguage } from "@/components/LanguageProvider";
import { QUALITY_COLORS } from "@/lib/game-data";
import {
  SLOT_LABELS,
  type ItemIndexEntry,
  type RaidGroup,
  type RaidLootCandidateSummary,
  type RaidLootItem,
  type RaidLootZoneInfo,
  type RaidLootZoneResponse,
} from "@/lib/types";
import type { LootEvaluation } from "@/lib/loot";

const FEATURED_ZONE_IDS = [16597, 2159, 16871];

interface SelectedEntry {
  item: ItemIndexEntry;
  bossName: string;
  top: RaidLootCandidateSummary[];
  wantedCount: number;
}

function summarizeEvaluation(result: LootEvaluation): RaidLootItem {
  const interested = result.candidates.filter(
    (c) => c.usable && !c.received && (c.status === "bis" || c.status === "upgrade")
  );
  const top: RaidLootCandidateSummary[] = interested.slice(0, 5).map((c) => ({
    memberId: c.memberId,
    name: c.name,
    classKey: c.classKey,
    specKey: c.specKey,
    status: c.status,
    delta: c.delta,
    deltaPct: c.deltaPct,
    received: c.received,
  }));
  return {
    item: result.item,
    bisCount: interested.filter((c) => c.status === "bis").length,
    upgradeCount: interested.filter((c) => c.status === "upgrade").length,
    wantedCount: interested.length,
    top,
  };
}

function extractIds(text: string): number[] {
  const ids = new Set<number>();
  for (const re of [/item[=/](\d+)/gi, /item:(\d+)/gi, /\b(\d{2,7})\b/g]) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > 0) ids.add(n);
    }
  }
  return [...ids].slice(0, 50);
}

export default function RaidLootPage() {
  const { t } = useLanguage();
  const [zones, setZones] = useState<RaidLootZoneInfo[]>([]);
  const [loadingZones, setLoadingZones] = useState(true);
  const [zoneId, setZoneId] = useState<number | null>(null);
  const [zoneData, setZoneData] = useState<RaidLootZoneResponse | null>(null);
  const [loadingZone, setLoadingZone] = useState(false);
  const [groups, setGroups] = useState<RaidGroup[]>([]);
  const [rosterCount, setRosterCount] = useState(0);
  const [groupId, setGroupId] = useState("all");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Record<number, SelectedEntry>>({});
  const [evaluatedId, setEvaluatedId] = useState<number | null>(null);
  const [evaluation, setEvaluation] = useState<LootEvaluation | null>(null);
  const [loadingEval, setLoadingEval] = useState(false);
  const [error, setError] = useState("");
  const [pastedInput, setPastedInput] = useState("");
  const [pastedItems, setPastedItems] = useState<RaidLootItem[]>([]);
  const [pasteBusy, setPasteBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const evalRequest = useRef(0);
  const zoneRequest = useRef(0);
  const lastZoneRef = useRef<number | null>(null);

  function openTooltip(e: ReactMouseEvent<HTMLElement>, item: ItemIndexEntry, label?: string) {
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({ item, x: rect.left, y: rect.bottom, label });
  }

  const urlFor = (id: number, group: string) => {
    const params = new URLSearchParams();
    params.set("zone", String(id));
    if (group !== "all") params.set("group", group);
    return `${window.location.pathname}?${params.toString()}`;
  };

  const groupQueryFor = (group: string) =>
    group !== "all" ? `&groupId=${encodeURIComponent(group)}` : "";

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/raid-loot")
        .then((r) => r.json())
        .catch(() => ({ zones: [] })),
      fetch("/api/roster")
        .then((r) => r.json())
        .catch(() => ({ groups: [] })),
    ]).then(([lootPayload, rosterPayload]) => {
      if (cancelled) return;
      const list: RaidLootZoneInfo[] = lootPayload.zones || [];
      const groupList: RaidGroup[] = rosterPayload.groups || [];
      setZones(list);
      setGroups(groupList);
      setRosterCount(rosterPayload.members?.length || 0);
      const params = new URLSearchParams(window.location.search);
      const fromUrl = Number(params.get("zone"));
      const fromGroup = params.get("group");
      const initial =
        list.find((z) => z.id === fromUrl)?.id ??
        list.find((z) => z.id === 16597)?.id ??
        list[0]?.id;
      if (initial) setZoneId(initial);
      if (fromGroup && groupList.some((g) => g.id === fromGroup)) setGroupId(fromGroup);
      setLoadingZones(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadZone = useCallback(
    async (id: number, reset: boolean) => {
      const req = ++zoneRequest.current;
      setLoadingZone(true);
      setError("");
      try {
        const res = await fetch(`/api/raid-loot?zoneId=${id}${groupQueryFor(groupId)}`);
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || "Error al cargar el botín");
        if (zoneRequest.current !== req) return;
        const data = d as RaidLootZoneResponse;
        setZoneData(data);
        if (reset) {
          setExpanded(new Set(data.bosses[0] ? [data.bosses[0].key] : []));
          setEvaluatedId(null);
          setEvaluation(null);
          setSelected({});
        } else {
          setSelected((prev) => {
            const fresh = new Map<number, RaidLootItem>();
            for (const boss of data.bosses) for (const item of boss.items) fresh.set(item.item.id, item);
            const next = { ...prev };
            for (const key of Object.keys(next)) {
              const idNum = Number(key);
              const found = fresh.get(idNum);
              if (found) next[idNum] = { ...next[idNum], top: found.top, wantedCount: found.wantedCount };
            }
            return next;
          });
        }
      } catch (e) {
        if (zoneRequest.current !== req) return;
        setError(e instanceof Error ? e.message : "Error");
        if (reset) setZoneData(null);
      } finally {
        if (zoneRequest.current === req) setLoadingZone(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groupId]
  );

  useEffect(() => {
    if (zoneId == null) return;
    const zoneChanged = lastZoneRef.current !== zoneId;
    lastZoneRef.current = zoneId;
    loadZone(zoneId, zoneChanged);
  }, [zoneId, groupId, loadZone]);

  // Al cambiar de grupo, cerrar la evaluación abierta (se recalcula con el nuevo ámbito).
  useEffect(() => {
    evalRequest.current++;
    setEvaluatedId(null);
    setEvaluation(null);
    setLoadingEval(false);
  }, [groupId]);

  function selectZone(id: number) {
    if (id === zoneId) return;
    setZoneId(id);
    window.history.replaceState(null, "", urlFor(id, groupId));
  }

  async function refreshPastedItems(targetGroup: string, items: RaidLootItem[]) {
    if (items.length === 0) return;
    try {
      const query = groupQueryFor(targetGroup);
      const evaluations = await Promise.all(
        items.map((x) =>
          fetch(`/api/loot?itemId=${x.item.id}${query}`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        )
      );
      const next: RaidLootItem[] = [];
      for (const ev of evaluations) if (ev) next.push(summarizeEvaluation(ev as LootEvaluation));
      if (next.length > 0) setPastedItems(next);
    } catch {}
  }

  function selectGroup(id: string) {
    if (id === groupId) return;
    setGroupId(id);
    if (zoneId != null) window.history.replaceState(null, "", urlFor(zoneId, id));
    if (pastedItems.length > 0) refreshPastedItems(id, pastedItems);
  }

  function toggleBoss(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function expandAll() {
    setExpanded(new Set((zoneData?.bosses || []).map((b) => b.key)));
  }

  function collapseAll() {
    setExpanded(new Set());
  }

  function toggleSelected(entry: RaidLootItem, bossName: string) {
    setSelected((prev) => {
      const next = { ...prev };
      if (next[entry.item.id]) delete next[entry.item.id];
      else {
        next[entry.item.id] = {
          item: entry.item,
          bossName,
          top: entry.top,
          wantedCount: entry.wantedCount,
        };
      }
      return next;
    });
  }

  async function evaluateItem(itemId: number) {
    if (evaluatedId === itemId) {
      evalRequest.current++;
      setEvaluatedId(null);
      setEvaluation(null);
      setLoadingEval(false);
      return;
    }
    const req = ++evalRequest.current;
    setEvaluatedId(itemId);
    setEvaluation(null);
    setLoadingEval(true);
    setError("");
    try {
      const res = await fetch(`/api/loot?itemId=${itemId}${groupQueryFor(groupId)}`);
      if (!res.ok) throw new Error("No se pudo evaluar el objeto");
      const data = (await res.json()) as LootEvaluation;
      if (evalRequest.current !== req) return;
      setEvaluation(data);
    } catch (e) {
      if (evalRequest.current === req) {
        setError(e instanceof Error ? e.message : "Error");
        setEvaluatedId(null);
        setEvaluation(null);
      }
    } finally {
      if (evalRequest.current === req) setLoadingEval(false);
    }
  }

  function applyEvaluation(result: LootEvaluation) {
    setEvaluation(result);
    const summary = summarizeEvaluation(result);
    setPastedItems((prev) => prev.map((x) => (x.item.id === summary.item.id ? summary : x)));
    setSelected((prev) =>
      prev[summary.item.id]
        ? {
            ...prev,
            [summary.item.id]: {
              ...prev[summary.item.id],
              top: summary.top,
              wantedCount: summary.wantedCount,
            },
          }
        : prev
    );
  }

  async function addPasted() {
    const text = pastedInput.trim();
    if (!text) return;
    const ids = extractIds(text);
    if (ids.length === 0) {
      setError("No se encontró ningún id de objeto en el texto.");
      return;
    }
    setPasteBusy(true);
    setError("");
    try {
      const lookupRes = await fetch("/api/items/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const lookup = await lookupRes.json();
      const items: ItemIndexEntry[] = lookup.items || [];
      if (items.length === 0) throw new Error("Ninguno de esos ids está en el índice de objetos.");
      const query = groupQueryFor(groupId);
      const evaluations = await Promise.all(
        items.map((it) =>
          fetch(`/api/loot?itemId=${it.id}${query}`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        )
      );
      const summaries: RaidLootItem[] = [];
      for (const ev of evaluations) if (ev) summaries.push(summarizeEvaluation(ev as LootEvaluation));
      if (summaries.length === 0) throw new Error("No se pudo evaluar ninguno de los objetos.");
      setPastedItems((prev) => {
        const map = new Map(prev.map((x) => [x.item.id, x]));
        for (const s of summaries) map.set(s.item.id, s);
        return [...map.values()];
      });
      setPastedInput("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al añadir objetos");
    } finally {
      setPasteBusy(false);
    }
  }

  const selectedList = Object.values(selected);
  const selectedCount = selectedList.length;

  function summaryLine(entry: { top: RaidLootCandidateSummary[]; wantedCount: number }): string {
    if (entry.top.length === 0) return "nadie lo necesita ahora";
    const shown = entry.top
      .slice(0, 5)
      .map((c) => `${c.name} (${c.status === "bis" ? "BiS" : `Mejora +${c.deltaPct}%`})`);
    const more = entry.wantedCount > shown.length ? `, +${entry.wantedCount - shown.length} más` : "";
    return shown.join(", ") + more;
  }

  async function copySummary() {
    const header = `Botín — ${zoneData?.zone.name || "WoWBis"}`;
    const lines = selectedList.map(
      (e) => `• [${e.bossName}] ${t(e.item)} → ${summaryLine(e)}`
    );
    try {
      await navigator.clipboard.writeText([header, "", ...lines].join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("No se pudo copiar el resumen");
    }
  }

  function renderLootItem(entry: RaidLootItem, bossName: string) {
    const item = entry.item;
    const color = QUALITY_COLORS[item.quality] || "#fff";
    const isSelected = Boolean(selected[item.id]);
    const isEval = evaluatedId === item.id;
    return (
      <div
        key={item.id}
        className={`rounded-lg border p-3 ${
          isEval ? "border-amber-500/60 bg-slate-900" : "border-slate-800 bg-slate-950/40"
        }`}
      >
        <div className="flex flex-wrap items-start gap-3">
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => toggleSelected(entry, bossName)}
            title="Marcar como objeto caído (para el resumen de la noche)"
            className="mt-1.5 accent-amber-500"
          />
          <button
            type="button"
            className="rounded transition hover:ring-2 hover:ring-amber-500/50"
            title="Ver detalles del objeto"
            onClick={(e) => openTooltip(e, item, bossName)}
          >
            <ItemIcon icon={item.icon} iconUrl={item.iconUrl} color={color} size={32} />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="font-medium hover:underline"
                style={{ color }}
                title="Ver detalles del objeto"
                onClick={(e) => openTooltip(e, item, bossName)}
              >
                {t(item)}
              </button>
              <span className="text-[11px] text-slate-500">
                {item.slots.map((s) => SLOT_LABELS[s]).join("/")} · ilvl {item.ilvl} · #{item.id}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              {entry.bisCount > 0 && (
                <span className="rounded border border-purple-500/50 bg-purple-500/10 px-1.5 py-0.5 text-purple-200">
                  {entry.bisCount} BiS
                </span>
              )}
              {entry.upgradeCount > 0 && (
                <span className="rounded border border-emerald-500/50 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-200">
                  {entry.upgradeCount} {entry.upgradeCount === 1 ? "mejora" : "mejoras"}
                </span>
              )}
              {entry.wantedCount === 0 && (
                <span className="text-slate-500">Nadie lo necesita ahora</span>
              )}
              {entry.top.length > 0 && (
                <span className="text-slate-400">
                  {entry.top.slice(0, 3).map((c, i) => (
                    <span key={c.memberId}>
                      {i > 0 && ", "}
                      <span className={c.status === "bis" ? "text-purple-300" : "text-emerald-300"}>
                        {c.name}
                      </span>
                      <span className="text-slate-500">
                        {" "}
                        ({c.status === "bis" ? "BiS" : `${c.deltaPct > 0 ? "+" : ""}${c.deltaPct}%`})
                      </span>
                    </span>
                  ))}
                  {entry.wantedCount > 3 && (
                    <span className="text-slate-500"> +{entry.wantedCount - 3}</span>
                  )}
                </span>
              )}
            </div>
          </div>
          <button
            className="btn btn-secondary text-xs"
            onClick={() => evaluateItem(item.id)}
          >
            {isEval ? "Cerrar" : "Evaluar"}
          </button>
        </div>
        {isEval && loadingEval && <p className="mt-2 text-xs text-slate-400">Evaluando...</p>}
        {isEval && evaluation && (
          <div className="mt-3">
            <LootCandidatesPanel
              result={evaluation}
              groups={groups}
              lockedGroupId={groupId !== "all" ? groupId : undefined}
              onResultChange={applyEvaluation}
              onChanged={() => {
                if (zoneId != null) loadZone(zoneId, false);
              }}
            />
          </div>
        )}
      </div>
    );
  }

  const featured = FEATURED_ZONE_IDS.map((id) => zones.find((z) => z.id === id)).filter(
    (z): z is RaidLootZoneInfo => Boolean(z)
  );
  const featuredIds = new Set(featured.map((z) => z.id));
  const otherZones = zones.filter((z) => !featuredIds.has(z.id));
  const zoneTotalItems = zoneData
    ? new Set(zoneData.bosses.flatMap((b) => b.items.map((i) => i.item.id))).size
    : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Botín de raid</h1>
        <p className="mt-1 text-sm text-slate-400">
          Elige raid y jefe para ver qué objetos caen y quién los quiere: cruza BiS, equipo actual,
          pesos de spec y objetos ya recibidos.
        </p>
      </div>

      {error && (
        <p className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
          {error}
        </p>
      )}

      <div className="card p-4">
        {loadingZones ? (
          <p className="text-sm text-slate-400">Cargando zonas...</p>
        ) : zones.length === 0 ? (
          <p className="text-sm text-slate-500">
            No hay datos de botín. Ejecuta <code>node scripts/build-items-index.mjs</code> para generarlos.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {featured.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => selectZone(z.id)}
                  className={`rounded-lg border px-3 py-1.5 text-sm transition ${
                    zoneId === z.id
                      ? "border-amber-500/60 bg-amber-500/15 text-amber-200"
                      : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {z.name} <span className="text-[11px] text-slate-500">({z.itemCount})</span>
                </button>
              ))}
              <select
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-300"
                value={zoneId != null && !featuredIds.has(zoneId) ? String(zoneId) : ""}
                onChange={(e) => {
                  if (e.target.value) selectZone(Number(e.target.value));
                }}
                title="Otras zonas con botín"
              >
                <option value="">Otra zona ({otherZones.length})...</option>
                {otherZones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name} ({z.itemCount})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
              <label
                htmlFor="raid-group-filter"
                className="text-xs font-medium uppercase tracking-wide text-slate-500"
              >
                Filtrar por grupo
              </label>
              <select
                id="raid-group-filter"
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
                value={groupId}
                onChange={(e) => selectGroup(e.target.value)}
              >
                <option value="all">Todos ({rosterCount})</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.memberIds.length}/10)
                  </option>
                ))}
              </select>
              {groupId !== "all" && (
                <span className="text-xs text-amber-300">
                  Mostrando solo {groups.find((g) => g.id === groupId)?.name || "el grupo seleccionado"}
                </span>
              )}
              {groups.length === 0 && (
                <span className="text-xs text-slate-500">
                  Aún no hay grupos de 10 creados.
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {selectedCount > 0 && (
        <div className="card border-amber-500/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-amber-300">
              Botín de la noche ({selectedCount})
            </h2>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary text-xs" onClick={copySummary}>
                {copied ? "¡Copiado!" : "Copiar para Discord"}
              </button>
              <button className="btn btn-secondary text-xs" onClick={() => setSelected({})}>
                Vaciar
              </button>
            </div>
          </div>
          <ul className="mt-3 space-y-1 text-xs text-slate-300">
            {selectedList.map((entry) => (
              <li key={entry.item.id}>
                <span className="text-slate-500">{entry.bossName} ·</span>{" "}
                <span style={{ color: QUALITY_COLORS[entry.item.quality] || "#fff" }}>
                  {t(entry.item)}
                </span>{" "}
                <span className="text-slate-500">→</span> {summaryLine(entry)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {zoneData && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              {zoneData.zone.name}: {zoneData.bosses.length} jefes/grupos · {zoneTotalItems} objetos
              equipables con drop conocido
            </p>
            <div className="flex gap-2">
              <button className="btn-ghost text-xs" onClick={expandAll}>Expandir todos</button>
              <button className="btn-ghost text-xs" onClick={collapseAll}>Contraer todos</button>
            </div>
          </div>

          {loadingZone && !zoneData ? (
            <p className="text-sm text-slate-400">Cargando botín...</p>
          ) : (
            zoneData.bosses.map((boss) => {
              const open = expanded.has(boss.key);
              const wanted = boss.items.filter((i) => i.wantedCount > 0).length;
              return (
                <div key={boss.key} className="card overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleBoss(boss.key)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left hover:bg-slate-800/40"
                  >
                    <span className="font-semibold text-slate-100">{boss.name}</span>
                    <span className="flex items-center gap-2 text-xs text-slate-400">
                      <span>{boss.items.length} objetos</span>
                      {wanted > 0 && (
                        <span className="rounded bg-amber-500/15 px-2 py-0.5 text-amber-300">
                          {wanted} deseados
                        </span>
                      )}
                      <span>{open ? "▾" : "▸"}</span>
                    </span>
                  </button>
                  {open && (
                    <div className="space-y-2 border-t border-slate-800 p-3">
                      {boss.items.map((entry) => renderLootItem(entry, boss.name))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      <div className="card p-5">
        <h2 className="font-semibold text-slate-200">Pegar botín (ids o enlaces)</h2>
        <p className="mt-1 text-xs text-slate-500">
          Para objetos que no aparezcan en la tabla de drops o para pegar la lista real de la raid.
          Acepta <code>item:278280</code>, enlaces de Wowhead o ids sueltos.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            className="input min-w-[240px] flex-1"
            placeholder="Ej. item:278280, https://www.wowhead.com/forever/item=280065 ..."
            value={pastedInput}
            onChange={(e) => setPastedInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") addPasted();
            }}
          />
          <button className="btn btn-secondary text-xs" onClick={addPasted} disabled={pasteBusy}>
            {pasteBusy ? "Buscando..." : "Añadir"}
          </button>
          {pastedItems.length > 0 && (
            <button className="btn-ghost text-xs" onClick={() => setPastedItems([])}>
              Vaciar lista
            </button>
          )}
        </div>
        {pastedItems.length > 0 && (
          <div className="mt-3 space-y-2">
            {pastedItems.map((entry) => renderLootItem(entry, "Lista pegada"))}
          </div>
        )}
      </div>

      <ItemTooltip tooltip={tooltip} onClose={() => setTooltip(null)} />
    </div>
  );
}
