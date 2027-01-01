"use client";

import Link from "next/link";
import { useEffect, useState, type MouseEvent as ReactMouseEvent } from "react";
import ItemTooltip, { ItemIcon, type TooltipState } from "@/components/ItemTooltip";
import { useLanguage } from "@/components/LanguageProvider";
import { getSpecLabel, QUALITY_COLORS } from "@/lib/game-data";
import { slugifyName } from "@/lib/slug";
import {
  SLOT_LABELS,
  type ItemIndexEntry,
  type Member,
  type MemberUpgradesResponse,
} from "@/lib/types";

function ItemLabel({
  item,
  label,
  onOpen,
}: {
  item: ItemIndexEntry;
  label?: string;
  onOpen: (e: ReactMouseEvent<HTMLElement>, item: ItemIndexEntry, label?: string) => void;
}) {
  const { t } = useLanguage();
  const color = QUALITY_COLORS[item.quality] || "#fff";
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1.5 text-left hover:underline"
      style={{ color }}
      title="Ver detalles del objeto"
      onClick={(e) => onOpen(e, item, label)}
    >
      <ItemIcon icon={item.icon} iconUrl={item.iconUrl} color={color} size={18} />
      <span>{t(item)}</span>
      <span className="text-[11px] opacity-70">ilvl {item.ilvl}</span>
    </button>
  );
}

export default function MejorasPage() {
  const [members, setMembers] = useState<Member[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [data, setData] = useState<MemberUpgradesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  function openTooltip(e: ReactMouseEvent<HTMLElement>, item: ItemIndexEntry, label?: string) {
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({ item, x: rect.left, y: rect.bottom, label });
  }

  useEffect(() => {
    fetch("/api/roster")
      .then((r) => r.json())
      .then((d) => {
        const list: Member[] = d.members || [];
        setMembers(list);
        if (list.length === 0) return;
        const params = new URLSearchParams(window.location.search);
        const slug = params.get("member") || "";
        const wanted = slugifyName(slug);
        const found = slug
          ? list.find(
              (m) =>
                m.id === slug ||
                slugifyName(m.charName) === wanted ||
                slugifyName(m.name) === wanted
            )
          : undefined;
        setSelectedId((found || list[0]).id);
      })
      .catch(() => setError("No se pudo cargar el roster"));
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    fetch(`/api/upgrades?memberId=${encodeURIComponent(selectedId)}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Error al cargar las mejoras");
        return d as MemberUpgradesResponse;
      })
      .then((d) => {
        if (cancelled) return;
        setData(d);
        const m = members.find((x) => x.id === selectedId);
        if (m) {
          const url = `${window.location.pathname}?member=${slugifyName(m.charName)}`;
          window.history.replaceState(null, "", url);
        }
      })
      .catch((e) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "Error");
        setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, members]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("No se pudo copiar el enlace");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Mis mejoras</h1>
          <p className="text-sm text-slate-400">
            BiS que te faltan y mejores objetos por slot según los pesos de tu spec.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            disabled={members.length === 0}
          >
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} · {getSpecLabel(m.classKey, m.specKey)}
              </option>
            ))}
          </select>
          <button className="btn btn-secondary text-xs" onClick={copyLink} disabled={!data}>
            {copied ? "¡Enlace copiado!" : "Copiar enlace"}
          </button>
        </div>
      </div>

      {error && <p className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}

      {loading && <p className="text-sm text-amber-300">Calculando mejoras...</p>}

      {!loading && members.length === 0 && !error && (
        <div className="card p-8 text-center text-sm text-slate-500">
          Aún no hay miembros en el roster. Añádelos en la pestaña Roster.
        </div>
      )}

      {data && (
        <>
          <div className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-100">{data.member.name}</h2>
                  <span className="text-xs text-slate-500">{data.member.charName}</span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-amber-300">
                    {data.member.specLabel}
                  </span>
                </div>
                {data.member.notes && <p className="mt-1 text-xs text-slate-500">{data.member.notes}</p>}
              </div>
              <div className="min-w-[220px]">
                <div className="flex justify-between text-xs text-slate-400">
                  <span>BiS completado</span>
                  <span className="font-semibold text-slate-200">
                    {data.progress.owned}/{data.progress.total} ({data.progress.pct}%)
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-amber-500 transition-all"
                    style={{ width: `${data.progress.pct}%` }}
                  />
                </div>
                {Boolean(data.progress.ownedNotEquipped) && (
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Incluye {data.progress.ownedNotEquipped} BiS vistos equipados antes o marcados como recibidos
                    que no llevas puestos ahora.
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="card p-5">
            <h2 className="mb-3 font-semibold text-slate-200">
              BiS que te faltan ({data.missingBis.length})
            </h2>
            {data.missingBis.length === 0 ? (
              <p className="text-sm text-emerald-400">
                ¡BiS completo! No te falta ningún objeto del BiS de WowSims.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Slot</th>
                      <th className="py-2 pr-3">Equipado ahora</th>
                      <th className="py-2 pr-3">BiS (WowSims)</th>
                      <th className="py-2 pr-3">Estado</th>
                      <th className="py-2 pr-3">También lo quieren</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.missingBis.map((row) => (
                      <tr key={row.slot} className={row.received ? "opacity-60" : ""}>
                        <td className="py-2.5 pr-3 text-xs text-slate-500">{SLOT_LABELS[row.slot]}</td>
                        <td className="py-2.5 pr-3">
                          {row.current ? (
                            <ItemLabel item={row.current} label="Equipado ahora" onOpen={openTooltip} />
                          ) : row.currentId ? (
                            <span className="text-xs text-slate-500">Objeto #{row.currentId}</span>
                          ) : (
                            <span className="text-xs text-slate-500">Hueco</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          {row.bis ? (
                            <ItemLabel item={row.bis} label="BiS (WowSims)" onOpen={openTooltip} />
                          ) : (
                            <span className="text-xs text-slate-500">Objeto #{row.bisId}</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          {row.received ? (
                            <span className="rounded border border-slate-600 px-1.5 py-0.5 text-[10px] text-slate-400">
                              Recibido
                            </span>
                          ) : (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                              Falta
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-400">
                          {row.contestedBy > 0 ? `${row.contestedBy} más` : "—"}
                        </td>
                        <td className="py-2.5 text-right text-xs">
                          {row.bisId && (
                            <Link href={`/?item=${row.bisId}`} className="text-amber-400 hover:underline">
                              Evaluar
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card p-5">
            <h2 className="font-semibold text-slate-200">
              Mejores mejoras fuera del BiS ({data.upgrades.length})
            </h2>
            <p className="mb-3 mt-1 text-xs text-slate-500">
              Top 3 por slot, ordenadas por delta. Estimación con los pesos de tu spec (editables en «Pesos»);
              no sustituye a una simulación.
            </p>
            {data.upgrades.length === 0 ? (
              <p className="text-sm text-slate-500">
                No hay mejoras estimadas con los filtros actuales.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Slot</th>
                      <th className="py-2 pr-3">Objeto</th>
                      <th className="py-2 pr-3">Equipado ahora</th>
                      <th className="py-2 pr-3 text-right">Mejora</th>
                      <th className="py-2 pr-3">También lo quieren</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.upgrades.map((u) => (
                      <tr key={`${u.slot}-${u.item.id}`}>
                        <td className="py-2.5 pr-3 text-xs text-slate-500">{SLOT_LABELS[u.slot]}</td>
                        <td className="py-2.5 pr-3">
                          <ItemLabel item={u.item} label="Mejora estimada" onOpen={openTooltip} />
                        </td>
                        <td className="py-2.5 pr-3">
                          {u.current ? (
                            <ItemLabel item={u.current} label="Equipado ahora" onOpen={openTooltip} />
                          ) : (
                            <span className="text-xs text-slate-500">Hueco</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-right text-xs">
                          <span className="text-emerald-400">
                            +{u.delta} (
                            {u.current
                              ? `${u.deltaPct > 0 ? "+" : ""}${u.deltaPct}%`
                              : "hueco"}
                            )
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-400">
                          {u.contestedBy > 0 ? `${u.contestedBy} más` : "—"}
                        </td>
                        <td className="py-2.5 text-right text-xs">
                          <Link href={`/?item=${u.item.id}`} className="text-amber-400 hover:underline">
                            Evaluar
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      <ItemTooltip tooltip={tooltip} onClose={() => setTooltip(null)} />
    </div>
  );
}
