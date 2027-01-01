import { NextResponse } from "next/server";
import { isCouncil } from "@/lib/auth";
import { mergeEquippedHistory } from "@/lib/equipment-history";
import { getRoster, saveRoster } from "@/lib/storage";
import type { Member, RaidGroup, RosterState } from "@/lib/types";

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
      createGroup?: { name: string; leader?: string; notes?: string };
      updateGroup?: { groupId: string; name?: string; leader?: string; notes?: string; memberIds?: string[] };
      deleteGroup?: { groupId: string };
    };

    if (body.roster) {
      if (!Array.isArray(body.roster.members)) throw new Error("Roster inválido");
      const saved = await saveRoster(body.roster);
      return NextResponse.json(saved);
    }

    const roster = await getRoster();
    const members = [...roster.members];
    const groups: RaidGroup[] = roster.groups || [];

    if (body.createGroup) {
      const name = (body.createGroup.name || "").trim();
      if (!name) return NextResponse.json({ error: "Falta el nombre del grupo" }, { status: 400 });
      const group: RaidGroup = {
        id: `group-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        leader: body.createGroup.leader?.trim() || undefined,
        notes: body.createGroup.notes?.trim() || undefined,
        memberIds: [],
        createdAt: new Date().toISOString(),
      };
      return NextResponse.json(await saveRoster({ ...roster, groups: [...groups, group] }));
    }

    if (body.updateGroup) {
      const { groupId, name, leader, notes, memberIds } = body.updateGroup;
      const idx = groups.findIndex((g) => g.id === groupId);
      if (idx < 0) return NextResponse.json({ error: "Grupo no encontrado" }, { status: 404 });
      let nextGroups = [...groups];
      if (memberIds !== undefined) {
        if (!Array.isArray(memberIds)) throw new Error("memberIds inválido");
        const validIds = new Set(members.map((m) => m.id));
        const clean = [...new Set(memberIds.filter((id) => validIds.has(id)))].slice(0, 10);
        // Un personaje solo puede pertenecer a un grupo: se mueve automáticamente
        nextGroups = nextGroups.map((g) =>
          g.id === groupId
            ? { ...g, memberIds: clean }
            : { ...g, memberIds: g.memberIds.filter((id) => !clean.includes(id)) }
        );
      }
      nextGroups[idx] = {
        ...nextGroups[idx],
        ...(name !== undefined ? { name: name.trim() || nextGroups[idx].name } : {}),
        ...(leader !== undefined ? { leader: leader.trim() || undefined } : {}),
        ...(notes !== undefined ? { notes: notes.trim() || undefined } : {}),
      };
      return NextResponse.json(await saveRoster({ ...roster, groups: nextGroups }));
    }

    if (body.deleteGroup) {
      const next = groups.filter((g) => g.id !== body.deleteGroup!.groupId);
      return NextResponse.json(await saveRoster({ ...roster, groups: next }));
    }

    if (body.deleteId) {
      const next = members.filter((m) => m.id !== body.deleteId);
      const cleanGroups = groups.map((g) => ({
        ...g,
        memberIds: g.memberIds.filter((id) => id !== body.deleteId),
      }));
      return NextResponse.json(await saveRoster({ ...roster, members: next, groups: cleanGroups }));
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
        equippedHistory: mergeEquippedHistory(members[idx].equippedHistory, members[idx].current, slots),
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
      if (idx >= 0) {
        const existing = members[idx];
        members[idx] = {
          ...existing,
          ...member,
          equippedHistory: mergeEquippedHistory(
            [...(existing.equippedHistory || []), ...(member.equippedHistory || [])],
            existing.current,
            member.current
          ),
        };
      } else {
        members.push({
          ...member,
          equippedHistory: mergeEquippedHistory(member.equippedHistory, member.current),
        });
      }
      return NextResponse.json(await saveRoster({ ...roster, members }));
    }

    return NextResponse.json({ error: "Sin acción" }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Error" }, { status: 400 });
  }
}
