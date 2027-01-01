"use client";

import { useEffect, useState } from "react";
import { useCouncil } from "@/components/CouncilProvider";
import { MemberEquipment, useItemMap } from "@/components/MemberEquipment";
import { notifyRosterUpdated, subscribeRosterUpdated } from "@/lib/client-sync";
import { mergeEquippedHistory } from "@/lib/equipment-history";
import { CLASSES, getSpecLabel, STAT_NAMES } from "@/lib/game-data";
import { parseWowSimsExport } from "@/lib/wowsims";
import { SLOT_LABELS, type ClassKey, type Member, type RaidGroup, type RosterState, type Slot } from "@/lib/types";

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
  const { council } = useCouncil();
  const [form, setForm] = useState<FormState>(emptyForm());
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const reload = async () => {
    const d = (await fetch("/api/roster").then((r) => r.json())) as RosterState;
    setRoster(d);
  };

  const members = roster?.members || [];
  const groups = roster?.groups || [];
  const itemMap = useItemMap(members);

  useEffect(() => {
    reload().catch(() => {});
    return subscribeRosterUpdated(() => {
      reload().catch(() => {});
    });
  }, []);

  async function saveMember() {
    setError("");
    setNotice("");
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
      notifyRosterUpdated();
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
    if (res.ok) {
      notifyRosterUpdated();
      await reload();
    }
  }

  async function refreshArmory(m: Member) {
    setBusy(`Consultando armory de ${m.charName}...`);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/armory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ charName: m.charName, memberId: m.id, region: "eu" }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Error de Armory");
      notifyRosterUpdated();
      await reload();
      setNotice(`Armory actualizada para ${m.charName}.`);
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
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error("El fichero no es un JSON válido.");
      }
      const data = parsed as { members?: Partial<Member>[] } | Partial<Member>[] | null;
      const isRoster = Array.isArray(data) || Array.isArray(data?.members);

      // Un /wse export de WowSims: cargar el formulario para revisar todos los campos
      if (!isRoster) {
        let sims;
        try {
          sims = parseWowSimsExport(text);
        } catch {
          throw new Error("Formato no reconocido: selecciona el JSON exportado desde WoWBis o un /wse export de WowSims.");
        }
        const player = (parsed as { player?: { name?: string } })?.player;
        const hint = player?.name || "";
        const classKey = sims.classKey || form.classKey;
        setForm({
          ...emptyForm(),
          name: hint,
          charName: hint,
          classKey,
          specKey: CLASSES[classKey].specs[0].key,
          bisJson: text,
        });
        setEditing(false);
        setNotice("BiS cargado en el formulario: completa o revisa nombre, personaje, clase y spec, y pulsa «Añadir al roster».");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      // Un roster exportado desde WoWBis: fusionar con el actual
      setBusy(`Importando ${file.name}...`);
      const candidates = Array.isArray(data) ? data : data.members!;
      const merged = [...(roster?.members || [])];
      let added = 0;
      let updated = 0;

      for (const cand of candidates) {
        if (!cand.charName || !cand.name || !cand.classKey || !cand.specKey) continue;
        const norm = cand.charName.trim().toLowerCase();
        const idx = merged.findIndex((m) => m.id === cand.id || m.charName.trim().toLowerCase() === norm);
        if (idx >= 0) {
          const prev = merged[idx];
          const nextCurrent = cand.current && Object.keys(cand.current).length ? cand.current : prev.current;
          merged[idx] = {
            ...prev,
            ...cand,
            id: prev.id,
            bis: cand.bis && Object.keys(cand.bis).length ? cand.bis : prev.bis,
            current: nextCurrent,
            received: cand.received || prev.received || [],
            equippedHistory: mergeEquippedHistory(
              [...(prev.equippedHistory || []), ...(cand.equippedHistory || [])],
              prev.current,
              nextCurrent
            ),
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
            equippedHistory: mergeEquippedHistory(cand.equippedHistory, cand.current),
            notes: cand.notes,
          });
          added++;
        }
      }

      if (added + updated === 0) {
        throw new Error("No se encontraron miembros válidos (faltan name, charName, classKey o specKey).");
      }

      const mergedGroups = [...(roster?.groups || [])];
      for (const g of (data as { groups?: RaidGroup[] })?.groups || []) {
        if (!g?.id || !g?.name) continue;
        const idx = mergedGroups.findIndex((x) => x.id === g.id || x.name === g.name);
        if (idx >= 0) mergedGroups[idx] = { ...mergedGroups[idx], ...g };
        else mergedGroups.push(g);
      }

      const res = await fetch("/api/roster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roster: { version: 1, updatedAt: new Date().toISOString(), members: merged, groups: mergedGroups },
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Error al importar");
      notifyRosterUpdated();
      await reload();
      const skipped = candidates.length - added - updated;
      setNotice(`Importación completada: ${added} nuevos, ${updated} actualizados${skipped ? `, ${skipped} ignorados` : ""}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al importar");
    } finally {
      setBusy("");
    }
  }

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
            <label
              className="btn btn-secondary cursor-pointer text-xs"
              title="Un /wse export de WowSims rellena el formulario; un roster exportado fusiona miembros"
            >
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
                    {groups.find((g) => g.memberIds.includes(m.id)) && (
                      <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[11px] text-sky-300">
                        {groups.find((g) => g.memberIds.includes(m.id))!.name}
                      </span>
                    )}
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
                  <MemberEquipment member={m} itemMap={itemMap} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-xs text-slate-600">Stats del índice: {Object.keys(STAT_NAMES).length} stat IDs de WowSims Forever.</p>
    </div>
  );
}
