"use client";

import { useState } from "react";
import { Sparkles, X, Maximize2, ArrowUp } from "lucide-react";
import { useChanakya } from "./chanakya-provider";

const STARTERS = [
  "Where did my spending go up this month?",
  "Can I afford $20k by April?",
  "Which subscriptions am I not using?",
];

/**
 * The 376px docked assistant. The chrome is final; the conversation body is
 * inert until a model is wired up (Phase 4) — it says so rather than faking
 * an answer.
 */
export function ChanakyaDock() {
  const { open, seed, closeDock, clearSeed } = useChanakya();
  const [draft, setDraft] = useState("");

  // A screen that opened the dock with a question wins over whatever is typed.
  if (seed !== null) {
    setDraft(seed);
    clearSeed();
  }

  if (!open) return null;

  return (
    <aside
      className="fixed inset-0 z-50 flex flex-col lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-[376px] lg:shrink-0"
      style={{ background: "var(--panel)", borderLeft: "1px solid var(--line)" }}
    >
      {/* Header */}
      <div
        className="flex shrink-0 items-center gap-2.5 px-4 py-3"
        style={{ borderBottom: "1px solid var(--line)" }}
      >
        <div
          className="flex shrink-0 items-center justify-center"
          style={{ width: 30, height: 30, borderRadius: 8, background: "var(--emdim)" }}
        >
          <Sparkles style={{ width: 15, height: 15, color: "var(--em)" }} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-[13px] font-semibold" style={{ color: "var(--ink)" }}>
              Chanakya
            </span>
            <span
              aria-hidden
              className="mf-pulse rounded-full"
              style={{ width: 6, height: 6, background: "var(--em)" }}
            />
          </div>
          <div className="truncate text-[10.5px]" style={{ color: "var(--ink3)" }}>
            grounded in your transactions
          </div>
        </div>
        <button
          aria-label="Expand to full page"
          disabled
          className="rounded-lg p-1.5 opacity-40"
          style={{ color: "var(--ink2)", border: "1px solid var(--line)" }}
        >
          <Maximize2 style={{ width: 14, height: 14 }} />
        </button>
        <button
          onClick={closeDock}
          aria-label="Close assistant"
          className="rounded-lg p-1.5"
          style={{ color: "var(--ink2)", border: "1px solid var(--line)" }}
        >
          <X style={{ width: 14, height: 14 }} />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        <div
          className="rounded-[10px] p-3.5"
          style={{ background: "var(--panel2)", border: "1px solid var(--line)" }}
        >
          <p className="text-[12.5px] font-semibold" style={{ color: "var(--ink)" }}>
            Not connected yet
          </p>
          <p className="mt-1 text-[12px] leading-[1.55]" style={{ color: "var(--ink2)" }}>
            Chanakya answers from your own accounts and transactions. It needs a model endpoint and
            API key before it can respond — nothing here is simulated in the meantime.
          </p>
        </div>

        <div className="mt-5 text-[9.5px] font-bold uppercase tracking-[.18em]" style={{ color: "var(--ink3)" }}>
          Starting points
        </div>
        <div className="mt-1.5">
          {STARTERS.map((q) => (
            <button
              key={q}
              onClick={() => setDraft(q)}
              className="w-full py-2.5 text-left text-[12.5px] leading-[1.5] transition-colors duration-150"
              style={{ color: "var(--ink2)", borderBottom: "1px solid var(--line)" }}
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Composer */}
      <div className="shrink-0 p-3" style={{ borderTop: "1px solid var(--line)", background: "var(--bg)" }}>
        <div
          className="flex items-center gap-2 rounded-[11px] px-2.5 py-2"
          style={{ background: "var(--panel)", border: "1px solid var(--line)" }}
        >
          <Sparkles style={{ width: 14, height: 14, color: "var(--em)" }} className="shrink-0" />
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ask about your money…"
            className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none"
            style={{ color: "var(--ink)" }}
          />
          <button
            disabled
            aria-label="Send"
            className="flex shrink-0 items-center justify-center rounded-lg opacity-40"
            style={{ width: 28, height: 28, background: "var(--em)", color: "var(--on-em)" }}
          >
            <ArrowUp style={{ width: 14, height: 14 }} />
          </button>
        </div>
      </div>
    </aside>
  );
}
