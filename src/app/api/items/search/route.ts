import { NextResponse } from "next/server";
import { searchItems } from "@/lib/items";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") || "";
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") || 15)));
  return NextResponse.json({ items: searchItems(q, limit) });
}
