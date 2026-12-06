"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { THEME_COOKIE, type Theme } from "@/lib/theme";

const ThemeContext = createContext<{ theme: Theme; toggle: () => void }>({
  theme: "dark",
  toggle: () => {},
});

/**
 * The theme is rendered by the server from the `finity-theme` cookie and set on
 * <html data-theme>. Server and client therefore always agree — no pre-paint
 * script, no flash, and no hydration mismatch. The toggle writes the cookie so
 * the next request renders the same way.
 */
export function ThemeProvider({
  children,
  initial,
}: {
  children: React.ReactNode;
  initial: Theme;
}) {
  const [theme, setTheme] = useState<Theme>(initial);

  const toggle = useCallback(() => {
    setTheme((current) => {
      const next: Theme = current === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      // One year, site-wide. Not sensitive — a display preference.
      document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
      return next;
    });
  }, []);

  const value = useMemo(() => ({ theme, toggle }), [theme, toggle]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
