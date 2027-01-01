"use client";

import { useCallback, useEffect, useState } from "react";
import { useCouncil } from "@/components/CouncilProvider";
import type {
  AddonPolicy,
  AddonWeights,
  RaidGroup,
  RaidLootZoneInfo,
  RaidSession,
  RaidSessionSummary,
} from "@/lib/types";
import { DEFAULT_ADDON_POLICY } from "@/lib/addon-policy";

const WEIGHT_LABELS: Array<[keyof AddonWeights, string, string]> = [
  ["bis", "BiS", "Puntuación base de un BiS que le falta"],
  ["deltaPct", "Mejora %", "Multiplicador por deltaPct (mejora relativa)"],
  ["deltaPctCap", "Tope mejora %", "DeltaPct máximo que puntúa"],
  ["progress", "Progreso BiS", "Bonus por BiS restante (1 - progreso)"],
  ["sessionPerItem", "Objeto de sesión", "Penalización por cada objeto recibido esta sesión"],
  ["sessionValue", "Valor de sesión", "Penalización por el valor de lo ya recibido"],
  ["tieEpsilon", "Margen de empate", "Diferencia primaria que se considera empate"],
  ["flaskBonus", "Frasco ✓", "Desempate por llevar frasco"],
  ["flaskMissingPenalty", "Sin frasco", "Desempate negativo si falta frasco"],
  ["elixirBonus", "Elixir ✓", "Desempate por llevar elixir"],
  ["attendanceBonus", "Asistencia", "Desempate por asistencia"],
  ["punctualityBonus", "Puntualidad", "Desempate por puntualidad"],
  ["attitudeBonus", "Actitud", "Desempate por actitud"],
];

const PUNCTUALITY_LABELS: Record<string, string> = {
  on_time: "Puntual",
  late: "Tarde",
  absent: "Ausente",
  unknown: "—",
};

const KIND_LABELS: Record<string, string> = {
  main: "Main",
  offspec: "Offspec",
  free: "Libre",
  de: "Desencantar",
  bank: "Banca",
  unassigned: "Sin asignar",
};

export default function AddonPage() {
  const { council } = useCouncil();
  const [zones, setZones] = useState<RaidLootZoneInfo[]>([]);
  const [groups, setGroups] = useState<RaidGroup[]>([]);
  const [rosterMembers, setRosterMembers] = useState<Array<{ id: string; name: string }>>([]);
  const [zoneId, setZoneId] = useState<number | null>(null);
  const [groupId, setGroupId] = useState("all");
  const [code, setCode] = useState("");
  const [stats, setStats] = useState<{ members: number; bosses: number; items: number; rankedItems: number } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const [importCode, setImportCode] = useState("");
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{
    summary: RaidSessionSummary;
    warnings: string[];
    updatedMembers: number;
    updated?: boolean;
  } | null>(null);

  const [policy, setPolicy] = useState<AddonPolicy>(DEFAULT_ADDON_POLICY);
  const [policyBusy, setPolicyBusy] = useState(false);
  const [policySaved, setPolicySaved] = useState(false);

  const [sessions, setSessions] = useState<RaidSessionSummary[]>([]);
  const [detail, setDetail] = useState<RaidSession | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadSessions = useCallback(async () => {
    const res = await fetch("/api/sessions");
    if (!res.ok) return;
    const data = await res.json();
    setSessions(data.sessions || []);
  }, []);

  useEffect(() => {
    if (!council) return;
    let cancelled = false;
    Promise.all([
      fetch("/api/raid-loot").then((r) => r.json()).catch(() => ({ zones: [] })),
      fetch("/api/roster").then((r) => r.json()).catch(() => ({ groups: [], members: [] })),
      fetch("/api/addon/policy").then((r) => r.json()).catch(() => DEFAULT_ADDON_POLICY),
      fetch("/api/sessions").then((r) => r.ok ? r.json() : { sessions: [] }).catch(() => ({ sessions: [] })),
    ]).then(([lootData, rosterData, policyData, sessionsData]) => {
      if (cancelled) return;
      const zoneList: RaidLootZoneInfo[] = lootData.zones || [];
      setZones(zoneList);
      setGroups(rosterData.groups || []);
      setRosterMembers((rosterData.members || []).map((m: { id: string; name: string }) => ({ id: m.id, name: m.name })));
      setZoneId((prev) => prev ?? zoneList.find((z) => z.id === 16597)?.id ?? zoneList[0]?.id ?? null);
      setPolicy({ ...DEFAULT_ADDON_POLICY, ...policyData, weights: { ...DEFAULT_ADDON_POLICY.weights, ...(policyData?.weights || {}) } });
      setSessions(sessionsData.sessions || []);
    });
    return () => {
      cancelled = true;
    };
  }, [council]);

  async function generateCode() {
    if (!zoneId) return;
    setGenerating(true);
    setError("");
    setCopied(false);
    try {
      const res = await fetch(`/api/addon/export?zoneId=${zoneId}&groupId=${encodeURIComponent(groupId)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al generar el código");
      setCode(data.code);
      setStats(data.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setGenerating(false);
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("No se pudo copiar al portapapeles; selecciona el texto manualmente");
    }
  }

  async function importSession() {
    if (!importCode.trim()) return;
    setImporting(true);
    setError("");
    setImportResult(null);
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: importCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al importar");
      setImportResult({
        summary: data.summary,
        warnings: data.warnings || [],
        updatedMembers: data.updatedMembers || 0,
        updated: Boolean(data.updated),
      });
      setImportCode("");
      await loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setImporting(false);
    }
  }

  async function savePolicy() {
    setPolicyBusy(true);
    setPolicySaved(false);
    setError("");
    try {
      const res = await fetch("/api/addon/policy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(policy),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error");
      setPolicy(data);
      setPolicySaved(true);
      setTimeout(() => setPolicySaved(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setPolicyBusy(false);
    }
  }

  async function openDetail(id: string) {
    setLoadingDetail(true);
    setDetail(null);
    try {
      const res = await fetch(`/api/sessions?id=${encodeURIComponent(id)}`);
      const data = await res.json();
      if (res.ok) setDetail(data.session);
    } finally {
      setLoadingDetail(false);
    }
  }

  async function removeSession(id: string) {
    if (!window.confirm("¿Borrar esta sesión del historial? No revierte los objetos ya marcados como recibidos.")) return;
    const res = await fetch(`/api/sessions?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      if (detail?.id === id) setDetail(null);
      await loadSessions();
    }
  }

  if (!council) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <div className="card p-6 text-sm text-slate-300">
          Esta página es solo para el council. Inicia sesión con «Acceso council» arriba a la derecha.
        </div>
      </main>
    );
  }

  const memberName = (id: string) => rosterMembers.find((m) => m.id === id)?.name || id;

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <header>
        <h1 className="text-2xl font-bold text-amber-300">Addon WoWBis</h1>
        <p className="mt-1 text-sm text-slate-400">
          Genera el código de raid para el addon, importa la sesión al terminar y revisa el historial del consejo.
        </p>
      </header>

      {error && <div className="rounded-lg border border-red-800 bg-red-950/50 px-4 py-2 text-sm text-red-300">{error}</div>}

      <section className="card space-y-4 p-5">
        <h2 className="text-lg font-semibold text-amber-300">1 · Código de raid (web → addon)</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block text-slate-400">Zona / raid</span>
            <select className="input min-w-[260px]" value={zoneId ?? ""} onChange={(e) => setZoneId(Number(e.target.value))}>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name} ({z.itemCount} objetos)
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-slate-400">Grupo</span>
            <select className="input min-w-[200px]" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
              <option value="all">Todo el roster ({rosterMembers.length})</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.memberIds.length})
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn-primary" onClick={generateCode} disabled={generating || !zoneId}>
            {generating ? "Generando…" : "Generar código"}
          </button>
        </div>
        {stats && (
          <p className="text-xs text-slate-400">
            {stats.members} miembros · {stats.bosses} jefes · {stats.items} objetos ({stats.rankedItems} con candidatos) ·{" "}
            {(code.length / 1024).toFixed(1)} KB
          </p>
        )}
        {code && (
          <>
            <textarea className="input h-48 font-mono text-xs" readOnly value={code} onFocus={(e) => e.currentTarget.select()} />
            <div className="flex items-center gap-3">
              <button className="btn btn-secondary" onClick={copyCode}>
                {copied ? "¡Copiado!" : "Copiar código"}
              </button>
              <span className="text-xs text-slate-500">
                En el juego: <code>/wb</code> → pestaña Sesión → «Importar código de raid» y pega esto.
              </span>
            </div>
          </>
        )}
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="text-lg font-semibold text-amber-300">2 · Importar sesión (addon → web)</h2>
        <p className="text-sm text-slate-400">
          Al terminar la raid, en el addon pulsa «Generar exportación», copia el texto y pégalo aquí. Se actualizarán los
          objetos marcados como recibidos y quedará el historial.
        </p>
        <textarea
          className="input h-32 font-mono text-xs"
          placeholder='Pega aquí el código de sesión exportado por el addon'
          value={importCode}
          onChange={(e) => setImportCode(e.target.value)}
        />
        <button className="btn btn-primary" onClick={importSession} disabled={importing || !importCode.trim()}>
          {importing ? "Importando…" : "Importar sesión"}
        </button>
        {importResult && (
          <div className="rounded-lg border border-emerald-800 bg-emerald-950/40 p-3 text-sm text-emerald-200">
            <p className="font-medium">
              {importResult.updated ? "Sesión actualizada correctamente." : "Sesión importada correctamente."}
            </p>
            <p className="mt-1 text-emerald-300/80">
              {importResult.summary.awardCount} premios ({importResult.summary.mainAwardCount} asignados),{" "}
              {importResult.summary.participantCount} participantes, {importResult.updatedMembers} miembros actualizados.
            </p>
            {importResult.warnings.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-xs text-amber-300">
                {importResult.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <section className="card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-amber-300">3 · Política de prioridad</h2>
          <button className="btn btn-primary" onClick={savePolicy} disabled={policyBusy}>
            {policyBusy ? "Guardando…" : policySaved ? "Guardada ✓" : "Guardar política"}
          </button>
        </div>
        <p className="text-sm text-slate-400">
          La necesidad (BiS, mejora, equidad de sesión) decide. Estos pesos de preparación solo desempatan cuando la
          puntuación primaria está dentro del margen de empate.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {WEIGHT_LABELS.map(([key, label, help]) => (
            <label key={key} className="text-xs" title={help}>
              <span className="mb-1 flex items-center justify-between text-slate-300">
                <span>{label}</span>
                <span className="text-slate-500">{help}</span>
              </span>
              <input
                type="number"
                step="0.1"
                className="input"
                value={policy.weights[key]}
                onChange={(e) =>
                  setPolicy((p) => ({
                    ...p,
                    weights: { ...p.weights, [key]: Number(e.target.value) },
                  }))
                }
              />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-5 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={policy.requireFlask}
              onChange={(e) => setPolicy((p) => ({ ...p, requireFlask: e.target.checked }))}
            />
            Excluir a quien esté marcado sin frasco
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={policy.detectBuffs}
              onChange={(e) => setPolicy((p) => ({ ...p, detectBuffs: e.target.checked }))}
            />
            Autodetectar buffs
          </label>
        </div>
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="text-lg font-semibold text-amber-300">4 · Historial de sesiones</h2>
        {sessions.length === 0 ? (
          <p className="text-sm text-slate-500">Todavía no hay sesiones importadas.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Fecha</th>
                  <th className="py-2 pr-4">Zona</th>
                  <th className="py-2 pr-4">Grupo</th>
                  <th className="py-2 pr-4">Host</th>
                  <th className="py-2 pr-4">Premios</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id} className="border-t border-slate-800">
                    <td className="py-2 pr-4 text-slate-300">{new Date(s.createdAt).toLocaleString("es-ES")}</td>
                    <td className="py-2 pr-4">{s.zoneName || "—"}</td>
                    <td className="py-2 pr-4">{s.groupName || "—"}</td>
                    <td className="py-2 pr-4">{s.host || "—"}</td>
                    <td className="py-2 pr-4">
                      {s.mainAwardCount}/{s.awardCount}
                    </td>
                    <td className="py-2 text-right">
                      <button className="btn-ghost text-xs" onClick={() => openDetail(s.id)}>
                        Ver
                      </button>
                      <button className="btn-ghost ml-2 text-xs text-red-400" onClick={() => removeSession(s.id)}>
                        Borrar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {loadingDetail && <p className="text-sm text-slate-400">Cargando sesión…</p>}
        {detail && <SessionDetail session={detail} memberName={memberName} />}
      </section>
    </main>
  );
}

function SessionDetail({ session, memberName }: { session: RaidSession; memberName: (id: string) => string }) {
  const awards = [...session.awards].sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")));
  const participants = [...session.participants].sort((a, b) => memberName(a.memberId).localeCompare(memberName(b.memberId)));
  return (
    <div className="space-y-4 rounded-lg border border-slate-800 bg-slate-950/50 p-4">
      <div>
        <h3 className="font-semibold text-slate-200">
          {session.zoneName || "Sesión"} · {new Date(session.createdAt).toLocaleString("es-ES")}
        </h3>
        <p className="text-xs text-slate-500">
          {session.groupName || "Sin grupo"} · Host: {session.host || "—"} · Botín:{" "}
          {session.lootMode === "ml" ? "Master Looter" : session.lootMode === "group" ? "Botín por grupo" : "—"}
        </p>
      </div>

      <div>
        <h4 className="mb-2 text-sm font-semibold text-amber-300">Preparación</h4>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500">
              <tr>
                <th className="py-1 pr-3">Miembro</th>
                <th className="py-1 pr-3">Presente</th>
                <th className="py-1 pr-3">Puntualidad</th>
                <th className="py-1 pr-3">Frasco</th>
                <th className="py-1 pr-3">Elixires</th>
                <th className="py-1 pr-3">Actitud</th>
                <th className="py-1">Nota</th>
              </tr>
            </thead>
            <tbody>
              {participants.map((p) => (
                <tr key={p.memberId} className="border-t border-slate-800">
                  <td className="py-1 pr-3 text-slate-200">{memberName(p.memberId)}</td>
                  <td className="py-1 pr-3">{p.present === false ? "No" : p.present === true ? "Sí" : "—"}</td>
                  <td className="py-1 pr-3">{PUNCTUALITY_LABELS[p.punctuality || "unknown"]}</td>
                  <td className="py-1 pr-3">
                    {p.flask === true ? "Sí" : p.flask === false ? "No" : "Sin datos"}
                  </td>
                  <td className="py-1 pr-3">{(p.elixirs || []).join(", ") || "—"}</td>
                  <td className="py-1 pr-3">{p.attitude === undefined ? "—" : p.attitude > 0 ? "+1" : p.attitude < 0 ? "−1" : "0"}</td>
                  <td className="py-1 text-slate-400">{p.note || ""}</td>
                </tr>
              ))}
              {participants.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-2 text-slate-500">
                    Sin participantes.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h4 className="mb-2 text-sm font-semibold text-amber-300">Premios</h4>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500">
              <tr>
                <th className="py-1 pr-3">Hora</th>
                <th className="py-1 pr-3">Objeto</th>
                <th className="py-1 pr-3">Miembro</th>
                <th className="py-1 pr-3">Tipo</th>
                <th className="py-1 pr-3">Jefe</th>
                <th className="py-1">Por</th>
              </tr>
            </thead>
            <tbody>
              {awards.map((a) => (
                <tr key={a.id} className="border-t border-slate-800">
                  <td className="py-1 pr-3 text-slate-400">{a.at ? new Date(a.at).toLocaleTimeString("es-ES") : "—"}</td>
                  <td className="py-1 pr-3 text-slate-200">#{a.itemId}</td>
                  <td className="py-1 pr-3">{a.memberId ? memberName(a.memberId) : "—"}</td>
                  <td className="py-1 pr-3">{KIND_LABELS[a.kind] || a.kind}</td>
                  <td className="py-1 pr-3 text-slate-400">{a.bossKey || "—"}</td>
                  <td className="py-1 text-slate-400">{a.by || "—"}</td>
                </tr>
              ))}
              {awards.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-2 text-slate-500">
                    Sin premios.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
