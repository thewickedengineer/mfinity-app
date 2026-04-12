"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import {
  LayoutDashboard, Receipt, PieChart, LogOut, ShieldCheck,
  ChevronDown, Sun, Moon, Menu, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useTheme } from "./theme-provider";
import { FinityIcon } from "./finity-logo";

const navItems = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/spending", label: "Transactions", icon: Receipt },
  { href: "/insights", label: "Insights", icon: PieChart },
];

export function Sidebar() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const { theme, toggle } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const isAdmin = (session?.user as { isAdmin?: boolean })?.isAdmin;
  const userName = session?.user?.name ?? "";
  const initial = userName.charAt(0).toUpperCase();

  function closeMobile() { setMobileOpen(false); }

  const navContent = (
    <>
      {/* Logo */}
      <div className="px-6 py-5 flex items-center gap-3">
        <FinityIcon size={48} />
        <span
          className="text-xl font-bold tracking-tight"
          style={{ color: theme === "light" ? "#1e3a5f" : "#10b981" }}
        >
          mFinity
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 mt-2">
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={closeMobile}
              className={cn("flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all mb-1")}
              style={
                isActive
                  ? { background: "rgba(16,185,129,0.15)", color: "#10b981" }
                  : { color: "var(--muted)" }
              }
            >
              <Icon className="w-5 h-5" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Bottom section */}
      <div className="px-4 pb-4 space-y-1">
        <button
          onClick={toggle}
          className="flex items-center gap-3 w-full px-4 py-3 rounded-xl text-sm font-medium transition-all hover:opacity-80"
          style={{ color: "var(--muted)", background: "rgba(128,128,128,0.07)" }}
        >
          {theme === "dark" ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          {theme === "dark" ? "Light mode" : "Dark mode"}
        </button>

        <div
          className="flex items-center gap-3 px-3 py-2.5 rounded-xl"
          style={{ background: "rgba(128,128,128,0.07)" }}
        >
          <div
            className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 text-sm font-bold text-white"
            style={{ background: "linear-gradient(135deg,#10b981,#059669)" }}
          >
            {isAdmin ? <ShieldCheck className="w-4 h-4" /> : initial}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate" style={{ color: "var(--foreground)" }}>{userName}</p>
            <p className="text-xs truncate" style={{ color: "var(--muted)" }}>
              {isAdmin ? "Administrator" : session?.user?.email}
            </p>
          </div>
          <ChevronDown className="w-4 h-4 flex-shrink-0" style={{ color: "var(--muted)" }} />
        </div>

        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="flex items-center gap-2 w-full px-3 py-2.5 rounded-xl text-sm transition-colors hover:opacity-70"
          style={{ color: "var(--muted)" }}
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </div>
    </>
  );

  return (
    <>
      {/* ── Mobile top bar ───────────────────────────────────────────────── */}
      <header
        className="lg:hidden fixed top-0 left-0 right-0 z-40 flex items-center justify-between px-4 h-14"
        style={{ background: "var(--sidebar-bg)", borderBottom: "1px solid var(--border)" }}
      >
        <div className="flex items-center gap-2">
          <FinityIcon size={32} />
          <span className="text-base font-bold" style={{ color: theme === "light" ? "#1e3a5f" : "#10b981" }}>
            mFinity
          </span>
        </div>
        <button
          onClick={() => setMobileOpen(true)}
          className="p-2 rounded-xl transition-opacity hover:opacity-70"
          style={{ color: "var(--foreground)" }}
          aria-label="Open menu"
        >
          <Menu className="w-5 h-5" />
        </button>
      </header>

      {/* ── Mobile drawer ────────────────────────────────────────────────── */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={closeMobile}
          />
          {/* Drawer panel */}
          <aside
            className="relative w-72 flex flex-col animate-slide-up"
            style={{ background: "var(--sidebar-bg)", borderRight: "1px solid var(--border)" }}
          >
            <button
              onClick={closeMobile}
              className="absolute right-3 top-3 p-2 rounded-xl hover:opacity-70"
              style={{ color: "var(--muted)" }}
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
            {navContent}
          </aside>
        </div>
      )}

      {/* ── Desktop sidebar ──────────────────────────────────────────────── */}
      <aside
        className="hidden lg:flex fixed left-0 top-0 bottom-0 w-64 flex-col z-30"
        style={{ background: "var(--sidebar-bg)", borderRight: "1px solid var(--border)" }}
      >
        {navContent}
      </aside>
    </>
  );
}
