import {
  LayoutDashboard, Landmark, Calendar, ReceiptText, Flag, Upload,
  BriefcaseBusiness, Search, Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Screens still being built are hidden so the nav never links to a 404. */
  enabled: boolean;
  badge?: string;
  /** The pulsing --em dot on Chanakya. */
  pulse?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Money",
    items: [
      { href: "/",             label: "Overview",          icon: LayoutDashboard, enabled: true },
      { href: "/accounts",     label: "Accounts",          icon: Landmark,        enabled: true },
      { href: "/month",        label: "Month view",        icon: Calendar,        enabled: true },
      { href: "/transactions", label: "Transactions",      icon: ReceiptText,     enabled: true },
      { href: "/goals",        label: "Goals",             icon: Flag,            enabled: true },
      { href: "/import",       label: "Import statements", icon: Upload,          enabled: true },
    ],
  },
  {
    label: "Invest",
    items: [
      { href: "/portfolio", label: "Portfolio", icon: BriefcaseBusiness, enabled: false },
      { href: "/research",  label: "Research",  icon: Search,            enabled: false },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { href: "/chanakya", label: "Chanakya", icon: Sparkles, enabled: false, pulse: true },
    ],
  },
];

/** Page titles for the header bar, keyed by route. */
export const PAGE_TITLES: Record<string, string> = {
  "/":             "Overview",
  "/accounts":     "Accounts",
  "/month":        "Month view",
  "/transactions": "Transactions",
  "/goals":        "Goals",
  "/import":       "Import statements",
  "/portfolio":    "Portfolio",
  "/research":     "Research",
  "/chanakya":     "Chanakya",
};

/** Routes whose header carries the month picker. */
export const PERIOD_SCOPED = new Set(["/month", "/transactions", "/goals"]);

/**
 * Header title for a path. Detail routes fall back to their parent section
 * ("/accounts/amex" -> "Accounts") rather than to the Overview title, so the
 * header is never briefly wrong before a page sets its own override.
 */
export function titleForPath(pathname: string): string {
  const exact = PAGE_TITLES[pathname];
  if (exact) return exact;

  const parent = Object.keys(PAGE_TITLES)
    .filter((route) => route !== "/" && pathname.startsWith(route + "/"))
    .sort((a, b) => b.length - a.length)[0];

  return parent ? PAGE_TITLES[parent] : "mFinity";
}
