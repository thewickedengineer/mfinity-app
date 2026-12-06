/**
 * Shared by the server layout and the client provider, so it must NOT live in a
 * "use client" module — every export of one becomes a client reference on the
 * server, and the constant would arrive as a proxy rather than this string.
 */
export const THEME_COOKIE = "finity-theme";

export type Theme = "dark" | "light";

export function parseTheme(value: string | undefined): Theme {
  return value === "light" ? "light" : "dark";
}
