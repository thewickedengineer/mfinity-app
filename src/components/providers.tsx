"use client";

import { SessionProvider } from "next-auth/react";
import type { Session } from "next-auth";
import { ThemeProvider } from "./theme-provider";
import type { Theme } from "@/lib/theme";
import { ChanakyaProvider } from "./chanakya-provider";
import { PageTitleProvider } from "./page-header";

export function Providers({
  children,
  session,
  theme,
}: {
  children: React.ReactNode;
  session: Session | null;
  theme: Theme;
}) {
  return (
    <SessionProvider session={session}>
      <ThemeProvider initial={theme}>
        <ChanakyaProvider>
          <PageTitleProvider>{children}</PageTitleProvider>
        </ChanakyaProvider>
      </ThemeProvider>
    </SessionProvider>
  );
}
