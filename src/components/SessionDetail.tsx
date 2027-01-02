import type { RaidSession } from "@/lib/types";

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

export function SessionDetail({
  session,
  memberName,
}: {
  session: RaidSession;
  memberName: (id: string) => string;
}) {
  const awards = [...session.awards].sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")));
  const participants = [...session.participants].sort((a, b) =>
    memberName(a.memberId).localeCompare(memberName(b.memberId))
  );
  return (
    <div className="space-y-4 rounded-lg border border-slate-800 bg-slate-950/50 p-4">
      <div>
        <h3 className="font-semibold text-slate-200">
          {session.isTest ? "[TEST] " : ""}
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
                  <td className="py-1 pr-3">
                    {p.attitude === undefined ? "—" : p.attitude > 0 ? "+1" : p.attitude < 0 ? "−1" : "0"}
                  </td>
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
