"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";

interface ChanakyaState {
  open: boolean;
  /** A question a screen handed the dock when it opened it. */
  seed: string | null;
  openDock: (opts?: { seed?: string }) => void;
  closeDock: () => void;
  toggleDock: () => void;
  clearSeed: () => void;
}

const Ctx = createContext<ChanakyaState>({
  open: false,
  seed: null,
  openDock: () => {},
  closeDock: () => {},
  toggleDock: () => {},
  clearSeed: () => {},
});

/**
 * Owns the docked assistant's open state and the question any screen seeded it
 * with. Mounted next to ThemeProvider so "Ask Chanakya" works from every page.
 */
export function ChanakyaProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [seed, setSeed] = useState<string | null>(null);

  const openDock = useCallback((opts?: { seed?: string }) => {
    setSeed(opts?.seed ?? null);
    setOpen(true);
  }, []);
  const closeDock = useCallback(() => setOpen(false), []);
  const toggleDock = useCallback(() => setOpen((o) => !o), []);
  const clearSeed = useCallback(() => setSeed(null), []);

  const value = useMemo(
    () => ({ open, seed, openDock, closeDock, toggleDock, clearSeed }),
    [open, seed, openDock, closeDock, toggleDock, clearSeed]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useChanakya() {
  return useContext(Ctx);
}
