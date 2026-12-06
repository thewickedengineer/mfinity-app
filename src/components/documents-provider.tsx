"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { DocumentNotification, StatementDocument } from "@/lib/types";

/** While something is queued or being read. */
const ACTIVE_POLL_MS = 3_000;
const IDLE_POLL_MS = 30_000;

interface DocumentsState {
  /** Null until the first poll answers. */
  documents: StatementDocument[] | null;
  notifications: DocumentNotification[];
  unread: number;
}

interface DocumentsCtx extends DocumentsState {
  refresh: () => Promise<void>;
  markRead: () => Promise<void>;
}

const Ctx = createContext<DocumentsCtx>({
  documents: null, notifications: [], unread: 0,
  refresh: async () => {}, markRead: async () => {},
});

export function useDocuments() {
  return useContext(Ctx);
}

/** One poll feeds the header bell and the statement list, and nudges the queue
 *  if work is waiting with nothing reading it (a server restart, or Vercel). */
export function DocumentsProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<DocumentsState>({ documents: null, notifications: [], unread: 0 });
  const active = useRef(false);
  // A slow answer must not overwrite a newer one.
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++latest.current;
    try {
      const res = await fetch("/api/documents", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as DocumentsState & { documents: StatementDocument[] };
      if (request !== latest.current) return;
      setState(data);

      const pending = data.documents.some((d) => d.status === "pending");
      const processing = data.documents.some((d) => d.status === "processing");
      active.current = pending || processing;
      // Also sent while processing: that is what requeues a read whose worker died.
      if (active.current) await fetch("/api/documents/process", { method: "POST" });
    } catch {
      // Offline — the next poll tries again.
    }
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const loop = async () => {
      if (!document.hidden) await refresh();
      if (!stopped) timer = setTimeout(loop, active.current ? ACTIVE_POLL_MS : IDLE_POLL_MS);
    };
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    void loop();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const markRead = useCallback(async () => {
    setState((s) => ({ ...s, unread: 0 }));
    latest.current++;
    try {
      await fetch("/api/notifications/read", { method: "POST" });
    } catch {
      // Still unread on the server; the next poll shows the true count.
    }
  }, []);

  const value = useMemo(() => ({ ...state, refresh, markRead }), [state, refresh, markRead]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
