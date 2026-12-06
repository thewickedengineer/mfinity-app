"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Upload, FileText, FileSpreadsheet, Archive, X, Loader2, ChevronRight } from "lucide-react";
import type { Account, AccountType, StatementDocument, Upload as UploadRecord } from "@/lib/types";
import { ACCEPTED_FILES, MAX_FILE_BYTES } from "@/lib/statement-files";
import { Card, CardHeader, Eyebrow } from "@/components/ui/card";
import { Mono } from "@/components/ui/figures";
import { Button } from "@/components/ui/bits";
import { DocumentStatusPill } from "@/components/document-status";
import { useDocuments } from "@/components/documents-provider";
import { ACCOUNT_TYPE_LABELS } from "@/lib/account-types";
import { relativeTime } from "@/lib/utils";

interface PickedFile {
  file: File;
  error?: string;
}

/** Names that differ only in case or spacing are the same account. */
const accountKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

const fileKey = (f: File) => `${f.name}:${f.size}:${f.lastModified}`;

function fileIcon(name: string) {
  const n = name.toLowerCase();
  if (n.endsWith(".zip")) return Archive;
  if (n.endsWith(".pdf")) return FileText;
  return FileSpreadsheet;
}

export function ImportScreen({
  accounts, uploads, initialDocuments,
}: {
  accounts: Account[];
  uploads: UploadRecord[];
  initialDocuments: StatementDocument[];
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { documents: live, refresh } = useDocuments();
  const documents = live ?? initialDocuments;

  const [files, setFiles] = useState<PickedFile[]>([]);
  const [accountType, setAccountType] = useState<AccountType>("chequing");
  const [accountName, setAccountName] = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);

  const existingNames = [...new Set(accounts.map((a) => a.name))].sort();

  // Picked from the list or typed in full. A new name keeps the current type.
  function chooseAccount(name: string) {
    setAccountName(name);
    const existing = accounts.find((a) => accountKey(a.name) === accountKey(name));
    if (existing) setAccountType(existing.type);
  }

  function addFiles(picked: File[]) {
    setFiles((prev) => {
      const seen = new Set(prev.map((p) => fileKey(p.file)));
      return [
        ...prev,
        ...picked.filter((f) => !seen.has(fileKey(f))).map((file) => ({
          file,
          error: file.size > MAX_FILE_BYTES ? "Over 20 MB" : undefined,
        })),
      ];
    });
  }

  const removeFile = (file: File) => setFiles((prev) => prev.filter((p) => p.file !== file));

  // ── Queue the batch ──────────────────────────────────────────────────────

  async function queueAll() {
    setUploading(true);
    // One request per file: each becomes its own document, and one bad file
    // doesn't sink the batch. Whatever fails stays in the list with its reason.
    for (const { file } of files.filter((p) => p.file.size <= MAX_FILE_BYTES)) {
      const form = new FormData();
      form.append("file", file);
      form.append("accountType", accountType);
      form.append("accountName", accountName.trim());
      let error: string | undefined;
      try {
        const res = await fetch("/api/documents", { method: "POST", body: form });
        if (!res.ok) error = (await res.json().catch(() => null))?.error ?? "Upload failed";
      } catch {
        error = "Network error. Try again.";
      }
      if (error) {
        setFiles((prev) => prev.map((p) => (p.file === file ? { ...p, error } : p)));
      } else {
        removeFile(file);
        void refresh();
      }
    }
    setUploading(false);
  }

  const uploadable = files.filter((p) => p.file.size <= MAX_FILE_BYTES).length;
  const counts = (["processing", "pending", "processed", "failed"] as const)
    .map((status) => [documents.filter((d) => d.status === status).length, status] as const)
    .filter(([n]) => n > 0)
    .map(([n, status]) => `${n} ${status}`)
    .join(" · ");

  return (
    <div className="flex flex-col gap-3.5">
      <Card
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          addFiles(Array.from(e.dataTransfer.files));
        }}
        style={dragging ? { borderColor: "var(--em)", background: "var(--emdim)" } : undefined}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPTED_FILES}
          className="hidden"
          onChange={(e) => { addFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }}
        />
        <div className="flex flex-wrap items-end gap-3">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex min-h-[44px] min-w-[220px] flex-1 items-center gap-2.5 rounded-lg px-3 py-2 text-left"
            style={{ border: "1px dashed var(--line2)" }}
          >
            <Upload className="shrink-0" style={{ width: 15, height: 15, color: "var(--ink2)" }} />
            <span className="min-w-0">
              <span className="block text-[12.5px] font-semibold" style={{ color: "var(--ink)" }}>
                Drop or choose statements
              </span>
              <span className="block text-[10.5px]" style={{ color: "var(--ink3)" }}>PDF, CSV, Excel or ZIP</span>
            </span>
          </button>

          <label className="flex min-w-[170px] flex-1 flex-col gap-1">
            <Eyebrow>Account name</Eyebrow>
            <input
              list="mf-account-names"
              value={accountName}
              onChange={(e) => chooseAccount(e.target.value)}
              placeholder="e.g. Scotiabank Chequing"
              className="rounded-lg px-2.5 py-2 text-[12.5px] outline-none"
              style={{ background: "var(--panel2)", border: "1px solid var(--line)", color: "var(--ink)" }}
            />
            <datalist id="mf-account-names">
              {existingNames.map((n) => <option key={n} value={n} />)}
            </datalist>
          </label>

          <label className="flex flex-col gap-1">
            <Eyebrow>Account type</Eyebrow>
            <select
              value={accountType}
              onChange={(e) => setAccountType(e.target.value as AccountType)}
              className="rounded-lg px-2.5 py-2 text-[12.5px] outline-none"
              style={{ background: "var(--panel2)", border: "1px solid var(--line)", color: "var(--ink)" }}
            >
              {Object.entries(ACCOUNT_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>

          <Button
            variant="primary"
            onClick={queueAll}
            disabled={uploadable === 0 || !accountName.trim() || uploading}
          >
            {uploading ? (
              <><Loader2 className="animate-spin" style={{ width: 13, height: 13 }} /> Uploading…</>
            ) : uploadable > 1 ? `Read ${uploadable} statements` : "Read statement"}
          </Button>
        </div>

        {files.length > 0 && (
          <div className="mt-3 flex flex-col gap-1.5">
            {files.map(({ file, error }) => {
              const Icon = fileIcon(file.name);
              return (
                <div
                  key={fileKey(file)}
                  className="flex items-center gap-2.5 rounded-[10px] px-2.5 py-1.5"
                  style={{ background: "var(--panel2)" }}
                >
                  <Icon style={{ width: 14, height: 14, color: "var(--ink2)" }} className="shrink-0" />
                  <Mono className="min-w-0 flex-1 truncate text-[11.5px]" style={{ color: "var(--ink)" }}>
                    {file.name}
                  </Mono>
                  {error && <span className="min-w-0 truncate text-[11px]" style={{ color: "var(--bad)" }}>{error}</span>}
                  <Mono className="shrink-0 text-[10.5px]" style={{ color: "var(--ink3)" }}>
                    {(file.size / 1024).toFixed(0)} KB
                  </Mono>
                  <button
                    onClick={() => removeFile(file)}
                    disabled={uploading}
                    aria-label={`Remove ${file.name}`}
                    className="shrink-0 rounded p-1 disabled:opacity-40"
                    style={{ color: "var(--ink3)" }}
                  >
                    <X style={{ width: 12, height: 12 }} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {files.length > 1 && (
          <p className="mt-2 text-[11px]" style={{ color: "var(--ink3)" }}>
            {`All ${files.length} files go to the account above. Queue another account’s statements separately.`}
          </p>
        )}
      </Card>

      <Card padded={false}>
        <div className="px-4 py-3.5">
          <CardHeader
            title="Statements"
            count={documents.length || undefined}
            countTone="ink"
            right={counts ? <Mono className="text-[11px]" style={{ color: "var(--ink3)" }}>{counts}</Mono> : undefined}
          />
        </div>
        {documents.length === 0 ? (
          <p className="px-4 pb-5 text-[12px]" style={{ color: "var(--ink2)" }}>
            Statements you upload are read one at a time and wait here for your review.
          </p>
        ) : (
          documents.map((d) => <DocumentRow key={d.id} document={d} onRemoved={refresh} />)
        )}
      </Card>

      {uploads.length > 0 && (
        <Card>
          <CardHeader title="Recent imports" />
          <div className="mt-3 flex flex-col">
            {uploads.map((u) => (
              <div
                key={u.id}
                className="flex items-center gap-2.5 py-2.5"
                style={{ borderBottom: "1px solid var(--line)" }}
              >
                <FileText style={{ width: 13, height: 13, color: "var(--ink3)" }} className="shrink-0" />
                <Mono className="min-w-0 flex-1 truncate text-[11.5px]" style={{ color: "var(--ink)" }}>
                  {u.filename}
                </Mono>
                <span className="hidden shrink-0 text-[11px] sm:block" style={{ color: "var(--ink2)" }}>
                  {u.accountName}
                </span>
                <Mono className="shrink-0 text-[11px]" style={{ color: "var(--ink3)" }}>
                  {u.transactionCount} row{u.transactionCount === 1 ? "" : "s"}
                </Mono>
                <Mono className="hidden shrink-0 text-[10.5px] sm:block" style={{ color: "var(--ink3)" }}>
                  {relativeTime(u.uploadDate)}
                </Mono>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function DocumentRow({ document: d, onRemoved }: { document: StatementDocument; onRemoved: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [failed, setFailed] = useState(false);
  const Icon = fileIcon(d.filename);

  // Removing one of these throws away a read that hasn't been saved yet.
  const unsaved = d.status === "processing" || d.status === "processed";

  async function remove() {
    setRemoving(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/documents/${d.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      await onRemoved();
    } catch {
      setFailed(true);
      setRemoving(false);
      setConfirming(false);
    }
  }

  return (
    <div
      className="flex items-center gap-1.5 pr-2.5"
      style={{ borderTop: "1px solid var(--line)", opacity: removing ? 0.45 : 1 }}
    >
      <Link href={`/import/${d.id}`} className="flex min-w-0 flex-1 items-center gap-2.5 py-3 pl-4">
        <Icon style={{ width: 14, height: 14, color: "var(--ink2)" }} className="shrink-0" />
        <span className="min-w-0 flex-1">
          <Mono className="block truncate text-[12px]" style={{ color: "var(--ink)" }}>{d.filename}</Mono>
          <span className="block truncate text-[11px]" style={{ color: d.error || failed ? "var(--bad)" : "var(--ink3)" }}>
            {failed ? "Couldn't remove it. Try again." : d.error ?? [
              d.accountName,
              d.rowCount !== undefined && `${d.rowCount} row${d.rowCount === 1 ? "" : "s"}`,
              relativeTime(d.statusAt),
            ].filter(Boolean).join(" · ")}
          </span>
        </span>
        {d.status === "processing" && (
          <Loader2 className="shrink-0 animate-spin" style={{ width: 13, height: 13, color: "var(--warn)" }} />
        )}
        <span className="shrink-0"><DocumentStatusPill status={d.status} /></span>
        <ChevronRight
          className="hidden shrink-0 sm:block"
          style={{ width: 13, height: 13, color: d.status === "processed" ? "var(--em)" : "var(--ink3)" }}
        />
      </Link>

      {confirming ? (
        <span className="flex shrink-0 items-center gap-1.5">
          <Button size="sm" variant="danger" onClick={remove} disabled={removing}>Remove unreviewed</Button>
          <Button size="sm" onClick={() => setConfirming(false)} disabled={removing}>Keep</Button>
        </span>
      ) : (
        <button
          onClick={() => (unsaved ? setConfirming(true) : void remove())}
          disabled={removing}
          aria-label={`Remove ${d.filename}`}
          title={d.status === "reviewed" ? "Remove from this list. Saved transactions stay." : "Remove"}
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg sm:min-h-[30px] sm:min-w-[30px]"
          style={{ color: "var(--ink3)" }}
        >
          <X style={{ width: 14, height: 14 }} />
        </button>
      )}
    </div>
  );
}
