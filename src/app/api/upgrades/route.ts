import { NextResponse } from "next/server";
import { buildMemberUpgrades } from "@/lib/upgrades";
import { slugifyName } from "@/lib/slug";
import { getConfig, getItemNameTranslations, getRoster } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const memberId = searchParams.get("memberId");
  const slug = searchParams.get("member");
  const [roster, config] = await Promise.all([getRoster(), getConfig()]);

  let member = memberId ? roster.members.find((m) => m.id === memberId) : undefined;
  if (!member && slug) {
    const wanted = slugifyName(slug);
    member = roster.members.find(
      (m) =>
        m.id === slug ||
        slugifyName(m.charName) === wanted ||
        slugifyName(m.name) === wanted
    );
  }
  if (!member) {
    return NextResponse.json({ error: "Personaje no encontrado" }, { status: 404 });
  }

  const translations = await getItemNameTranslations();
  return NextResponse.json(
    buildMemberUpgrades(member, roster.members, config, translations)
  );
}
