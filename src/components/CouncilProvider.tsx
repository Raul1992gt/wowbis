"use client";

import { createContext, useContext, useEffect, useState } from "react";

interface CouncilContextValue {
  council: boolean;
  setCouncil: (value: boolean) => void;
}

const CouncilContext = createContext<CouncilContextValue>({
  council: false,
  setCouncil: () => {},
});

export function CouncilProvider({ children }: { children: React.ReactNode }) {
  const [council, setCouncil] = useState(false);

  useEffect(() => {
    fetch("/api/auth")
      .then((r) => r.json())
      .then((d) => setCouncil(Boolean(d.council)))
      .catch(() => {});
  }, []);

  return (
    <CouncilContext.Provider value={{ council, setCouncil }}>
      {children}
    </CouncilContext.Provider>
  );
}

export function useCouncil() {
  return useContext(CouncilContext);
}
