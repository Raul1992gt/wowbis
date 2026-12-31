"use client";

/* eslint-disable @next/next/no-img-element */
// Iconos servidos directamente desde el CDN de Wowhead (no pasan por el optimizer de Next).

import { useEffect, useRef, useState } from "react";
import { QUALITY_COLORS, STAT_NAMES } from "@/lib/game-data";
import { SLOT_LABELS, type ItemIndexEntry, type Slot } from "@/lib/types";
import { useLanguage } from "./LanguageProvider";

export interface TooltipState {
  item: ItemIndexEntry;
  x: number;
  y: number;
  label?: string;
}

const ARMOR_NAMES: Record<number, string> = {
  1: "Tela",
  2: "Cuero",
  3: "Malla",
  4: "Placas",
};

const WEAPON_NAMES: Record<number, string> = {
  1: "Hacha",
  2: "Daga",
  4: "Maza",
  5: "Varita",
  6: "Arma de asta",
  7: "Escudo",
  8: "Bastón",
  9: "Espada",
};

const HAND_NAMES: Record<number, string> = {
  1: "Una mano",
  2: "Mano principal",
  3: "Mano secundaria",
  4: "Dos manos",
};

export function itemIconUrl(icon: string, size: "small" | "medium" = "small"): string {
  if (!icon || icon.startsWith("unknown_")) return "";
  return `https://wow.zamimg.com/images/wow/icons/${size}/${icon}.jpg`;
}

export function ItemIcon({
  icon,
  iconUrl,
  color,
  size = 34,
}: {
  icon: string;
  iconUrl?: string;
  color: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const url = itemIconUrl(icon, "medium") || iconUrl || "";
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded border bg-slate-900 text-sm text-slate-500"
      style={{ width: size, height: size, borderColor: color }}
    >
      {url && !failed ? (
        <img
          src={url}
          alt=""
          width={size - 2}
          height={size - 2}
          className="rounded-sm object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        "?"
      )}
    </div>
  );
}

export default function ItemTooltip({
  tooltip,
  onClose,
}: {
  tooltip: TooltipState | null;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { lang, t } = useLanguage();

  useEffect(() => {
    if (!tooltip) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
    };
  }, [tooltip, onClose]);

  if (!tooltip) return null;

  const { item, x, y, label } = tooltip;
  const color = QUALITY_COLORS[item.quality] || "#ffffff";
  const slots = item.slots.map((s) => SLOT_LABELS[s as Slot] || s).join(", ");
  const typeParts = [slots];
  if (item.armorType > 0 && ARMOR_NAMES[item.armorType]) typeParts.push(ARMOR_NAMES[item.armorType]);
  if (item.weaponType > 0 && WEAPON_NAMES[item.weaponType]) {
    typeParts.push(WEAPON_NAMES[item.weaponType]);
    if (HAND_NAMES[item.handType]) typeParts.push(HAND_NAMES[item.handType]);
  }
  const stats = Object.entries(item.stats || {});

  const left = Math.max(8, Math.min(x + 10, window.innerWidth - 336));
  const top = Math.max(8, Math.min(y + 10, window.innerHeight - 390));

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={`Objeto ${item.name}`}
      className="fixed z-50 w-80 rounded-lg border border-slate-500 bg-[#14161c] p-3 text-[12px] leading-relaxed text-slate-200 shadow-[0_12px_40px_rgba(0,0,0,0.9)]"
      style={{ left, top }}
    >
      {label && (
        <div className="mb-2 text-[10px] uppercase tracking-wide text-amber-300">{label}</div>
      )}

      <div className="flex items-start gap-2.5">
        <ItemIcon key={item.icon || item.iconUrl} icon={item.icon} iconUrl={item.iconUrl} color={color} />
        <div className="min-w-0 flex-1">
          <div className="font-semibold" style={{ color }}>
            {t(item)}
          </div>
          {lang === "es" && item.nameEs && (
            <div className="text-[10px] text-slate-400">{item.name}</div>
          )}
          <div className="text-[11px] text-slate-400">Nivel de objeto {item.ilvl}</div>
        </div>
        <button
          type="button"
          aria-label="Cerrar"
          onClick={onClose}
          className="shrink-0 px-1 text-slate-500 hover:text-slate-200"
        >
          ×
        </button>
      </div>

      <div className="mt-2 border-t border-slate-700/70 pt-2 text-slate-300">
        {typeParts.join(" · ")}
        {item.reqLvl > 0 && <div>Requiere nivel {item.reqLvl}</div>}
        {item.phase > 0 && <div className="text-slate-500">Fase {item.phase}</div>}
        {item.drops && item.drops.length > 0 && (
          <div className="text-slate-400">
            Cae en: {item.drops.map((d) => `${d.boss} (${d.zone})`).join(", ")}
          </div>
        )}
      </div>

      {stats.length > 0 && (
        <div className="mt-2 space-y-0.5 border-t border-slate-700/70 pt-2 text-[#4ade80]">
          {stats.map(([statId, value]) => (
            <div key={statId}>
              {value > 0 ? "+" : ""}
              {value} {STAT_NAMES[statId] || `Stat #${statId}`}
            </div>
          ))}
        </div>
      )}

      {item.dps > 0 && (
        <div className="mt-2 space-y-0.5 border-t border-slate-700/70 pt-2 text-slate-300">
          <div>Daño por segundo: {item.dps.toFixed(1)}</div>
          {item.weaponSpeed > 0 && <div>Velocidad: {item.weaponSpeed.toFixed(2)}</div>}
        </div>
      )}

      {item.setName && (
        <div className="mt-2 border-t border-slate-700/70 pt-2 text-[#a335ee]">
          Conjunto: {item.setName}
        </div>
      )}

      <div className="mt-2 flex items-center justify-between border-t border-slate-700/70 pt-2 text-[11px]">
        <span className="text-slate-500">#{item.id}</span>
        <a
          href={`https://www.wowhead.com/forever${lang === "es" ? "/es" : ""}/item=${item.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-amber-400 hover:text-amber-300 hover:underline"
        >
          Ver en Wowhead ↗
        </a>
      </div>
    </div>
  );
}
