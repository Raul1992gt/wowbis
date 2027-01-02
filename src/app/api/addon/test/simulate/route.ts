import { NextResponse } from "next/server";
import { buildAddonExportPayload } from "@/lib/addon-sync";
import { buildSimulatedTestSession } from "@/lib/addon-test";
import { isCouncil } from "@/lib/auth";
import { getConfig, getRoster } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isCouncil()) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    const body = (await request.json()) as { zoneId?: number; groupId?: string };
    const zoneId = Number(body.zoneId);
    const groupId = body.groupId || "all";
    if (!Number.isFinite(zoneId) || zoneId <= 0) {
      return NextResponse.json({ error: "zoneId inválido" }, { status: 400 });
    }
    const [roster, config] = await Promise.all([getRoster(), getConfig()]);
    const built = buildAddonExportPayload(roster, config, zoneId, groupId, { test: true });
    if (!built) return NextResponse.json({ error: "Zona o grupo no encontrado" }, { status: 404 });
    const session = buildSimulatedTestSession(built.payload);
    if (!session) {
      return NextResponse.json(
        { error: "El código no tiene miembros u objetos con candidatos para simular una sesión" },
        { status: 400 }
      );
    }
    const code = JSON.stringify(session);
    return NextResponse.json({
      code,
      size: code.length,
      preview: {
        id: session.id,
        zoneName: session.zoneName,
        groupName: session.groupName,
        participants: session.participants.length,
        awards: session.awards.length,
      },
    });
  } catch {
    return NextResponse.json({ error: "No se pudo simular la sesión" }, { status: 400 });
  }
}
