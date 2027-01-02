import { getItemById } from "./items";
import { getRoster, getSession, saveRoster, saveSession } from "./storage";
import type {
  AwardKind,
  Punctuality,
  RaidSession,
  RaidSessionAward,
  RaidSessionParticipant,
  RaidSessionSummary,
} from "./types";
import { summarizeSession } from "./storage";

const AWARD_KINDS: AwardKind[] = ["main", "offspec", "free", "de", "bank", "unassigned"];
const PUNCTUALITY: Punctuality[] = ["on_time", "late", "absent", "unknown"];

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function asString(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

function asNumber(v: unknown): number | undefined {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function sanitizeId(v: unknown): string {
  const s = asString(v);
  if (s && /^[A-Za-z0-9_-]{4,80}$/.test(s)) return s;
  return `raid-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export interface ImportResult {
  session: RaidSession;
  summary: RaidSessionSummary;
  warnings: string[];
  updatedMembers: number;
  updated: boolean;
}

export interface ImportOptions {
  testMode?: boolean;
}

export async function importRaidSession(input: unknown, options?: ImportOptions): Promise<ImportResult> {
  let raw: unknown = input;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw.trim());
    } catch {
      throw new Error("El código no es un JSON válido");
    }
  }
  const obj = asRecord(raw);
  if (obj.v !== undefined && Number(obj.v) > 1) {
    throw new Error("Versión de código de sesión no soportada");
  }
  if (obj.type && obj.type !== "session") {
    throw new Error("El código pegado no es una sesión (¿es un código de raid?)");
  }
  const testMode = options?.testMode === true;
  const codeIsTest = obj.test === true || obj.isTest === true;
  if (codeIsTest && !testMode) {
    throw new Error("Este código es de prueba; impórtalo en la página de Modo test");
  }
  if (testMode && !codeIsTest) {
    throw new Error("Este código no está marcado como prueba; impórtalo en la importación normal");
  }

  let id = sanitizeId(obj.id);
  if (testMode && !id.startsWith("test-")) id = `test-${id}`;
  const existing = await getSession(id);

  const roster = await getRoster();
  const validMemberIds = new Set(roster.members.map((m) => m.id));
  const warnings: string[] = [];
  if (existing) {
    warnings.push("Se actualizó una sesión ya importada; «Recibidos» no se revierte si quitaste premios.");
  }
  const source = asRecord(obj.source);

  const participants: RaidSessionParticipant[] = [];
  const rawParticipants = Array.isArray(obj.participants) ? obj.participants : [];
  for (const p of rawParticipants) {
    const rec = asRecord(p);
    const memberId = asString(rec.memberId);
    if (!memberId || !validMemberIds.has(memberId)) {
      warnings.push(`Participante desconocido ignorado: ${memberId || "?"}`);
      continue;
    }
    const punctuality = PUNCTUALITY.includes(rec.punctuality as Punctuality)
      ? (rec.punctuality as Punctuality)
      : undefined;
    const elixirs = Array.isArray(rec.elixirs)
      ? [...new Set(rec.elixirs.filter((e): e is string => typeof e === "string"))]
      : [];
    const attitudeNum = asNumber(rec.attitude);
    const attitude = attitudeNum === undefined ? undefined : Math.max(-1, Math.min(1, Math.round(attitudeNum)));
    participants.push({
      memberId,
      ...(typeof rec.present === "boolean" ? { present: rec.present } : {}),
      ...(punctuality ? { punctuality } : {}),
      ...(rec.flask === true || rec.flask === false || rec.flask === null ? { flask: rec.flask } : {}),
      ...(elixirs.length > 0 ? { elixirs } : {}),
      ...(attitude !== undefined ? { attitude } : {}),
      ...(asString(rec.note) ? { note: asString(rec.note) } : {}),
    });
  }

  const awards: RaidSessionAward[] = [];
  const seenAwardIds = new Set<string>();
  const rawAwards = Array.isArray(obj.awards) ? obj.awards : [];
  const receivedByMember = new Map<string, Set<string>>();
  for (const a of rawAwards) {
    const rec = asRecord(a);
    const itemId = asNumber(rec.itemId);
    const kind = AWARD_KINDS.includes(rec.kind as AwardKind) ? (rec.kind as AwardKind) : null;
    if (!itemId || !Number.isInteger(itemId) || itemId <= 0 || !kind) {
      warnings.push("Premio con item o tipo inválido ignorado");
      continue;
    }
    if (!getItemById(itemId)) {
      warnings.push(`Objeto ${itemId} no está en el índice; se importa igualmente`);
    }
    let memberId = asString(rec.memberId) || null;
    if ((kind === "main" || kind === "offspec") && (!memberId || !validMemberIds.has(memberId))) {
      warnings.push(`Premio de objeto ${itemId} sin miembro válido; se ignora`);
      continue;
    }
    if (memberId && !validMemberIds.has(memberId)) memberId = null;
    if (kind !== "main" && kind !== "offspec") memberId = null;

    let awardId = asString(rec.id) || `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    if (seenAwardIds.has(awardId)) awardId = `${awardId}-${awards.length}`;
    seenAwardIds.add(awardId);

    const value = asNumber(rec.value);
    const award: RaidSessionAward = {
      id: awardId,
      itemId,
      ...(memberId ? { memberId } : {}),
      ...(asString(rec.bossKey) ? { bossKey: asString(rec.bossKey) } : {}),
      kind,
      ...(value !== undefined ? { value: Math.max(0, Math.min(1, value)) } : {}),
      ...(asString(rec.at) ? { at: asString(rec.at) } : {}),
      ...(asString(rec.by) ? { by: asString(rec.by) } : {}),
      ...(asString(rec.note) ? { note: asString(rec.note) } : {}),
    };
    awards.push(award);
    if (memberId && (kind === "main" || kind === "offspec")) {
      if (!receivedByMember.has(memberId)) receivedByMember.set(memberId, new Set());
      receivedByMember.get(memberId)!.add(String(itemId));
    }
  }

  let updatedMembers = 0;
  if (!testMode) {
    const members = roster.members.map((m) => {
      const add = receivedByMember.get(m.id);
      if (!add || add.size === 0) return m;
      const current = new Set([...(m.received || []).map(String)]);
      let changed = false;
      for (const itemId of add) {
        if (!current.has(itemId)) {
          current.add(itemId);
          changed = true;
        }
      }
      if (!changed) return m;
      updatedMembers++;
      return { ...m, received: [...current] };
    });
    if (updatedMembers > 0) {
      await saveRoster({ ...roster, members });
    }
  }

  const now = new Date().toISOString();
  const session: RaidSession = {
    id,
    createdAt: asString(obj.createdAt) || now,
    importedAt: now,
    ...(testMode ? { isTest: true } : {}),
    ...(asNumber(source.zoneId) || asNumber(obj.zoneId)
      ? { zoneId: asNumber(source.zoneId) ?? asNumber(obj.zoneId) }
      : {}),
    ...(asString(source.zoneName) || asString(obj.zoneName)
      ? { zoneName: asString(source.zoneName) || asString(obj.zoneName) }
      : {}),
    ...(asString(source.groupId) || asString(obj.groupId)
      ? { groupId: asString(source.groupId) || asString(obj.groupId) }
      : {}),
    ...(asString(source.groupName) || asString(obj.groupName)
      ? { groupName: asString(source.groupName) || asString(obj.groupName) }
      : {}),
    ...(asString(obj.host) ? { host: asString(obj.host) } : {}),
    ...(obj.lootMode === "ml" || obj.lootMode === "group" ? { lootMode: obj.lootMode } : {}),
    ...(asString(obj.startedAt) ? { startedAt: asString(obj.startedAt) } : {}),
    ...(asString(obj.endedAt) ? { endedAt: asString(obj.endedAt) } : {}),
    participants,
    awards,
    ...(asString(obj.notes) ? { notes: asString(obj.notes) } : {}),
    ...(asString(obj.source) ? { source: asString(obj.source) } : {}),
    ...(asString(obj.exportedAt) ? { exportedAt: asString(obj.exportedAt) } : {}),
  };

  const saved = await saveSession(session);
  return { session: saved, summary: summarizeSession(saved), warnings, updatedMembers, updated: Boolean(existing) };
}
