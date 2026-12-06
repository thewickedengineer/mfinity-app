"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, Check, CheckCheck, Circle, CircleAlert, Clock } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { DocumentStatus } from "@/lib/types";
import { Mono } from "@/components/ui/figures";
import { relativeTime } from "@/lib/utils";
import { useDocuments } from "./documents-provider";

const EVENT: Record<DocumentStatus, { text: string; icon: LucideIcon; color: string }> = {
  pending:    { text: "Waiting to be read",     icon: Clock,       color: "var(--ink3)" },
  processing: { text: "Reading started",        icon: Circle,      color: "var(--bad)" },
  processed:  { text: "Ready to review",        icon: Check,       color: "var(--em)" },
  reviewed:   { text: "Reviewed and saved",     icon: CheckCheck,  color: "var(--ink2)" },
  failed:     { text: "Couldn't be read",       icon: CircleAlert, color: "var(--bad)" },
};

export function NotificationBell() {
  const { notifications, unread, markRead } = useDocuments();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle() {
    if (!open && unread > 0) void markRead();
    setOpen((o) => !o);
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={toggle}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg transition-colors duration-150 sm:min-h-[34px] sm:min-w-[34px]"
        style={{ border: "1px solid var(--line)", color: open ? "var(--ink)" : "var(--ink2)" }}
      >
        <Bell style={{ width: 15, height: 15 }} />
        {unread > 0 && (
          <span
            className="mf-num absolute -right-1.5 -top-1.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full px-1 text-[9.5px] font-bold"
            style={{ background: "var(--em)", color: "var(--on-em)" }}
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          className="mf-rise absolute right-0 top-[calc(100%+6px)] z-30 w-[min(340px,calc(100vw-32px))] overflow-hidden rounded-xl"
          style={{ background: "var(--panel)", border: "1px solid var(--line2)" }}
        >
          <div className="px-3.5 py-3 text-[12.5px] font-semibold" style={{ color: "var(--ink)", borderBottom: "1px solid var(--line)" }}>
            Notifications
          </div>
          {notifications.length === 0 ? (
            <p className="px-3.5 py-6 text-center text-[12px]" style={{ color: "var(--ink2)" }}>
              Statement updates will show up here.
            </p>
          ) : (
            <div className="max-h-[min(420px,60vh)] overflow-y-auto">
              {notifications.map((n) => {
                const { text, icon: Icon, color } = EVENT[n.status];
                return (
                  <Link
                    key={n.id}
                    href={`/import/${n.documentId}`}
                    onClick={() => setOpen(false)}
                    className="flex items-start gap-2.5 px-3.5 py-2.5"
                    style={{ borderBottom: "1px solid var(--line)", background: n.read ? undefined : "var(--emdim)" }}
                  >
                    <span className="mt-0.5 flex h-[14px] w-[14px] shrink-0 items-center justify-center">
                      {n.status === "processing"
                        ? <Icon style={{ width: 8, height: 8, color }} fill="currentColor" />
                        : <Icon style={{ width: 14, height: 14, color }} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12px] font-medium" style={{ color: "var(--ink)" }}>{text}</span>
                      <Mono className="block truncate text-[11px]" style={{ color: "var(--ink2)" }}>{n.filename}</Mono>
                    </span>
                    <Mono className="shrink-0 text-[10.5px]" style={{ color: "var(--ink3)" }}>
                      {relativeTime(n.createdAt)}
                    </Mono>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
