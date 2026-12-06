/**
 * Azure AI Document Intelligence (v4.0, api-version 2024-11-30).
 *
 * Used as the OCR/layout stage of the statement pipeline: it turns a PDF into
 * markdown with the tables preserved as HTML, which the structuring model then
 * converts to transactions. Its table reconstruction is markedly better than
 * generic OCR on multi-column bank statements, which is the whole reason it's
 * here.
 *
 * REST rather than the SDK, matching how the codebase talks to Resend.
 */

const API_VERSION = "2024-11-30";

/** Long-running analyse calls: how long to wait, and how often to poll. */
const POLL_TIMEOUT_MS = 120_000;
const POLL_INTERVAL_MS = 1_000;
const POLL_MAX_INTERVAL_MS = 5_000;

export type PrebuiltModel =
  | "prebuilt-layout"
  | "prebuilt-read"
  | "prebuilt-bankStatement.us"
  | "prebuilt-invoice"
  | "prebuilt-receipt";

export interface AzureConfig {
  endpoint: string;
  key: string;
  /** Defaults to prebuilt-layout; override to use a custom trained model. */
  model: string;
}

export function getAzureConfig(): AzureConfig | null {
  const endpoint = process.env.AZURE_DOC_INTELLIGENCE_ENDPOINT?.trim();
  const key = process.env.AZURE_DOC_INTELLIGENCE_KEY?.trim();
  if (!endpoint || !key) return null;

  return {
    // Trailing slashes would produce a double slash in the request path.
    endpoint: endpoint.replace(/\/+$/, ""),
    key,
    model: process.env.AZURE_DOC_INTELLIGENCE_MODEL?.trim() || "prebuilt-layout",
  };
}

export function isAzureDocIntelligenceConfigured(): boolean {
  return getAzureConfig() !== null;
}

// ── Analyse result shapes (only the parts we read) ──────────────────────────

export interface AnalyzedField {
  type?: string;
  content?: string;
  valueString?: string;
  valueNumber?: number;
  valueDate?: string;
  valueCurrency?: { amount?: number; currencyCode?: string };
  valueArray?: AnalyzedField[];
  valueObject?: Record<string, AnalyzedField>;
  confidence?: number;
}

export interface AnalyzeResult {
  /** Full document text. Markdown when outputContentFormat=markdown. */
  content: string;
  pages?: { pageNumber: number }[];
  tables?: unknown[];
  /** Populated by field-extracting models (prebuilt-bankStatement.us, custom). */
  documents?: {
    docType?: string;
    confidence?: number;
    fields?: Record<string, AnalyzedField>;
  }[];
}

interface AnalyzeOperation {
  status: "notStarted" | "running" | "succeeded" | "failed";
  error?: { code?: string; message?: string };
  analyzeResult?: AnalyzeResult;
}

export class DocIntelligenceError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "DocIntelligenceError";
  }
}

// ── Core call ───────────────────────────────────────────────────────────────

export interface AnalyzeOptions {
  /** Overrides the configured model for this call. */
  model?: string;
  /** Markdown keeps tables as HTML and is what the structuring step wants.
   *  Field-extracting models only support "text". */
  outputContentFormat?: "markdown" | "text";
  /** Add-on capabilities, e.g. ["ocr.highResolution"] for small dense print. */
  features?: string[];
  /** e.g. "1-3" — analysing fewer pages is cheaper and faster. */
  pages?: string;
}

/**
 * Submits a document and polls until the operation finishes.
 * Throws DocIntelligenceError on any non-success outcome.
 */
export async function analyzeDocument(
  buffer: Buffer,
  options: AnalyzeOptions = {}
): Promise<AnalyzeResult> {
  const config = getAzureConfig();
  if (!config) {
    throw new DocIntelligenceError(
      "AZURE_DOC_INTELLIGENCE_ENDPOINT / AZURE_DOC_INTELLIGENCE_KEY are not set"
    );
  }

  const model = options.model ?? config.model;

  // Field-extracting models reject markdown; only layout/read support it.
  const supportsMarkdown = model === "prebuilt-layout" || model === "prebuilt-read";
  const format = options.outputContentFormat ?? (supportsMarkdown ? "markdown" : "text");

  const params = new URLSearchParams({ "api-version": API_VERSION });
  if (supportsMarkdown && format === "markdown") params.set("outputContentFormat", "markdown");
  if (options.features?.length) params.set("features", options.features.join(","));
  if (options.pages) params.set("pages", options.pages);

  const url = `${config.endpoint}/documentintelligence/documentModels/${encodeURIComponent(model)}:analyze?${params}`;

  const submit = await fetch(url, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": config.key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ base64Source: buffer.toString("base64") }),
  });

  if (submit.status !== 202) {
    const detail = await safeErrorText(submit);
    throw new DocIntelligenceError(
      `Document Intelligence rejected the document (${submit.status})${detail ? `: ${detail}` : ""}`,
      submit.status
    );
  }

  const operationUrl = submit.headers.get("operation-location");
  if (!operationUrl) {
    throw new DocIntelligenceError("Document Intelligence did not return an Operation-Location header");
  }

  return pollOperation(operationUrl, config.key);
}

async function pollOperation(operationUrl: string, key: string): Promise<AnalyzeResult> {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  let interval = POLL_INTERVAL_MS;

  while (Date.now() < deadline) {
    await sleep(interval);
    // Back off gradually — most statements finish in a few seconds, but a long
    // document shouldn't be polled 120 times.
    interval = Math.min(interval * 1.5, POLL_MAX_INTERVAL_MS);

    const res = await fetch(operationUrl, { headers: { "Ocp-Apim-Subscription-Key": key } });

    // Throttling is expected on the free tier — wait and try again.
    if (res.status === 429) {
      interval = Math.min(interval * 2, POLL_MAX_INTERVAL_MS);
      continue;
    }

    if (!res.ok) {
      const detail = await safeErrorText(res);
      throw new DocIntelligenceError(
        `Could not read the analysis result (${res.status})${detail ? `: ${detail}` : ""}`,
        res.status
      );
    }

    const operation = (await res.json()) as AnalyzeOperation;

    if (operation.status === "succeeded") {
      if (!operation.analyzeResult) {
        throw new DocIntelligenceError("Analysis succeeded but returned no result");
      }
      return operation.analyzeResult;
    }

    if (operation.status === "failed") {
      throw new DocIntelligenceError(
        operation.error?.message ?? "Document Intelligence could not analyse this document"
      );
    }
  }

  throw new DocIntelligenceError(
    `Document Intelligence did not finish within ${POLL_TIMEOUT_MS / 1000}s`
  );
}

// ── Convenience wrappers ────────────────────────────────────────────────────

/** Layout analysis as markdown — the OCR stage of the statement pipeline. */
export async function extractMarkdown(
  buffer: Buffer,
  options: Omit<AnalyzeOptions, "outputContentFormat"> = {}
): Promise<string> {
  const result = await analyzeDocument(buffer, {
    ...options,
    model: options.model ?? "prebuilt-layout",
    outputContentFormat: "markdown",
  });
  return result.content ?? "";
}

/**
 * Field extraction via a field-returning model (prebuilt-bankStatement.us or a
 * custom one). Returns the first document's fields, flattened one level.
 */
export async function extractFields(
  buffer: Buffer,
  model: string
): Promise<{ fields: Record<string, AnalyzedField>; confidence?: number } | null> {
  const result = await analyzeDocument(buffer, { model, outputContentFormat: "text" });
  const doc = result.documents?.[0];
  if (!doc) return null;
  return { fields: doc.fields ?? {}, confidence: doc.confidence };
}

/** Lists the models on the resource — prebuilt plus anything you've trained. */
export async function listModels(): Promise<{ modelId: string; description?: string }[]> {
  const config = getAzureConfig();
  if (!config) throw new DocIntelligenceError("Document Intelligence is not configured");

  const res = await fetch(
    `${config.endpoint}/documentintelligence/documentModels?api-version=${API_VERSION}`,
    { headers: { "Ocp-Apim-Subscription-Key": config.key } }
  );
  if (!res.ok) {
    throw new DocIntelligenceError(`Could not list models (${res.status})`, res.status);
  }

  const data = (await res.json()) as { value?: { modelId: string; description?: string }[] };
  return data.value ?? [];
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Azure returns { error: { code, message } }; fall back to raw text. */
async function safeErrorText(res: Response): Promise<string> {
  try {
    const body = await res.text();
    try {
      const parsed = JSON.parse(body) as { error?: { code?: string; message?: string } };
      if (parsed.error?.message) {
        return parsed.error.code ? `${parsed.error.code} — ${parsed.error.message}` : parsed.error.message;
      }
    } catch {
      // Not JSON; fall through to the raw body.
    }
    return body.slice(0, 300);
  } catch {
    return "";
  }
}
