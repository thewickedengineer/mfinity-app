"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { currentMonthKey, shiftMonth } from "@/lib/utils";

/**
 * The month cursor for period-scoped screens, stored in `?month=YYYY-MM` so
 * views are shareable. Defaults to the current month.
 */
export function useMonthParam(): {
  month: string;
  setMonth: (m: string) => void;
  shift: (delta: number) => void;
} {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const raw = params.get("month");
  const month = raw && /^\d{4}-\d{2}$/.test(raw) ? raw : currentMonthKey();

  const setMonth = useCallback(
    (m: string) => {
      const next = new URLSearchParams(params.toString());
      next.set("month", m);
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [params, pathname, router]
  );

  const shift = useCallback((delta: number) => setMonth(shiftMonth(month, delta)), [month, setMonth]);

  return { month, setMonth, shift };
}
