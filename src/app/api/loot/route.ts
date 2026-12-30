import { NextResponse } from "next/server";
import { evaluateLoot } from "@/lib/loot";
import { getConfig, getRoster } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const itemId = Number(searchParams.get("itemId"));
  if (!Number.isFinite(itemId) || itemId <= 0) {
    return NextResponse.json({ error: "itemId inválido" }, { status: 400 });
  }
  const [roster, config] = await Promise.all([getRoster(), getConfig()]);
  const result = evaluateLoot(itemId, roster.members, config);
  if (!result) return NextResponse.json({ error: "Objeto no encontrado" }, { status: 404 });
  return NextResponse.json(result);
}
