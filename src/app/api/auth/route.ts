import { NextResponse } from "next/server";
import { checkPassword, createSessionToken, isCouncil, SESSION_COOKIE } from "@/lib/auth";

export async function GET() {
  return NextResponse.json({ council: isCouncil() });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { password?: string };
    if (!checkPassword(body.password || "")) {
      return NextResponse.json({ error: "Contraseña incorrecta" }, { status: 401 });
    }
    const res = NextResponse.json({ council: true });
    const secure = request.headers.get("x-forwarded-proto") === "https" || new URL(request.url).protocol === "https:";
    res.cookies.set(SESSION_COOKIE, createSessionToken(), {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });
    return res;
  } catch {
    return NextResponse.json({ error: "Petición inválida" }, { status: 400 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ council: false });
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
