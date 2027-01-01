"use client";

import { useEffect, useState, type MouseEvent } from "react";
import ItemTooltip, { ItemIcon, type TooltipState } from "./ItemTooltip";
import { hasHistoricallyEquipped } from "@/lib/equipment-history";
import { QUALITY_COLORS } from "@/lib/game-data";
import { SLOTS, SLOT_LABELS, type ItemIndexEntry, type Member, type Slot } from "@/lib/types";
import { useLanguage } from "./LanguageProvider";

/** Carga los datos del índice local para todos los objetos referenciados por los miembros. */
const LOOKUP_CHUNK = 200;

export function useItemMap(members: Member[]): Record<number, ItemIndexEntry> {
  const [itemMap, setItemMap] = useState<Record<number, ItemIndexEntry>>({});
  // Deduplicado: antes se repetían ids y el servidor cortaba a 500, dejando fuera los objetos nuevos.
  const idsKey = [
    ...new Set(
      members
        .flatMap((m) => [
          ...Object.values(m.bis || {}).map((e) => e?.id),
          ...Object.values(m.current || {}).map((e) => e?.id),
          ...(m.received || []).map(Number),
        ])
        .filter((id) => Number(id) > 0)
    ),
  ]
    .sort((a, b) => a - b)
    .join(",");

  useEffect(() => {
    const ids = idsKey ? idsKey.split(",").map(Number) : [];
    if (ids.length === 0) {
      setItemMap({});
      return;
    }
    let cancelled = false;
    const chunks: number[][] = [];
    for (let i = 0; i < ids.length; i += LOOKUP_CHUNK) chunks.push(ids.slice(i, i + LOOKUP_CHUNK));

    Promise.all(
      chunks.map((chunk) =>
        fetch("/api/items/lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: chunk }),
        })
          .then((r) => (r.ok ? r.json() : { items: [] }))
          .catch(() => ({ items: [] }))
      )
    ).then((results: Array<{ items?: ItemIndexEntry[] }>) => {
      if (cancelled) return;
      const map: Record<number, ItemIndexEntry> = {};
      for (const d of results) {
        for (const item of d.items || []) map[item.id] = item;
      }
      setItemMap(map);
    });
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
  const { t } = useLanguage();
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
              const curId = member.current[slot]?.id;
              const bisId = member.bis[slot]?.id;
              const cur = curId ? getItemById(curId) : undefined;
              const bis = bisId ? getItemById(bisId) : undefined;
              const missing = Boolean(bisId && curId !== bisId);
              const seenBefore = Boolean(bisId && hasHistoricallyEquipped(member, bisId));
              const receivedBefore = Boolean(
                bisId && (member.received || []).some((x) => String(x) === String(bisId))
              );
              const ownedBefore = missing && (seenBefore || receivedBefore);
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
                        <ItemIcon icon={cur.icon} iconUrl={cur.iconUrl} color={QUALITY_COLORS[cur.quality]} size={16} />
                        <span>{t(cur)}</span>
                        <span className="opacity-70">(ilvl {cur.ilvl})</span>
                      </button>
                    ) : curId ? (
                      <span className="text-slate-500" title="Objeto no encontrado en el índice local">
                        Objeto #{curId}
                      </span>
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
                        <ItemIcon icon={bis.icon} iconUrl={bis.iconUrl} color={QUALITY_COLORS[bis.quality]} size={16} />
                        <span>{t(bis)}</span>
                        <span className="opacity-70">(ilvl {bis.ilvl})</span>
                      </button>
                    ) : bisId ? (
                      <span className="text-slate-500" title="Objeto no encontrado en el índice local">
                        Objeto #{bisId}
                      </span>
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                    {missing && (
                      ownedBefore ? (
                        <span
                          className="ml-2 rounded border border-teal-500/40 bg-teal-500/10 px-1.5 py-0.5 text-[10px] text-teal-300"
                          title={seenBefore
                            ? "Obtenido: se ha visto equipado anteriormente (ahora no lo lleva)"
                            : "Marcado como recibido (ahora no lo lleva)"}
                        >
                          {seenBefore ? "Obtenido antes" : "Recibido"}
                        </span>
                      ) : (
                        <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">Falta</span>
                      )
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
                {t(it)} (#{it.id})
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
