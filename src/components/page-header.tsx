"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { Sparkles } from "lucide-react";
import { MonthPicker } from "./month-picker";
import { useMonthParam } from "@/lib/use-month-param";
import { useChanakya } from "./chanakya-provider";
import { NotificationBell } from "./notification-bell";
import { PERIOD_SCOPED, titleForPath } from "@/lib/nav";

/** Lets a detail page override the header title ("Accounts / Amex Cobalt"). */
const TitleCtx = createContext<{ title: string | null; setTitle: (t: string | null) => void }>({
  title: null,
  setTitle: () => {},
});

export function PageTitleProvider({ children }: { children: React.ReactNode }) {
  const [title, setTitle] = useState<string | null>(null);
  const value = useMemo(() => ({ title, setTitle }), [title]);
  return <TitleCtx.Provider value={value}>{children}</TitleCtx.Provider>;
}

export function usePageTitle() {
  return useContext(TitleCtx);
}

export function PageHeader() {
  const pathname = usePathname();
  const { title: override } = usePageTitle();
  const { month, setMonth } = useMonthParam();
  const { openDock } = useChanakya();

  const showMonth = PERIOD_SCOPED.has(pathname);
  const title = override ?? titleForPath(pathname);

  return (
    <header
      className="sticky top-14 z-[4] flex h-[58px] shrink-0 items-center gap-3 px-6 lg:top-0"
      style={{ background: "var(--bg)", borderBottom: "1px solid var(--line)" }}
    >
      <h1
        className="truncate text-[15px] font-semibold tracking-[-0.01em]"
        style={{ color: "var(--ink)" }}
      >
        {title}
      </h1>

      <div className="ml-auto flex shrink-0 items-center gap-2">
        {showMonth && <MonthPicker month={month} onChange={setMonth} />}
        <button
          onClick={() => openDock()}
          aria-label="Ask Chanakya"
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-3 py-[7px] text-[12.5px] font-semibold transition-colors duration-150 sm:min-h-0"
          style={{ background: "var(--emdim)", border: "1px solid var(--em)", color: "var(--em)" }}
        >
          <Sparkles style={{ width: 14, height: 14 }} />
          <span className="hidden sm:inline">Ask Chanakya</span>
        </button>
        <NotificationBell />
      </div>
    </header>
  );
}
