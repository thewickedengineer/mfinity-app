import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";
import { Providers } from "@/components/providers";
import { AppShell } from "@/components/app-shell";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";
import { auth } from "@/lib/auth";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "mFinity — AI Finance OS",
  description: "Your accounts, spending and portfolio in one place.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [session, cookieStore] = await Promise.all([auth(), cookies()]);
  const isAuthed = !!session?.user;

  // Rendered server-side so the first paint is already the right palette and
  // the client has nothing to correct.
  const theme = parseTheme(cookieStore.get(THEME_COOKIE)?.value);

  return (
    <html
      lang="en"
      data-theme={theme}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full" style={{ background: "var(--bg)" }}>
        <Providers session={session} theme={theme}>
          {isAuthed ? <AppShell>{children}</AppShell> : <main className="min-h-screen">{children}</main>}
        </Providers>
      </body>
    </html>
  );
}
