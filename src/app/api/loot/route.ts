import { NextResponse } from "next/server";
import { evaluateLoot } from "@/lib/loot";
import { withTranslations } from "@/lib/items";
import { getConfig, getItemNameTranslations, getRoster } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const itemId = Number(searchParams.get("itemId"));
  if (!Number.isFinite(itemId) || itemId <= 0) {
    return NextResponse.json({ error: "itemId inválido" }, { status: 400 });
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
  const result = evaluateLoot(itemId, members, config);
  if (!result) return NextResponse.json({ error: "Objeto no encontrado" }, { status: 404 });
  const translations = await getItemNameTranslations();
  return NextResponse.json({
    ...result,
    item: withTranslations(result.item, translations),
    candidates: result.candidates.map((c) =>
      c.currentItem ? { ...c, currentItem: withTranslations(c.currentItem, translations) } : c
    ),
  });
}
