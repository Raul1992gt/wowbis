import { NextResponse } from "next/server";
import { getItemById, withTranslations } from "@/lib/items";
import { getItemNameTranslations } from "@/lib/storage";
import type { ItemIndexEntry } from "@/lib/types";

const MAX_IDS = 5000;

function cleanIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)
    .slice(0, MAX_IDS);
}

async function lookup(ids: number[]): Promise<ItemIndexEntry[]> {
  const translations = await getItemNameTranslations();
  return ids
    .map((id) => getItemById(id))
    .filter((item): item is ItemIndexEntry => Boolean(item))
    .map((item) => withTranslations(item, translations));
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const raw = (searchParams.get("ids") || "").split(",");
  const ids = cleanIds(raw);
  return NextResponse.json({ items: await lookup(ids) });
}

// POST { ids: number[] } para rosters grandes: evita URLs largas y el límite de ids.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = cleanIds(body?.ids);
  return NextResponse.json({ items: await lookup(ids) });
}
