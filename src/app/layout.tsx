import type { Metadata } from "next";
import "./globals.css";
import { NavBar } from "@/components/NavBar";
import { CouncilProvider } from "@/components/CouncilProvider";
import { LanguageProvider } from "@/components/LanguageProvider";

export const metadata: Metadata = {
  title: "WoW Bis · Loot Council",
  description: "BiS y prioridades de loot para WoW Forever",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <CouncilProvider>
          <LanguageProvider>
            <NavBar />
            <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
          </LanguageProvider>
        </CouncilProvider>
      </body>
    </html>
  );
}
