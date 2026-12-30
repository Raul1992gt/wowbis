"use client";

import { useEffect, useState } from "react";
import { useCouncil } from "@/components/CouncilProvider";
import { MemberEquipment, useItemMap } from "@/components/MemberEquipment";
import { getSpecLabel } from "@/lib/game-data";
import type { Member, RaidGroup, RosterState } from "@/lib/types";

export default function GroupsPage() {
  const [roster, setRoster] = useState<RosterState | null>(null);
  const { council } = useCouncil();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [newName, setNewName] = useState("");
  const [newLeader, setNewLeader] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editFields, setEditFields] = useState({ name: "", leader: "", notes: "" });
  const [managingId, setManagingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [expandedMember, setExpandedMember] = useState<string | null>(null);

  async function reload() {
    setRoster((await fetch("/api/roster").then((r) => r.json())) as RosterState);
  }

  useEffect(() => {
    reload().catch(() => {});
  }, []);

  const members = roster?.members || [];
  const groups = roster?.groups || [];
  const itemMap = useItemMap(members);
  const memberById = Object.fromEntries(members.map((m) => [m.id, m])) as Record<string, Member>;
  const groupOfMember = (id: string) => groups.find((g) => g.memberIds.includes(id));

  async function post(body: Record<string, unknown>, successMsg?: string): Promise<boolean> {
    setError("");
    setNotice("");
    setBusy("Guardando...");
    try {
      const res = await fetch("/api/roster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Error al guardar");
      setRoster(d);
      if (successMsg) setNotice(successMsg);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
      return false;
    } finally {
      setBusy("");
    }
  }

  async function createGroup() {
    if (!newName.trim()) return;
    const name = newName.trim();
    if (await post({ createGroup: { name, leader: newLeader.trim() } }, `Grupo «${name}» creado.`)) {
      setNewName("");
      setNewLeader("");
    }
  }

  function startEdit(g: RaidGroup) {
    setEditingId(g.id);
    setEditFields({ name: g.name, leader: g.leader || "", notes: g.notes || "" });
    setError("");
  }

  async function saveGroupFields(groupId: string) {
    if (await post({ updateGroup: { groupId, ...editFields } }, "Datos del grupo actualizados.")) {
      setEditingId(null);
    }
  }

  async function deleteGroup(g: RaidGroup) {
    if (!window.confirm(`¿Eliminar «${g.name}»? Los personajes siguen en el roster principal.`)) return;
    await post({ deleteGroup: { groupId: g.id } }, `Grupo «${g.name}» eliminado.`);
  }

  async function addMember(g: RaidGroup, m: Member) {
    const other = groupOfMember(m.id);
    if (other && other.id !== g.id) {
      if (!window.confirm(`«${m.name}» ya está en ${other.name}. ¿Moverlo a ${g.name}?`)) return;
    } else if (g.memberIds.length >= 10) {
      setError("Un grupo de 10 no puede superar los 10 personajes.");
      return;
    }
    await post(
      { updateGroup: { groupId: g.id, memberIds: [...g.memberIds, m.id] } },
      `«${m.name}» añadido a ${g.name}.`
    );
  }

  async function removeMember(g: RaidGroup, memberId: string) {
    await post(
      { updateGroup: { groupId: g.id, memberIds: g.memberIds.filter((id) => id !== memberId) } },
      `Personaje retirado de ${g.name}.`
    );
  }

  const q = search.trim().toLowerCase();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Grupos de 10</h1>
          <p className="mt-1 text-sm text-slate-400">
            Equipos derivados del roster principal (20/40). Un personaje solo puede estar en un grupo; «Recibidos» sigue global.
          </p>
        </div>
        <span className="text-xs text-slate-500">
          {groups.length} grupos · {members.length} personajes en el roster
        </span>
      </div>

      {error && <p className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
      {notice && <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-300">{notice}</p>}
      {busy && <p className="text-sm text-amber-300">{busy}</p>}

      {council && (
        <div className="card p-5">
          <h2 className="mb-3 font-semibold">Crear grupo de 10</h2>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[200px] flex-1">
              <label className="mb-1 block text-xs text-slate-400">Nombre del grupo</label>
              <input
                className="input"
                placeholder="Raid-Sisca"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && createGroup()}
              />
            </div>
            <div className="min-w-[160px] flex-1">
              <label className="mb-1 block text-xs text-slate-400">RL (opcional)</label>
              <input
                className="input"
                placeholder="Sisca"
                value={newLeader}
                onChange={(e) => setNewLeader(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && createGroup()}
              />
            </div>
            <button className="btn btn-primary" onClick={createGroup} disabled={!newName.trim() || !!busy}>
              Crear grupo
            </button>
          </div>
        </div>
      )}

      {groups.length === 0 && (
        <div className="card p-8 text-center text-sm text-slate-500">
          Aún no hay grupos de 10. {council ? "Crea el primero arriba y añade personajes del roster." : "El council los creará cuando empiece la raid."}
        </div>
      )}

      <div className="space-y-4">
        {groups.map((g) => {
          const groupMembers = g.memberIds.map((id) => memberById[id]).filter(Boolean);
          const managing = managingId === g.id;
          const available = members.filter(
            (m) =>
              !g.memberIds.includes(m.id) &&
              (!q ||
                m.name.toLowerCase().includes(q) ||
                m.charName.toLowerCase().includes(q) ||
                getSpecLabel(m.classKey, m.specKey).toLowerCase().includes(q))
          );
          return (
            <div key={g.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  {editingId === g.id ? (
                    <div className="space-y-2 sm:flex sm:items-end sm:gap-2">
                      <div>
                        <label className="mb-1 block text-xs text-slate-400">Nombre</label>
                        <input
                          className="input"
                          value={editFields.name}
                          onChange={(e) => setEditFields({ ...editFields, name: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-slate-400">RL</label>
                        <input
                          className="input"
                          value={editFields.leader}
                          onChange={(e) => setEditFields({ ...editFields, leader: e.target.value })}
                        />
                      </div>
                      <div className="min-w-[200px] flex-1">
                        <label className="mb-1 block text-xs text-slate-400">Notas</label>
                        <input
                          className="input"
                          value={editFields.notes}
                          onChange={(e) => setEditFields({ ...editFields, notes: e.target.value })}
                        />
                      </div>
                      <button className="btn btn-primary text-xs" onClick={() => saveGroupFields(g.id)}>Guardar</button>
                      <button className="btn-ghost text-xs" onClick={() => setEditingId(null)}>Cancelar</button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        <h2 className="text-lg font-semibold text-slate-100">{g.name}</h2>
                        <span className={`rounded px-2 py-0.5 text-xs ${groupMembers.length >= 10 ? "bg-emerald-500/15 text-emerald-300" : "bg-slate-800 text-slate-400"}`}>
                          {groupMembers.length}/10
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {g.leader ? `RL: ${g.leader}` : "Sin RL asignado"}
                        {g.notes ? ` · ${g.notes}` : ""}
                      </p>
                    </>
                  )}
                </div>
                {council && editingId !== g.id && (
                  <div className="flex flex-wrap gap-2">
                    <button className="btn btn-secondary text-xs" onClick={() => { setManagingId(managing ? null : g.id); setSearch(""); setError(""); }}>
                      {managing ? "Cerrar gestión" : "Gestionar miembros"}
                    </button>
                    <button className="btn btn-secondary text-xs" onClick={() => startEdit(g)}>Editar datos</button>
                    <button className="btn btn-ghost text-xs text-red-400" onClick={() => deleteGroup(g)}>Borrar</button>
                  </div>
                )}
              </div>

              {groupMembers.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500">Sin miembros asignados.</p>
              ) : (
                <div className="mt-4 divide-y divide-slate-800/70">
                  {groupMembers.map((m) => {
                    const open = expandedMember === `${g.id}:${m.id}`;
                    return (
                      <div key={m.id} className="py-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-medium text-slate-100">{m.name}</span>
                            <span className="ml-2 text-xs text-slate-500">{m.charName}</span>
                            <span className="ml-2 rounded bg-slate-800 px-2 py-0.5 text-[11px] text-amber-300">
                              {getSpecLabel(m.classKey, m.specKey)}
                            </span>
                            <span className="ml-2 text-[11px] text-slate-500">
                              BiS {Object.keys(m.bis || {}).length}/17 · Actual {Object.keys(m.current || {}).length}/17
                            </span>
                          </div>
                          <div className="flex gap-2">
                            <button
                              className="btn btn-secondary text-xs"
                              onClick={() => setExpandedMember(open ? null : `${g.id}:${m.id}`)}
                            >
                              {open ? "Ocultar" : "Ver equipo"}
                            </button>
                            {council && managing && (
                              <button className="btn btn-ghost text-xs text-red-400" onClick={() => removeMember(g, m.id)}>
                                Quitar
                              </button>
                            )}
                          </div>
                        </div>
                        {open && (
                          <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                            <MemberEquipment member={m} itemMap={itemMap} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {council && managing && (
                <div className="mt-4 border-t border-slate-800 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-300">Añadir personajes del roster</h3>
                    <input
                      className="input max-w-xs text-xs"
                      placeholder="Buscar nombre, personaje o spec..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                  {groupMembers.length >= 10 && (
                    <p className="mt-2 text-xs text-amber-300">Grupo completo (10/10). Quita a alguien para añadir otro.</p>
                  )}
                  <div className="mt-2 max-h-72 overflow-auto divide-y divide-slate-800/60 rounded-lg border border-slate-800">
                    {available.length === 0 && (
                      <p className="p-3 text-xs text-slate-500">No hay personajes disponibles.</p>
                    )}
                    {available.map((m) => {
                      const other = groupOfMember(m.id);
                      return (
                        <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                          <div>
                            <span className="font-medium text-slate-200">{m.name}</span>
                            <span className="ml-2 text-slate-500">{m.charName}</span>
                            <span className="ml-2 text-amber-300/90">{getSpecLabel(m.classKey, m.specKey)}</span>
                            {other && (
                              <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                                En {other.name}
                              </span>
                            )}
                          </div>
                          <button
                            className="btn btn-secondary text-xs"
                            disabled={groupMembers.length >= 10}
                            onClick={() => addMember(g, m)}
                          >
                            {other ? "Mover aquí" : "Añadir"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
