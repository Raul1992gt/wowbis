import { NextResponse } from "next/server";
import { normalizeAddonPolicy } from "@/lib/addon-policy";
import { isCouncil } from "@/lib/auth";
import { getConfig, saveConfig } from "@/lib/storage";
import type { AddonPolicy } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const config = await getConfig();
  return NextResponse.json(normalizeAddonPolicy(config.addonPolicy));
}

export async function PUT(request: Request) {
  if (!isCouncil()) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    const body = (await request.json()) as Partial<AddonPolicy>;
    const policy = normalizeAddonPolicy(body);
    const config = await getConfig();
    await saveConfig({ ...config, addonPolicy: policy });
    return NextResponse.json(policy);
  } catch {
    return NextResponse.json({ error: "Política inválida" }, { status: 400 });
  }
}
