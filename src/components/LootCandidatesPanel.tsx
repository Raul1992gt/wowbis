"use client";

import { useState, type MouseEvent as ReactMouseEvent } from "react";
import ItemTooltip, { ItemIcon, type TooltipState } from "./ItemTooltip";
import { useCouncil } from "./CouncilProvider";
import { useLanguage } from "./LanguageProvider";
import { getSpecLabel, QUALITY_COLORS } from "@/lib/game-data";
import { SLOT_LABELS, type ItemIndexEntry, type RaidGroup } from "@/lib/types";
import type { Candidate, LootEvaluation } from "@/lib/loot";

const STATUS_META: Record<Candidate["status"], { label: string; cls: string }> = {
  bis: { label: "BiS", cls: "bg-purple-600/30 text-purple-200 border-purple-500/50" },
  upgrade: { label: "Mejora", cls: "bg-emerald-600/25 text-emerald-200 border-emerald-500/50" },
  equal: { label: "Igual", cls: "bg-slate-700/50 text-slate-300 border-slate-600" },
  downgrade: { label: "Baja", cls: "bg-red-600/20 text-red-300 border-red-500/40" },
  owned: { label: "BiS obtenido", cls: "bg-teal-600/20 text-teal-200 border-teal-500/40" },
  equipped: { label: "Ya lo lleva", cls: "bg-sky-600/20 text-sky-200 border-sky-500/40" },
  unusable: { label: "No usable", cls: "bg-slate-800 text-slate-500 border-slate-700" },
};

export default function LootCandidatesPanel({
  result,
  groups,
  onResultChange,
  onChanged,
  lockedGroupId,
}: {
  result: LootEvaluation;
  groups: RaidGroup[];
  onResultChange: (result: LootEvaluation) => void;
  /** Se llama tras marcar/desmarcar un objeto como recibido (para refrescar resúmenes). */
  onChanged?: () => void;
  /** Si viene de Botín de raid con un grupo seleccionado, la evaluación ya viene filtrada. */
  lockedGroupId?: string;
}) {
  const { council } = useCouncil();
  const { t } = useLanguage();
  const [showUnusable, setShowUnusable] = useState(false);
  const [roleFilter, setRoleFilter] = useState("all");
  const [groupScope, setGroupScope] = useState("all");
  const [busyMember, setBusyMember] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  function openTooltip(e: ReactMouseEvent<HTMLElement>, item: ItemIndexEntry, label?: string) {
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({ item, x: rect.left, y: rect.bottom, label });
  }

  const scopedGroup = lockedGroupId ? undefined : groups.find((g) => g.id === groupScope);
  const scopeIds = scopedGroup ? new Set(scopedGroup.memberIds) : null;

  const candidates = (result.candidates || []).filter((c) => {
    if (!showUnusable && c.status === "unusable") return false;
    if (roleFilter !== "all" && c.role !== roleFilter) return false;
    if (scopeIds && !scopeIds.has(c.memberId)) return false;
    return true;
  });

  async function toggleReceived(memberId: string, itemId: number) {
    if (!council) return;
    setBusyMember(memberId);
    try {
      const res = await fetch("/api/roster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toggleReceived: { memberId, itemId: String(itemId) } }),
      });
      if (res.ok) {
        const groupQuery =
          lockedGroupId && lockedGroupId !== "all"
            ? `&groupId=${encodeURIComponent(lockedGroupId)}`
            : "";
        const loot = await fetch(`/api/loot?itemId=${itemId}${groupQuery}`).then((r) => r.json());
        onResultChange(loot);
        onChanged?.();
      }
    } finally {
      setBusyMember(null);
    }
  }

  return (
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
          {!lockedGroupId && (
            <select
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs"
              value={groupScope}
              onChange={(e) => setGroupScope(e.target.value)}
              title="Ámbito de personajes a evaluar"
            >
              <option value="all">Todo el roster</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name} ({g.memberIds.length}/10)</option>
              ))}
            </select>
          )}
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
                        {meta.label}{c.isBis && c.status !== "bis" && c.status !== "owned" ? " · en BiS" : ""}
                      </span>
                      {c.status === "owned" && c.previouslyEquipped && (
                        <span
                          className="ml-1 rounded border border-teal-600/40 px-1.5 py-0.5 text-[10px] text-teal-300"
                          title="Se ha visto equipado en la Armory anteriormente"
                        >
                          visto equipado antes
                        </span>
                      )}
                      {c.received && (
                        <span className="ml-1 rounded border border-slate-600 px-1.5 py-0.5 text-[10px] text-slate-400">
                          recibido
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-slate-300">
                      {c.currentItem ? (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1.5 text-left hover:underline"
                          style={{ color: QUALITY_COLORS[c.currentItem.quality] }}
                          title="Ver detalles del objeto equipado"
                          onClick={(e) => openTooltip(e, c.currentItem!, `Equipado ahora · ${c.name}`)}
                        >
                          <ItemIcon
                            icon={c.currentItem.icon}
                            iconUrl={c.currentItem.iconUrl}
                            color={QUALITY_COLORS[c.currentItem.quality]}
                            size={16}
                          />
                          <span>{t(c.currentItem)}</span>
                          <span className="text-slate-500">(ilvl {c.currentItem.ilvl})</span>
                        </button>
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
                          disabled={busyMember === c.memberId}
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
      <ItemTooltip tooltip={tooltip} onClose={() => setTooltip(null)} />
    </div>
  );
}
