import { Pill } from "@/components/ui/figures";
import type { DocumentStatus } from "@/lib/types";

const STATUS: Record<DocumentStatus, { label: string; tone: "em" | "warn" | "bad" | "ink"; filled: boolean }> = {
  pending:    { label: "Pending",    tone: "ink",  filled: true },
  processing: { label: "Processing", tone: "warn", filled: true },
  processed:  { label: "Processed",  tone: "em",   filled: true },
  reviewed:   { label: "Reviewed",   tone: "ink",  filled: false },
  failed:     { label: "Failed",     tone: "bad",  filled: true },
};

export function DocumentStatusPill({ status }: { status: DocumentStatus }) {
  const { label, tone, filled } = STATUS[status];
  return <Pill tone={tone} filled={filled}>{label}</Pill>;
}
