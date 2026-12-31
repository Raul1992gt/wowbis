import { NextResponse } from "next/server";
import { buildRaidLootZone, listRaidLootZones } from "@/lib/raid-loot";
import { getConfig, getItemNameTranslations, getRoster } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const zoneParam = searchParams.get("zoneId");
  if (!zoneParam) {
    return NextResponse.json({ zones: listRaidLootZones() });
  }

  const zoneId = Number(zoneParam);
  if (!Number.isFinite(zoneId) || zoneId <= 0) {
    return NextResponse.json({ error: "zoneId inválido" }, { status: 400 });
  }

  const groupId = searchParams.get("groupId");
  const [roster, config] = await Promise.all([getRoster(), getConfig()]);
  let members = roster.members;
  if (groupId && groupId !== "all") {
    const group = (roster.groups || []).find((g) => g.id === groupId);
    if (!group) return NextResponse.json({ error: "Grupo no encontrado" }, { status: 404 });
    const ids = new Set(group.memberIds);
    members = roster.members.filter((m) => ids.has(m.id));
  }
  const translations = await getItemNameTranslations();
  const data = buildRaidLootZone(zoneId, members, config, translations);
  if (!data) {
    return NextResponse.json({ error: "Zona no encontrada" }, { status: 404 });
  }
  return NextResponse.json(data);
}
