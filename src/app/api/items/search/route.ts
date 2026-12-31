import { NextResponse } from "next/server";
import { searchItems, withTranslations } from "@/lib/items";
import { getItemNameTranslations } from "@/lib/storage";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") || "";
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") || 15)));
  const translations = await getItemNameTranslations();
  const items = searchItems(q, limit, translations).map((item) => withTranslations(item, translations));
  return NextResponse.json({ items });
}
