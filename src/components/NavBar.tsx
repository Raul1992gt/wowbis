"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useCouncil } from "./CouncilProvider";
import { useLanguage } from "./LanguageProvider";

export function NavBar() {
  const pathname = usePathname();
  const { council, setCouncil } = useCouncil();
  const { lang, setLang } = useLanguage();
  const [showLogin, setShowLogin] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function login() {
    setError("");
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (res.ok) {
      setCouncil(true);
      setShowLogin(false);
      setPassword("");
    } else {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Error");
    }
  }

  async function logout() {
    await fetch("/api/auth", { method: "DELETE" });
    setCouncil(false);
  }

  const links = [
    { href: "/", label: "Buscador de loot" },
    { href: "/raid-loot", label: "Botín de raid" },
    { href: "/mejoras", label: "Mis mejoras" },
    { href: "/roster", label: "Roster" },
    { href: "/groups", label: "Grupos 10" },
    { href: "/weights", label: "Pesos" },
    { href: "/addon", label: "Addon" },
  ];

  return (
    <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-6">
          <Link href="/" className="text-lg font-bold tracking-tight text-amber-400">
            WoWBis <span className="text-xs font-normal text-slate-500">Forever EU</span>
          </Link>
          <nav className="flex flex-wrap gap-1">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={`rounded-lg px-3 py-1.5 text-sm ${
                  pathname === l.href ? "bg-slate-800 text-amber-300" : "text-slate-400 hover:text-slate-100"
                }`}
              >
                {l.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center rounded-lg border border-slate-700 bg-slate-800 p-0.5 text-xs">
            <button
              onClick={() => setLang("en")}
              className={`flex items-center gap-1 rounded-md px-2 py-1 transition ${
                lang === "en" ? "bg-slate-700 text-amber-300 font-medium" : "text-slate-400 hover:text-slate-200"
              }`}
              title="English"
            >
              <span>🇬🇧</span> EN
            </button>
            <button
              onClick={() => setLang("es")}
              className={`flex items-center gap-1 rounded-md px-2 py-1 transition ${
                lang === "es" ? "bg-slate-700 text-amber-300 font-medium" : "text-slate-400 hover:text-slate-200"
              }`}
              title="Español"
            >
              <span>🇪🇸</span> ES
            </button>
          </div>
          {council ? (
            <span className="flex items-center gap-2 text-xs text-emerald-400">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Council
              <button onClick={logout} className="btn-ghost text-xs">Salir</button>
            </span>
          ) : (
            <button className="btn btn-secondary text-xs" onClick={() => setShowLogin((v) => !v)}>
              Acceso council
            </button>
          )}
        </div>
      </div>
      {showLogin && !council && (
        <div className="border-t border-slate-800 bg-slate-900 px-4 py-3">
          <div className="mx-auto flex max-w-md items-center gap-2">
            <input
              type="password"
              className="input"
              placeholder="Contraseña del council"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && login()}
            />
            <button className="btn btn-primary" onClick={login}>Entrar</button>
          </div>
          {error && <p className="mx-auto mt-1 max-w-md text-xs text-red-400">{error}</p>}
        </div>
      )}
    </header>
  );
}
