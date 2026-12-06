"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Landmark, ReceiptText, Sparkles } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useChanakya } from "./chanakya-provider";

interface Tab {
  label: string;
  icon: LucideIcon;
  href?: string;
  /** Chanakya isn't a route yet — it opens the dock instead. */
  action?: "chanakya";
  match: (pathname: string) => boolean;
}

const TABS: Tab[] = [
  { label: "Home", icon: LayoutDashboard, href: "/", match: (p) => p === "/" },
  { label: "Accounts", icon: Landmark, href: "/accounts", match: (p) => p.startsWith("/accounts") },
  { label: "Activity", icon: ReceiptText, href: "/transactions", match: (p) => p.startsWith("/transactions") },
  { label: "Chanakya", icon: Sparkles, action: "chanakya", match: () => false },
];

/**
 * The mockup's four-tab bottom bar for the highest-traffic flows. Below lg
 * only; the drawer still reaches everything else. Hit targets are >= 44px.
 */
export function MobileTabs() {
  const pathname = usePathname();
  const { open, openDock, closeDock } = useChanakya();

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 flex lg:hidden"
      style={{
        background: "var(--panel)",
        borderTop: "1px solid var(--line)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const active = tab.action === "chanakya" ? open : tab.match(pathname);
        const color = active ? "var(--nav-active)" : "var(--ink3)";

        const body = (
          <>
            <Icon style={{ width: 19, height: 19, color }} />
            <span className="text-[10px] font-semibold" style={{ color }}>{tab.label}</span>
          </>
        );

        if (tab.action === "chanakya") {
          return (
            <button
              key={tab.label}
              onClick={() => (open ? closeDock() : openDock())}
              aria-pressed={open}
              className="flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1"
            >
              {body}
            </button>
          );
        }

        return (
          <Link
            key={tab.label}
            href={tab.href!}
            aria-current={active ? "page" : undefined}
            className="flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1"
          >
            {body}
          </Link>
        );
      })}
    </nav>
  );
}
