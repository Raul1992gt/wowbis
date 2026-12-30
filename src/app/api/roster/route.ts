import { NextResponse } from "next/server";
import { isCouncil } from "@/lib/auth";
import { getRoster, saveRoster } from "@/lib/storage";
import type { Member, RosterState } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const roster = await getRoster();
  return NextResponse.json(roster);
}

export async function POST(request: Request) {
  if (!isCouncil()) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    const body = (await request.json()) as {
      roster?: RosterState;
      member?: Member;
      deleteId?: string;
      toggleReceived?: { memberId: string; itemId: string };
      setCurrent?: { memberId: string; slots: Member["current"]; source: Member["currentSource"] };
    };

    if (body.roster) {
      if (!Array.isArray(body.roster.members)) throw new Error("Roster inválido");
      const saved = await saveRoster(body.roster);
      return NextResponse.json(saved);
    }

    const roster = await getRoster();
    const members = [...roster.members];

    if (body.deleteId) {
      const next = members.filter((m) => m.id !== body.deleteId);
      return NextResponse.json(await saveRoster({ ...roster, members: next }));
    }

    if (body.toggleReceived) {
      const { memberId, itemId } = body.toggleReceived;
      const idx = members.findIndex((m) => m.id === memberId);
      if (idx < 0) return NextResponse.json({ error: "Miembro no encontrado" }, { status: 404 });
      const received = new Set(members[idx].received.map(String));
      if (received.has(itemId)) received.delete(itemId);
      else received.add(itemId);
      members[idx] = { ...members[idx], received: [...received] };
      return NextResponse.json(await saveRoster({ ...roster, members }));
    }

    if (body.setCurrent) {
      const { memberId, slots, source } = body.setCurrent;
      const idx = members.findIndex((m) => m.id === memberId);
      if (idx < 0) return NextResponse.json({ error: "Miembro no encontrado" }, { status: 404 });
      members[idx] = {
        ...members[idx],
        current: slots,
        currentSource: source,
        currentUpdatedAt: new Date().toISOString(),
      };
      return NextResponse.json(await saveRoster({ ...roster, members }));
    }

    if (body.member) {
      const member = body.member;
      if (!member.id || !member.name || !member.charName || !member.classKey || !member.specKey) {
        return NextResponse.json({ error: "Faltan campos obligatorios del miembro" }, { status: 400 });
      }
      const idx = members.findIndex((m) => m.id === member.id);
      if (idx >= 0) members[idx] = { ...members[idx], ...member };
      else members.push(member);
      return NextResponse.json(await saveRoster({ ...roster, members }));
    }

    return NextResponse.json({ error: "Sin acción" }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Error" }, { status: 400 });
  }
}
