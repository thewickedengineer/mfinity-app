"use client";

import { useState, useRef, useEffect } from "react";
import { X, Upload, FileSpreadsheet, FileText, Archive, CheckCircle2, Loader2, Trash2 } from "lucide-react";
import type { AccountType } from "@/lib/types";

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const accountTypes: { value: AccountType; label: string }[] = [
  { value: "chequing", label: "Chequing Account" },
  { value: "savings", label: "Savings Account" },
  { value: "credit_card", label: "Credit Card" },
  { value: "investment", label: "Investment Account" },
];

function fileIcon(name: string) {
  if (name.endsWith(".zip")) return Archive;
  if (name.endsWith(".pdf")) return FileText;
  return FileSpreadsheet;
}

export function UploadModal({ open, onClose, onSuccess }: UploadModalProps) {
  const [files, setFiles] = useState<File[]>([]);
  const [accountType, setAccountType] = useState<AccountType>("chequing");
  const [accountName, setAccountName] = useState("");
  const [existingNames, setExistingNames] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<{ transactionCount: number; skippedCount: number; fileCount: number } | null>(null);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // Fetch existing account names when modal opens
  useEffect(() => {
    if (!open) return;
    fetch("/api/accounts")
      .then((r) => r.json())
      .then((data: { accounts?: { name: string }[] }) => {
        const names = [...new Set((data.accounts ?? []).map((a) => a.name))].sort();
        setExistingNames(names);
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  function reset() {
    setFiles([]);
    setAccountType("chequing");
    setAccountName("");
    setUploading(false);
    setResult(null);
    setError("");
  }

  function handleClose() {
    reset();
    onClose();
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    setFiles((prev) => {
      const existing = new Set(prev.map((f) => f.name));
      return [...prev, ...picked.filter((f) => !existing.has(f.name))];
    });
    e.target.value = "";
  }

  function removeFile(name: string) {
    setFiles((prev) => prev.filter((f) => f.name !== name));
  }

  async function handleUpload() {
    if (files.length === 0 || !accountName.trim()) return;

    setUploading(true);
    setError("");

    const formData = new FormData();
    formData.append("accountType", accountType);
    formData.append("accountName", accountName.trim());
    for (const file of files) formData.append("files", file);

    try {
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Upload failed");
        setUploading(false);
        return;
      }

      setResult({ transactionCount: data.transactionCount, skippedCount: data.skippedCount ?? 0, fileCount: data.fileCount ?? files.length });
      setUploading(false);
      setTimeout(() => { handleClose(); onSuccess(); }, 1800);
    } catch {
      setError("Network error. Please try again.");
      setUploading(false);
    }
  }

  const totalSize = files.reduce((s, f) => s + f.size, 0);
  const datalistId = "account-name-list";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={handleClose} />
      <div
        className="relative rounded-2xl shadow-2xl w-full max-w-lg mx-4 animate-slide-up max-h-[90vh] flex flex-col"
        style={{ background: "var(--card)", border: "1px solid var(--border)" }}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-6 flex-shrink-0"
          style={{ borderBottom: "1px solid var(--border)" }}>
          <h2 className="text-lg font-bold" style={{ color: "var(--foreground)" }}>Upload Bank Statements</h2>
          <button onClick={handleClose} className="p-2 rounded-xl hover:opacity-70" style={{ color: "var(--muted)" }}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          {result ? (
            <div className="flex flex-col items-center py-8 gap-3 animate-fade-in">
              <CheckCircle2 className="w-16 h-16" style={{ color: "var(--accent)" }} />
              <p className="text-lg font-semibold" style={{ color: "var(--foreground)" }}>Upload Successful!</p>
              <p className="text-sm text-center" style={{ color: "var(--muted)" }}>
                {result.fileCount} {result.fileCount === 1 ? "file" : "files"} processed —{" "}
                {result.transactionCount} {accountType === "investment" ? "holdings" : "transactions"} imported
                {result.skippedCount > 0 && (
                  <>, {result.skippedCount} duplicate{result.skippedCount !== 1 ? "s" : ""} skipped</>
                )}
              </p>
            </div>
          ) : (
            <>
              {/* Drop zone */}
              <div
                className="border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all"
                style={{ borderColor: "var(--border)" }}
                onClick={() => inputRef.current?.click()}
                onMouseEnter={(e) => (e.currentTarget.style.borderColor = "var(--primary)")}
                onMouseLeave={(e) => (e.currentTarget.style.borderColor = "var(--border)")}
              >
                <input ref={inputRef} type="file" accept=".pdf,.xlsx,.xls,.csv,.zip"
                  multiple className="hidden" onChange={handleFileChange} />
                <Upload className="w-8 h-8 mx-auto mb-2" style={{ color: "var(--muted)" }} />
                <p className="text-sm font-medium" style={{ color: "var(--foreground)" }}>Click to add files</p>
                <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>PDF, Excel, CSV, or ZIP — multiple files allowed</p>
              </div>

              {/* File list */}
              {files.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                    {files.length} file{files.length > 1 ? "s" : ""} selected
                    {totalSize > 0 && ` · ${(totalSize / 1024).toFixed(0)} KB total`}
                  </p>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                    {files.map((file) => {
                      const Icon = fileIcon(file.name.toLowerCase());
                      return (
                        <div key={file.name} className="flex items-center gap-3 px-3 py-2 rounded-xl"
                          style={{ background: "var(--muted-bg)" }}>
                          <Icon className="w-4 h-4 flex-shrink-0" style={{ color: "var(--primary)" }} />
                          <span className="text-xs font-medium flex-1 truncate" style={{ color: "var(--foreground)" }}>{file.name}</span>
                          <span className="text-xs flex-shrink-0" style={{ color: "var(--muted)" }}>{(file.size / 1024).toFixed(0)} KB</span>
                          <button onClick={() => removeFile(file.name)} className="p-1 flex-shrink-0 hover:opacity-70" style={{ color: "var(--muted)" }}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Account type */}
              <div>
                <label className="text-sm font-medium mb-2 block" style={{ color: "var(--foreground)" }}>Account Type</label>
                <div className="grid grid-cols-2 gap-2">
                  {accountTypes.map((at) => (
                    <button key={at.value} onClick={() => setAccountType(at.value)}
                      className="px-4 py-2.5 rounded-xl text-sm font-medium transition-all"
                      style={
                        accountType === at.value
                          ? { border: "1px solid var(--primary)", background: "rgba(16,185,129,0.1)", color: "var(--primary)" }
                          : { border: "1px solid var(--border)", color: "var(--muted)" }
                      }>
                      {at.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Account name — combobox (datalist + free text) */}
              <div>
                <label className="text-sm font-medium mb-2 block" style={{ color: "var(--foreground)" }}>
                  Account Name
                  {existingNames.length > 0 && (
                    <span className="ml-2 text-xs font-normal" style={{ color: "var(--muted)" }}>
                      — pick existing or type a new one
                    </span>
                  )}
                </label>

                {/* Hidden datalist provides autocomplete suggestions */}
                <datalist id={datalistId}>
                  {existingNames.map((n) => <option key={n} value={n} />)}
                </datalist>

                <input
                  type="text"
                  list={datalistId}
                  placeholder="e.g., RBC Chequing, TD Savings"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl text-sm focus:outline-none transition-all"
                  style={{
                    background: "var(--muted-bg)",
                    color: "var(--foreground)",
                    border: "1px solid var(--border)",
                  }}
                  onFocus={(e) => (e.currentTarget.style.borderColor = "var(--primary)")}
                  onBlur={(e) => (e.currentTarget.style.borderColor = "var(--border)")}
                />

                {/* Quick-pick chips for existing names */}
                {existingNames.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {existingNames.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setAccountName(n)}
                        className="text-xs px-2.5 py-1 rounded-lg transition-all"
                        style={
                          accountName === n
                            ? { background: "rgba(16,185,129,0.15)", color: "var(--primary)", border: "1px solid var(--primary)" }
                            : { background: "var(--muted-bg)", color: "var(--muted)", border: "1px solid var(--border)" }
                        }
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {error && (
                <p className="text-sm px-4 py-3 rounded-xl"
                  style={{ color: "#ef4444", background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)" }}>
                  {error}
                </p>
              )}

              <button
                onClick={handleUpload}
                disabled={files.length === 0 || !accountName.trim() || uploading}
                className="w-full py-3.5 rounded-xl text-sm font-semibold text-white transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90 flex items-center justify-center gap-2"
                style={{ background: "var(--primary-gradient)" }}
              >
                {uploading
                  ? <><Loader2 className="w-4 h-4 animate-spin" />Processing...</>
                  : <><Upload className="w-4 h-4" />Upload {files.length > 1 ? `${files.length} Files` : "& Process"}</>}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
