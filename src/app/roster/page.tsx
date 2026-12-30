"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { useCouncil } from "@/components/CouncilProvider";
import ItemTooltip, { ItemIcon, type TooltipState } from "@/components/ItemTooltip";
import { CLASSES, getSpecLabel, QUALITY_COLORS, STAT_NAMES } from "@/lib/game-data";
import type { ItemIndexEntry } from "@/lib/types";
import { parseWowSimsExport } from "@/lib/wowsims";
import { SLOTS, SLOT_LABELS, type ClassKey, type Member, type RosterState, type Slot } from "@/lib/types";

interface FormState {
  id: string;
  name: string;
  charName: string;
  classKey: ClassKey;
  specKey: string;
  bisJson: string;
  currentJson: string;
  notes: string;
}

function emptyForm(): FormState {
  return {
    id: "",
    name: "",
    charName: "",
    classKey: "warlock",
    specKey: "warlock-destruction",
    bisJson: "",
    currentJson: "",
    notes: "",
  };
}

export default function RosterPage() {
  const [roster, setRoster] = useState<RosterState | null>(null);
  const [itemMap, setItemMap] = useState<Record<number, ItemIndexEntry>>({});
  const { council } = useCouncil();
  const [form, setForm] = useState<FormState>(emptyForm());
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const reload = async () => {
    const d = (await fetch("/api/roster").then((r) => r.json())) as RosterState;
    setRoster(d);
    const ids = new Set<number>();
    for (const m of d.members || []) {
      for (const eq of Object.values(m.bis || {})) if (eq?.id) ids.add(eq.id);
      for (const eq of Object.values(m.current || {})) if (eq?.id) ids.add(eq.id);
      for (const r of m.received || []) if (Number(r) > 0) ids.add(Number(r));
    }
    if (ids.size > 0) {
      const lookup = await fetch(`/api/items/lookup?ids=${[...ids].join(",")}`).then((r) => r.json());
      setItemMap(Object.fromEntries((lookup.items || []).map((i: ItemIndexEntry) => [i.id, i])));
    }
  };

  const getItemById = (id: number) => itemMap[id];

  function openTooltip(e: MouseEvent<HTMLElement>, item: ItemIndexEntry, label?: string) {
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({ item, x: rect.left, y: rect.bottom, label });
  }

  useEffect(() => {
    reload().catch(() => {});
  }, []);

  async function saveMember() {
    setError("");
    setBusy("Guardando...");
    try {
      const bis = form.bisJson.trim() ? parseWowSimsExport(form.bisJson).slots : undefined;
      const current = form.currentJson.trim() ? parseWowSimsExport(form.currentJson).slots : undefined;
      const lostSlots = (prev?: Member["bis"]) =>
        bis ? Object.keys(prev || {}).filter((s) => !(s in bis)).map((s) => SLOT_LABELS[s as Slot]) : [];

      let id = form.id;
      let existing = roster?.members.find((m) => m.id === id);

      if (!id) {
        const normalized = form.charName.trim().toLowerCase();
        const duplicate = roster?.members.find((m) => m.charName.trim().toLowerCase() === normalized);
        if (duplicate) {
          const lost = lostSlots(duplicate.bis);
          const ok = window.confirm(
            `«${duplicate.charName}» ya está en el roster (${duplicate.name} · ${getSpecLabel(duplicate.classKey, duplicate.specKey)}). ` +
              `¿Actualizar su entrada en lugar de añadir un duplicado?\n` +
              (lost.length
                ? `Atención: el JSON nuevo no incluye ${lost.length} slot(s) con BiS (${lost.join(", ")}) y quedarán vacíos.\n`
                : "") +
              `Se aplicarán los datos del formulario y el BiS; se conservarán el equipo actual y los objetos marcados como recibidos.`
          );
          if (!ok) return;
          id = duplicate.id;
          existing = duplicate;
        } else {
          id = `${form.charName.toLowerCase().replace(/\s+/g, "-")}-${Date.now().toString(36)}`;
        }
      } else if (bis && existing) {
        const lost = lostSlots(existing.bis);
        if (
          lost.length > 0 &&
          !window.confirm(
            `El JSON nuevo no incluye ${lost.length} slot(s) con BiS actual (${lost.join(", ")}). ` +
              `Esos slots quedarán vacíos. ¿Continuar?`
          )
        ) {
          return;
        }
      }

      const member: Member = {
        id,
        name: form.name.trim(),
        charName: form.charName.trim(),
        region: "eu",
        classKey: form.classKey,
        specKey: form.specKey,
        bis: bis ?? existing?.bis ?? {},
        current: current ?? existing?.current ?? {},
        currentSource: current ? "manual" : existing?.currentSource || "none",
        currentUpdatedAt: current ? new Date().toISOString() : existing?.currentUpdatedAt,
        received: existing?.received || [],
        notes: form.notes.trim() || undefined,
      };
      const res = await fetch("/api/roster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ member }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Error al guardar");
      await reload();
      setForm(emptyForm());
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy("");
    }
  }

  function startEdit(m: Member) {
    setForm({
      id: m.id,
      name: m.name,
      charName: m.charName,
      classKey: m.classKey,
      specKey: m.specKey,
      bisJson: "",
      currentJson: "",
      notes: m.notes || "",
    });
    setEditing(true);
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function removeMember(id: string) {
    if (!confirm("¿Eliminar este miembro del roster?")) return;
    const res = await fetch("/api/roster", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deleteId: id }),
    });
    if (res.ok) reload();
  }

  async function refreshArmory(m: Member) {
    setBusy(`Consultando armory de ${m.charName}...`);
    setError("");
    try {
      const res = await fetch("/api/armory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ charName: m.charName, memberId: m.id, region: "eu" }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Error de Armory");
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy("");
    }
  }

  function exportJson() {
    if (!roster) return;
    const blob = new Blob([JSON.stringify(roster, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "wowbis-roster.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importJson(file: File) {
    setError("");
    setNotice("");
    setBusy(`Importando ${file.name}...`);
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error("El fichero no es un JSON válido.");
      }
      const merged = [...(roster?.members || [])];
      let added = 0;
      let updated = 0;

      const addOrMerge = (cand: Partial<Member>) => {
        if (!cand.charName || !cand.name || !cand.classKey || !cand.specKey) return;
        const norm = cand.charName.trim().toLowerCase();
        const idx = merged.findIndex((m) => m.id === cand.id || m.charName.trim().toLowerCase() === norm);
        if (idx >= 0) {
          merged[idx] = {
            ...merged[idx],
            ...cand,
            id: merged[idx].id,
            bis: cand.bis && Object.keys(cand.bis).length ? cand.bis : merged[idx].bis,
            current: cand.current && Object.keys(cand.current).length ? cand.current : merged[idx].current,
            received: cand.received || merged[idx].received || [],
          };
          updated++;
        } else {
          merged.push({
            id: cand.id || `${norm.replace(/\s+/g, "-")}-${Date.now().toString(36)}-${added}`,
            name: cand.name,
            charName: cand.charName,
            region: "eu",
            classKey: cand.classKey,
            specKey: cand.specKey,
            bis: cand.bis || {},
            current: cand.current || {},
            currentSource: cand.currentSource || "none",
            currentUpdatedAt: cand.currentUpdatedAt,
            received: cand.received || [],
            notes: cand.notes,
          });
          added++;
        }
      };

      const data = parsed as { members?: Partial<Member>[] } | Partial<Member>[] | null;
      let candidates: Partial<Member>[] = [];
      if (Array.isArray(data)) {
        candidates = data;
      } else if (Array.isArray(data?.members)) {
        candidates = data.members;
      } else if (parsed && typeof parsed === "object") {
        // Puede ser un /wse export de WowSims de un compañero
        let sims;
        try {
          sims = parseWowSimsExport(text);
        } catch {
          throw new Error("Formato no reconocido: selecciona el JSON exportado desde WoWBis o un /wse export de WowSims.");
        }
        const charName = window.prompt("Nombre del personaje en la Armory (Nombre-Apellido):")?.trim();
        if (!charName) throw new Error("Importación cancelada: falta el nombre del personaje");
        const name = window.prompt("Nombre visible en el roster:", charName)?.trim() || charName;
        const classKey = sims.classKey || "warlock";
        candidates = [{
          name,
          charName,
          classKey,
          specKey: CLASSES[classKey].specs[0].key,
          bis: sims.slots,
          current: {},
          currentSource: "none",
          received: [],
        }];
      } else {
        throw new Error("Formato no reconocido");
      }

      const skipped = candidates.filter((c) => !c.charName || !c.name || !c.classKey || !c.specKey).length;
      for (const cand of candidates) addOrMerge(cand);
      if (added + updated === 0) {
        throw new Error("No se encontraron miembros válidos (faltan name, charName, classKey o specKey).");
      }

      const res = await fetch("/api/roster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roster: { version: 1, updatedAt: new Date().toISOString(), members: merged } }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Error al importar");
      await reload();
      setNotice(
        `Importación completada: ${added} nuevos, ${updated} actualizados${skipped ? `, ${skipped} ignorados` : ""}.` +
          (added + updated > 0 && candidates.length === 1 && !Array.isArray(data) && !data?.members
            ? " Revisa la spec del miembro importado si no era la primera de su clase."
            : "")
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al importar");
    } finally {
      setBusy("");
    }
  }

  const members = roster?.members || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Roster</h1>
          <p className="text-sm text-slate-400">
            {members.length} miembros · BiS desde JSON de WowSims · equipo actual desde Armory EU o JSON manual.
          </p>
        </div>
        {council && (
          <div className="flex gap-2">
            <button className="btn btn-secondary text-xs" onClick={exportJson}>Exportar JSON</button>
            <label className="btn btn-secondary cursor-pointer text-xs">
              Importar JSON
              <input type="file" accept="application/json" className="sr-only" onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) importJson(file);
                e.target.value = "";
              }} />
            </label>
          </div>
        )}
      </div>

      {error && <p className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
      {notice && <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-300">{notice}</p>}
      {busy && <p className="text-sm text-amber-300">{busy}</p>}

      {council && (
        <div className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">{editing ? "Editar miembro" : "Añadir miembro"}</h2>
            {editing && <button className="btn-ghost text-xs" onClick={() => { setForm(emptyForm()); setEditing(false); }}>Cancelar</button>}
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Nombre visible</label>
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Raul" />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Personaje (Armory: Nombre-Apellido)</label>
              <input className="input" value={form.charName} onChange={(e) => setForm({ ...form, charName: e.target.value })} placeholder="Daxan-Windfury" />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Clase</label>
              <select
                className="input"
                value={form.classKey}
                onChange={(e) => {
                  const ck = e.target.value as ClassKey;
                  setForm({ ...form, classKey: ck, specKey: CLASSES[ck].specs[0].key });
                }}
              >
                {Object.values(CLASSES).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Spec</label>
              <select className="input" value={form.specKey} onChange={(e) => setForm({ ...form, specKey: e.target.value })}>
                {CLASSES[form.classKey].specs.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </div>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                BiS: pegar JSON de WowSims (/wse export) {editing && "(vacío = conservar actual)"}
              </label>
              <textarea
                className="input h-32 font-mono text-xs"
                value={form.bisJson}
                onChange={(e) => setForm({ ...form, bisJson: e.target.value })}
                placeholder={'{"apiVersion":5,"player":{"class":"ClassWarlock","equipment":{"items":[...]}}}'}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Equipo actual manual (opcional, alternativa a Armory)
              </label>
              <textarea
                className="input h-32 font-mono text-xs"
                value={form.currentJson}
                onChange={(e) => setForm({ ...form, currentJson: e.target.value })}
                placeholder="Mismo formato JSON de WowSims"
              />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <input className="input max-w-md" placeholder="Notas (opcional)" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            <button className="btn btn-primary" onClick={saveMember} disabled={!form.name.trim() || !form.charName.trim()}>
              {editing ? "Guardar cambios" : "Añadir al roster"}
            </button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {members.length === 0 && (
          <div className="card p-8 text-center text-sm text-slate-500">
            Aún no hay miembros. Inicia sesión como council y pega el JSON de BiS de un compañero.
          </div>
        )}
        {members.map((m) => {
          const bisSlots = Object.keys(m.bis).length;
          const currentSlots = Object.keys(m.current).length;
          const open = expanded === m.id;
          return (
            <div key={m.id} className="card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-100">{m.name}</span>
                    <span className="text-xs text-slate-500">{m.charName}</span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-amber-300">
                      {getSpecLabel(m.classKey, m.specKey)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    BiS: {bisSlots}/17 slots · Actual: {currentSlots}/17 ({m.currentSource === "armory" ? "Armory" : m.currentSource === "manual" ? "Manual" : "sin datos"})
                    {m.currentUpdatedAt ? ` · ${new Date(m.currentUpdatedAt).toLocaleString("es-ES")}` : ""}
                    {m.notes ? ` · ${m.notes}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button className="btn btn-secondary text-xs" onClick={() => setExpanded(open ? null : m.id)}>
                    {open ? "Ocultar" : "Ver equipo"}
                  </button>
                  {council && (
                    <>
                      <button className="btn btn-secondary text-xs" onClick={() => refreshArmory(m)}>Refrescar Armory</button>
                      <button className="btn btn-secondary text-xs" onClick={() => startEdit(m)}>Editar</button>
                      <button className="btn btn-ghost text-xs text-red-400" onClick={() => removeMember(m.id)}>Borrar</button>
                    </>
                  )}
                </div>
              </div>
              {open && (
                <div className="border-t border-slate-800 p-4">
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
                          const cur = m.current[slot] ? getItemById(m.current[slot]!.id) : undefined;
                          const bis = m.bis[slot] ? getItemById(m.bis[slot]!.id) : undefined;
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
                                    onClick={(e) => openTooltip(e, cur, `Equipado ahora · ${m.charName}`)}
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
                                    onClick={(e) => openTooltip(e, bis, `BiS · ${m.charName}`)}
                                  >
                                    <ItemIcon icon={bis.icon} color={QUALITY_COLORS[bis.quality]} size={16} />
                                    <span>{bis.name}</span>
                                    <span className="opacity-70">(ilvl {bis.ilvl})</span>
                                  </button>
                                ) : (
                                  <span className="text-slate-600">—</span>
                                )}
                                {missing && <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">Falta</span>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {m.received.length > 0 && (
                    <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                      <span>Recibidos:</span>
                      {m.received.map((id) => {
                        const it = getItemById(Number(id));
                        return it ? (
                          <button
                            key={id}
                            type="button"
                            className="hover:underline"
                            style={{ color: QUALITY_COLORS[it.quality] }}
                            onClick={(e) => openTooltip(e, it, `Recibido · ${m.charName}`)}
                          >
                            {it.name} (#{it.id})
                          </button>
                        ) : (
                          <span key={id}>#{id}</span>
                        );
                      })}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-xs text-slate-600">Stats del índice: {Object.keys(STAT_NAMES).length} stat IDs de WowSims Forever.</p>
      <ItemTooltip tooltip={tooltip} onClose={() => setTooltip(null)} />
    </div>
  );
}
