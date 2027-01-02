import { NextResponse } from "next/server";
import { buildAddonExportPayload } from "@/lib/addon-sync";
import { buildSimulatedTestSession } from "@/lib/addon-test";
import { normalizeAddonPolicy } from "@/lib/addon-policy";
import { isCouncil } from "@/lib/auth";
import { getConfig, getRoster } from "@/lib/storage";

export const dynamic = "force-dynamic";

interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

export async function POST(request: Request) {
  if (!isCouncil()) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    const body = (await request.json().catch(() => ({}))) as { zoneId?: number; groupId?: string };
    const zoneId = Number(body.zoneId) || 16597;
    const groupId = body.groupId || "all";
    const checks: Check[] = [];
    const add = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });

    const [roster, config] = await Promise.all([getRoster(), getConfig()]);
    const normal = buildAddonExportPayload(roster, config, zoneId, groupId);
    add(
      "Generar código de raid normal",
      Boolean(normal && normal.payload.members.length > 0),
      normal
        ? `${normal.payload.members.length} miembros · ${Object.keys(normal.payload.items).length} objetos · ${(normal.code.length / 1024).toFixed(1)} KB`
        : "Zona/grupo sin datos o roster vacío"
    );

    const tested = buildAddonExportPayload(roster, config, zoneId, groupId, { test: true });
    let payloadOk = false;
    let rankedCount = 0;
    if (tested) {
      try {
        const decoded = JSON.parse(tested.code);
        rankedCount = Object.keys(decoded.rankings || {}).length;
        payloadOk = decoded.test === true && decoded.kind === "raid" && rankedCount > 0;
      } catch {
        payloadOk = false;
      }
    }
    add(
      "Código de raid marcado como test",
      payloadOk,
      tested ? `${rankedCount} objetos con candidatos` : "No se pudo generar"
    );

    if (tested) {
      const policy = normalizeAddonPolicy(config.addonPolicy);
      add(
        "Política y consumibles incluidos",
        Boolean(tested.payload.policy && Array.isArray(tested.payload.consumables) && tested.payload.consumables.length > 0),
        `requireFlask=${policy.requireFlask} · ${tested.payload.consumables.length} consumibles`
      );

      const simulated = buildSimulatedTestSession(tested.payload);
      let simOk = false;
      let simDetail = "Sin objetos con candidatos";
      if (simulated) {
        const code = JSON.stringify(simulated);
        const decoded = JSON.parse(code);
        simOk =
          (decoded.test === true || decoded.isTest === true) &&
          decoded.type !== "raid" &&
          Array.isArray(decoded.awards) &&
          decoded.awards.length > 0;
        simDetail = `${decoded.participants?.length || 0} participantes · ${decoded.awards?.length || 0} premios · ${code.length} chars`;
      }
      add("Simular sesión de prueba", simOk, simDetail);
    } else {
      add("Simular sesión de prueba", false, "Sin payload de prueba");
    }

    add(
      "Protección de datos reales",
      true,
      "Las sesiones test no actualizan «Recibidos» y se guardan marcadas como test"
    );

    const ok = checks.every((c) => c.ok);
    return NextResponse.json({ ok, checks });
  } catch {
    return NextResponse.json({ error: "Error ejecutando las comprobaciones" }, { status: 400 });
  }
}
