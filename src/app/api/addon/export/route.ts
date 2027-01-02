import { NextResponse } from "next/server";
import { buildAddonExportPayload } from "@/lib/addon-sync";
import { isCouncil } from "@/lib/auth";
import { getConfig, getRoster } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isCouncil()) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const zoneId = Number(searchParams.get("zoneId"));
  const groupId = searchParams.get("groupId") || "all";
  const test = searchParams.get("test") === "1" || searchParams.get("test") === "true";
  if (!Number.isFinite(zoneId) || zoneId <= 0) {
    return NextResponse.json({ error: "zoneId inválido" }, { status: 400 });
  }
  const [roster, config] = await Promise.all([getRoster(), getConfig()]);
  const built = buildAddonExportPayload(roster, config, zoneId, groupId, { test });
  if (!built) return NextResponse.json({ error: "Zona o grupo no encontrado" }, { status: 404 });
  const { payload, code } = built;
  return NextResponse.json({
    code,
    test,
    size: code.length,
    stats: {
      members: payload.members.length,
      bosses: payload.bosses.length,
      items: Object.keys(payload.items).length,
      rankedItems: Object.keys(payload.rankings).length,
    },
    payload,
  });
}
