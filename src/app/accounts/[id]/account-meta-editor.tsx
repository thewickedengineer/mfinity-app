"use client";

import { useState } from "react";
import { X } from "lucide-react";
import type { Account, AccountType } from "@/lib/types";
import { ACCOUNT_TYPE_LABELS } from "@/lib/account-types";
import { Button } from "@/components/ui/bits";

/** Bank and card accounts can switch between each other; investment accounts hold positions instead. */
const BANKING_TYPES: AccountType[] = ["chequing", "savings", "credit_card"];

/**
 * Edits what a person names: the account, its type, institution and card name.
 * Balances, limits, due dates and rates come from statements only.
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
  const [form, setForm] = useState({
    name: account.name,
    type: account.type,
    institution: account.institution ?? "",
    cardName: account.cardName ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isCard = form.type === "credit_card";
  const types = account.type === "investment" ? (["investment"] as AccountType[]) : BANKING_TYPES;
  const renamed = form.name.trim() !== account.name;

  async function save() {
    if (!form.name.trim()) { setError("The account needs a name"); return; }
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/accounts/${account.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          type: form.type,
          institution: form.institution.trim() || null,
          // A card name only means something on a card; leave any stored one alone otherwise.
          ...(isCard && { cardName: form.cardName.trim() || null }),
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
          <Field label="Account name" value={form.name} onChange={(v) => setForm((f) => ({ ...f, name: v }))} placeholder="e.g. Everyday chequing" />
          {renamed && (
            <p className="-mt-1.5 text-[10.5px] leading-[1.5]" style={{ color: "var(--ink3)" }}>
              Its transactions and statements move to the new name. Import future statements under it.
            </p>
          )}

          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-[.14em]" style={{ color: "var(--ink3)" }}>
              Account type
            </span>
            <div className="flex flex-wrap gap-1 rounded-lg p-0.5" style={{ background: "var(--panel2)" }} role="radiogroup">
              {types.map((t) => {
                const active = t === form.type;
                return (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setForm((f) => ({ ...f, type: t }))}
                    className="min-h-[32px] flex-1 rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition-colors duration-150"
                    style={{ background: active ? "var(--emdim)" : "transparent", color: active ? "var(--em)" : "var(--ink3)" }}
                  >
                    {ACCOUNT_TYPE_LABELS[t]}
                  </button>
                );
              })}
            </div>
          </div>

          <Field label="Institution" value={form.institution} onChange={(v) => setForm((f) => ({ ...f, institution: v }))} placeholder="e.g. Scotiabank" />
          {isCard && (
            <Field label="Card name" value={form.cardName} onChange={(v) => setForm((f) => ({ ...f, cardName: v }))} placeholder="e.g. Passport Visa Infinite" />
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
  label, value, onChange, placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-bold uppercase tracking-[.14em]" style={{ color: "var(--ink3)" }}>
        {label}
      </span>
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        maxLength={120}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg px-2.5 py-2 text-[12.5px] outline-none"
        style={{ background: "var(--panel2)", border: "1px solid var(--line)", color: "var(--ink)" }}
      />
    </label>
  );
}
