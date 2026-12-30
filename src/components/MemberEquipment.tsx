"use client";

import { useEffect, useState, type MouseEvent } from "react";
import ItemTooltip, { ItemIcon, type TooltipState } from "./ItemTooltip";
import { QUALITY_COLORS } from "@/lib/game-data";
import { SLOTS, SLOT_LABELS, type ItemIndexEntry, type Member, type Slot } from "@/lib/types";

/** Carga los datos del índice local para todos los objetos referenciados por los miembros. */
export function useItemMap(members: Member[]): Record<number, ItemIndexEntry> {
  const [itemMap, setItemMap] = useState<Record<number, ItemIndexEntry>>({});
  const idsKey = members
    .flatMap((m) => [
      ...Object.values(m.bis || {}).map((e) => e?.id),
      ...Object.values(m.current || {}).map((e) => e?.id),
      ...(m.received || []).map(Number),
    ])
    .filter((id) => Number(id) > 0)
    .sort((a, b) => a - b)
    .join(",");

  useEffect(() => {
    if (!idsKey) {
      setItemMap({});
      return;
    }
    let cancelled = false;
    fetch(`/api/items/lookup?ids=${idsKey}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) setItemMap(Object.fromEntries((d.items || []).map((i: ItemIndexEntry) => [i.id, i])));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [idsKey]);

  return itemMap;
}

export function MemberEquipment({
  member,
  itemMap,
}: {
  member: Member;
  itemMap: Record<number, ItemIndexEntry>;
}) {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const getItemById = (id: number) => itemMap[id];

  function openTooltip(e: MouseEvent<HTMLElement>, item: ItemIndexEntry, label?: string) {
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({ item, x: rect.left, y: rect.bottom, label });
  }

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-slate-500">
            <tr>
              <th className="pb-2 pr-3">Slot</th>
              <th className="pb-2 pr-3">Equipado ahora</th>
              <th className="pb-2">BiS (WowSims)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {SLOTS.map((slot: Slot) => {
              const cur = member.current[slot] ? getItemById(member.current[slot]!.id) : undefined;
              const bis = member.bis[slot] ? getItemById(member.bis[slot]!.id) : undefined;
              const missing = bis && cur?.id !== bis.id;
              return (
                <tr key={slot}>
                  <td className="py-1.5 pr-3 text-slate-500">{SLOT_LABELS[slot]}</td>
                  <td className="py-1.5 pr-3">
                    {cur ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 text-left hover:underline"
                        style={{ color: QUALITY_COLORS[cur.quality] }}
                        onClick={(e) => openTooltip(e, cur, `Equipado ahora · ${member.charName}`)}
                      >
                        <ItemIcon icon={cur.icon} color={QUALITY_COLORS[cur.quality]} size={16} />
                        <span>{cur.name}</span>
                        <span className="opacity-70">(ilvl {cur.ilvl})</span>
                      </button>
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                  </td>
                  <td className="py-1.5">
                    {bis ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 text-left hover:underline"
                        style={{ color: QUALITY_COLORS[bis.quality] }}
                        onClick={(e) => openTooltip(e, bis, `BiS · ${member.charName}`)}
                      >
                        <ItemIcon icon={bis.icon} color={QUALITY_COLORS[bis.quality]} size={16} />
                        <span>{bis.name}</span>
                        <span className="opacity-70">(ilvl {bis.ilvl})</span>
                      </button>
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                    {missing && (
                      <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">Falta</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {(member.received || []).length > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
          <span>Recibidos:</span>
          {member.received.map((id) => {
            const it = getItemById(Number(id));
            return it ? (
              <button
                key={id}
                type="button"
                className="hover:underline"
                style={{ color: QUALITY_COLORS[it.quality] }}
                onClick={(e) => openTooltip(e, it, `Recibido · ${member.charName}`)}
              >
                {it.name} (#{it.id})
              </button>
            ) : (
              <span key={id}>#{id}</span>
            );
          })}
        </p>
      )}
      <ItemTooltip tooltip={tooltip} onClose={() => setTooltip(null)} />
    </div>
  );
}
