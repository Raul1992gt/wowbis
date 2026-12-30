import { NextResponse } from "next/server";
import { isCouncil } from "@/lib/auth";
import { getConfig, saveConfig } from "@/lib/storage";
import type { AppConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await getConfig());
}

export async function PUT(request: Request) {
  if (!isCouncil()) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    const body = (await request.json()) as AppConfig;
    if (!body.specWeights || typeof body.specWeights !== "object") {
      return NextResponse.json({ error: "Config inválida" }, { status: 400 });
    }
    return NextResponse.json(await saveConfig(body));
  } catch {
    return NextResponse.json({ error: "Petición inválida" }, { status: 400 });
  }
}
