import { NextResponse } from "next/server";
import { getItemById } from "@/lib/items";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const raw = searchParams.get("ids") || "";
  const ids = raw.split(",").map(Number).filter((n) => Number.isFinite(n) && n > 0).slice(0, 500);
  const items = ids.map((id) => getItemById(id)).filter(Boolean);
  return NextResponse.json({ items });
}
