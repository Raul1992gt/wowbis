import { NextResponse } from "next/server";
import { importRaidSession } from "@/lib/addon-import";
import { isCouncil } from "@/lib/auth";
import { deleteSession, getSession, listSessions } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isCouncil()) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (id) {
    const session = await getSession(id);
    if (!session) return NextResponse.json({ error: "Sesión no encontrada" }, { status: 404 });
    return NextResponse.json({ session });
  }
  return NextResponse.json({ sessions: await listSessions() });
}

export async function POST(request: Request) {
  if (!isCouncil()) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    const body = (await request.json()) as { code?: string; session?: unknown };
    const input = body.code !== undefined ? body.code : body.session;
    if (input === undefined) {
      return NextResponse.json({ error: "Falta el código de sesión" }, { status: 400 });
    }
    const result = await importRaidSession(input);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error al importar la sesión";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  if (!isCouncil()) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Falta id" }, { status: 400 });
  await deleteSession(id);
  return NextResponse.json({ ok: true });
}
