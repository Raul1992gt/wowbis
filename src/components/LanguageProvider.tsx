"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { ItemIndexEntry } from "@/lib/types";

export type Lang = "en" | "es";

interface LanguageContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (item: { name: string; nameEs?: string }) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: "en",
  setLang: () => {},
  t: (item) => item.name,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    const saved = localStorage.getItem("wowbis_lang") as Lang;
    if (saved === "en" || saved === "es") {
      setLangState(saved);
    }
  }, []);

  const setLang = (newLang: Lang) => {
    setLangState(newLang);
    localStorage.setItem("wowbis_lang", newLang);
  };

  const t = (item: { name: string; nameEs?: string }) => {
    if (lang === "es" && item.nameEs) return item.nameEs;
    return item.name;
  };

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
