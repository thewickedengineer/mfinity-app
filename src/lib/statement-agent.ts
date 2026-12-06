import type { AccountType } from "./types";

/**
 * Client for the statement reader agent (`Agents/statement_reader`, Python).
 *
 * The agent does the OCR (Tesseract) and the model extraction, and checks its
 * own work — balances reconcile, card dates make sense — before answering.
 * What it returns is the raw extraction; `normalizeStatement()` in
 * `pdf-mistral-parser.ts` still decides what gets stored, exactly as it does
 * for the in-process Mistral path.
 *
 * Opt-in: set `STATEMENT_AGENT_URL`. Unset, PDFs go through Mistral OCR as before.
 */

export interface StatementAgentIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
}

export interface StatementAgentResult {
  rawText: string;
  extraction: Record<string, unknown>;
  checks: { passed: boolean; revisions: number; issues: StatementAgentIssue[] };
  model: { provider: string; model: string };
  elapsedMs: number;
}

// OCR of every page plus several model rounds; a long statement takes minutes.
const DEFAULT_TIMEOUT_MS = 300_000;

export function isStatementAgentConfigured(): boolean {
  return Boolean(process.env.STATEMENT_AGENT_URL?.trim());
}

export async function readStatementWithAgent(
  pdf: Buffer,
  accountType: AccountType
): Promise<StatementAgentResult> {
  const base = process.env.STATEMENT_AGENT_URL!.trim().replace(/\/+$/, "");
  const token = process.env.STATEMENT_AGENT_TOKEN?.trim();
  const timeoutMs = Number(process.env.STATEMENT_AGENT_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;

  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), "statement.pdf");
  form.append("accountType", accountType);

  let res: Response;
  try {
    res = await fetch(`${base}/v1/statements/read`, {
      method: "POST",
      body: form,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const reason = err instanceof Error && err.name === "TimeoutError"
      ? `no answer within ${Math.round(timeoutMs / 1000)}s`
      : `unreachable at ${base}`;
    throw new Error(`Statement reader agent ${reason}. Is it running? (see Agents/README.md)`);
  }

  const body = (await res.json().catch(() => null)) as
    | (StatementAgentResult & { error?: string; code?: string })
    | null;

  if (!res.ok || !body) {
    throw new Error(`Statement reader agent: ${body?.error ?? `HTTP ${res.status}`}`);
  }

  if (!body.checks.passed) {
    // Saved anyway — the review queue is where a person catches what's off —
    // but the server log should say the statement didn't add up.
    const errors = body.checks.issues.filter((i) => i.severity === "error").map((i) => i.message);
    console.warn(`[statement-agent] checks did not pass after ${body.checks.revisions} revision(s): ${errors.join(" | ")}`);
  }

  return body;
}
