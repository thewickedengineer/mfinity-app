"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, CheckCheck, CircleAlert, Clock, FileX, Loader2 } from "lucide-react";
import type { DocumentResult, StatementDocument } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Mono } from "@/components/ui/figures";
import { Button, EmptyState } from "@/components/ui/bits";
import { useDocuments } from "@/components/documents-provider";
import { usePageTitle } from "@/components/page-header";
import { statementTotals } from "@/lib/aggregates";
import { ReviewScreen } from "./review-screen";
import { StatementSummary } from "./statement-summary";

function BackLink() {
  return (
    <Link href="/import" className="inline-flex items-center gap-1 self-start text-[12px]" style={{ color: "var(--ink2)" }}>
      <ChevronLeft style={{ width: 13, height: 13 }} /> Statements
    </Link>
  );
}

export function RemovedDocument() {
  return (
    <div className="flex flex-col gap-3.5">
      <BackLink />
      <EmptyState
        icon={<FileX style={{ width: 20, height: 20, color: "var(--ink3)" }} />}
        title="This statement was removed"
        body="It is no longer in your statements list."
      />
    </div>
  );
}

export function DocumentScreen({
  document: doc, result, alreadyAdded,
}: {
  document: StatementDocument;
  result: DocumentResult | null;
  alreadyAdded: string[];
}) {
  const router = useRouter();
  const { documents } = useDocuments();
  const { setTitle } = usePageTitle();

  useEffect(() => {
    setTitle(`Statements / ${doc.filename}`);
    return () => setTitle(null);
  }, [doc.filename, setTitle]);

  // The list poll sees the status move on; pull the new page when it does.
  const liveStatus = documents?.find((d) => d.id === doc.id)?.status;
  useEffect(() => {
    if (liveStatus && liveStatus !== doc.status) router.refresh();
  }, [liveStatus, doc.status, router]);

  return (
    <div className="flex flex-col gap-3.5">
      <BackLink />
      {doc.status === "processed" && result
        ? <ReviewScreen document={doc} result={result} alreadyAdded={alreadyAdded} />
        : <StatusPanel document={doc} />}
      {doc.status === "reviewed" && result && doc.accountType !== "investment" && (
        <Card>
          <StatementSummary
            totals={statementTotals(result.transactions, result.facts, doc.accountType)}
            accountType={doc.accountType}
            dueDate={
              <Mono className="text-[12.5px] font-semibold" style={{ color: "var(--ink)" }}>
                {result.facts.paymentDueDate ?? "—"}
              </Mono>
            }
          />
        </Card>
      )}
    </div>
  );
}

function StatusPanel({ document: doc }: { document: StatementDocument }) {
  const router = useRouter();
  const { documents, refresh } = useDocuments();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function retry() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/documents/${doc.id}/retry`, { method: "POST" });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error);
      await refresh();
      router.refresh();
    } catch (err) {
      setError((err instanceof Error && err.message) || "Couldn't retry. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const next = documents?.filter((d) => d.status === "processed" && d.id !== doc.id).at(-1);

  const view = {
    pending:    { icon: Clock,       color: "var(--ink2)", title: "Waiting to be read", body: "Statements are read one at a time, oldest first." },
    processing: { icon: Loader2,     color: "var(--warn)", title: "Reading this statement", body: "This usually takes a minute or two. You can leave this page; the bell will tell you when it's ready." },
    processed:  { icon: CircleAlert, color: "var(--bad)",  title: "Nothing to review", body: "This statement has no stored result. Remove it and upload it again." },
    failed:     { icon: CircleAlert, color: "var(--bad)",  title: "This statement couldn't be read", body: doc.error ?? "" },
    reviewed:   { icon: CheckCheck,  color: "var(--em)",   title: `Reviewed and saved to ${doc.accountName}`, body: "" },
  }[doc.status];
  const Icon = view.icon;

  return (
    <Card>
      <div className="flex flex-col items-center gap-2.5 py-8 text-center">
        <Icon
          className={doc.status === "processing" ? "animate-spin" : undefined}
          style={{ width: 22, height: 22, color: view.color }}
        />
        <p className="text-[14px] font-semibold" style={{ color: "var(--ink)" }}>{view.title}</p>
        <Mono className="max-w-full truncate text-[11.5px]" style={{ color: "var(--ink3)" }}>{doc.filename}</Mono>
        {view.body && (
          <p className="max-w-md text-[12px] leading-[1.55]" style={{ color: "var(--ink2)" }}>{view.body}</p>
        )}
        {doc.status === "reviewed" && (
          <Mono className="text-[12px]" style={{ color: "var(--ink2)" }}>
            {doc.insertedCount ?? 0} added
            {doc.skippedCount ? ` · ${doc.skippedCount} already added by an earlier statement` : ""}
          </Mono>
        )}
        {error && <p className="text-[12px]" style={{ color: "var(--bad)" }}>{error}</p>}
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {doc.status === "failed" && (
            <Button variant="primary" onClick={retry} disabled={busy}>{busy ? "Retrying…" : "Try again"}</Button>
          )}
          {doc.status === "reviewed" && (
            <>
              <Button onClick={() => router.push(doc.accountType === "investment" ? "/accounts" : "/transactions")}>
                {doc.accountType === "investment" ? "View accounts" : "View transactions"}
              </Button>
              {next && (
                <Button variant="primary" onClick={() => router.push(`/import/${next.id}`)}>
                  Review next: <span className="max-w-[180px] truncate">{next.filename}</span>
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
