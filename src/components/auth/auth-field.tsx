"use client";

import { useState } from "react";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";

/** Labelled input with an inline error, styled from the token set. */
export function Field({
  label,
  type = "text",
  value,
  onChange,
  onBlur,
  placeholder,
  error,
  autoComplete,
  right,
}: {
  label: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  error?: string;
  autoComplete?: string;
  /** Slot on the label row — e.g. the "Forgot password?" link. */
  right?: React.ReactNode;
}) {
  const [focused, setFocused] = useState(false);
  const border = error ? "var(--bad)" : focused ? "var(--em)" : "var(--line)";

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label className="text-[12px] font-semibold" style={{ color: "var(--ink)" }}>
          {label}
        </label>
        {right}
      </div>
      <input
        type={type}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => { setFocused(false); onBlur?.(); }}
        className="w-full rounded-lg px-3 py-2.5 text-[13px] outline-none transition-colors duration-150"
        style={{ background: "var(--panel2)", border: `1px solid ${border}`, color: "var(--ink)" }}
      />
      {error && (
        <p className="flex items-center gap-1.5 text-[11.5px]" style={{ color: "var(--bad)" }}>
          <AlertCircle style={{ width: 12, height: 12 }} className="shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

/** Password input with a show/hide toggle. */
export function PasswordField({
  label,
  value,
  onChange,
  placeholder = "••••••••",
  autoComplete,
  right,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoComplete?: string;
  right?: React.ReactNode;
}) {
  const [show, setShow] = useState(false);
  const [focused, setFocused] = useState(false);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label className="text-[12px] font-semibold" style={{ color: "var(--ink)" }}>
          {label}
        </label>
        {right}
      </div>
      <div className="relative">
        <input
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          className="w-full rounded-lg py-2.5 pl-3 pr-11 text-[13px] outline-none transition-colors duration-150"
          style={{
            background: "var(--panel2)",
            border: `1px solid ${focused ? "var(--em)" : "var(--line)"}`,
            color: "var(--ink)",
          }}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setShow((v) => !v)}
          aria-label={show ? "Hide password" : "Show password"}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5"
          style={{ color: "var(--ink3)" }}
        >
          {show ? <EyeOff style={{ width: 15, height: 15 }} /> : <Eye style={{ width: 15, height: 15 }} />}
        </button>
      </div>
    </div>
  );
}

/** Full-width primary submit. Near-black text on the accent, per the palette. */
export function SubmitButton({
  loading,
  children,
  loadingLabel = "Working…",
}: {
  loading: boolean;
  children: React.ReactNode;
  loadingLabel?: string;
}) {
  return (
    <button
      type="submit"
      disabled={loading}
      className="flex w-full items-center justify-center gap-2 rounded-lg py-3 text-[13px] font-semibold transition-opacity duration-150 disabled:opacity-60"
      style={{ background: "var(--em)", color: "var(--on-em)" }}
    >
      {loading ? (
        <>
          <Loader2 className="animate-spin" style={{ width: 15, height: 15 }} />
          {loadingLabel}
        </>
      ) : (
        children
      )}
    </button>
  );
}

/** Inline form-level message. */
export function Banner({
  tone,
  icon,
  children,
}: {
  tone: "bad" | "em";
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  const color = tone === "bad" ? "var(--bad)" : "var(--em)";
  const bg = tone === "bad" ? "rgba(239,68,68,.10)" : "var(--emdim)";
  return (
    <div
      className="flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-[12.5px] leading-[1.5]"
      style={{ background: bg, border: `1px solid ${color}`, color }}
    >
      <span className="mt-px shrink-0">{icon}</span>
      <span>{children}</span>
    </div>
  );
}
