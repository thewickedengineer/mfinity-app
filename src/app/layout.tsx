import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Sidebar } from "@/components/sidebar";
import { Providers } from "@/components/providers";
import { auth } from "@/lib/auth";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "mFinity - Your personal finance buddy",
  description: "Take control of your financial future with smart tracking and insights",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const isAuthed = !!session?.user;

  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex" style={{ background: "var(--background)" }}>
        <Providers session={session}>
          {isAuthed && <Sidebar />}
          {/* pt-14 offsets the mobile top bar (h-14); removed on lg where sidebar is fixed left */}
          <main className={isAuthed ? "flex-1 lg:ml-64 min-h-screen pt-14 lg:pt-0" : "flex-1 min-h-screen"}>
            {children}
          </main>
        </Providers>
      </body>
    </html>
  );
}
