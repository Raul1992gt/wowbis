import { NextResponse } from "next/server";
import { fetchArmoryEquipment } from "@/lib/armory";
import { isCouncil } from "@/lib/auth";
import { mergeEquippedHistory } from "@/lib/equipment-history";
import { getRoster, saveItemNameTranslations, saveRoster } from "@/lib/storage";

export const dynamic = "force-dynamic";

// Consulta de equipo actual (council) y guarda en el roster si se pasa memberId.
export async function POST(request: Request) {
  if (!isCouncil()) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    const body = (await request.json()) as { charName?: string; memberId?: string; region?: "eu" };
    const charName = body.charName?.trim();
    if (!charName) return NextResponse.json({ error: "Falta charName" }, { status: 400 });
    const result = await fetchArmoryEquipment(charName, body.region || "eu");

    // Armory responde en es_ES: aprovechamos los nombres para traducir el equipo.
    await saveItemNameTranslations(result.namesEs);

    if (body.memberId) {
      const roster = await getRoster();
      const members = roster.members.map((m) =>
        m.id === body.memberId
          ? {
              ...m,
              equippedHistory: mergeEquippedHistory(m.equippedHistory, m.current, result.slots),
              current: result.slots,
              currentSource: "armory" as const,
              currentUpdatedAt: new Date().toISOString(),
            }
          : m,
      );
      await saveRoster({ ...roster, members });
    }
    return NextResponse.json({ slots: result.slots, equipmentSummaryUrl: result.equipmentSummaryUrl });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Error de Armory" }, { status: 502 });
  }
}
