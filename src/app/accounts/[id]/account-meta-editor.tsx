"use client";

import { useState } from "react";
import { X } from "lucide-react";
import type { Account } from "@/lib/types";
import { Button } from "@/components/ui/bits";

/**
 * Manual entry for the card/bank details a statement didn't carry. CSV imports
 * never have a limit or a due date, so this is the path that makes the
 * utilisation bar and the due-date strip work at all.
 */
export function AccountMetaEditor({
  account,
  onClose,
  onSaved,
}: {
  account: Account;
  onClose: () => void;
  onSaved: (a: Account) => void;
}) {
  const isCard = account.type === "credit_card";
  const [form, setForm] = useState({
    institution: account.institution ?? "",
    mask: account.mask ?? "",
    creditLimit: account.creditLimit?.toString() ?? "",
    statementCloseDate: account.statementCloseDate ?? "",
    paymentDueDate: account.paymentDueDate ?? "",
    minimumPayment: account.minimumPayment?.toString() ?? "",
    interestRate: account.interestRate?.toString() ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function set(key: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  const str = (v: string) => (v.trim() === "" ? null : v.trim());

  async function save() {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/accounts/${account.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          institution: str(form.institution),
          mask: str(form.mask),
          creditLimit: num(form.creditLimit),
          statementCloseDate: str(form.statementCloseDate),
          paymentDueDate: str(form.paymentDueDate),
          minimumPayment: num(form.minimumPayment),
          interestRate: num(form.interestRate),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Could not save"); return; }
      onSaved(data.account as Account);
    } catch {
      setError("Could not save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        className="mf-rise relative w-full max-w-md rounded-xl p-5"
        style={{ background: "var(--panel)", border: "1px solid var(--line)" }}
      >
        <div className="flex items-center">
          <h2 className="text-[13px] font-semibold" style={{ color: "var(--ink)" }}>
            Account details
          </h2>
          <button onClick={onClose} aria-label="Close" className="ml-auto rounded-md p-1" style={{ color: "var(--ink2)" }}>
            <X style={{ width: 15, height: 15 }} />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-3">
          <Field label="Institution" value={form.institution} onChange={(v) => set("institution", v)} placeholder="e.g. Scotiabank" />
          <Field label="Last 4 digits" value={form.mask} onChange={(v) => set("mask", v.replace(/\D/g, "").slice(0, 4))} placeholder="4471" mono />
          {isCard && (
            <>
              <Field label="Credit limit" value={form.creditLimit} onChange={(v) => set("creditLimit", v)} placeholder="8000" type="number" mono />
              <Field label="Statement closes" value={form.statementCloseDate} onChange={(v) => set("statementCloseDate", v)} type="date" mono />
              <Field label="Payment due" value={form.paymentDueDate} onChange={(v) => set("paymentDueDate", v)} type="date" mono />
              <Field label="Minimum payment" value={form.minimumPayment} onChange={(v) => set("minimumPayment", v)} placeholder="10.00" type="number" mono />
              <Field label="Interest rate (% APR)" value={form.interestRate} onChange={(v) => set("interestRate", v)} placeholder="20.99" type="number" mono />
            </>
          )}
        </div>

        {error && <p className="mt-3 text-[11.5px]" style={{ color: "var(--bad)" }}>{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Field({
  label, value, onChange, placeholder, type = "text", mono,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  mono?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-bold uppercase tracking-[.14em]" style={{ color: "var(--ink3)" }}>
        {label}
      </span>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={`rounded-lg px-2.5 py-2 text-[12.5px] outline-none ${mono ? "mf-num" : ""}`}
        style={{ background: "var(--panel2)", border: "1px solid var(--line)", color: "var(--ink)" }}
      />
    </label>
  );
}
