import crypto from "node:crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "wowbis_council";

function secret(): string {
  return process.env.SESSION_SECRET || "dev-only-secret-change-me";
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", secret()).update(payload).digest("hex");
}

export function createSessionToken(): string {
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000; // 7 días
  const payload = `council:${exp}`;
  return `${payload}.${sign(payload)}`;
}

export function isValidSession(token?: string): boolean {
  if (!token) return false;
  const idx = token.lastIndexOf(".");
  if (idx < 0) return false;
  const payload = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  const expected = sign(payload);
  if (sig.length !== expected.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
  const [, exp] = payload.split(":");
  return Number(exp) > Date.now();
}

export function isCouncil(): boolean {
  return isValidSession(cookies().get(COOKIE_NAME)?.value);
}

export function checkPassword(input: string): boolean {
  const expected = process.env.EDIT_PASSWORD;
  if (!expected) return false;
  const a = Buffer.from(input);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export const SESSION_COOKIE = COOKIE_NAME;
