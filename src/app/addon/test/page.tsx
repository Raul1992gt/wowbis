"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useCouncil } from "@/components/CouncilProvider";
import { SessionDetail } from "@/components/SessionDetail";
import type { RaidGroup, RaidLootZoneInfo, RaidSession, RaidSessionSummary } from "@/lib/types";

interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

export default function AddonTestPage() {
  const { council } = useCouncil();
  const [zones, setZones] = useState<RaidLootZoneInfo[]>([]);
  const [groups, setGroups] = useState<RaidGroup[]>([]);
  const [rosterMembers, setRosterMembers] = useState<Array<{ id: string; name: string }>>([]);
  const [zoneId, setZoneId] = useState<number | null>(null);
  const [groupId, setGroupId] = useState("all");
  const [error, setError] = useState("");

  const [raidCode, setRaidCode] = useState("");
  const [raidStats, setRaidStats] = useState<{ members: number; bosses: number; items: number; rankedItems: number } | null>(null);
  const [generatingRaid, setGeneratingRaid] = useState(false);
  const [copiedRaid, setCopiedRaid] = useState(false);

  const [simCode, setSimCode] = useState("");
  const [simulating, setSimulating] = useState(false);
  const [simPreview, setSimPreview] = useState<string>("");
  const [copiedSim, setCopiedSim] = useState(false);

  const [importCode, setImportCode] = useState("");
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{
    summary: RaidSessionSummary;
    warnings: string[];
    updated?: boolean;
  } | null>(null);

  const [checks, setChecks] = useState<Check[] | null>(null);
  const [checking, setChecking] = useState(false);

  const [sessions, setSessions] = useState<RaidSessionSummary[]>([]);
  const [detail, setDetail] = useState<RaidSession | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadSessions = useCallback(async () => {
    const res = await fetch("/api/sessions");
    if (!res.ok) return;
    const data = await res.json();
    setSessions((data.sessions || []).filter((s: RaidSessionSummary) => s.isTest));
  }, []);

  useEffect(() => {
    if (!council) return;
    let cancelled = false;
    Promise.all([
      fetch("/api/raid-loot").then((r) => r.json()).catch(() => ({ zones: [] })),
      fetch("/api/roster").then((r) => r.json()).catch(() => ({ groups: [], members: [] })),
      fetch("/api/sessions")
        .then((r) => (r.ok ? r.json() : { sessions: [] }))
        .catch(() => ({ sessions: [] })),
    ]).then(([lootData, rosterData, sessionsData]) => {
      if (cancelled) return;
      const zoneList: RaidLootZoneInfo[] = lootData.zones || [];
      setZones(zoneList);
      setGroups(rosterData.groups || []);
      setRosterMembers((rosterData.members || []).map((m: { id: string; name: string }) => ({ id: m.id, name: m.name })));
      setZoneId((prev) => prev ?? zoneList.find((z) => z.id === 16597)?.id ?? zoneList[0]?.id ?? null);
      setSessions((sessionsData.sessions || []).filter((s: RaidSessionSummary) => s.isTest));
    });
    return () => {
      cancelled = true;
    };
  }, [council]);

  async function copyText(text: string, setter: (v: boolean) => void) {
    try {
      await navigator.clipboard.writeText(text);
      setter(true);
      setTimeout(() => setter(false), 2000);
    } catch {
      setError("No se pudo copiar al portapapeles; selecciona el texto manualmente");
    }
  }

  async function generateTestRaidCode() {
    if (!zoneId) return;
    setGeneratingRaid(true);
    setError("");
    setCopiedRaid(false);
    try {
      const res = await fetch(
        `/api/addon/export?zoneId=${zoneId}&groupId=${encodeURIComponent(groupId)}&test=1`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al generar el código");
      setRaidCode(data.code);
      setRaidStats(data.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setGeneratingRaid(false);
    }
  }

  async function simulateSession() {
    if (!zoneId) return;
    setSimulating(true);
    setError("");
    setCopiedSim(false);
    try {
      const res = await fetch("/api/addon/test/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ zoneId, groupId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al simular");
      setSimCode(data.code);
      setImportCode(data.code);
      setSimPreview(
        data.preview
          ? `${data.preview.zoneName} · ${data.preview.participants} participantes · ${data.preview.awards} premios · ${data.size} chars`
          : ""
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setSimulating(false);
    }
  }

  async function importTestSession() {
    if (!importCode.trim()) return;
    setImporting(true);
    setError("");
    setImportResult(null);
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: importCode, testMode: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al importar");
      setImportResult({
        summary: data.summary,
        warnings: data.warnings || [],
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

  async function runSelfCheck() {
    setChecking(true);
    setError("");
    setChecks(null);
    try {
      const res = await fetch("/api/addon/test/selfcheck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ zoneId, groupId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error en las comprobaciones");
      setChecks(data.checks || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setChecking(false);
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
    const res = await fetch(`/api/sessions?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      if (detail?.id === id) setDetail(null);
      await loadSessions();
    }
  }

  async function clearTests() {
    if (!window.confirm("¿Borrar todas las sesiones de prueba?")) return;
    const res = await fetch("/api/sessions?test=1", { method: "DELETE" });
    if (res.ok) {
      setDetail(null);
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
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-amber-300">Modo test · Addon WoWBis</h1>
          <p className="mt-1 text-sm text-slate-400">
            Prueba el ciclo completo (web → addon → reparto → web) sin tocar los datos reales. Solo council.
          </p>
        </div>
        <Link href="/addon" className="btn btn-secondary text-sm">
          Volver a Addon
        </Link>
      </header>

      {error && <div className="rounded-lg border border-red-800 bg-red-950/50 px-4 py-2 text-sm text-red-300">{error}</div>}

      <section className="card space-y-4 p-5">
        <h2 className="text-lg font-semibold text-amber-300">1 · Código de raid de prueba (web → addon)</h2>
        <p className="text-sm text-slate-400">
          En el juego entra con <code>/wb test</code> (no con <code>/wb</code>) e importa este código en la pestaña Sesión.
          El addon lo guardará aparte de la sesión real.
        </p>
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
          <button className="btn btn-primary" onClick={generateTestRaidCode} disabled={generatingRaid || !zoneId}>
            {generatingRaid ? "Generando…" : "Generar código TEST"}
          </button>
        </div>
        {raidStats && (
          <p className="text-xs text-slate-400">
            {raidStats.members} miembros · {raidStats.bosses} jefes · {raidStats.items} objetos ({raidStats.rankedItems} con
            candidatos) · {(raidCode.length / 1024).toFixed(1)} KB
          </p>
        )}
        {raidCode && (
          <>
            <textarea className="input h-48 font-mono text-xs" readOnly value={raidCode} onFocus={(e) => e.currentTarget.select()} />
            <div className="flex items-center gap-3">
              <button className="btn btn-secondary" onClick={() => copyText(raidCode, setCopiedRaid)}>
                {copiedRaid ? "¡Copiado!" : "Copiar código"}
              </button>
              <span className="text-xs text-slate-500">En el juego: /wb test → pestaña Sesión → Importar código de raid.</span>
            </div>
          </>
        )}
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="text-lg font-semibold text-amber-300">2 · Simular sesión del addon (para probar la importación web)</h2>
        <p className="text-sm text-slate-400">
          Genera una sesión de prueba con premios y preparación variados sin necesidad del cliente de WoW.
        </p>
        <button className="btn btn-primary" onClick={simulateSession} disabled={simulating || !zoneId}>
          {simulating ? "Simulando…" : "Generar exportación simulada"}
        </button>
        {simPreview && <p className="text-xs text-slate-400">{simPreview}</p>}
        {simCode && (
          <>
            <textarea className="input h-32 font-mono text-xs" readOnly value={simCode} onFocus={(e) => e.currentTarget.select()} />
            <div className="flex flex-wrap items-center gap-3">
              <button className="btn btn-secondary" onClick={() => copyText(simCode, setCopiedSim)}>
                {copiedSim ? "¡Copiado!" : "Copiar código"}
              </button>
              <button className="btn btn-secondary" onClick={() => setImportCode(simCode)}>
                Usar en la importación de abajo
              </button>
            </div>
          </>
        )}
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="text-lg font-semibold text-amber-300">3 · Importar sesión de prueba (addon → web)</h2>
        <p className="text-sm text-slate-400">
          Pega una exportación marcada como prueba (del addon en <code>/wb test</code> o la simulada arriba). No modifica
          «Recibidos» del roster y solo se guarda en el historial de pruebas.
        </p>
        <textarea
          className="input h-32 font-mono text-xs"
          placeholder="Pega aquí el código de sesión de prueba exportado por el addon"
          value={importCode}
          onChange={(e) => setImportCode(e.target.value)}
        />
        <button className="btn btn-primary" onClick={importTestSession} disabled={importing || !importCode.trim()}>
          {importing ? "Importando…" : "Importar sesión de prueba"}
        </button>
        {importResult && (
          <div className="rounded-lg border border-emerald-800 bg-emerald-950/40 p-3 text-sm text-emerald-200">
            <p className="font-medium">
              {importResult.updated ? "Sesión de prueba actualizada." : "Sesión de prueba importada."}
            </p>
            <p className="mt-1 text-emerald-300/80">
              {importResult.summary.awardCount} premios ({importResult.summary.mainAwardCount} asignados),{" "}
              {importResult.summary.participantCount} participantes. Objetos recibidos reales: sin cambios.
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

      <section className="card space-y-3 p-5">
        <h2 className="text-lg font-semibold text-amber-300">4 · Comprobaciones automáticas</h2>
        <button className="btn btn-secondary" onClick={runSelfCheck} disabled={checking}>
          {checking ? "Comprobando…" : "Ejecutar comprobaciones"}
        </button>
        {checks && (
          <ul className="space-y-1 text-sm">
            {checks.map((c, i) => (
              <li key={i} className={c.ok ? "text-emerald-300" : "text-red-300"}>
                {c.ok ? "✓" : "✗"} {c.name} <span className="text-xs text-slate-500">— {c.detail}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-amber-300">5 · Historial de pruebas</h2>
          {sessions.length > 0 && (
            <button className="btn-ghost text-xs text-red-400" onClick={clearTests}>
              Borrar todas las pruebas
            </button>
          )}
        </div>
        {sessions.length === 0 ? (
          <p className="text-sm text-slate-500">Todavía no hay sesiones de prueba importadas.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Fecha</th>
                  <th className="py-2 pr-4">Zona</th>
                  <th className="py-2 pr-4">Grupo</th>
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
