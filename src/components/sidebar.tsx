"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { Sun, Moon, Menu, X, LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTheme } from "./theme-provider";
import { NAV_GROUPS, type NavItem } from "@/lib/nav";
import { FinityIcon } from "./finity-logo";

const WIDTH = 238;

function NavLink({ item, active, onNavigate }: { item: NavItem; active: boolean; onNavigate: () => void }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className="relative flex items-center gap-[11px] rounded-lg px-2.5 py-[9px] text-[13.5px] font-medium transition-colors duration-150"
      style={{
        background: active ? "var(--emdim)" : "transparent",
        color: active ? "var(--nav-active)" : "var(--ink2)",
      }}
    >
      {active && (
        <span
          aria-hidden
          className="absolute left-0 top-1 bottom-1 rounded-r"
          style={{ width: 2, background: "var(--em)" }}
        />
      )}
      <Icon style={{ width: 17, height: 17 }} />
      <span className="truncate">{item.label}</span>
      {item.badge && (
        <span className="mf-num ml-auto text-[10px] font-bold" style={{ color: "var(--ink3)" }}>
          {item.badge}
        </span>
      )}
      {item.pulse && (
        <span
          aria-hidden
          className="mf-pulse ml-auto rounded-full"
          style={{ width: 6, height: 6, background: "var(--em)" }}
        />
      )}
    </Link>
  );
}

function SidebarBody({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const { theme, toggle } = useTheme();

  const userName = session?.user?.name ?? "";
  const initial = userName.charAt(0).toUpperCase() || "?";

  return (
    <>
      {/* Brand */}
      <div
        className="flex items-center gap-2.5 px-[18px] pb-4 pt-[18px]"
        style={{ borderBottom: "1px solid var(--line)" }}
      >
        <FinityIcon size={34} />
        <div className="min-w-0">
          <div className="text-[16px] font-bold leading-tight tracking-[-0.02em]" style={{ color: "var(--ink)" }}>
            mFinity
          </div>
          <div
            className="text-[9px] font-bold uppercase leading-tight tracking-[.16em]"
            style={{ color: "var(--em)" }}
          >
            AI Finance OS
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group, i) => {
          const items = group.items.filter((it) => it.enabled);
          if (items.length === 0) return null;
          return (
            <div key={group.label} style={{ marginTop: i === 0 ? 0 : 18 }}>
              <div
                className="px-2.5 pb-1.5 text-[9.5px] font-bold uppercase tracking-[.18em]"
                style={{ color: "var(--ink3)" }}
              >
                {group.label}
              </div>
              <div className="flex flex-col gap-0.5">
                {items.map((item) => (
                  <NavLink
                    key={item.href}
                    item={item}
                    active={pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href + "/"))}
                    onNavigate={onNavigate}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="flex items-center gap-2.5 p-3" style={{ borderTop: "1px solid var(--line)" }}>
        <div
          className="flex shrink-0 items-center justify-center text-[12px] font-bold"
          style={{
            width: 30, height: 30, borderRadius: 8,
            background: "linear-gradient(135deg,#34d399,#059669)",
            color: "var(--on-em)",
          }}
        >
          {initial}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-semibold" style={{ color: "var(--ink)" }}>
            {userName}
          </div>
          <div className="truncate text-[10.5px]" style={{ color: "var(--ink3)" }}>
            {session?.user?.email}
          </div>
        </div>
        <button
          onClick={toggle}
          aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          className="flex shrink-0 items-center justify-center rounded-lg p-1.5 transition-colors duration-150"
          style={{ border: "1px solid var(--line)", color: "var(--ink2)" }}
        >
          {theme === "dark" ? <Sun style={{ width: 15, height: 15 }} /> : <Moon style={{ width: 15, height: 15 }} />}
        </button>
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          aria-label="Sign out"
          className="flex shrink-0 items-center justify-center rounded-lg p-1.5 transition-colors duration-150"
          style={{ border: "1px solid var(--line)", color: "var(--ink2)" }}
        >
          <LogOut style={{ width: 15, height: 15 }} />
        </button>
      </div>
    </>
  );
}

export function Sidebar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const close = () => setMobileOpen(false);

  return (
    <>
      {/* Mobile top bar */}
      <header
        className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between px-4 lg:hidden"
        style={{ background: "var(--bg)", borderBottom: "1px solid var(--line)" }}
      >
        <div className="flex items-center gap-2">
          <FinityIcon size={28} />
          <span className="text-[15px] font-bold tracking-[-0.02em]" style={{ color: "var(--ink)" }}>
            mFinity
          </span>
        </div>
        <button
          onClick={() => setMobileOpen(true)}
          aria-label="Open menu"
          className="rounded-lg p-2"
          style={{ color: "var(--ink2)", border: "1px solid var(--line)" }}
        >
          <Menu style={{ width: 17, height: 17 }} />
        </button>
      </header>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={close} />
          <aside
            className="mf-rise relative flex flex-col"
            style={{ width: WIDTH, background: "var(--panel)", borderRight: "1px solid var(--line)" }}
          >
            <button
              onClick={close}
              aria-label="Close menu"
              className="absolute right-2.5 top-3 rounded-lg p-1.5"
              style={{ color: "var(--ink2)" }}
            >
              <X style={{ width: 16, height: 16 }} />
            </button>
            <SidebarBody onNavigate={close} />
          </aside>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside
        className={cn("sticky top-0 hidden h-screen shrink-0 flex-col lg:flex")}
        style={{ width: WIDTH, background: "var(--panel)", borderRight: "1px solid var(--line)" }}
      >
        <SidebarBody onNavigate={close} />
      </aside>
    </>
  );
}
